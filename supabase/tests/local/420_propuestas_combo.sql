-- ============================================================================
-- 420_propuestas_combo.sql — VERIFICACIÓN REAL DE LA FASE 72
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL (.pgtest). Corre en una transacción con ROLLBACK.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f72_checks (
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
    insert into pg_temp.f72_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

begin;

do $t$
declare
    v_admin uuid := '11111111-1111-1111-1111-111111111111';
    v_emp   uuid := '22222222-2222-2222-2222-222222222222';
    v_neg   uuid;
    v_p1    uuid;
    v_p2    uuid;
    v_prop  uuid;
    v_prop2 uuid;
    v_publico jsonb;
    v_count bigint;
    v_error boolean;
begin
    select id into v_neg from public.negocios where slug = 'paula-m-control';
    select id into v_p1 from public.productos
     where negocio_id = v_neg and activo and stock_actual > 0
     order by nombre limit 1;
    select id into v_p2 from public.productos
     where negocio_id = v_neg and activo and stock_actual > 0
     order by nombre offset 1 limit 1;
    perform pg_temp.ok(v_p1 is not null and v_p2 is not null, 'hay productos disponibles');

    -- 1. Propuesta anónima: nace inactiva y con origen consulta.
    execute 'set local role anon';
    select (public.proponer_combo(
        'paula-m-control',
        'Combo de prueba',
        jsonb_build_array(
            jsonb_build_object('producto_id', v_p1, 'cantidad', 1),
            jsonb_build_object('producto_id', v_p2, 'cantidad', 1)
        ),
        'dispositivo-prueba-123',
        10
    )->>'id')::uuid into v_prop;
    execute 'reset role';

    perform pg_temp.ok(v_prop is not null, 'el público crea una propuesta');
    perform pg_temp.ok(
        (select not activo and origen = 'consulta' from public.combos where id = v_prop),
        'la propuesta nace oculta y marcada como consulta'
    );

    -- 2. No se publica sola.
    v_publico := public.catalogo_combos('paula-m-control');
    select count(*) into v_count
      from jsonb_array_elements(v_publico->'combos') c
     where c->>'id' = v_prop::text;
    perform pg_temp.ok(v_count = 0, 'la propuesta no aparece en la vidriera');

    -- 3. Dedupe por dispositivo.
    execute 'set local role anon';
    select (public.proponer_combo(
        'paula-m-control',
        'Combo de prueba',
        jsonb_build_array(
            jsonb_build_object('producto_id', v_p1, 'cantidad', 1),
            jsonb_build_object('producto_id', v_p2, 'cantidad', 1)
        ),
        'dispositivo-prueba-123',
        10
    )->>'id')::uuid into v_prop2;
    execute 'reset role';
    perform pg_temp.ok(v_prop2 = v_prop, 'el mismo dispositivo no duplica la propuesta');

    -- 4. La dueña publica con stock validado.
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    perform public.publicar_combo(v_prop, v_neg);
    execute 'reset role';
    perform pg_temp.ok(
        (select activo from public.combos where id = v_prop),
        'la dueña publica la propuesta'
    );

    -- 5. Una empleada no puede publicar una propuesta.
    execute 'set local role anon';
    select (public.proponer_combo(
        'paula-m-control',
        'Otra propuesta',
        jsonb_build_array(
            jsonb_build_object('producto_id', v_p1, 'cantidad', 1),
            jsonb_build_object('producto_id', v_p2, 'cantidad', 1)
        ),
        'dispositivo-prueba-456',
        10
    )->>'id')::uuid into v_prop2;
    execute 'reset role';

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_emp, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    v_error := false;
    begin
        perform public.publicar_combo(v_prop2, v_neg);
    exception when others then
        v_error := true;
    end;
    execute 'reset role';
    perform pg_temp.ok(v_error, 'una empleada no publica la propuesta');

    -- 6. El descuento queda dentro de 0..50.
    select descuento_pct into v_count
      from public.combos where id = v_prop;
    perform pg_temp.ok(v_count between 0 and 50, 'el descuento del borrador es válido');
end;
$t$;

select count(*) as verificaciones from pg_temp.f72_checks;
do $t$
begin
    raise notice 'PROPUESTAS DE COMBO (FASE 72): % verificaciones, TODO OK',
        (select count(*) from pg_temp.f72_checks);
end;
$t$;

rollback;
