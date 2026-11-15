-- ============================================================================
-- 130_integridad_financiera.sql — VERIFICACIÓN REAL DE LA FASE 15 (H-01)
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Base: Fases 1, 2.1, 3, 4, 5, 6, 9, 10, 12 y 13 aplicadas +
--       `supabase/sql/fase15-integridad-financiera.sql` corrido dos veces.
--
-- Todo corre en una transacción que termina en ROLLBACK: no deja ventas,
-- cuotas ni pagos de fixture. Cubre:
--   * 12 CHECK constraints NOT VALID (bloquean writes nuevos con 23514).
--   * venta_items: subtotal recalculado; ventas.total = sum(items) en
--     insert/update/delete (y al mover un ítem de venta).
--   * ventas: el total del cliente se ignora (INSERT 0, UPDATE desde items).
--   * pagos: monto>0, cuota/venta existentes y coherentes, sin sobrepago
--     (tolerancia 0.01).
--   * pagos: alta/edición/baja recalculan monto_pagado, estado y fecha_pago de
--     la cuota; no tocan otras cuotas; legacy monto_pagado se corrige.
-- ============================================================================

begin;

set client_min_messages = notice;

create table pg_temp.mt_checks (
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
    insert into pg_temp.mt_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 1. ESTRUCTURA, CONSTRAINTS NOT VALID, TRIGGERS Y HELPERS
-- ============================================================================
do $t$
declare
    v_c      bigint;
    v_sec    boolean;
    v_conf   text;
begin
    raise notice '--- 1. Estructura de la integridad financiera ---';

    -- 12 CHECK constraints, todas NOT VALID.
    select count(*) into v_c
      from pg_constraint c
      join pg_class r on r.oid = c.conrelid
      join pg_namespace n on n.oid = r.relnamespace
     where n.nspname = 'public'
       and r.relname in ('productos', 'pagos', 'ventas', 'venta_items', 'cuotas')
       and c.conname like 'f15_%'
       and c.contype = 'c';
    perform pg_temp.ok(v_c = 12, 'existen las 12 CHECK constraints de Fase 15');

    select count(*) into v_c
      from pg_constraint c
      join pg_class r on r.oid = c.conrelid
      join pg_namespace n on n.oid = r.relnamespace
     where n.nspname = 'public'
       and r.relname in ('productos', 'pagos', 'ventas', 'venta_items', 'cuotas')
       and c.conname like 'f15_%'
       and c.contype = 'c'
       and c.convalidated = false;
    perform pg_temp.ok(v_c = 12, 'las 12 constraints son NOT VALID (no rompen históricos)');

    -- Constraints por tabla.
    select count(*) into v_c
      from pg_constraint c join pg_class r on r.oid = c.conrelid
      join pg_namespace n on n.oid = r.relnamespace
     where n.nspname = 'public' and r.relname = 'productos'
       and c.conname in ('f15_productos_precio_costo', 'f15_productos_precio_venta',
                         'f15_productos_stock_actual');
    perform pg_temp.ok(v_c = 3, 'productos: 3 checks (costos, venta y stock no negativos)');

    select count(*) into v_c
      from pg_constraint c join pg_class r on r.oid = c.conrelid
      join pg_namespace n on n.oid = r.relnamespace
     where n.nspname = 'public' and r.relname = 'venta_items'
       and c.conname in ('f15_items_cantidad', 'f15_items_precio_unitario',
                         'f15_items_subtotal');
    perform pg_temp.ok(v_c = 3, 'venta_items: 3 checks (cantidad/precio/subtotal)');

    select count(*) into v_c
      from pg_constraint c join pg_class r on r.oid = c.conrelid
      join pg_namespace n on n.oid = r.relnamespace
     where n.nspname = 'public' and r.relname = 'cuotas'
       and c.conname in ('f15_cuotas_monto', 'f15_cuotas_monto_pagado',
                         'f15_cuotas_numero');
    perform pg_temp.ok(v_c = 3, 'cuotas: 3 checks (monto/pagado/número)');

    select count(*) into v_c
      from pg_constraint c join pg_class r on r.oid = c.conrelid
      join pg_namespace n on n.oid = r.relnamespace
     where n.nspname = 'public' and r.relname = 'ventas'
       and c.conname in ('f15_ventas_total', 'f15_ventas_cantidad_cuotas');
    perform pg_temp.ok(v_c = 2, 'ventas: 2 checks (total y cantidad_cuotas)');

    select count(*) into v_c
      from pg_constraint c join pg_class r on r.oid = c.conrelid
      join pg_namespace n on n.oid = r.relnamespace
     where n.nspname = 'public' and r.relname = 'pagos'
       and c.conname = 'f15_pagos_monto';
    perform pg_temp.ok(v_c = 1, 'pagos: 1 check (monto > 0)');

    -- 5 triggers activos.
    select count(*) into v_c
      from pg_trigger t join pg_class r on r.oid = t.tgrelid
      join pg_namespace n on n.oid = r.relnamespace
     where n.nspname = 'public'
       and r.relname in ('ventas', 'venta_items', 'pagos')
       and t.tgname like 'trg_f15_%'
       and t.tgenabled = 'O';
    perform pg_temp.ok(v_c = 5, 'existen los 5 triggers de Fase 15 (activos)');

    -- 5 funciones SECURITY DEFINER con search_path fijo.
    select count(*) into v_c
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('f15_venta_items_before', 'f15_venta_items_after',
                         'f15_ventas_before', 'f15_pagos_before', 'f15_pagos_after')
       and p.prosecdef
       and array_to_string(p.proconfig, '|') like '%search_path=public, pg_temp%';
    perform pg_temp.ok(v_c = 5,
        'los 5 helpers son SECURITY DEFINER con search_path fijo');

    perform pg_temp.ok(
        not has_function_privilege('anon', 'public.f15_pagos_before()', 'execute'),
        'los helpers internos están revocados de anon');

    -- Idempotencia: los conteos no se duplican con la 2ª corrida.
    select count(*) into v_c
      from pg_trigger t join pg_class r on r.oid = t.tgrelid
      join pg_namespace n on n.oid = r.relnamespace
     where n.nspname = 'public' and t.tgname like 'trg_f15_%';
    perform pg_temp.ok(v_c = 5, 'la 2ª corrida no duplicó triggers');
end;
$t$;

-- ============================================================================
-- 2. FIXTURES BASE + CONSTRAINTS QUE BLOQUEAN NEGATIVOS
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_paula      uuid := '11111111-1111-1111-1111-111111111111';
    v_cliente    uuid;
    v_err        text;
    v_total      numeric(12,2);
    v_venta_a    uuid := 'fa150000-0000-4000-8000-000000000001';
    v_venta_b    uuid := 'fa150000-0000-4000-8000-000000000002';
    v_cuota1     uuid := 'ca150000-0000-4000-8000-000000000001';
    v_cuota2     uuid := 'ca150000-0000-4000-8000-000000000002';
    v_cuota3     uuid := 'ca150000-0000-4000-8000-000000000003';
begin
    raise notice '--- 2. Constraints: negativos bloqueados ---';

    select id into v_nego_paula from public.negocios
     where slug = 'paula-m-control' order by creado_en limit 1;
    select id into v_cliente from public.clientes
     where negocio_id = v_nego_paula order by created_at, id limit 1;

    -- 2.1 productos: 3 negativos → 23514.
    v_err := null;
    begin
        insert into public.productos
            (id, user_id, negocio_id, nombre, precio_costo, precio_venta, stock_actual)
        values ('e1500000-0000-4000-8000-000000000001', v_paula, v_nego_paula,
                'Precio costo negativo', -1, 10, 1);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'producto con precio_costo < 0 → 23514');

    v_err := null;
    begin
        insert into public.productos
            (id, user_id, negocio_id, nombre, precio_costo, precio_venta, stock_actual)
        values ('e1500000-0000-4000-8000-000000000002', v_paula, v_nego_paula,
                'Precio venta negativo', 1, -1, 1);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'producto con precio_venta < 0 → 23514');

    v_err := null;
    begin
        insert into public.productos
            (id, user_id, negocio_id, nombre, precio_costo, precio_venta, stock_actual)
        values ('e1500000-0000-4000-8000-000000000003', v_paula, v_nego_paula,
                'Stock negativo', 1, 1, -1);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'producto con stock_actual < 0 → 23514');

    -- 2.2 Venta A (total del cliente 9999: el trigger lo ignora → 0).
    insert into public.ventas
        (id, user_id, negocio_id, cliente_id, total, tipo_pago, cantidad_cuotas)
    values (v_venta_a, v_paula, v_nego_paula, v_cliente, 9999,
            'credito', 2);

    select total into v_total from public.ventas where id = v_venta_a;
    perform pg_temp.ok(v_total = 0, 'ventas.total del cliente se ignora en INSERT → 0');

    -- Venta B para probar mismatch y mover ítems.
    insert into public.ventas
        (id, user_id, negocio_id, cliente_id, total, tipo_pago, cantidad_cuotas)
    values (v_venta_b, v_paula, v_nego_paula, v_cliente, 500,
            'contado', 1);

    -- 2.3 ventas: cantidad_cuotas 0 → 23514.
    v_err := null;
    begin
        insert into public.ventas
            (id, user_id, negocio_id, cliente_id, total, tipo_pago, cantidad_cuotas)
        values ('fa150000-0000-4000-8000-000000000003', v_paula, v_nego_paula,
                v_cliente, 100, 'credito', 0);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'venta con cantidad_cuotas = 0 → 23514');

    -- ventas.total negativo: con el trigger BEFORE desactivado para que el
    -- CHECK pueda verse (el trigger normalmente lo pisa con 0).
    alter table public.ventas disable trigger trg_f15_ventas_before;
    v_err := null;
    begin
        insert into public.ventas
            (id, user_id, negocio_id, cliente_id, total, tipo_pago, cantidad_cuotas)
        values ('fa150000-0000-4000-8000-000000000004', v_paula, v_nego_paula,
                v_cliente, -1, 'contado', 1);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    alter table public.ventas enable trigger trg_f15_ventas_before;
    perform pg_temp.ok(v_err = '23514', 'venta con total < 0 → 23514 (CHECK)');

    -- 2.4 venta_items: cantidad 0 y precio negativo → 23514.
    v_err := null;
    begin
        insert into public.venta_items
            (id, user_id, negocio_id, venta_id, nombre_producto,
             cantidad, precio_unitario)
        values ('ea150000-0000-4000-8000-000000000001', v_paula, v_nego_paula,
                v_venta_a, 'Item cantidad 0', 0, 10);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'ítem con cantidad = 0 → 23514');

    v_err := null;
    begin
        insert into public.venta_items
            (id, user_id, negocio_id, venta_id, nombre_producto,
             cantidad, precio_unitario)
        values ('ea150000-0000-4000-8000-000000000002', v_paula, v_nego_paula,
                v_venta_a, 'Item precio negativo', 1, -5);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'ítem con precio_unitario < 0 → 23514');

    -- 2.5 cuotas: monto 0, monto_pagado negativo, número 0 → 23514.
    v_err := null;
    begin
        insert into public.cuotas
            (id, user_id, negocio_id, venta_id, numero_cuota, monto,
             fecha_vencimiento)
        values ('ca150000-0000-4000-8000-000000000010', v_paula, v_nego_paula,
                v_venta_a, 1, 0, current_date + 30);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'cuota con monto = 0 → 23514');

    v_err := null;
    begin
        insert into public.cuotas
            (id, user_id, negocio_id, venta_id, numero_cuota, monto,
             monto_pagado, fecha_vencimiento)
        values ('ca150000-0000-4000-8000-000000000011', v_paula, v_nego_paula,
                v_venta_a, 1, 100, -1, current_date + 30);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'cuota con monto_pagado < 0 → 23514');

    v_err := null;
    begin
        insert into public.cuotas
            (id, user_id, negocio_id, venta_id, numero_cuota, monto,
             fecha_vencimiento)
        values ('ca150000-0000-4000-8000-000000000012', v_paula, v_nego_paula,
                v_venta_a, 0, 100, current_date + 30);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'cuota con numero_cuota = 0 → 23514');

    -- 2.6 Cuotas válidas para el resto del test.
    insert into public.cuotas
        (id, user_id, negocio_id, venta_id, numero_cuota, monto, fecha_vencimiento)
    values
        (v_cuota1, v_paula, v_nego_paula, v_venta_a, 1, 100, current_date + 30),
        (v_cuota2, v_paula, v_nego_paula, v_venta_a, 2, 50, current_date + 60),
        (v_cuota3, v_paula, v_nego_paula, v_venta_b, 1, 10, current_date + 30);

    -- 2.7 pagos: monto negativo → 23514.
    v_err := null;
    begin
        insert into public.pagos
            (id, user_id, negocio_id, cuota_id, venta_id, monto)
        values ('ab150000-0000-4000-8000-000000000099', v_paula, v_nego_paula,
                v_cuota1, v_venta_a, -5);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'pago con monto < 0 → 23514');
