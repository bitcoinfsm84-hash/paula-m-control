-- ============================================================================
-- FASE 54 — ROL DEL VENDEDOR DE UN LINK (?ref=)
-- ============================================================================
-- Hasta ahora el catálogo resolvía nombre y teléfono de cualquier miembro
-- activo, sin distinguir rol. Así, el link de una EMPLEADA se mostraba como
-- "Recomendado por <empleada>" y la consulta iba a SU WhatsApp.
--
-- Regla de negocio:
--   * revendedor → nombre y teléfono públicos (atiende y cobra comisión).
--   * empleado    → NO se muestra públicamente; el WhatsApp va al negocio y la
--                   atribución queda como referencia interna.
--
-- Esta RPC devuelve `{ nombre, telefono, rol }` para que el front decida.
-- Sigue exigiendo que el `p_ref` sea miembro ACTIVO del negocio del slug.
--
-- IDEMPOTENTE: create or replace + revoke/grant. No toca datos ni RLS.
-- ============================================================================

begin;

create or replace function public.catalogo_vendedor_json(
    p_slug text,
    p_ref uuid
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select jsonb_build_object(
        'nombre',   coalesce(
            nullif(btrim(p.nombre), ''),
            nullif(btrim(u.nombre), ''),
            nullif(split_part(coalesce(u.email, ''), '@', 1), '')
        ),
        'telefono', coalesce(p.telefono, u.telefono),
        'rol',      m.rol::text
    )
      from public.negocios n
      join public.miembros_negocio m
        on m.negocio_id = n.id
       and m.usuario_id = p_ref
       and m.activo = true
      left join public.profiles p
        on p.id = p_ref
      left join lateral (
          select u.telefono, u.nombre, u.email
            from public.usuarios u
           where u.user_id = p_ref
           order by u.creado_en, u.id
           limit 1
      ) u on true
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
       and p_ref is not null
     limit 1
$fn$;

comment on function public.catalogo_vendedor_json(text, uuid) is
    'Vendedor público de un link ?ref=: nombre, teléfono y rol (miembro activo del negocio del slug).';

revoke all on function public.catalogo_vendedor_json(text, uuid) from public;
grant execute on function public.catalogo_vendedor_json(text, uuid) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
