-- ============================================================================
-- 01_seed_datos.sql — DATOS DE PRUEBA *PREVIOS* A LA MIGRACIÓN MULTI-TENANT
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Objetivo: simular la "producción actual" de la app Paula M control ANTES de
-- correr `supabase/sql/multi-tenant-fase1.sql`:
--
--   * Paula (11111111-...) es la dueña real y ya tiene clientes, productos,
--     ventas, cuotas, pagos y cierres de caja cargados.
--   * Otra dueña (55555555-...) también tiene datos propios: sirve para probar
--     que la migración crea un negocio POR CUENTA con datos y que el
--     aislamiento entre negocios funciona al 100%.
--   * Empleada (2222...), Revendedora (3333...) y Superadmin (4444...) NO tienen
--     datos todavía: en producción esas cuentas se suman DESPUÉS de la
--     migración (Paula las invita).
--   * Intrusa (6666...) no tiene ni datos ni negocio: es la cuenta nueva que,
--     en el test de RLS, crea su propio negocio desde cero.
--
-- Por eso este seed NO inserta en `negocios` ni en `miembros_negocio`: esas
-- tablas todavía no existen cuando corre (las crea la migración). Tampoco
-- inserta `negocio_id` ni `clientes.creado_por`: son columnas que agrega la
-- migración y el backfill debe completarlas.
--
-- Idempotente: se puede correr dos veces (usa ON CONFLICT DO NOTHING).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. PERFILES (datos que en producción crea el trigger handle_new_user)
-- ----------------------------------------------------------------------------
insert into public.profiles (id, email, nombre, negocio_nombre) values
    ('11111111-1111-1111-1111-111111111111', 'paula@test.local',       'Paula',       'Paula M Control'),
    ('22222222-2222-2222-2222-222222222222', 'empleada@test.local',     'Empleada',    'Paula M Control'),
    ('33333333-3333-3333-3333-333333333333', 'revendedora@test.local',  'Revendedora', 'Paula M Control'),
    ('44444444-4444-4444-4444-444444444444', 'superadmin@test.local',   'Soporte',     'Plataforma'),
    ('55555555-5555-5555-5555-555555555555', 'otra@test.local',         'Otra Dueña',  'Otras Ventas')
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 2. FILAS DE public.usuarios (panel del superadmin)
--    Paula es "admin" de su cuenta; 4444 es el superadmin de la plataforma.
-- ----------------------------------------------------------------------------
insert into public.usuarios (user_id, email, nombre, negocio_nombre, rol) values
    ('11111111-1111-1111-1111-111111111111', 'paula@test.local',      'Paula',       'Paula M Control', 'admin'),
    ('22222222-2222-2222-2222-222222222222', 'empleada@test.local',    'Empleada',    'Paula M Control', 'user'),
    ('33333333-3333-3333-3333-333333333333', 'revendedora@test.local', 'Revendedora', 'Paula M Control', 'user'),
    ('44444444-4444-4444-4444-444444444444', 'superadmin@test.local',  'Soporte',     'Plataforma',      'superadmin'),
    ('55555555-5555-5555-5555-555555555555', 'otra@test.local',        'Otra Dueña',  'Otras Ventas',    'admin')
on conflict (user_id) do nothing;

-- ----------------------------------------------------------------------------
-- 3. NEGOCIO DE PAULA — clientes
-- ----------------------------------------------------------------------------
insert into public.clientes (id, user_id, nombre, telefono, direccion, notas, activo, created_at) values
    ('c1a00000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111',
     'María López',  '11-5555-0001', 'Av. Siempre Viva 742', 'Clienta de años', true,
     '2026-09-05 10:00:00+00'),
    ('c1a00000-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111',
     'Juan Pérez',   '11-5555-0002', 'Calle Falsa 123', null, true,
     '2026-09-18 11:30:00+00'),
    ('c1a00000-0000-4000-8000-000000000003', '11111111-1111-1111-1111-111111111111',
     'Ana Gómez',    '11-5555-0003', null, 'Pidió no recibir avisos', false,
     '2026-08-21 09:15:00+00')
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 4. NEGOCIO DE PAULA — productos
-- ----------------------------------------------------------------------------
insert into public.productos
    (id, user_id, nombre, categoria, precio_costo, precio_venta, stock_actual, activo, created_at)
