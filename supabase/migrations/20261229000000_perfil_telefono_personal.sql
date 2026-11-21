-- ============================================================================
-- FASE 57 — PERFIL COMPLETO (NOMBRE + TELÉFONO PERSONAL)
-- ============================================================================
-- Para que la dueña tenga control en /admin, empleadas y revendedoras necesitan
-- un perfil completo: nombre y apellido + teléfono personal.
--
--   * `profiles.telefono_personal text` (nueva columna; NO se pisa
--     `profiles.telefono`, que hoy guarda el teléfono del negocio).
--   * `public.perfil_completo(nombre, telefono)` → boolean:
--       - nombre con al menos 2 palabras;
--       - teléfono con 8 a 15 dígitos (se ignoran espacios/guiones).
--   * `equipo_negocio` devuelve `telefono` y `perfil_completo` por miembro.
--
-- La foto de perfil deja de ofrecerse a empleadas/revendedoras (cambio de UI,
-- sin datos). No cambia RLS: `equipo_negocio` ya es sólo para quien gestiona.
--
-- IDEMPOTENTE: add column if not exists, constraint condicional y
-- create or replace de funciones.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Columna
-- ----------------------------------------------------------------------------
alter table public.profiles
    add column if not exists telefono_personal text;

do $chk$
begin
    if not exists (
        select 1
          from pg_constraint
         where conrelid = 'public.profiles'::regclass
           and conname = 'profiles_tel_personal_valido'
    ) then
        alter table public.profiles
            add constraint profiles_tel_personal_valido
            check (
                telefono_personal is null
                or char_length(btrim(telefono_personal)) between 6 and 30
            );
    end if;
end;
$chk$;

comment on column public.profiles.telefono_personal is
    'Teléfono personal del miembro (distinto del teléfono del negocio).';

-- ----------------------------------------------------------------------------
-- 2. Regla de perfil completo
-- ----------------------------------------------------------------------------
create or replace function public.perfil_completo(
    p_nombre   text,
    p_telefono text
)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $fn$
    select
        btrim(coalesce(p_nombre, '')) <> ''
        and array_length(
                regexp_split_to_array(
                    btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g')),
                    ' '
                ),
                1
            ) >= 2
        and length(
                regexp_replace(coalesce(p_telefono, ''), '[^0-9]', '', 'g')
            ) between 8 and 15
$fn$;

comment on function public.perfil_completo(text, text) is
    'Fase 57: nombre con 2+ palabras y teléfono con 8..15 dígitos.';

-- ----------------------------------------------------------------------------
-- 3. Equipo con teléfono y estado del perfil
-- ----------------------------------------------------------------------------
create or replace function public.equipo_negocio()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_gestion    jsonb;
    v_negocio_id uuid;
    v_dueno_id   uuid;
    v_nombre     text;
    v_miembros   jsonb;
begin
    if auth.uid() is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_gestion := public.f3_negocio_gestionable();
    if (v_gestion->>'ok')::boolean is not true then
        return v_gestion;
    end if;

    v_negocio_id := (v_gestion->>'negocio_id')::uuid;
    v_dueno_id   := (v_gestion->>'dueno_id')::uuid;
    v_nombre     := v_gestion->>'nombre_negocio';

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'usuario_id', m.usuario_id,
                       'email',      u.email,
                       'nombre',     coalesce(
                                         nullif(btrim(p.nombre), ''),
                                         nullif(split_part(coalesce(u.email, ''), '@', 1), '')
                                     ),
                       'telefono',   coalesce(
                                         nullif(btrim(p.telefono_personal), ''),
                                         nullif(btrim(p.telefono), '')
                                     ),
                       'perfil_completo', public.perfil_completo(
                                         coalesce(
                                             nullif(btrim(p.nombre), ''),
                                             nullif(split_part(coalesce(u.email, ''), '@', 1), '')
                                         ),
                                         coalesce(p.telefono_personal, p.telefono)
                                     ),
                       'rol',        m.rol,
                       'activo',     m.activo,
                       'creado_en',  m.creado_en,
                       'es_dueno',   (m.usuario_id = v_dueno_id)
                   )
                   order by (m.usuario_id = v_dueno_id) desc, m.creado_en, m.usuario_id
               ),
               '[]'::jsonb
           )
      into v_miembros
      from public.miembros_negocio m
      join auth.users u on u.id = m.usuario_id
      left join public.profiles p on p.id = m.usuario_id
     where m.negocio_id = v_negocio_id;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_negocio_id,
        'nombre_negocio', v_nombre,
        'dueno_id', v_dueno_id,
        'miembros', v_miembros
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.equipo_negocio() is
    'Fase 57: equipo del negocio con email, nombre, teléfono, perfil_completo, rol, activo y es_dueno.';

notify pgrst, 'reload schema';

commit;
