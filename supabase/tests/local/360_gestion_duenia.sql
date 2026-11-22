-- ============================================================================
-- 360_gestion_duenia.sql — VERIFICACIÓN REAL DE LA FASE 66
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f66_checks (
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
    insert into pg_temp.f66_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

do $t$
declare
    v_admin uuid := '11111111-1111-1111-1111-111111111111';
    v_emp   uuid := '22222222-2222-2222-2222-222222222222';
    v_otro  uuid := '55555555-5555-5555-5555-555555555555';
    v_neg   uuid;
    v_prov  uuid;
    v_pres  uuid;
    v_pag   numeric;
    v_error boolean;
    v_count bigint;
begin
    select id into v_neg from public.negocios where slug = 'paula-m-control';

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

    select (public.guardar_proveedor(
        null, v_neg, 'Corralón Norte', '+54 11 5555-5555', 'Materiales', true
    )->>'id')::uuid into v_prov;
    perform pg_temp.ok(v_prov is not null, 'la dueña crea un proveedor');

    select (public.guardar_presupuesto(
        null, v_neg, 'Departamento Caballito', 'Compra y refacción',
        5000000, 500000, v_prov, 'Depósito propio', 'activo'
    )->>'id')::uuid into v_pres;
    perform pg_temp.ok(v_pres is not null, 'crea el presupuesto con seña');

    select coalesce(sum(monto), 0) into v_pag
      from public.presupuesto_pagos
     where presupuesto_id = v_pres;
    perform pg_temp.ok(v_pag = 500000, 'la seña quedó registrada');

    perform public.registrar_pago_presupuesto(
        v_pres, 1000000, 'avance', current_date, 'Avance de obra'
    );
    select coalesce(sum(monto), 0) into v_pag
      from public.presupuesto_pagos
     where presupuesto_id = v_pres;
    perform pg_temp.ok(v_pag = 1500000, 'el pago parcial suma al total');

    begin
        perform public.registrar_pago_presupuesto(
            v_pres, 4000000, 'avance', current_date, 'Excede'
        );
        v_error := false;
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'rechaza un pago que supera el saldo');

    begin
        perform public.guardar_presupuesto(
            v_pres, v_neg, 'Departamento Caballito', null,
            1000000, 0, v_prov, 'Depósito propio', 'activo'
        );
        v_error := false;
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'no baja el total por debajo de lo pagado');

    -- Empleada: puede existir, pero RLS le devuelve 0 presupuestos/pagos.
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_emp, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into v_count
      from public.presupuestos_inversion
     where negocio_id = v_neg;
    execute 'reset role';
    perform pg_temp.ok(v_count = 0, 'una empleada no lee presupuestos de inversión');

    execute 'set local role authenticated';
    select count(*) into v_count
      from public.presupuesto_pagos
     where negocio_id = v_neg;
    execute 'reset role';
    perform pg_temp.ok(v_count = 0, 'una empleada no lee pagos de inversión');

    -- Otra dueña/admin de otro negocio tampoco ve estas filas.
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_otro, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into v_count
      from public.presupuestos_inversion
     where negocio_id = v_neg;
    execute 'reset role';
    perform pg_temp.ok(v_count = 0, 'otro negocio no lee presupuestos ajenos');

    execute 'set local role authenticated';
    select count(*) into v_count
      from public.presupuesto_pagos
     where negocio_id = v_neg;
    execute 'reset role';
    perform pg_temp.ok(v_count = 0, 'otro negocio no lee pagos ajenos');

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_emp, 'role', 'authenticated')::text, true);
    begin
        perform public.guardar_presupuesto(
            null, v_neg, 'Proyecto empleada', null, 1000, 0, null, null, 'activo'
        );
        v_error := false;
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'una empleada no crea presupuestos');

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_emp, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
        insert into public.proveedores (negocio_id, nombre)
        values (v_neg, 'Proveedor pirata');
        v_error := false;
    exception when others then
        v_error := true;
    end;
    execute 'reset role';
    perform pg_temp.ok(v_error, 'una empleada no escribe tablas directo');

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    update public.presupuestos_inversion
       set estado = 'completado'
     where id = v_pres;
    begin
        perform public.registrar_pago_presupuesto(
            v_pres, 1000, 'avance', current_date, 'Cerrado'
        );
        v_error := false;
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'un presupuesto completado no recibe pagos');

    -- Limpieza.
    delete from public.presupuestos_inversion where id = v_pres;
    delete from public.proveedores where id = v_prov;
    perform set_config('request.jwt.claims', '{}', true);
end;
$t$;

do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f66_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'GESTIÓN DE LA DUEÑA (FASE 66): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
