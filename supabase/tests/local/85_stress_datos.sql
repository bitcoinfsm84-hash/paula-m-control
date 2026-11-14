-- ============================================================================
-- 85_stress_datos.sql — ENTORNO DE PRUEBAS / STRESS (FASE 8)
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). NO ejecutar en producción.
--
-- QUÉ HACE (siempre ADITIVO, nunca borra datos):
--   * Crea un segundo tenant "Boutique Test" con su propia dueña y clientes/
--     productos, para probar el aislamiento.
--   * Agrega 20 clientes, 15 productos, 10 ventas a crédito (con 2 cuotas cada
--     una) y 10 ventas de contado al negocio de Paula.
--   * Deja 1 empleada y 1 revendedora activas, con un cliente creado por cada
--     una (para la prueba de visibilidad de la revendedora).
--   * Crea 2 invitaciones pendientes (empleado y revendedor) con correos
--     ficticios, insertadas como fixture (la RPC real bloquea la de empleado
--     porque el plan Emprendedor ya tiene su cupo ocupado; ver auditoría).
--
-- Es idempotente: usa UUIDs fijos y `on conflict do nothing` / `not exists`.
-- Se puede correr dos veces sin duplicar nada.
-- ============================================================================

set client_min_messages = notice;

do $stress$
declare
    v_paula       uuid := '11111111-1111-1111-1111-111111111111';
    v_emp         uuid := '22222222-2222-2222-2222-222222222222';
    v_rev         uuid := '33333333-3333-3333-3333-333333333333';
    v_b_owner     uuid := 'b0000000-0000-4000-8000-000000000001';
    v_negocio_p   uuid;
    v_negocio_b   uuid;
    v_cliente     uuid;
    v_producto    uuid;
    v_venta       uuid;
    v_cuota       uuid;
    v_i           integer;
    v_i2          integer;
    v_total       numeric(12,2);
    v_cuota_monto numeric(12,2);
    v_json        jsonb;
