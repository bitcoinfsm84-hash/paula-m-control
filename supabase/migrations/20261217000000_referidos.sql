-- ============================================================================
-- FASE 35 — ATRIBUCIÓN DE VENTAS Y REFERIDOS
-- ============================================================================
-- Cada venta guarda quién la cargó. El catálogo público puede resolver el
-- WhatsApp de la revendedora que compartió el link.
-- ============================================================================

begin;

alter table public.ventas
    add column if not exists creado_por uuid;

update public.ventas
   set creado_por = user_id
 where creado_por is null;

alter table public.ventas
    alter column creado_por set default auth.uid();

create index if not exists idx_ventas_negocio_creado_por
    on public.ventas (negocio_id, creado_por);

comment on column public.ventas.creado_por is
    'Cuenta que cargó la venta (dueña, empleada o revendedora).';

-- ----------------------------------------------------------------------------
-- Teléfono público de la revendedora/vendedora de un negocio.
-- Devuelve NULL si no es miembro activo del negocio o no tiene teléfono.
-- ----------------------------------------------------------------------------
create or replace function public.obtener_telefono_vendedor(
    p_slug text,
    p_ref uuid
)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select coalesce(p.telefono, u.telefono)
      from public.negocios n
      join public.miembros_negocio m
        on m.negocio_id = n.id
       and m.usuario_id = p_ref
       and m.activo = true
      left join public.profiles p on p.id = p_ref
      left join lateral (
          select u.telefono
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

-- Nombre visible para el saludo de WhatsApp.
create or replace function public.obtener_nombre_vendedor(
    p_slug text,
    p_ref uuid
)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select coalesce(
               nullif(btrim(p.nombre), ''),
               nullif(btrim(u.nombre), ''),
               nullif(split_part(coalesce(u.email, ''), '@', 1), '')
           )
      from public.negocios n
      join public.miembros_negocio m
        on m.negocio_id = n.id
       and m.usuario_id = p_ref
       and m.activo = true
      left join public.profiles p on p.id = p_ref
      left join lateral (
          select u.nombre, u.email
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

revoke all on function public.obtener_telefono_vendedor(text, uuid) from public;
revoke all on function public.obtener_nombre_vendedor(text, uuid) from public;

grant execute on function public.obtener_telefono_vendedor(text, uuid) to anon, authenticated;
grant execute on function public.obtener_nombre_vendedor(text, uuid) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