end;
$t$;

-- ============================================================================
-- 3. VENTAS.TOTAL = SUM(ITEMS): SUBTOTAL, INSERT, UPDATE, DELETE, MOVE
-- ============================================================================
do $t$
declare
    v_venta_a  uuid := 'fa150000-0000-4000-8000-000000000001';
    v_venta_b  uuid := 'fa150000-0000-4000-8000-000000000002';
    v_item1    uuid := 'ea150000-0000-4000-8000-000000000011';
    v_item2    uuid := 'ea150000-0000-4000-8000-000000000012';
    v_total    numeric(12,2);
    v_subtotal numeric(12,2);
begin
    raise notice '--- 3. Recalculo de subtotales y total de venta ---';

    -- 3.1 Ítem 2 x 10.50 → subtotal 21.00 y total 21.00.
    insert into public.venta_items
        (id, user_id, negocio_id, venta_id, nombre_producto,
         cantidad, precio_unitario, subtotal)
    values (v_item1, '11111111-1111-1111-1111-111111111111',
            (select id from public.negocios where slug = 'paula-m-control' limit 1),
            v_venta_a, 'Item uno', 2, 10.50, 999);

    select subtotal into v_subtotal from public.venta_items where id = v_item1;
    select total into v_total from public.ventas where id = v_venta_a;
    perform pg_temp.ok(v_subtotal = 21.00, 'subtotal del ítem = round(2 * 10.50, 2)');
    perform pg_temp.ok(v_total = 21.00, 'ventas.total se recalcula al insertar el ítem');

    -- 3.2 Segundo ítem 1 x 5.25 → total 26.25.
    insert into public.venta_items
        (id, user_id, negocio_id, venta_id, nombre_producto,
         cantidad, precio_unitario)
    values (v_item2, '11111111-1111-1111-1111-111111111111',
            (select id from public.negocios where slug = 'paula-m-control' limit 1),
            v_venta_a, 'Item dos', 1, 5.25);

    select total into v_total from public.ventas where id = v_venta_a;
    perform pg_temp.ok(v_total = 26.25, 'ventas.total suma el segundo ítem');

    -- 3.3 Update de cantidad → total recalculado.
    update public.venta_items set cantidad = 3 where id = v_item1;
    select subtotal into v_subtotal from public.venta_items where id = v_item1;
    select total into v_total from public.ventas where id = v_venta_a;
    perform pg_temp.ok(v_subtotal = 31.50, 'update de cantidad recalcula subtotal');
    perform pg_temp.ok(v_total = 36.75, 'update de ítem recalcula ventas.total');

    -- 3.4 Update de precio → total recalculado.
    update public.venta_items set precio_unitario = 10.00 where id = v_item1;
    select total into v_total from public.ventas where id = v_venta_a;
    perform pg_temp.ok(v_total = 35.25, 'update de precio recalcula ventas.total');

    -- 3.5 DELETE de ítem → total recalculado.
    delete from public.venta_items where id = v_item2;
    select total into v_total from public.ventas where id = v_venta_a;
    perform pg_temp.ok(v_total = 30.00, 'delete de ítem recalcula ventas.total');

    -- 3.6 Mover el ítem a otra venta recalcula AMBAS ventas.
    insert into public.venta_items
        (id, user_id, negocio_id, venta_id, nombre_producto,
         cantidad, precio_unitario)
    values ('ea150000-0000-4000-8000-000000000013',
            '11111111-1111-1111-1111-111111111111',
            (select id from public.negocios where slug = 'paula-m-control' limit 1),
            v_venta_b, 'Item de B', 1, 1.00);

    update public.venta_items set venta_id = v_venta_b where id = v_item1;

    select total into v_total from public.ventas where id = v_venta_a;
    perform pg_temp.ok(v_total = 0, 'mover el ítem deja la venta vieja en 0');
    select total into v_total from public.ventas where id = v_venta_b;
    perform pg_temp.ok(v_total = 31.00, 'mover el ítem suma en la venta nueva');

    -- Volver el ítem a A para el resto de las pruebas.
    update public.venta_items set venta_id = v_venta_a where id = v_item1;
    select total into v_total from public.ventas where id = v_venta_a;
    perform pg_temp.ok(v_total = 30.00, 'al volver el ítem, la venta A recupera su total');

    -- 3.7 Un UPDATE de la venta no confía en un total manual.
    update public.ventas set total = 777 where id = v_venta_a;
    select total into v_total from public.ventas where id = v_venta_a;
    perform pg_temp.ok(v_total = 30.00, 'UPDATE de ventas.total se pisa con la suma de ítems');
