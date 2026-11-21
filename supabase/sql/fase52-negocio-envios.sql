-- ============================================================================
-- FASE 52 — TEXTO DE ENVÍOS DEL CATÁLOGO
-- ============================================================================
-- La ficha pública tenía "Envíos a todo el país" hardcodeado. Ahora la dueña
-- define el texto desde Mi perfil (bloque de identidad del negocio) y el
-- catálogo lo muestra tal cual, con un default claro para las filas viejas.
--
-- * `negocios.envios_texto` text nullable, 1..120 caracteres (trim).
-- * `catalogo_negocio_json` devuelve `envios_texto` con default
--   'Envíos a domicilio en zona de Alta Gracia' cuando está vacío/NULL.
-- * Sin cambios de RLS: `mt_negocios_update_admin` ya limita la edición a la
--   dueña/admin del negocio.
--
-- IDEMPOTENTE: add column if not exists, constraint condicional y
-- create or replace function. No borra datos.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Columna
-- ----------------------------------------------------------------------------
alter table public.negocios
    add column if not exists envios_texto text;

do $chk$
begin
    if not exists (
        select 1
          from pg_constraint
         where conrelid = 'public.negocios'::regclass
           and conname = 'negocios_envios_texto_valido'
    ) then
        alter table public.negocios
            add constraint negocios_envios_texto_valido
            check (
                envios_texto is null
                or char_length(btrim(envios_texto)) between 1 and 120
            );
    end if;
end;
$chk$;

comment on column public.negocios.envios_texto is
    'Texto de envíos que se muestra en la ficha del catálogo público. NULL/vacío = default.';

-- ----------------------------------------------------------------------------
-- 2. Negocio público con el texto de envíos
-- ----------------------------------------------------------------------------
create or replace function public.catalogo_negocio_json(p_negocio_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio      public.negocios%rowtype;
    v_tel_perfil   text;
    v_logo_url     text;
    v_tel_usuarios text;
begin
    select * into v_negocio
      from public.negocios n
     where n.id = p_negocio_id;

    if not found then
        return null;
    end if;

    select p.telefono, p.foto_url
      into v_tel_perfil, v_logo_url
      from public.profiles p
     where p.id = v_negocio.dueno_id;

    select u.telefono
      into v_tel_usuarios
      from public.usuarios u
     where u.user_id = v_negocio.dueno_id
     order by u.creado_en, u.id
     limit 1;

    return jsonb_build_object(
        'id',             v_negocio.id,
        'nombre_negocio', v_negocio.nombre_negocio,
        'slug',           v_negocio.slug,
        'telefono',       coalesce(v_negocio.telefono, v_tel_perfil, v_tel_usuarios),
        'logo_url',       coalesce(v_negocio.logo_url, v_logo_url),
        'tema_catalogo',  coalesce(v_negocio.tema_catalogo, 'libreta'),
        'instagram_url',  v_negocio.instagram_url,
        'envios_texto',   coalesce(
            nullif(btrim(v_negocio.envios_texto), ''),
            'Envíos a domicilio en zona de Alta Gracia'
        )
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 3. Permisos (la función ya está otorgada a anon/authenticated por la Fase 2.1)
-- ----------------------------------------------------------------------------
revoke all on function public.catalogo_negocio_json(uuid) from public;
grant execute on function public.catalogo_negocio_json(uuid) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
