-- ============================================================================
-- QA E2E FASE 90 + 92 — VERIFICACIÓN (SOLO .pgtest LOCAL)
-- ============================================================================
-- Requiere 430_qa_fase90_92_seed.sql.
-- Todo corre dentro de una transacción y termina en ROLLBACK: no deja cambios
-- de las devoluciones/tenencias de prueba. La limpieza del seed es 432.
--
-- Cubre:
--   * devolución parcial y total, stock, totales, historial intacto;
--   * flags oculto/activo intactos;
--   * permisos dueña/empleada/revendedora/otra revendedora;
--   * idempotencia y validaciones;
--   * trigger de tenencia (descuenta tenencia, no stock total);
--   * RLS cerrado y RPC de informe de una sola lectura.
-- ============================================================================

begin;
set client_min_messages = notice;

create table if not exists pg_temp.qa_checks (
    orden serial primary key,
    mensaje text not null
);

create or replace function pg_temp.ok(p_ok boolean, p_mensaje text)
returns void
language plpgsql
as $fn$
begin
    if p_ok is not true then
        raise exception 'FALLÓ: %', p_mensaje;
    end if;
    insert into pg_temp.qa_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- IDs fijos del seed
-- dueña  = a...0001
-- empleada = a...0002
-- rev A = a...0003
-- rev B = a...0004
-- tenant = b...00e2
-- P1/P2/P3/P4 = d...0001..0004
-- S1..S6 = e...0001..0006
-- items  = f...0001..0007

-- ----------------------------------------------------------------------------
-- 1. Estructura y seed
-- ----------------------------------------------------------------------------
select pg_temp.ok(to_regclass('public.tenencia_movimientos') is not null,
    'existe tenencia_movimientos');
select pg_temp.ok(to_regclass('public.tenencia_saldos') is not null,
    'existe tenencia_saldos');
select pg_temp.ok(to_regclass('public.devoluciones') is null,
    'las devoluciones viven en ventas.devolucion_items (sin tabla nueva)');

do $t$
declare
    v_tenant uuid := 'b0000000-0000-4000-8000-0000000000e2';
    v_count bigint;
begin
    select count(*) into v_count from public.negocios where id = v_tenant;
    perform pg_temp.ok(v_count = 1, 'tenant QA aislado presente');

    select count(*) into v_count from public.miembros_negocio where negocio_id = v_tenant;
    perform pg_temp.ok(v_count = 4, 'equipo QA con 4 membersías');

    select count(*) into v_count from public.productos where negocio_id = v_tenant;
    perform pg_temp.ok(v_count = 4, '4 productos QA');

    select count(*) into v_count from public.ventas where negocio_id = v_tenant;
    perform pg_temp.ok(v_count = 6, '6 ventas QA');

    select count(*) into v_count from public.pagos where negocio_id = v_tenant;
    perform pg_temp.ok(v_count = 2, '2 pagos QA');
end;
$t$;

-- ----------------------------------------------------------------------------
-- 2. Tenencia inicial
-- ----------------------------------------------------------------------------
do $t$
declare
    v_tenant uuid := 'b0000000-0000-4000-8000-0000000000e2';
    v_producto uuid := 'd0000000-0000-4000-8000-000000000001';
    v_json jsonb;
    v_prod jsonb;
    v_saldo integer;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

    v_json := public.admin_tenencias(v_tenant);
    perform pg_temp.ok((v_json->>'ok')::boolean, 'admin_tenencias responde ok');

    select p into v_prod
      from jsonb_array_elements(v_json->'productos') p
     where p->>'id' = v_producto::text
     limit 1;
    perform pg_temp.ok(v_prod is not null, 'el informe incluye P1');
    perform pg_temp.ok((v_prod->>'stock_total')::int = 5, 'P1 stock total 5');
    perform pg_temp.ok((v_prod->>'en_mano')::int = 3, 'P1 en mano 3 (A1 + B2)');
    perform pg_temp.ok((v_prod->>'disponible')::int = 2, 'P1 disponible 2');
    perform pg_temp.ok(jsonb_array_length(v_prod->'revendedoras') = 2,
        'P1 muestra dos revendedoras');
    perform pg_temp.ok(jsonb_array_length(v_json->'revendedoras') = 2,
        'el informe trae las dos revendedoras activas');

    select s.cantidad into v_saldo
      from public.tenencia_saldos s
     where s.negocio_id = v_tenant
       and s.producto_id = v_producto
       and s.revendedor_id = 'a0000000-0000-4000-8000-000000000003';
    perform pg_temp.ok(v_saldo = 1, 'trigger descontó S1 de la tenencia de A');
