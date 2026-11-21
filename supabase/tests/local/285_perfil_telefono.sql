-- ============================================================================
-- 285_perfil_telefono.sql — VERIFICACIÓN REAL DE LA FASE 57
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: cadena hasta la Fase 56, más:
--   * supabase/sql/fase57-perfil-telefono-personal.sql   (dos veces)
--
-- Qué verifica (Fase 57 — perfil completo):
--   * `profiles.telefono_personal` text + CHECK de longitud.
--   * `perfil_completo(nombre, telefono)`: 2+ palabras y 8..15 dígitos.
--   * `equipo_negocio` devuelve `telefono` y `perfil_completo` por miembro.
--   * Un miembro no-admin no puede listar el equipo.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f57_checks (
    orden    serial primary key,
    mensaje  text not null
);

create or replace function pg_temp.ok(p_ok boolean, p_mensaje text)
returns void
language plpgsql
as $fn$
begin
    if p_ok is not true then
        raise exception 'FALLÓ la verificación: %', p_mensaje;
    end if;
    insert into pg_temp.f57_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 1. ESTRUCTURA
-- ============================================================================
do $t$
declare
    v_tipo text;
    v_null text;
    v_chk  bigint;
begin
    raise notice '--- 1. Estructura ---';

    select data_type, is_nullable
      into v_tipo, v_null
      from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'profiles'
       and column_name  = 'telefono_personal';

    perform pg_temp.ok(v_tipo = 'text', 'telefono_personal es text');
    perform pg_temp.ok(v_null = 'YES', 'telefono_personal es nullable');

    select count(*) into v_chk
      from pg_constraint
     where conrelid = 'public.profiles'::regclass
       and conname  = 'profiles_tel_personal_valido';
    perform pg_temp.ok(v_chk = 1, 'existe el CHECK de longitud');
end;
$t$;

-- ============================================================================
-- 2. REGLA perfil_completo
-- ============================================================================
do $t$
begin
    raise notice '--- 2. perfil_completo ---';

    perform pg_temp.ok(
        public.perfil_completo('Paula Méndez', '351 555-4444'),
        'nombre completo + teléfono válido'
    );
    perform pg_temp.ok(
        not public.perfil_completo('Paula', '351 555-4444'),
        'un solo nombre no alcanza'
    );
    perform pg_temp.ok(
        not public.perfil_completo('Paula Méndez', '123'),
        'teléfono corto no alcanza'
    );
    perform pg_temp.ok(
        not public.perfil_completo('Paula Méndez', ''),
        'sin teléfono no alcanza'
    );
    perform pg_temp.ok(
        public.perfil_completo('  Paula   Méndez  ', '+54 9 351 555-4444'),
        'espacios y + no rompen la regla'
    );
end;
$t$;

-- ============================================================================
-- 3. EQUIPO CON TELÉFONO Y ESTADO
-- ============================================================================
do $t$
declare
    v_admin    uuid := '11111111-1111-1111-1111-111111111111';
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_negocio  uuid;
    v_fila     jsonb;
    v_miembro  jsonb;
begin
    raise notice '--- 3. equipo_negocio ---';

    select id into v_negocio from public.negocios where slug = 'paula-m-control';

    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    select v_negocio, v_empleada, 'empleado', true
     where not exists (
        select 1 from public.miembros_negocio
         where negocio_id = v_negocio and usuario_id = v_empleada
     );

    -- Perfil incompleto: un solo nombre, sin teléfono personal.
    update public.profiles
       set nombre = 'Lucía', telefono_personal = null
     where id = v_empleada;

    perform set_config(
        'request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text,
        true
    );

    select public.equipo_negocio() into v_fila;
    perform pg_temp.ok((v_fila->>'ok')::boolean, 'la dueña puede listar el equipo');

    select valor into v_miembro
      from jsonb_array_elements(v_fila->'miembros') as valor
     where valor->>'usuario_id' = v_empleada::text;

    perform pg_temp.ok(v_miembro is not null, 'la empleada aparece en el equipo');
    perform pg_temp.ok(
        (v_miembro->>'perfil_completo')::boolean is false,
        'perfil incompleto sin teléfono'
    );

    -- Perfil completo.
    update public.profiles
       set nombre = 'Lucía Gómez', telefono_personal = '351 555-4444'
     where id = v_empleada;

    select public.equipo_negocio() into v_fila;
    select valor into v_miembro
      from jsonb_array_elements(v_fila->'miembros') as valor
     where valor->>'usuario_id' = v_empleada::text;

    perform pg_temp.ok(
        (v_miembro->>'perfil_completo')::boolean is true,
        'perfil completo con nombre y teléfono'
    );
    perform pg_temp.ok(
        v_miembro->>'telefono' = '351 555-4444',
        'el teléfono personal viaja al panel de la dueña'
    );

    -- La empleada no puede listar el equipo.
    perform set_config(
        'request.jwt.claims',
        json_build_object('sub', v_empleada, 'role', 'authenticated')::text,
        true
    );
    select public.equipo_negocio() into v_fila;
    perform pg_temp.ok(
        (v_fila->>'ok')::boolean is false,
        'una empleada no puede listar el equipo'
    );

    perform set_config('request.jwt.claims', '{}', true);
end;
$t$;

-- ============================================================================
-- CIERRE
-- ============================================================================
do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f57_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'PERFIL COMPLETO (FASE 57): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
