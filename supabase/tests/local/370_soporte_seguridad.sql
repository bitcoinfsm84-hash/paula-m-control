-- ============================================================================
-- 370_soporte_seguridad.sql — VERIFICACIÓN REAL DE LA FASE 67
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f67_checks (
    orden serial primary key,
    mensaje text not null
);

create or replace function pg_temp.ok(p_ok boolean, p_mensaje text)
returns void
language plpgsql
as $fn$
begin
    if p_ok is not true then
        raise exception 'FALLÓ la verificación: %', p_mensaje;
    end if;
    insert into pg_temp.f67_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

do $t$
declare
    v_admin uuid := '11111111-1111-1111-1111-111111111111';
    v_error boolean;
    v_rpc   jsonb;
begin
    -- 1. Ni siquiera la dueña puede leer la tabla directo (código incluido).
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
        perform 1 from public.solicitudes_soporte limit 1;
        v_error := false;
    exception when others then
        v_error := true;
    end;
    execute 'reset role';
    perform pg_temp.ok(v_error, 'authenticated no puede leer solicitudes_soporte directo');

    -- 2. anon tampoco.
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
    begin
        perform 1 from public.solicitudes_soporte limit 1;
        v_error := false;
    exception when others then
        v_error := true;
    end;
    execute 'reset role';
    perform pg_temp.ok(v_error, 'anon no puede leer solicitudes_soporte');

    -- 3. La vía RPC sigue funcionando para la dueña.
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select public.mis_solicitudes_soporte() into v_rpc;
    execute 'reset role';
    perform pg_temp.ok((v_rpc->>'ok')::boolean is true, 'la RPC mis_solicitudes_soporte sigue disponible');

    -- 4. anon no puede ejecutar ninguna RPC de soporte (PUBLIC revocado).
    perform pg_temp.ok(
        not has_function_privilege(
            'anon',
            'public.crear_solicitud_soporte(uuid,text)',
            'EXECUTE'
        ),
        'anon no ejecuta crear_solicitud_soporte'
    );
    perform pg_temp.ok(
        not has_function_privilege(
            'anon',
            'public.crear_solicitud_soporte_por_usuario(uuid,text)',
            'EXECUTE'
        ),
        'anon no ejecuta crear_solicitud_soporte_por_usuario'
    );
    perform pg_temp.ok(
        not has_function_privilege(
            'anon',
            'public.mis_solicitudes_soporte()',
            'EXECUTE'
        ),
        'anon no ejecuta mis_solicitudes_soporte'
    );
    perform pg_temp.ok(
        not has_function_privilege(
            'anon',
            'public.generar_codigo_soporte(uuid,text)',
            'EXECUTE'
        ),
        'anon no ejecuta generar_codigo_soporte'
    );

    perform set_config('request.jwt.claims', '{}', true);
end;
$t$;

do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f67_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'SEGURIDAD DE SOPORTE (FASE 67): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