end;
$t$;

-- ----------------------------------------------------------------------------
-- 3. Devolución parcial/total de S3 y validaciones
-- ----------------------------------------------------------------------------
do $t$
declare
    v_tenant uuid := 'b0000000-0000-4000-8000-0000000000e2';
    v_venta uuid := 'e0000000-0000-4000-8000-000000000003';
    v_item_p1 uuid := 'f0000000-0000-4000-8000-000000000003';
    v_item_p2 uuid := 'f0000000-0000-4000-8000-000000000004';
    v_json jsonb;
    v_stock integer;
    v_count bigint;
    v_before bigint;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

    -- Duplicado: no debe tocar stock.
    v_json := public.registrar_devolucion(
        v_venta,
        jsonb_build_array(
            jsonb_build_object('venta_item_id', v_item_p1, 'cantidad', 1),
            jsonb_build_object('venta_item_id', v_item_p1, 'cantidad', 1)
        ),
        'Cliente devolvió', 'qa-s3-dup');
    perform pg_temp.ok((v_json->>'ok')::boolean is false
        and v_json->>'motivo' = 'item_duplicado', 'rechaza items duplicados');

    -- Motivo corto.
    v_json := public.registrar_devolucion(
        v_venta,
        jsonb_build_array(jsonb_build_object('venta_item_id', v_item_p1, 'cantidad', 1)),
        'x', 'qa-s3-motivo');
    perform pg_temp.ok((v_json->>'ok')::boolean is false
        and v_json->>'motivo' = 'motivo', 'rechaza motivo demasiado corto');

    -- Devolución parcial de 1 P1.
    v_json := public.registrar_devolucion(
        v_venta,
        jsonb_build_array(jsonb_build_object('venta_item_id', v_item_p1, 'cantidad', 1)),
        'La clienta devolvió un perfume', 'qa-s3-1');
    perform pg_temp.ok((v_json->>'ok')::boolean = true, 'acepta devolución parcial');
    perform pg_temp.ok((v_json->>'estado') = 'activa', 'la venta sigue activa tras parcial');
    perform pg_temp.ok((v_json->>'devuelto_total')::numeric = 10000,
        'devuelto_total parcial = 10000');

    select stock_actual into v_stock from public.productos
     where id = 'd0000000-0000-4000-8000-000000000001';
    perform pg_temp.ok(v_stock = 6, 'stock P1 sube de 5 a 6');

    -- Exceso: queda 1 P1 y se piden 2.
    v_json := public.registrar_devolucion(
        v_venta,
        jsonb_build_array(jsonb_build_object('venta_item_id', v_item_p1, 'cantidad', 2)),
        'La clienta devolvió un perfume', 'qa-s3-exceso');
    perform pg_temp.ok((v_json->>'ok')::boolean is false
        and v_json->>'motivo' = 'cantidad_excedida', 'rechaza devolver más de lo vendido');

    -- Completar S3: 1 P1 + 1 P2.
    v_json := public.registrar_devolucion(
        v_venta,
        jsonb_build_array(
            jsonb_build_object('venta_item_id', v_item_p1, 'cantidad', 1),
            jsonb_build_object('venta_item_id', v_item_p2, 'cantidad', 1)
        ),
        'Devolución total del resto', 'qa-s3-2');
    perform pg_temp.ok((v_json->>'ok')::boolean = true, 'acepta el resto de S3');
    perform pg_temp.ok((v_json->>'estado') = 'devuelta', 'S3 queda devuelta');
    perform pg_temp.ok((v_json->>'devolucion_total')::boolean = true,
        'marca devolucion_total');
    perform pg_temp.ok((v_json->>'devuelto_total')::numeric = 25000,
        'devuelto_total total = 25000');

    select stock_actual into v_stock from public.productos
     where id = 'd0000000-0000-4000-8000-000000000001';
    perform pg_temp.ok(v_stock = 7, 'stock P1 termina en 7');
    select stock_actual into v_stock from public.productos
     where id = 'd0000000-0000-4000-8000-000000000002';
    perform pg_temp.ok(v_stock = 2, 'stock P2 termina en 2');

    -- Historial intacto.
    select count(*) into v_count from public.cuotas where venta_id = v_venta;
    perform pg_temp.ok(v_count = 3, 'S3 conserva sus 3 cuotas');
    select count(*) into v_count from public.pagos where venta_id = v_venta;
    perform pg_temp.ok(v_count = 1, 'S3 conserva su pago');
    select count(*) into v_count from public.venta_items where venta_id = v_venta;
    perform pg_temp.ok(v_count = 2, 'S3 conserva sus 2 items');

    -- Una tercera devolución ya no procede.
    v_json := public.registrar_devolucion(
        v_venta,
        jsonb_build_array(jsonb_build_object('venta_item_id', v_item_p1, 'cantidad', 1)),
        'Otra devolución', 'qa-s3-3');
    perform pg_temp.ok((v_json->>'ok')::boolean is false
        and v_json->>'motivo' = 'estado', 'rechaza devolver una venta ya devuelta');

    select count(*) into v_before from public.audit_log
     where accion in ('venta_devuelta', 'venta_devuelta_parcial');
    perform pg_temp.ok(v_before >= 2, 'deja auditoría de devoluciones');