begin
    -- ------------------------------------------------------------------
    -- 0. Resolver el negocio de Paula.
    -- ------------------------------------------------------------------
    select n.id into v_negocio_p
      from public.negocios n
     where n.dueno_id = v_paula
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_p is null then
        raise exception 'No existe el negocio de Paula. Corré las fases 1-6 primero.';
    end if;

    -- ------------------------------------------------------------------
    -- 1. TENANT B: dueña, negocio, clientes y productos.
    -- ------------------------------------------------------------------
    insert into auth.users (id, email, raw_user_meta_data)
    values (v_b_owner, 'boutique@test.local',
            '{"full_name":"Dueña Boutique Test"}'::jsonb)
    on conflict (id) do nothing;

    insert into public.profiles (id, email, nombre, negocio_nombre)
    values (v_b_owner, 'boutique@test.local', 'Dueña Boutique Test', 'Boutique Test')
    on conflict (id) do nothing;

    insert into public.usuarios (user_id, email, nombre, negocio_nombre, rol)
    values (v_b_owner, 'boutique@test.local', 'Dueña Boutique Test', 'Boutique Test', 'admin')
    on conflict (user_id) do nothing;

    insert into public.negocios (id, nombre_negocio, dueno_id, telefono)
    values ('b1000000-0000-4000-8000-000000000001', 'Boutique Test',
            v_b_owner, '11 4444-9900')
    on conflict (id) do nothing;

    select n.id into v_negocio_b
      from public.negocios n
     where n.id = 'b1000000-0000-4000-8000-000000000001';

    for v_i in 1..5 loop
        insert into public.clientes
            (id, user_id, negocio_id, creado_por, nombre, telefono, direccion)
        values
            (format('b2000000-0000-4000-8000-%s', lpad(v_i::text, 12, '0'))::uuid,
             v_b_owner, v_negocio_b, v_b_owner,
             'Cliente Boutique ' || lpad(v_i::text, 2, '0'),
             '11-4444-10' || lpad(v_i::text, 2, '0'),
             'Calle Test ' || v_i)
        on conflict (id) do nothing;

        insert into public.productos
            (id, user_id, negocio_id, nombre, categoria, precio_costo,
             precio_venta, stock_actual, activo)
        values
            (format('b3000000-0000-4000-8000-%s', lpad(v_i::text, 12, '0'))::uuid,
             v_b_owner, v_negocio_b,
             'Producto Boutique ' || lpad(v_i::text, 2, '0'),
             'Test', 5000, 12000 + v_i * 1000, 5, true)
        on conflict (id) do nothing;
    end loop;

    -- Una venta y un cierre de Tenant B, para comparar aislamiento.
    insert into public.ventas
        (id, user_id, negocio_id, cliente_id, fecha, total, tipo_pago,
         frecuencia_cuotas, cantidad_cuotas, estado)
    values
        ('b4000000-0000-4000-8000-000000000001', v_b_owner, v_negocio_b,
         'b2000000-0000-4000-8000-000000000001'::uuid,
         '2026-11-10 12:00:00+00', 25000, 'contado', 'semanal', 1, 'completada')
    on conflict (id) do nothing;

    insert into public.cash_closures
        (id, user_id, negocio_id, fecha, total_cobrado, efectivo_sistema,
         transferencia_sistema, efectivo_real, diferencia, estado, creado_por)
    values
        ('b5000000-0000-4000-8000-000000000001', v_b_owner, v_negocio_b,
         '2026-11-10', 25000, 25000, 0, 25000, 0, 'cerrado', v_b_owner)
    on conflict (negocio_id, fecha) do nothing;

    -- ------------------------------------------------------------------
    -- 2. EQUIPO DE PAULA: empleada y revendedora activas (RPC real).
    -- ------------------------------------------------------------------
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''empleada@test.local'', ''empleado'')' into v_json;
    execute 'select public.invitar_miembro(''revendedora@test.local'', ''revendedor'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    -- Clientes "especiales" para la prueba de visibilidad de la revendedora:
    -- uno de la dueña, uno de la empleada y uno de la revendedora.
    insert into public.clientes
        (id, user_id, negocio_id, creado_por, nombre, telefono)
    values
        ('ca000000-0000-4000-8000-000000000001', v_paula, v_negocio_p, v_paula,
         'Cliente de la Dueña', '11-7000-0001'),
        ('ca000000-0000-4000-8000-000000000002', v_emp, v_negocio_p, v_emp,
         'Cliente de la Empleada', '11-7000-0002'),
        ('ca000000-0000-4000-8000-000000000003', v_rev, v_negocio_p, v_rev,
         'Cliente de la Revendedora', '11-7000-0003')
    on conflict (id) do nothing;

    -- ------------------------------------------------------------------
    -- 3. 20 CLIENTES de Paula.
    -- ------------------------------------------------------------------
    for v_i in 1..20 loop
        insert into public.clientes
            (id, user_id, negocio_id, creado_por, nombre, telefono, direccion,
             notas, activo, created_at)
        values
            (format('c9000000-0000-4000-8000-%s', lpad(v_i::text, 12, '0'))::uuid,
             v_paula, v_negocio_p, v_paula,
             'Cliente Stress ' || lpad(v_i::text, 2, '0'),
             '11-9000-' || lpad(v_i::text, 4, '0'),
             'Av. Stress ' || (100 + v_i),
             case when v_i % 5 = 0 then 'Cliente de prueba de carga' else null end,
             true,
             timestamp '2026-10-01 10:00:00+00' + (v_i || ' days')::interval)
        on conflict (id) do nothing;
    end loop;

    -- ------------------------------------------------------------------
    -- 4. 15 PRODUCTOS de Paula (incluye stock 0, 1 y 2 para el catálogo).
    -- ------------------------------------------------------------------
    for v_i in 1..15 loop
        insert into public.productos
            (id, user_id, negocio_id, nombre, categoria,
             precio_costo, precio_venta, stock_actual, activo)
        values
            (format('b9000000-0000-4000-8000-%s', lpad(v_i::text, 12, '0'))::uuid,
             v_paula, v_negocio_p,
             'Producto Stress ' || lpad(v_i::text, 2, '0'),
             case
                 when v_i % 3 = 0 then 'Perfumes'
                 when v_i % 3 = 1 then 'Ropa'
                 else 'Accesorios'
             end,
             10000 + v_i * 500,
             25000 + v_i * 1000,
             case
                 when v_i = 15 then 0
                 when v_i = 14 then 1
                 when v_i = 13 then 2
                 else 10 + v_i
             end,
             true)
        on conflict (id) do nothing;
    end loop;

    -- ------------------------------------------------------------------
    -- 5. 10 VENTAS A CRÉDITO (2 cuotas cada una).
    -- ------------------------------------------------------------------
    for v_i in 1..10 loop
        v_venta := format('f9000000-0000-4000-8000-%s', lpad(v_i::text, 12, '0'))::uuid;
        v_cliente := format('c9000000-0000-4000-8000-%s', lpad(v_i::text, 12, '0'))::uuid;
        v_total := 120000 + v_i * 5000;
        v_cuota_monto := round(v_total / 2, 2);

        insert into public.ventas
            (id, user_id, negocio_id, cliente_id, fecha, total, tipo_pago,
             frecuencia_cuotas, cantidad_cuotas, estado, notas, created_at)
        values
            (v_venta, v_paula, v_negocio_p, v_cliente,
             timestamp '2026-10-20 15:00:00+00' + (v_i || ' days')::interval,
             v_total, 'credito', 'semanal', 2, 'activa',
             'Venta de stress ' || v_i,
             timestamp '2026-10-20 15:00:00+00' + (v_i || ' days')::interval)
        on conflict (id) do nothing;

        for v_i2 in 1..2 loop
            v_cuota := format('c9700000-0000-4000-8000-%s',
                              lpad((v_i * 10 + v_i2)::text, 12, '0'))::uuid;
            insert into public.cuotas
                (id, user_id, negocio_id, venta_id, numero_cuota, monto,
                 monto_pagado, fecha_vencimiento, estado, created_at)
            values
                (v_cuota, v_paula, v_negocio_p, v_venta, v_i2,
                 v_cuota_monto, 0,
                 (timestamp '2026-11-01 00:00:00+00' + (v_i * 7 + v_i2 * 7 || ' days')::interval)::date,
                 'pendiente',
                 timestamp '2026-10-20 15:00:00+00' + (v_i || ' days')::interval)
            on conflict (id) do nothing;
        end loop;
    end loop;

    -- ------------------------------------------------------------------
    -- 6. 10 VENTAS DE CONTADO.
    -- ------------------------------------------------------------------
    for v_i in 1..10 loop
        v_venta := format('f9100000-0000-4000-8000-%s', lpad(v_i::text, 12, '0'))::uuid;
        v_cliente := format('c9000000-0000-4000-8000-%s',
                            lpad(((v_i % 20) + 1)::text, 12, '0'))::uuid;

        insert into public.ventas
            (id, user_id, negocio_id, cliente_id, fecha, total, tipo_pago,
             frecuencia_cuotas, cantidad_cuotas, estado, notas, created_at)
        values
            (v_venta, v_paula, v_negocio_p, v_cliente,
             timestamp '2026-11-02 11:00:00+00' + (v_i || ' days')::interval,
             30000 + v_i * 2000, 'contado', 'semanal', 1, 'completada',
             'Venta de contado stress ' || v_i,
             timestamp '2026-11-02 11:00:00+00' + (v_i || ' days')::interval)
        on conflict (id) do nothing;
    end loop;

    -- ------------------------------------------------------------------
    -- 7. INVITACIONES PENDIENTES (fixture; la RPC respeta el plan).
    --    Se insertan directo porque con el plan Emprendedor el cupo de
    --    empleado ya está ocupado y la RPC (correctamente) lo bloquea.
    -- ------------------------------------------------------------------
    insert into public.invitaciones_pendientes
        (id, negocio_id, email, rol, token, creado_por, creado_en, usado)
    select 'd0000000-0000-4000-8000-000000000001', v_negocio_p,
           'pendiente-empleado@test.local', 'empleado',
           'd1000000-0000-4000-8000-000000000001', v_paula, now(), false
    where not exists (
        select 1 from public.invitaciones_pendientes i
         where i.negocio_id = v_negocio_p
           and lower(i.email) = 'pendiente-empleado@test.local'
           and not i.usado
    );

    insert into public.invitaciones_pendientes
        (id, negocio_id, email, rol, token, creado_por, creado_en, usado)
    select 'd0000000-0000-4000-8000-000000000002', v_negocio_p,
           'pendiente-revendedor@test.local', 'revendedor',
           'd1000000-0000-4000-8000-000000000002', v_paula, now(), false
    where not exists (
        select 1 from public.invitaciones_pendientes i
         where i.negocio_id = v_negocio_p
           and lower(i.email) = 'pendiente-revendedor@test.local'
           and not i.usado
    );

    raise notice 'Stress OK: Tenant B + 20 clientes + 15 productos + 20 ventas + equipo + 2 invitaciones.';