values
    ('b0d00000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111',
     'Heladera Slim 320L', 'Heladeras', 180000.00, 280000.00, 5, true, '2026-09-01 08:00:00+00'),
    ('b0d00000-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111',
     'Licuadora Turbo', 'Electro', 25000.00, 45000.00, 12, true, '2026-09-01 08:05:00+00'),
    ('b0d00000-0000-4000-8000-000000000003', '11111111-1111-1111-1111-111111111111',
     'Ventilador de pie', 'Electro', 18000.00, 32000.00, 0, true, '2026-09-01 08:10:00+00')
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 5. NEGOCIO DE PAULA — ventas, detalle, cuotas y pagos
-- ----------------------------------------------------------------------------
insert into public.ventas
    (id, user_id, cliente_id, fecha, total, tipo_pago, frecuencia_cuotas,
     cantidad_cuotas, estado, notas, created_at)
values
    ('f1e00000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111',
     'c1a00000-0000-4000-8000-000000000001', '2026-10-20 15:00:00+00', 280000.00,
     'credito', 'semanal', 4, 'activa', 'Venta en 4 cuotas', '2026-10-20 15:00:00+00'),
    ('f1e00000-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111',
     'c1a00000-0000-4000-8000-000000000002', '2026-11-02 11:00:00+00', 45000.00,
     'contado', 'semanal', 1, 'completada', null, '2026-11-02 11:00:00+00')
on conflict (id) do nothing;

insert into public.venta_items
    (id, user_id, venta_id, producto_id, nombre_producto, cantidad,
     precio_unitario, subtotal, created_at)
values
    ('d1e00000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111',
     'f1e00000-0000-4000-8000-000000000001', 'b0d00000-0000-4000-8000-000000000001',
     'Heladera Slim 320L', 1, 280000.00, 280000.00, '2026-10-20 15:00:00+00'),
    ('d1e00000-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111',
     'f1e00000-0000-4000-8000-000000000002', 'b0d00000-0000-4000-8000-000000000002',
     'Licuadora Turbo', 1, 45000.00, 45000.00, '2026-11-02 11:00:00+00')
on conflict (id) do nothing;

insert into public.cuotas
    (id, user_id, venta_id, numero_cuota, monto, monto_pagado,
     fecha_vencimiento, estado, fecha_pago, created_at)
values
    ('c0700000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111',
     'f1e00000-0000-4000-8000-000000000001', 1, 70000.00, 70000.00,
     '2026-10-27', 'pagada', '2026-10-27 16:00:00+00', '2026-10-20 15:00:00+00'),
    ('c0700000-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111',
     'f1e00000-0000-4000-8000-000000000001', 2, 70000.00, 70000.00,
     '2026-11-03', 'pagada', '2026-11-03 10:30:00+00', '2026-10-20 15:00:00+00'),
    ('c0700000-0000-4000-8000-000000000003', '11111111-1111-1111-1111-111111111111',
     'f1e00000-0000-4000-8000-000000000001', 3, 70000.00, 0.00,
     '2026-11-10', 'pendiente', null, '2026-10-20 15:00:00+00'),
    ('c0700000-0000-4000-8000-000000000004', '11111111-1111-1111-1111-111111111111',
     'f1e00000-0000-4000-8000-000000000001', 4, 70000.00, 0.00,
     '2026-11-17', 'pendiente', null, '2026-10-20 15:00:00+00'),
    ('c0700000-0000-4000-8000-000000000005', '11111111-1111-1111-1111-111111111111',
     'f1e00000-0000-4000-8000-000000000002', 1, 45000.00, 45000.00,
     '2026-11-02', 'pagada', '2026-11-02 11:05:00+00', '2026-11-02 11:00:00+00')
on conflict (id) do nothing;

insert into public.pagos
    (id, user_id, cuota_id, venta_id, monto, fecha_pago, metodo_pago,
     comprobante_numero, notas, created_at)
values
    ('9a000000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111',
     'c0700000-0000-4000-8000-000000000001', 'f1e00000-0000-4000-8000-000000000001',
     70000.00, '2026-10-27 16:00:00+00', 'efectivo', 'REC-0001', null, '2026-10-27 16:00:00+00'),
    ('9a000000-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111',
     'c0700000-0000-4000-8000-000000000002', 'f1e00000-0000-4000-8000-000000000001',
     70000.00, '2026-11-03 10:30:00+00', 'transferencia', 'TRF-2026-0001', null,
     '2026-11-03 10:30:00+00'),
    ('9a000000-0000-4000-8000-000000000003', '11111111-1111-1111-1111-111111111111',
     'c0700000-0000-4000-8000-000000000005', 'f1e00000-0000-4000-8000-000000000002',
     45000.00, '2026-11-02 11:05:00+00', 'efectivo', 'REC-0002', null, '2026-11-02 11:05:00+00')
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 6. NEGOCIO DE PAULA — cierres de caja
-- ----------------------------------------------------------------------------
insert into public.cash_closures
    (id, user_id, fecha, total_cobrado, efectivo_sistema, transferencia_sistema,
     efectivo_real, diferencia, estado, notas, creado_por, creado_en, cerrado_en)