end;
$t$;

-- ----------------------------------------------------------------------------
-- 4. Devolución de venta de revendedora: stock sí, tenencia NO
-- ----------------------------------------------------------------------------
do $t$
declare
    v_json jsonb;
    v_stock integer;
    v_saldo integer;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

    v_json := public.registrar_devolucion(
        'e0000000-0000-4000-8000-000000000001',
        jsonb_build_array(jsonb_build_object(
            'venta_item_id', 'f0000000-0000-4000-8000-000000000001',
            'cantidad', 1)),
        'Devolución de venta de Ana', 'qa-s1');
    perform pg_temp.ok((v_json->>'ok')::boolean = true, 'devuelve S1 (venta de A)');

    select stock_actual into v_stock from public.productos
     where id = 'd0000000-0000-4000-8000-000000000001';
    perform pg_temp.ok(v_stock = 8, 'S1 repone stock P1 (8)');

    select cantidad into v_saldo from public.tenencia_saldos
     where negocio_id = 'b0000000-0000-4000-8000-0000000000e2'
       and producto_id = 'd0000000-0000-4000-8000-000000000001'
       and revendedor_id = 'a0000000-0000-4000-8000-000000000003';
    perform pg_temp.ok(v_saldo = 1,
        'devolver una venta NO restaura la tenencia de A (sigue 1)');
end;
$t$;

-- ----------------------------------------------------------------------------
-- 5. Productos oculto/inactivo: stock sí, flags intactos
-- ----------------------------------------------------------------------------
do $t$
declare
    v_json jsonb;
    v_stock integer;
    v_oculto boolean;
    v_activo boolean;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

    v_json := public.registrar_devolucion(
        'e0000000-0000-4000-8000-000000000004',
        jsonb_build_array(jsonb_build_object(
            'venta_item_id', 'f0000000-0000-4000-8000-000000000005',
            'cantidad', 1)),
        'Devolución de producto oculto', 'qa-s4');
    perform pg_temp.ok((v_json->>'ok')::boolean = true, 'devuelve S4 (oculto)');
    select stock_actual, oculto into v_stock, v_oculto
      from public.productos where id = 'd0000000-0000-4000-8000-000000000003';
    perform pg_temp.ok(v_stock = 5, 'stock del producto oculto sube a 5');
    perform pg_temp.ok(v_oculto = true, 'oculto sigue en true');

    v_json := public.registrar_devolucion(
        'e0000000-0000-4000-8000-000000000005',
        jsonb_build_array(jsonb_build_object(
            'venta_item_id', 'f0000000-0000-4000-8000-000000000006',
            'cantidad', 1)),
        'Devolución de producto inactivo', 'qa-s5');
    perform pg_temp.ok((v_json->>'ok')::boolean = true, 'devuelve S5 (inactivo)');
    select stock_actual, activo into v_stock, v_activo
      from public.productos where id = 'd0000000-0000-4000-8000-000000000004';
    perform pg_temp.ok(v_stock = 1, 'stock del producto inactivo sube a 1');
    perform pg_temp.ok(v_activo = false, 'activo sigue en false');
