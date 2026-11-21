-- ============================================================================
-- 340_guardar_combo_sondeos.sql — VERIFICACIÓN REAL DE LA FASE 64
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f64_checks (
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
    insert into pg_temp.f64_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

do $t$
declare
    v_admin uuid := '11111111-1111-1111-1111-111111111111';
    v_emp   uuid := '22222222-2222-2222-2222-222222222222';
    v_neg   uuid;
    v_p1    uuid;
    v_p2    uuid;
    v_p3    uuid;
    v_combo uuid;
    v_items jsonb;
    v_sondeo uuid;
    v_activo jsonb;
    v_votos jsonb;
    v_error boolean;
    v_count bigint;
begin
    select id into v_neg from public.negocios where slug = 'paula-m-control';
    select id into v_p1 from public.productos where negocio_id = v_neg order by created_at, id limit 1 offset 0;
    select id into v_p2 from public.productos where negocio_id = v_neg order by created_at, id limit 1 offset 1;
    select id into v_p3 from public.productos where negocio_id = v_neg order by created_at, id limit 1 offset 2;

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

    -- ------------------------------------------------------------------
    -- guardar_combo atómico
    -- ------------------------------------------------------------------
    v_items := jsonb_build_array(
        jsonb_build_object('producto_id', v_p1, 'cantidad', 1),
        jsonb_build_object('producto_id', v_p2, 'cantidad', 2)
    );

    select (public.guardar_combo(
        null, v_neg, 'Combo test 64', 'Prueba', null, 'Test', 10, true, v_items
    )->>'id')::uuid into v_combo;
    perform pg_temp.ok(v_combo is not null, 'guardar_combo crea el combo');

    select count(*) into v_count from public.combo_items where combo_id = v_combo;
    perform pg_temp.ok(v_count = 2, 'guardar_combo guarda los 2 ítems');

    -- Actualización con 3 ítems.
    v_items := v_items || jsonb_build_array(
        jsonb_build_object('producto_id', v_p3, 'cantidad', 1)
    );
    perform public.guardar_combo(
        v_combo, v_neg, 'Combo test 64', 'Prueba', null, 'Test', 10, true, v_items
    );
    select count(*) into v_count from public.combo_items where combo_id = v_combo;
    perform pg_temp.ok(v_count = 3, 'guardar_combo reemplaza los ítems');

    -- Producto de otro negocio / inexistente: falla y NO deja estado parcial.
    begin
        perform public.guardar_combo(
            v_combo, v_neg, 'Combo test 64', null, null, null, 10, true,
            jsonb_build_array(
                jsonb_build_object('producto_id', '00000000-0000-4000-8000-000000000000', 'cantidad', 1),
                jsonb_build_object('producto_id', v_p2, 'cantidad', 1)
            )
        );
        v_error := false;
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'guardar_combo rechaza productos ajenos');

    select count(*) into v_count from public.combo_items where combo_id = v_combo;
    perform pg_temp.ok(v_count = 3, 'el fallo no deja ítems parciales');

    -- ------------------------------------------------------------------
    -- Sondeos
    -- ------------------------------------------------------------------
    select (public.guardar_sondeo(
        null, v_neg, '¿Qué color querés?', '["Negro","Beige"]'::jsonb, true
    )->>'id')::uuid into v_sondeo;
    perform pg_temp.ok(v_sondeo is not null, 'la dueña crea un sondeo');

    select public.catalogo_sondeo_activo('paula-m-control') into v_activo;
    perform pg_temp.ok(
        v_activo->>'id' = v_sondeo::text
        and jsonb_array_length(v_activo->'opciones') = 2,
        'la vidriera devuelve el sondeo activo'
    );

    select (public.votar_sondeo(v_sondeo, 0)->'votos') into v_votos;
    perform pg_temp.ok(
        (v_votos->>0)::int = 1 and (v_votos->>1)::int = 0,
        'votar suma en la opción elegida'
    );

    begin
        perform public.votar_sondeo(v_sondeo, 5);
        v_error := false;
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'votar rechaza una opción inválida');

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_emp, 'role', 'authenticated')::text, true);
    begin
        perform public.guardar_sondeo(
            null, v_neg, '¿Otro color?', '["A","B"]'::jsonb, true
        );
        v_error := false;
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'una empleada no crea sondeos');

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    perform public.cerrar_sondeo(v_sondeo, v_neg);
    select public.catalogo_sondeo_activo('paula-m-control') into v_activo;
    perform pg_temp.ok(v_activo is null, 'cerrar sondeo lo quita de la vidriera');

    -- Limpieza.
    delete from public.combos where id = v_combo;
    delete from public.demanda_sondeos where id = v_sondeo;
    perform set_config('request.jwt.claims', '{}', true);
end;
$t$;

do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f64_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'COMBOS ATÓMICOS + SONDEOS (FASE 64): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
