-- ============================================================================
-- 380_seguridad_antiabuso.sql — VERIFICACIÓN REAL DE LA FASE 68
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f68_checks (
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
    insert into pg_temp.f68_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

do $t$
declare
    v_admin  uuid := '11111111-1111-1111-1111-111111111111';
    v_super  uuid := '44444444-4444-4444-4444-444444444444';
    v_neg    uuid;
    v_sol    uuid;
    v_sondeo uuid;
    v_codigo text;
    v_intento jsonb;
    v_votos  jsonb;
    v_count  bigint;
    v_error  boolean;
begin
    select id into v_neg from public.negocios where slug = 'paula-m-control';

    -- 1. Columna de intentos.
    select count(*) into v_count
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'solicitudes_soporte'
       and column_name = 'intentos_soporte';
    perform pg_temp.ok(v_count = 1, 'existe intentos_soporte');

    -- 2. Código generado seguro, de 6 dígitos.
    insert into public.solicitudes_soporte (negocio_id, superadmin_id, motivo)
    values (v_neg, v_super, 'Prueba de seguridad')
    returning id into v_sol;

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    select (public.generar_codigo_soporte(v_sol, 'lectura')->>'codigo_6_digitos')
      into v_codigo;
    perform pg_temp.ok(v_codigo ~ '^[0-9]{6}$', 'el código tiene 6 dígitos');

    -- 3. Cinco intentos fallidos bloquean y rechazan la solicitud.
    for v_count in 1..4 loop
        perform public.registrar_intento_soporte(v_sol);
    end loop;
    select public.registrar_intento_soporte(v_sol) into v_intento;
    perform pg_temp.ok((v_intento->>'bloqueado')::boolean is true,
        'el quinto intento bloquea la solicitud');

    select count(*) into v_count
      from public.solicitudes_soporte
     where id = v_sol and estado = 'rechazado';
    perform pg_temp.ok(v_count = 1, 'la solicitud queda rechazada al bloquearse');

    select public.registrar_intento_soporte(v_sol) into v_intento;
    perform pg_temp.ok(
        (v_intento->>'ok')::boolean is false
        and v_intento->>'motivo' = 'no_disponible',
        'una solicitud bloqueada no recibe más intentos'
    );

    -- 4. Sondeo: el segundo voto de la misma clave se rechaza.
    select (public.guardar_sondeo(
        null, v_neg, '¿Qué color querés?', '["Negro","Beige"]'::jsonb, true
    )->>'id')::uuid into v_sondeo;

    select public.votar_sondeo(v_sondeo, 0, 'clave-test-68') into v_votos;
    select public.votar_sondeo(v_sondeo, 0, 'clave-test-68-b') into v_votos;
    begin
        perform public.votar_sondeo(v_sondeo, 1, 'clave-test-68');
        v_error := false;
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'el mismo dispositivo no puede votar dos veces');

    select count(*) into v_count
      from public.demanda_votos_registro
     where sondeo_id = v_sondeo;
    perform pg_temp.ok(v_count = 2, 'quedan dos registros de voto');

    select (public.catalogo_sondeo_activo('paula-m-control')->'opciones'->0->>'votos')::int
      into v_count;
    perform pg_temp.ok(v_count = 2, 'el contador suma dos votos');

    -- Limpieza.
    delete from public.demanda_sondeos where id = v_sondeo;
    delete from public.solicitudes_soporte where id = v_sol;
    perform set_config('request.jwt.claims', '{}', true);
end;
$t$;

do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f68_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'SEGURIDAD Y ANTI-ABUSO (FASE 68): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