end;
$t$;

-- ----------------------------------------------------------------------------
-- 6. Empleada puede devolver; idempotencia
-- ----------------------------------------------------------------------------
do $t$
declare
    v_json jsonb;
    v_stock integer;
    v_por uuid;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

    v_json := public.registrar_devolucion(
        'e0000000-0000-4000-8000-000000000006',
        jsonb_build_array(jsonb_build_object(
            'venta_item_id', 'f0000000-0000-4000-8000-000000000007',
            'cantidad', 1)),
        'Devolución registrada por la empleada', 'qa-s6');
    perform pg_temp.ok((v_json->>'ok')::boolean = true, 'la empleada puede devolver');
    perform pg_temp.ok((v_json->>'estado') = 'devuelta', 'S6 queda devuelta');

    select devuelta_por into v_por from public.ventas
     where id = 'e0000000-0000-4000-8000-000000000006';
    perform pg_temp.ok(v_por = 'a0000000-0000-4000-8000-000000000002',
        'autor de la devolución = empleada');

    select stock_actual into v_stock from public.productos
     where id = 'd0000000-0000-4000-8000-000000000001';
    perform pg_temp.ok(v_stock = 9, 'S6 repone stock P1 (9)');

    -- Mismo p_clave: idempotente, sin doble stock.
    v_json := public.registrar_devolucion(
        'e0000000-0000-4000-8000-000000000006',
        jsonb_build_array(jsonb_build_object(
            'venta_item_id', 'f0000000-0000-4000-8000-000000000007',
            'cantidad', 1)),
        'Devolución registrada por la empleada', 'qa-s6');
    perform pg_temp.ok((v_json->>'ok')::boolean = true
        and (v_json->>'idempotente')::boolean = true,
        'reintento con la misma clave es idempotente');
    select stock_actual into v_stock from public.productos
     where id = 'd0000000-0000-4000-8000-000000000001';
    perform pg_temp.ok(v_stock = 9, 'el reintento no duplica stock');
end;
$t$;

-- ----------------------------------------------------------------------------
-- 7. Permisos: A no puede devolver la venta de B; B sí la suya
-- ----------------------------------------------------------------------------
do $t$
declare
    v_json jsonb;
    v_stock integer;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
    v_json := public.registrar_devolucion(
        'e0000000-0000-4000-8000-000000000002',
        jsonb_build_array(jsonb_build_object(
            'venta_item_id', 'f0000000-0000-4000-8000-000000000002',
            'cantidad', 1)),
        'Intento de Ana sobre venta de Bea', 'qa-s2-a');
    perform pg_temp.ok((v_json->>'ok')::boolean is false
        and v_json->>'motivo' = 'no_autorizado',
        'A no puede devolver la venta de B');

    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
    v_json := public.registrar_devolucion(
        'e0000000-0000-4000-8000-000000000002',
        jsonb_build_array(jsonb_build_object(
            'venta_item_id', 'f0000000-0000-4000-8000-000000000002',
            'cantidad', 1)),
        'Devolución de Bea', 'qa-s2-b');
    perform pg_temp.ok((v_json->>'ok')::boolean = true, 'B puede devolver su propia venta');

    select stock_actual into v_stock from public.productos
     where id = 'd0000000-0000-4000-8000-000000000001';
    perform pg_temp.ok(v_stock = 10, 'S2 repone stock P1 (10)');

    select cantidad into v_stock from public.tenencia_saldos
     where negocio_id = 'b0000000-0000-4000-8000-0000000000e2'
       and producto_id = 'd0000000-0000-4000-8000-000000000001'
       and revendedor_id = 'a0000000-0000-4000-8000-000000000004';
    perform pg_temp.ok(v_stock = 2, 'la tenencia de B sigue en 2 tras devolver su venta');