values
    ('7c000000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111',
     '2026-11-02', 45000.00, 45000.00, 0.00, 45000.00, 0.00, 'cerrado',
     'Cierre sin diferencias', '11111111-1111-1111-1111-111111111111',
     '2026-11-02 20:00:00+00', '2026-11-02 20:05:00+00'),
    ('7c000000-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111',
     '2026-11-03', 70000.00, 0.00, 70000.00, 0.00, 0.00, 'cerrado',
     'Cobro por transferencia', '11111111-1111-1111-1111-111111111111',
     '2026-11-03 20:00:00+00', '2026-11-03 20:05:00+00')
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 7. OTRA DUEÑA (55555555) — datos propios para probar el aislamiento
-- ----------------------------------------------------------------------------
insert into public.clientes (id, user_id, nombre, telefono, activo, created_at) values
    ('c2a00000-0000-4000-8000-000000000001', '55555555-5555-5555-5555-555555555555',
     'Cliente de Otra', '11-4444-0001', true, '2026-09-10 12:00:00+00')
on conflict (id) do nothing;

insert into public.productos
    (id, user_id, nombre, categoria, precio_costo, precio_venta, stock_actual, activo, created_at)
values
    ('b2d00000-0000-4000-8000-000000000001', '55555555-5555-5555-5555-555555555555',
     'Producto de Otra', 'General', 5000.00, 10000.00, 3, true, '2026-09-10 12:05:00+00')
on conflict (id) do nothing;

insert into public.ventas
    (id, user_id, cliente_id, fecha, total, tipo_pago, frecuencia_cuotas,
     cantidad_cuotas, estado, created_at)
values
    ('f2e00000-0000-4000-8000-000000000001', '55555555-5555-5555-5555-555555555555',
     'c2a00000-0000-4000-8000-000000000001', '2026-10-15 09:00:00+00', 10000.00,
     'contado', 'semanal', 1, 'completada', '2026-10-15 09:00:00+00')
on conflict (id) do nothing;

insert into public.venta_items
    (id, user_id, venta_id, producto_id, nombre_producto, cantidad,
     precio_unitario, subtotal, created_at)
values
    ('d2e00000-0000-4000-8000-000000000001', '55555555-5555-5555-5555-555555555555',
     'f2e00000-0000-4000-8000-000000000001', 'b2d00000-0000-4000-8000-000000000001',
     'Producto de Otra', 1, 10000.00, 10000.00, '2026-10-15 09:00:00+00')
on conflict (id) do nothing;

insert into public.cuotas
    (id, user_id, venta_id, numero_cuota, monto, monto_pagado,
     fecha_vencimiento, estado, fecha_pago, created_at)
values
    ('c2700000-0000-4000-8000-000000000001', '55555555-5555-5555-5555-555555555555',
     'f2e00000-0000-4000-8000-000000000001', 1, 10000.00, 10000.00,
     '2026-10-15', 'pagada', '2026-10-15 09:30:00+00', '2026-10-15 09:00:00+00')
on conflict (id) do nothing;

insert into public.pagos
    (id, user_id, cuota_id, venta_id, monto, fecha_pago, metodo_pago, created_at)
values
    ('9b000000-0000-4000-8000-000000000001', '55555555-5555-5555-5555-555555555555',
     'c2700000-0000-4000-8000-000000000001', 'f2e00000-0000-4000-8000-000000000001',
     10000.00, '2026-10-15 09:30:00+00', 'efectivo', '2026-10-15 09:30:00+00')
on conflict (id) do nothing;

insert into public.cash_closures
    (id, user_id, fecha, total_cobrado, efectivo_sistema, transferencia_sistema,
     efectivo_real, diferencia, estado, creado_por, creado_en, cerrado_en)
values
    ('7d000000-0000-4000-8000-000000000001', '55555555-5555-5555-5555-555555555555',
     '2026-10-15', 10000.00, 10000.00, 0.00, 10000.00, 0.00, 'cerrado',
     '55555555-5555-5555-5555-555555555555', '2026-10-15 20:00:00+00', '2026-10-15 20:05:00+00')
on conflict (id) do nothing;

commit;

-- ============================================================================
-- Verificación rápida del seed (solo informativa; no aborta nada)
-- ============================================================================
select 'clientes' as tabla, count(*) as filas from public.clientes
union all
select 'productos', count(*) from public.productos
union all
select 'ventas', count(*) from public.ventas
union all
select 'venta_items', count(*) from public.venta_items
union all
select 'cuotas', count(*) from public.cuotas
union all
select 'pagos', count(*) from public.pagos
union all
select 'cash_closures', count(*) from public.cash_closures
order by tabla;