end;
$t$;

-- ============================================================================
-- 4. PAGOS: VALIDACIONES, SOBREPAGO Y RECALCULO DE LA CUOTA
-- ============================================================================
do $t$
declare
    v_paula   uuid := '11111111-1111-1111-1111-111111111111';
    v_negocio uuid;
    v_venta_a uuid := 'fa150000-0000-4000-8000-000000000001';
    v_venta_b uuid := 'fa150000-0000-4000-8000-000000000002';
    v_cuota1  uuid := 'ca150000-0000-4000-8000-000000000001';
    v_cuota2  uuid := 'ca150000-0000-4000-8000-000000000002';
    v_cuota3  uuid := 'ca150000-0000-4000-8000-000000000003';
    v_pago1   uuid := 'ab150000-0000-4000-8000-000000000001';
    v_pago2   uuid := 'ab150000-0000-4000-8000-000000000002';
    v_pago3   uuid := 'ab150000-0000-4000-8000-000000000003';
    v_err     text;
    v_pagado  numeric(12,2);
    v_estado  text;
    v_fecha   timestamptz;
begin
    raise notice '--- 4. Pagos y recálculo de cuotas ---';

    select id into v_negocio from public.negocios
     where slug = 'paula-m-control' order by creado_en limit 1;

    -- 4.1 Pago parcial de 60 sobre cuota de 100.
    insert into public.pagos
        (id, user_id, negocio_id, cuota_id, venta_id, monto, fecha_pago)
    values (v_pago1, v_paula, v_negocio, v_cuota1, v_venta_a, 60,
            '2026-12-01 10:00:00+00');

    select monto_pagado, estado, fecha_pago
      into v_pagado, v_estado, v_fecha
      from public.cuotas where id = v_cuota1;
    perform pg_temp.ok(v_pagado = 60 and v_estado = 'pendiente',
        'pago parcial: monto_pagado 60 y estado pendiente');
    perform pg_temp.ok(v_fecha = '2026-12-01 10:00:00+00'::timestamptz,
        'pago parcial: fecha_pago = fecha del pago');

    select monto_pagado into v_pagado from public.cuotas where id = v_cuota2;
    perform pg_temp.ok(v_pagado = 0, 'el pago no toca otras cuotas');

    -- 4.2 Tolerancia 0.01: 60 + 40.01 = 100.01 se permite.
    insert into public.pagos
        (id, user_id, negocio_id, cuota_id, venta_id, monto, fecha_pago)
    values (v_pago2, v_paula, v_negocio, v_cuota1, v_venta_a, 40.01,
            '2026-12-02 10:00:00+00');

    select monto_pagado, estado into v_pagado, v_estado
      from public.cuotas where id = v_cuota1;
    perform pg_temp.ok(v_pagado = 100.01 and v_estado = 'pagada',
        'tolerancia 0.01: 100.01 sobre 100 deja la cuota pagada');

    -- 4.3 Borrar ese pago recalcula la cuota.
    delete from public.pagos where id = v_pago2;
    select monto_pagado, estado, fecha_pago
      into v_pagado, v_estado, v_fecha
      from public.cuotas where id = v_cuota1;
    perform pg_temp.ok(v_pagado = 60 and v_estado = 'pendiente',
        'borrar pago: monto_pagado vuelve a 60 y pendiente');
    perform pg_temp.ok(v_fecha = '2026-12-01 10:00:00+00'::timestamptz,
        'borrar pago: fecha_pago vuelve a la del pago restante');

    -- 4.4 Pago que completa la cuota.
    insert into public.pagos
        (id, user_id, negocio_id, cuota_id, venta_id, monto, fecha_pago)
    values (v_pago3, v_paula, v_negocio, v_cuota1, v_venta_a, 40,
            '2026-12-03 10:00:00+00');

    select monto_pagado, estado, fecha_pago
      into v_pagado, v_estado, v_fecha
      from public.cuotas where id = v_cuota1;
    perform pg_temp.ok(v_pagado = 100 and v_estado = 'pagada',
        'pago completo: cuota pagada con 100');
    perform pg_temp.ok(v_fecha = '2026-12-03 10:00:00+00'::timestamptz,
        'fecha_pago = MAX(fecha_pago) de los pagos');

    -- 4.5 Sobrepago → 23514.
    v_err := null;
    begin
        insert into public.pagos
            (id, user_id, negocio_id, cuota_id, venta_id, monto)
        values ('ab150000-0000-4000-8000-000000000004', v_paula, v_negocio,
                v_cuota1, v_venta_a, 1);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'sobrepago de cuota ya pagada → 23514');

    -- 4.6 Cuota/venta inexistentes o incoherentes → 23514.
    v_err := null;
    begin
        insert into public.pagos
            (id, user_id, negocio_id, cuota_id, venta_id, monto)
        values ('ab150000-0000-4000-8000-000000000005', v_paula, v_negocio,
                'ca150000-0000-4000-8000-000000000099', v_venta_a, 10);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'pago con cuota inexistente → 23514');

    v_err := null;
    begin
        insert into public.pagos
            (id, user_id, negocio_id, cuota_id, venta_id, monto)
        values ('ab150000-0000-4000-8000-000000000006', v_paula, v_negocio,
                v_cuota1, 'fa150000-0000-4000-8000-000000000099', 10);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'pago con venta inexistente → 23514');

    v_err := null;
    begin
        insert into public.pagos
            (id, user_id, negocio_id, cuota_id, venta_id, monto)
        values ('ab150000-0000-4000-8000-000000000007', v_paula, v_negocio,
                v_cuota3, v_venta_a, 5);
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514',
        'pago con cuota de otra venta → 23514 (mismatch cuota-venta)');

    -- 4.7 UPDATE de pago: reduce y recalcula.
    update public.pagos set monto = 50 where id = v_pago1;
    select monto_pagado, estado into v_pagado, v_estado
      from public.cuotas where id = v_cuota1;
    perform pg_temp.ok(v_pagado = 90 and v_estado = 'pendiente',
        'update de pago 60→50: cuota recalculada a 90 y pendiente');

    -- 4.8 UPDATE de pago con sobrepago → 23514.
    v_err := null;
    begin
        update public.pagos set monto = 120 where id = v_pago1;
    exception when check_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'update de pago con sobrepago → 23514');

    -- 4.9 DELETE de pago: recalcula la cuota.
    delete from public.pagos where id = v_pago3;
    select monto_pagado, estado into v_pagado, v_estado
      from public.cuotas where id = v_cuota1;
    perform pg_temp.ok(v_pagado = 50 and v_estado = 'pendiente',
        'delete de pago: cuota recalculada a 50 y pendiente');

    -- 4.10 Legacy monto_pagado inconsistente se corrige con el próximo pago.
    update public.cuotas set monto_pagado = 999 where id = v_cuota2;

    insert into public.pagos
        (id, user_id, negocio_id, cuota_id, venta_id, monto, fecha_pago)
    values ('ab150000-0000-4000-8000-000000000008', v_paula, v_negocio,
            v_cuota2, v_venta_a, 25, '2026-12-04 10:00:00+00');

    select monto_pagado, estado into v_pagado, v_estado
      from public.cuotas where id = v_cuota2;
    perform pg_temp.ok(v_pagado = 25 and v_estado = 'pendiente',
        'legacy monto_pagado=999 se recalcula con los pagos reales (25)');

    select monto_pagado into v_pagado from public.cuotas where id = v_cuota1;
    perform pg_temp.ok(v_pagado = 50, 'recalcular una cuota no toca la otra');

    select monto_pagado into v_pagado from public.cuotas where id = v_cuota3;
    perform pg_temp.ok(v_pagado = 0, 'la cuota de la venta B sigue intacta');

    -- 4.11 Borrar el pago final deja la cuota en 0/pendiente/sin fecha.
    delete from public.pagos where id = v_pago1;
    select monto_pagado, estado, fecha_pago
      into v_pagado, v_estado, v_fecha
      from public.cuotas where id = v_cuota1;
    perform pg_temp.ok(v_pagado = 0 and v_estado = 'pendiente' and v_fecha is null,
        'sin pagos: monto_pagado 0, pendiente y fecha_pago NULL');
end;
$t$;

-- ============================================================================
-- 5. RESUMEN Y ROLLBACK (no deja fixtures)
-- ============================================================================
do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.mt_checks;
    if v_total < 25 then
        raise exception 'Se ejecutaron solo % verificaciones; se esperaban al menos 25', v_total;
    end if;
    raise notice '============================================================';
    raise notice 'INTEGRIDAD FINANCIERA (Fase 15): % verificaciones aprobadas', v_total;
    raise notice 'TODO OK';
    raise notice '============================================================';
end;
$t$;

select 'TODO OK — integridad financiera verificada (' ||
       (select count(*) from pg_temp.mt_checks) || ' aserciones)' as resultado;

rollback;