end
$stress$;

-- Diagnóstico del entorno generado.
select 'Tenant B' as tenant,
       (select count(*) from public.clientes where negocio_id = 'b1000000-0000-4000-8000-000000000001') as clientes,
       (select count(*) from public.productos where negocio_id = 'b1000000-0000-4000-8000-000000000001') as productos
union all
select 'Paula',
       (select count(*) from public.clientes where negocio_id =
           (select id from public.negocios where dueno_id = '11111111-1111-1111-1111-111111111111' limit 1)),
       (select count(*) from public.productos where negocio_id =
           (select id from public.negocios where dueno_id = '11111111-1111-1111-1111-111111111111' limit 1));

select (select count(*) from public.ventas v
         join public.negocios n on n.id = v.negocio_id
        where n.dueno_id = '11111111-1111-1111-1111-111111111111') as ventas_paula,
       (select count(*) from public.miembros_negocio m
         join public.negocios n on n.id = m.negocio_id
        where n.dueno_id = '11111111-1111-1111-1111-111111111111'
          and m.activo) as equipo_activo,
       (select count(*) from public.invitaciones_pendientes i
         join public.negocios n on n.id = i.negocio_id
        where n.dueno_id = '11111111-1111-1111-1111-111111111111'
          and not i.usado) as invitaciones_pendientes;
