-- ============================================================================
-- FASE 32.1 — FIX BÓVEDA: pgcrypto EN extensions + SEARCH PATH
-- ============================================================================
-- Error original: function gen_salt(unknown) does not exist.
-- Causa: las funciones de la bóveda tenían search_path = public, pg_temp y
--        pgcrypto vive en el esquema extensions de Supabase.
--
-- Ejecutar después de la Fase 26.
-- ============================================================================

begin;

create schema if not exists extensions;

-- En Supabase pgcrypto ya existe en extensions. Si no existe, se crea ahí.
create extension if not exists pgcrypto with schema extensions;

alter function public.actualizar_pin_seguridad(text)
    set search_path = public, extensions, pg_temp;

alter function public.verificar_pin_seguridad(text)
    set search_path = public, extensions, pg_temp;

-- Diagnóstico: ambas funciones deben mostrar public, extensions, pg_temp.
select p.proname, p.proconfig
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('actualizar_pin_seguridad', 'verificar_pin_seguridad')
 order by p.proname;

commit;