end;
$t$;

-- ----------------------------------------------------------------------------
-- 8. No se borró nada del historial
-- ----------------------------------------------------------------------------
do $t$
declare
    v_negocio uuid := 'b0000000-0000-4000-8000-0000000000e2';
    v_count bigint;
begin
    select count(*) into v_count from public.ventas where negocio_id = v_negocio;
    perform pg_temp.ok(v_count = 6, 'siguen existiendo las 6 ventas');
    select count(*) into v_count from public.venta_items where negocio_id = v_negocio;
    perform pg_temp.ok(v_count = 7, 'siguen existiendo los 7 items');
    select count(*) into v_count from public.cuotas where negocio_id = v_negocio;
    perform pg_temp.ok(v_count = 4, 'siguen existiendo las 4 cuotas');
    select count(*) into v_count from public.pagos where negocio_id = v_negocio;
    perform pg_temp.ok(v_count = 2, 'siguen existiendo los 2 pagos');
end;
$t$;

-- ----------------------------------------------------------------------------
-- 9. Tenencia: devolución al depósito, disponible, permisos y RLS
-- ----------------------------------------------------------------------------
do $t$
declare
    v_json jsonb;
    v_stock integer;
    v_saldo integer;
    v_prod jsonb;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

    -- A devuelve 1 al depósito (no cambia el stock total).
    v_json := public.devolver_tenencia(
        'a0000000-0000-4000-8000-000000000003',
        'd0000000-0000-4000-8000-000000000001',
        1,
        'QA-E2E-92 vuelve al depósito');
    perform pg_temp.ok((v_json->>'ok')::boolean = true, 'A devuelve 1 al depósito');
    perform pg_temp.ok((v_json->>'saldo')::int = 0, 'saldo de A queda en 0');

    select stock_actual into v_stock from public.productos
     where id = 'd0000000-0000-4000-8000-000000000001';
    perform pg_temp.ok(v_stock = 10, 'devolver tenencia no cambia el stock total');

    -- No se puede entregar más que el disponible.
    v_json := public.asignar_tenencia(
        'a0000000-0000-4000-8000-000000000003',
        'd0000000-0000-4000-8000-000000000001',
        9,
        'QA-E2E-92 exceso');
    perform pg_temp.ok((v_json->>'ok')::boolean is false
        and v_json->>'motivo' = 'sin_disponible',
        'bloquea entrega mayor al disponible');

    -- Entregar 3 y devolver 3.
    v_json := public.asignar_tenencia(
        'a0000000-0000-4000-8000-000000000003',
        'd0000000-0000-4000-8000-000000000001',
        3,
        'QA-E2E-92 entrega 3');
    perform pg_temp.ok((v_json->>'ok')::boolean = true, 'entrega 3 a A');
    perform pg_temp.ok((v_json->>'saldo')::int = 3, 'saldo de A queda en 3');

    v_json := public.devolver_tenencia(
        'a0000000-0000-4000-8000-000000000003',
        'd0000000-0000-4000-8000-000000000001',
        3,
        'QA-E2E-92 devuelve 3');
    perform pg_temp.ok((v_json->>'ok')::boolean = true, 'A devuelve 3');

    -- El informe sigue siendo una sola RPC y ve el disponible actualizado.
    v_json := public.admin_tenencias('b0000000-0000-4000-8000-0000000000e2');
    select p into v_prod
      from jsonb_array_elements(v_json->'productos') p
     where p->>'id' = 'd0000000-0000-4000-8000-000000000001'
     limit 1;
    perform pg_temp.ok((v_prod->>'en_mano')::int = 2, 'informe: en mano 2');
    perform pg_temp.ok((v_prod->>'disponible')::int = 8, 'informe: disponible 8');

    -- Empleada no puede leer el informe de tenencia.
    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    v_json := public.admin_tenencias('b0000000-0000-4000-8000-0000000000e2');
    perform pg_temp.ok((v_json->>'ok')::boolean is false
        and v_json->>'motivo' = 'no_autorizado',
        'la empleada no puede leer admin_tenencias');
