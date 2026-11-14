-- ============================================================================
-- FASE 5: HERENCIA DE IDENTIDAD DEL NEGOCIO
-- ============================================================================
-- Archivo: supabase/sql/fase5-identidad-negocio.sql
-- Copia formal (idéntica): supabase/migrations/20261119000000_identidad_negocio.sql
--
-- QUÉ HACE
--   1. Agrega columna `logo_url` a la tabla `negocios` para almacenar el logo
--      del negocio (data URL o URL de Storage).
--   2. Backfill: copia `profiles.foto_url` del dueño a `negocios.logo_url`
--      donde esté vacío.
--   3. Actualiza `catalogo_negocio_json` para usar `negocios.logo_url` con
--      fallback a `profiles.foto_url` del dueño.
--   3. Verifica que RLS proteja `negocios` (UPDATE solo admin/dueño).
--
-- EJECUCIÓN
--   Supabase → SQL Editor → pegar TODO este archivo → Run (idempotente).
--
-- DEPENDE DE
--   Fase 1 (multi-tenant base), Fase 2.1 (catálogo público), Fase 3 (roles).
-- ============================================================================

begin;

-- ============================================================================
-- 1. COLUMNA NUEVA: logo_url en negocios
-- ============================================================================
alter table public.negocios
    add column if not exists logo_url text;

comment on column public.negocios.logo_url is
    'Logo del negocio (data URL o URL de Storage) para cabecera y comprobantes.
     Fuente de la identidad visual del negocio.';

-- ============================================================================
-- 2. BACKFILL: copiar logo del perfil del dueño donde falte
-- ============================================================================
-- Función interna idempotente: la usan el script (una vez) y el test local
-- para comprobar el backfill sobre un estado manipulado. No se expone a la API.
create or replace function public.f5_backfill_logos()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_copiados int := 0;
begin
    update public.negocios n
       set logo_url = p.foto_url
      from public.profiles p
     where p.id = n.dueno_id
       and n.logo_url is null
       and p.foto_url is not null;

    get diagnostics v_copiados = row_count;
    return v_copiados;
end;
$fn$;

revoke all on function public.f5_backfill_logos() from public;
revoke all on function public.f5_backfill_logos() from anon, authenticated;

comment on function public.f5_backfill_logos() is
    'Backfill interno de logo_url desde profiles.foto_url del dueño. Idempotente.';

do $$
declare
    v_copiados int;
begin
    v_copiados := public.f5_backfill_logos();
    raise notice 'Backfill logo_url: % negocio(s) actualizado(s) con logo del dueño.', v_copiados;
end $$;

-- ============================================================================
-- 3. ACTUALIZAR catalogo_negocio_json para usar logo_url del negocio
-- ============================================================================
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

    -- Datos públicos del dueño: teléfono de contacto y foto/logo.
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
        -- Logo: prioridad 1 = logo_url del negocio, 2 = foto_url del perfil del dueño
        'logo_url',       coalesce(v_negocio.logo_url, v_logo_url)
    );
end;
$fn$;

comment on function public.catalogo_negocio_json(uuid) is
    'Devuelve JSON público del negocio para catálogo público.
     Incluye logo_url con fallback a profiles.foto_url del dueño.';

-- ============================================================================
-- 4. VERIFICACIÓN DE RLS: UPDATE solo admin/dueño
-- ============================================================================
-- La política mt_negocios_update_admin ya existe de la Fase 1:
--   FOR UPDATE USING (public.es_admin_negocio(id))
--   WITH CHECK (public.es_admin_negocio(id))
-- Verificamos que exista y sea correcta.

do $$
declare
    v_existe boolean;
begin
    select exists(
        select 1 from pg_policies
        where schemaname = 'public'
          and tablename = 'negocios'
          and policyname = 'mt_negocios_update_admin'
    ) into v_existe;

    if not v_existe then
        raise exception 'Falta política mt_negocios_update_admin en tabla negocios. Ejecuta la Fase 1 primero.';
    end if;

    -- Verificar que la política usa es_admin_negocio
    if not exists (
        select 1 from pg_policies
        where schemaname = 'public'
          and tablename = 'negocios'
          and policyname = 'mt_negocios_update_admin'
          and qual like '%es_admin_negocio%'
    ) then
        raise exception 'Política mt_negocios_update_admin no usa es_admin_negocio(). Revisar Fase 1.';
    end if;

    raise notice 'Política mt_negocios_update_admin verificada: OK (usa es_admin_negocio).';
end $$;

-- ============================================================================
-- 5. VERIFICACIÓN DE DIAGNÓSTICO (solo lectura)
-- ============================================================================
select 'FASE 5 — IDENTIDAD DEL NEGOCIO COMPLETA' as resultado;

select n.nombre_negocio,
       n.slug,
       n.telefono,
       case when n.logo_url is not null then 'SÍ' else 'NO' end as tiene_logo_propio,
       case when p.foto_url is not null then 'SÍ' else 'NO' end as tiene_logo_perfil_dueno,
       n.id as negocio_id,
       u.email as dueno_email
  from public.negocios n
  left join auth.users u on u.id = n.dueno_id
  left join public.profiles p on p.id = n.dueno_id
 order by n.creado_en, n.id;

-- Políticas de UPDATE en negocios
select policyname, cmd, qual, with_check
  from pg_policies
 where schemaname = 'public'
   and tablename = 'negocios'
   and cmd in ('UPDATE', 'INSERT', 'DELETE')
 order by policyname;

-- ============================================================================
-- 6. CIERRE
-- ============================================================================
notify pgrst, 'reload schema';
commit;

-- ============================================================================
-- DIAGNÓSTICO ADICIONAL (para verificar en Supabase SQL Editor)
-- ============================================================================
-- Verificar que el catálogo público usa el logo del negocio:
--   select public.catalogo_publico('slug-del-negocio')->'negocio'->>'logo_url';
--
-- Verificar políticas RLS en negocios:
--   select * from pg_policies where tablename = 'negocios' order by policyname;
--
-- Probar UPDATE como empleada (debe fallar/0 filas):
--   set local role authenticated;
--   set local request.jwt.claims = '{"sub":"UUID-EMPLEADA","role":"authenticated"}';
--   update public.negocios set nombre_negocio = 'Test' where id = '...';
--   rollback;
--
-- Verificar que el catálogo público usa logo_url del negocio con fallback:
--   select n.nombre_negocio, n.logo_url, p.foto_url,
--          public.catalogo_negocio_json(n.id)->>'logo_url' as logo_catalogo
--     from public.negocios n
--     left join public.profiles p on p.id = n.dueno_id;