end;
$t$;

select pg_temp.ok(
    not has_table_privilege('authenticated', 'public.tenencia_movimientos', 'SELECT'),
    'authenticated no lee tenencia_movimientos directamente');
select pg_temp.ok(
    not has_table_privilege('authenticated', 'public.tenencia_saldos', 'SELECT'),
    'authenticated no lee tenencia_saldos directamente');

-- Superadmin: es superadmin, pero no es miembro del tenant y no debe leer su
-- informe de tenencia.
do $t$
declare
    v_json jsonb;
begin
    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
    perform pg_temp.ok(public.es_superadmin() = true, 'el superadmin QA se reconoce');
    v_json := public.admin_tenencias('b0000000-0000-4000-8000-0000000000e2');
    perform pg_temp.ok((v_json->>'ok')::boolean is false
        and v_json->>'motivo' = 'no_autorizado',
        'el superadmin sin membresía no lee tenencia del tenant');
end;
$t$;

-- ----------------------------------------------------------------------------
-- 10. Trigger de tenencia: una venta nueva no toca productos.stock_actual
-- ----------------------------------------------------------------------------
do $t$
declare
    v_stock integer;
    v_saldo integer;
    v_json jsonb;
    v_prod jsonb;
begin
    insert into public.ventas (
        id, user_id, negocio_id, creado_por, cliente_id, fecha, total,
        tipo_pago, frecuencia_cuotas, cantidad_cuotas, estado, notas
    ) values (
        'e0000000-0000-4000-8000-000000000007',
        'a0000000-0000-4000-8000-000000000004',
        'b0000000-0000-4000-8000-0000000000e2',
        'a0000000-0000-4000-8000-000000000004',
        'c0000000-0000-4000-8000-000000000002',
        now(), 10000, 'contado', 'mensual', 1, 'activa',
        'QA-E2E-92 trigger sin stock');

    insert into public.venta_items (
        id, user_id, negocio_id, venta_id, producto_id, nombre_producto,
        cantidad, precio_unitario, subtotal
    ) values (
        'f0000000-0000-4000-8000-000000000008',
        'a0000000-0000-4000-8000-000000000004',
        'b0000000-0000-4000-8000-0000000000e2',
        'e0000000-0000-4000-8000-000000000007',
        'd0000000-0000-4000-8000-000000000001',
        'QA-E2E-92 Perfume Ámbar', 1, 10000, 10000);

    select stock_actual into v_stock from public.productos
     where id = 'd0000000-0000-4000-8000-000000000001';
    perform pg_temp.ok(v_stock = 10,
        'el trigger de venta NO modificó productos.stock_actual');

    select cantidad into v_saldo from public.tenencia_saldos
     where negocio_id = 'b0000000-0000-4000-8000-0000000000e2'
       and producto_id = 'd0000000-0000-4000-8000-000000000001'
       and revendedor_id = 'a0000000-0000-4000-8000-000000000004';
    perform pg_temp.ok(v_saldo = 1, 'el trigger descontó la tenencia de B (2→1)');

    -- Venta de A sin asignación de P2: saldo negativo permitido y visible.
    insert into public.ventas (
        id, user_id, negocio_id, creado_por, cliente_id, fecha, total,
        tipo_pago, frecuencia_cuotas, cantidad_cuotas, estado, notas
    ) values (
        'e0000000-0000-4000-8000-000000000008',
        'a0000000-0000-4000-8000-000000000003',
        'b0000000-0000-4000-8000-0000000000e2',
        'a0000000-0000-4000-8000-000000000003',
        'c0000000-0000-4000-8000-000000000001',
        now(), 5000, 'contado', 'mensual', 1, 'activa',
        'QA-E2E-92 saldo negativo');

    insert into public.venta_items (
        id, user_id, negocio_id, venta_id, producto_id, nombre_producto,
        cantidad, precio_unitario, subtotal
    ) values (
        'f0000000-0000-4000-8000-000000000009',
        'a0000000-0000-4000-8000-000000000003',
        'b0000000-0000-4000-8000-0000000000e2',
        'e0000000-0000-4000-8000-000000000008',
        'd0000000-0000-4000-8000-000000000002',
        'QA-E2E-92 Crema', 1, 5000, 5000);

    select cantidad into v_saldo from public.tenencia_saldos
     where negocio_id = 'b0000000-0000-4000-8000-0000000000e2'
       and producto_id = 'd0000000-0000-4000-8000-000000000002'
       and revendedor_id = 'a0000000-0000-4000-8000-000000000003';
    perform pg_temp.ok(v_saldo = -1, 'permite saldo negativo por venta sin asignación');

    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    v_json := public.admin_tenencias('b0000000-0000-4000-8000-0000000000e2');
    select p into v_prod
      from jsonb_array_elements(v_json->'productos') p
     where p->>'id' = 'd0000000-0000-4000-8000-000000000002'
     limit 1;
    perform pg_temp.ok((v_prod->>'en_mano')::int = -1,
        'el informe muestra el saldo negativo de P2');
end;
$t$;

-- ----------------------------------------------------------------------------
-- 10.b Aislamiento C1: producto de otro negocio
-- ----------------------------------------------------------------------------
do $t$
declare
    v_venta uuid := 'e0000000-0000-4000-8000-000000000009';
    v_item_malo uuid := 'f0000000-0000-4000-8000-000000000012';
    v_item_ajeno uuid := 'f0000000-0000-4000-8000-000000000014';
    v_json jsonb;
    v_stock integer;
    v_stock_antes integer;
begin
    -- Segundo tenant y producto ajeno (todo dentro de esta transacción).
    insert into public.negocios (id, nombre_negocio, dueno_id) values (
        'b0000000-0000-4000-8000-0000000000e3',
        'QA-E2E-92 Otro negocio',
        'a0000000-0000-4000-8000-000000000001'
    );
    insert into public.productos (
        id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
        stock_actual, activo, oculto
    ) values (
        'd0000000-0000-4000-8000-000000000099',
        'a0000000-0000-4000-8000-000000000001',
        'b0000000-0000-4000-8000-0000000000e3',
        'QA-E2E-92 Producto ajeno', 'Perfumes', 1000, 2000, 7, true, false
    );

    insert into public.ventas (
        id, user_id, negocio_id, creado_por, cliente_id, fecha, total,
        tipo_pago, frecuencia_cuotas, cantidad_cuotas, estado, notas
    ) values (
        v_venta,
        'a0000000-0000-4000-8000-000000000001',
        'b0000000-0000-4000-8000-0000000000e2',
        'a0000000-0000-4000-8000-000000000001',
        'c0000000-0000-4000-8000-000000000003',
        now(), 2000, 'contado', 'mensual', 1, 'activa',
        'QA-E2E-92 aislamiento producto ajeno'
    );

    -- El trigger normal debe rechazar el item cruzado.
    begin
        insert into public.venta_items (
            id, user_id, negocio_id, venta_id, producto_id, nombre_producto,
            cantidad, precio_unitario, subtotal
        ) values (
            'f0000000-0000-4000-8000-000000000013',
            'a0000000-0000-4000-8000-000000000001',
            'b0000000-0000-4000-8000-0000000000e2',
            v_venta,
            'd0000000-0000-4000-8000-000000000099',
            'QA-E2E-92 Producto ajeno', 1, 2000, 2000
        );
        raise exception 'El trigger no bloqueó el producto ajeno';
    exception
        when sqlstate '23514' then
            perform pg_temp.ok(true, 'trigger de venta_items rechaza producto ajeno');
        end;

    -- Fila legacy malformada: se saltea el trigger para probar la defensa de
    -- la RPC, que también debe rechazarla.
    perform set_config('session_replication_role', 'replica', true);
    insert into public.venta_items (
        id, user_id, negocio_id, venta_id, producto_id, nombre_producto,
        cantidad, precio_unitario, subtotal
    ) values (
        v_item_malo,
        'a0000000-0000-4000-8000-000000000001',
        'b0000000-0000-4000-8000-0000000000e2',
        v_venta,
        'd0000000-0000-4000-8000-000000000099',
        'QA-E2E-92 Producto ajeno', 1, 2000, 2000
    );
    perform set_config('session_replication_role', 'origin', true);

    perform set_config('request.jwt.claims',
        '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    v_json := public.registrar_devolucion(
        v_venta,
        jsonb_build_array(jsonb_build_object('venta_item_id', v_item_malo, 'cantidad', 1)),
        'Intento de devolución con producto ajeno', 'qa-c1');
    perform pg_temp.ok((v_json->>'ok')::boolean is false
        and v_json->>'motivo' = 'producto_ajeno',
        'la RPC también rechaza producto de otro negocio');

    select stock_actual into v_stock from public.productos
     where id = 'd0000000-0000-4000-8000-000000000099';
    perform pg_temp.ok(v_stock = 7, 'el stock del producto ajeno no cambió');

    -- C1: ítem con negocio distinto al de la venta, pero producto del negocio
    -- correcto. Se saltea el trigger para simular una fila legacy.
    select stock_actual into v_stock_antes
      from public.productos
     where id = 'd0000000-0000-4000-8000-000000000001';

    perform set_config('session_replication_role', 'replica', true);
    insert into public.venta_items (
        id, user_id, negocio_id, venta_id, producto_id, nombre_producto,
        cantidad, precio_unitario, subtotal
    ) values (
        v_item_ajeno,
        'a0000000-0000-4000-8000-000000000001',
        'b0000000-0000-4000-8000-0000000000e3',
        v_venta,
        'd0000000-0000-4000-8000-000000000001',
        'QA-E2E-92 Item negocio ajeno', 1, 10000, 10000
    );
    perform set_config('session_replication_role', 'origin', true);

    v_json := public.registrar_devolucion(
        v_venta,
        jsonb_build_array(jsonb_build_object('venta_item_id', v_item_ajeno, 'cantidad', 1)),
        'Intento de devolución con ítem de otro negocio', 'qa-c1-item');
    perform pg_temp.ok(
        (v_json->>'ok')::boolean is false
        and v_json->>'motivo' = 'item_ajeno',
        'la RPC rechaza un ítem con negocio distinto al de la venta'
    );

    select stock_actual into v_stock
      from public.productos
     where id = 'd0000000-0000-4000-8000-000000000001';
    perform pg_temp.ok(v_stock = v_stock_antes, 'no repone stock de un ítem ajeno');

    -- Trigger de coherencia de tenencia: mismo producto, pero movimiento
    -- declarado en otro negocio.
    begin
        insert into public.tenencia_movimientos (
            negocio_id, producto_id, revendedor_id, tipo, cantidad,
            venta_id, venta_item_id
        ) values (
            'b0000000-0000-4000-8000-0000000000e3',
            'd0000000-0000-4000-8000-000000000001',
            'a0000000-0000-4000-8000-000000000003',
            'venta', 1, v_venta, v_item_ajeno
        );
        raise exception 'El trigger de tenencia no bloqueó el movimiento ajeno';
    exception
        when sqlstate '23514' then
            perform pg_temp.ok(true, 'trigger de tenencia rechaza movimiento incoherente');
    end;
end;
$t$;

-- ----------------------------------------------------------------------------
-- 11. Resumen y rollback: no quedan mutaciones de esta verificación
-- ----------------------------------------------------------------------------
do $t$
declare
    v_checks bigint;
begin
    select count(*) into v_checks from pg_temp.qa_checks;
    raise notice 'TODO OK — Fase 90/92 verificada (% aserciones).', v_checks;
end;
$t$;

rollback;
