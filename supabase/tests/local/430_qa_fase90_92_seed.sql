-- ============================================================================
-- QA E2E FASE 90 + 92 — SEED AISLADO (SOLO .pgtest LOCAL)
-- ============================================================================
-- Tenant: b0000000-0000-4000-8000-0000000000e2
-- Prefijo: QA-E2E-92-
--
-- Requisitos (en este orden, base qa92):
--   00_bootstrap.sql
--   schema.sql
--   supabase/sql/multi-tenant-fase1.sql
--   supabase/sql/fase2-1-catalogo-publico.sql
--   supabase/sql/fase35-referidos.sql
--   supabase/sql/fase55-ventas-origen-ref.sql
--   supabase/sql/fase90-devoluciones-ventas.sql
--   supabase/sql/fase92-tenencia-revendedoras.sql
--
-- No usar contra Supabase. No toca los archivos QA preexistentes.
--
-- Estado inicial después del seed:
--   P1 stock 5 (2 en mano A/B ya descontadas por ventas S1/S2)
--   P2 stock 1
--   P3 stock 4 (oculto)
--   P4 stock 0 (inactivo)
--   Tenencia: A=1, B=2 (arrancó 2/3 y S1/S2 descontaron una cada una)
--   S3: 2 P1 + 1 P2, crédito, 1 pago parcial (para probar que no se borra)
--
-- Este archivo es de pruebas: agrega las columnas de Fase 56 si el entorno
-- local no las tiene, para poder verificar que una devolución no las cambia.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Cuentas QA (auth.users + profiles por trigger de schema.sql)
-- ----------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
    ('a0000000-0000-4000-8000-000000000001', 'qa92.duena@example.test',
     '{"nombre":"Paula","full_name":"Paula"}'::jsonb),
    ('a0000000-0000-4000-8000-000000000002', 'qa92.empleada@example.test',
     '{"nombre":"Martina","full_name":"Martina"}'::jsonb),
    ('a0000000-0000-4000-8000-000000000003', 'qa92.rev.a@example.test',
     '{"nombre":"Ana","full_name":"Ana"}'::jsonb),
    ('a0000000-0000-4000-8000-000000000004', 'qa92.rev.b@example.test',
     '{"nombre":"Bea","full_name":"Bea"}'::jsonb),
    ('a0000000-0000-4000-8000-000000000005', 'qa92.superadmin@example.test',
     '{"nombre":"Super QA","full_name":"Super QA"}'::jsonb)
on conflict (id) do update
    set email = excluded.email,
        raw_user_meta_data = excluded.raw_user_meta_data;

insert into public.usuarios (user_id, email, nombre, negocio_nombre, rol)
values (
    'a0000000-0000-4000-8000-000000000005',
    'qa92.superadmin@example.test',
    'Super QA',
    null,
    'superadmin'
)
on conflict (user_id) do update
    set email = excluded.email,
        nombre = excluded.nombre,
        rol = excluded.rol;

update public.profiles p
   set nombre = v.nombre, email = v.email
  from (values
    ('a0000000-0000-4000-8000-000000000001'::uuid, 'Paula', 'qa92.duena@example.test'),
    ('a0000000-0000-4000-8000-000000000002'::uuid, 'Martina', 'qa92.empleada@example.test'),
    ('a0000000-0000-4000-8000-000000000003'::uuid, 'Ana', 'qa92.rev.a@example.test'),
    ('a0000000-0000-4000-8000-000000000004'::uuid, 'Bea', 'qa92.rev.b@example.test')
  ) as v(id, nombre, email)
 where p.id = v.id;

-- ----------------------------------------------------------------------------
-- 2. Negocio y equipo
-- ----------------------------------------------------------------------------
insert into public.negocios (id, nombre_negocio, dueno_id)
values (
    'b0000000-0000-4000-8000-0000000000e2',
    'QA-E2E-92 Boutique',
    'a0000000-0000-4000-8000-000000000001'
);

insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo) values
    ('b0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-000000000001', 'admin', true),
    ('b0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-000000000002', 'empleado', true),
    ('b0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-000000000003', 'revendedor', true),
    ('b0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-000000000004', 'revendedor', true)
on conflict (negocio_id, usuario_id) do update
    set rol = excluded.rol, activo = excluded.activo;

-- ----------------------------------------------------------------------------
-- 3. Catálogo y clientas
-- ----------------------------------------------------------------------------
-- Shim local de Fase 56: sólo para poder verificar que la devolución no toca
-- los flags. En un entorno con la fase aplicada, IF NOT EXISTS no hace nada.
alter table public.productos add column if not exists oculto boolean not null default false;
alter table public.productos add column if not exists oculto_hasta date;

insert into public.productos (
    id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
    stock_actual, activo, oculto
) values
    ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2', 'QA-E2E-92 Perfume Ámbar', 'Perfumes',
     4000, 10000, 10, true, false),
    ('d0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2', 'QA-E2E-92 Crema', 'Cuidado',
     2000, 5000, 2, true, false),
    ('d0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2', 'QA-E2E-92 Set oculto', 'Sets',
     3000, 7000, 5, true, true),
    ('d0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2', 'QA-E2E-92 Producto inactivo', 'Sets',
     2000, 4000, 1, false, false);

insert into public.clientes (id, user_id, negocio_id, creado_por, nombre, telefono, activo) values
    ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003',
     'b0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-000000000003',
     'QA-E2E-92 Clienta de Ana', '1100000001', true),
    ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000004',
     'b0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-000000000004',
     'QA-E2E-92 Clienta de Bea', '1100000002', true),
    ('c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-000000000001',
     'QA-E2E-92 Clienta de la dueña', '1100000003', true);

-- ----------------------------------------------------------------------------
-- 4. Tenencia inicial: A=2, B=3 (después S1/S2 descuentan una a cada una)
-- ----------------------------------------------------------------------------
insert into public.tenencia_movimientos (
    id, negocio_id, producto_id, revendedor_id, tipo, cantidad,
    creado_por, nota
) values
    ('90000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     'd0000000-0000-4000-8000-000000000001',
     'a0000000-0000-4000-8000-000000000003',
     'entrega', 2, 'a0000000-0000-4000-8000-000000000001', 'QA-E2E-92 entrega inicial A'),
    ('90000000-0000-4000-8000-000000000002',
     'b0000000-0000-4000-8000-0000000000e2',
     'd0000000-0000-4000-8000-000000000001',
     'a0000000-0000-4000-8000-000000000004',
     'entrega', 3, 'a0000000-0000-4000-8000-000000000001', 'QA-E2E-92 entrega inicial B');

insert into public.tenencia_saldos (
    negocio_id, producto_id, revendedor_id, cantidad
) values
    ('b0000000-0000-4000-8000-0000000000e2',
     'd0000000-0000-4000-8000-000000000001',
     'a0000000-0000-4000-8000-000000000003', 2),
    ('b0000000-0000-4000-8000-0000000000e2',
     'd0000000-0000-4000-8000-000000000001',
     'a0000000-0000-4000-8000-000000000004', 3);

-- ----------------------------------------------------------------------------
-- 5. Ventas
-- ----------------------------------------------------------------------------
insert into public.ventas (
    id, user_id, negocio_id, creado_por, cliente_id, fecha, total,
    tipo_pago, frecuencia_cuotas, cantidad_cuotas, estado, notas
) values
    ('e0000000-0000-4000-8000-000000000001',
     'a0000000-0000-4000-8000-000000000003',
     'b0000000-0000-4000-8000-0000000000e2',
     'a0000000-0000-4000-8000-000000000003',
     'c0000000-0000-4000-8000-000000000001',
     now() - interval '10 days', 10000, 'contado', 'mensual', 1, 'activa',
     'QA-E2E-92 S1 venta de Ana'),
    ('e0000000-0000-4000-8000-000000000002',
     'a0000000-0000-4000-8000-000000000004',
     'b0000000-0000-4000-8000-0000000000e2',
     'a0000000-0000-4000-8000-000000000004',
     'c0000000-0000-4000-8000-000000000002',
     now() - interval '9 days', 10000, 'contado', 'mensual', 1, 'activa',
     'QA-E2E-92 S2 venta de Bea'),
    ('e0000000-0000-4000-8000-000000000003',
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     'a0000000-0000-4000-8000-000000000001',
     'c0000000-0000-4000-8000-000000000003',
     now() - interval '8 days', 25000, 'credito', 'mensual', 3, 'activa',
     'QA-E2E-92 S3 devolución parcial/total'),
    ('e0000000-0000-4000-8000-000000000004',
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     'a0000000-0000-4000-8000-000000000001',
     'c0000000-0000-4000-8000-000000000003',
     now() - interval '7 days', 7000, 'contado', 'mensual', 1, 'activa',
     'QA-E2E-92 S4 producto oculto'),
    ('e0000000-0000-4000-8000-000000000005',
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     'a0000000-0000-4000-8000-000000000001',
     'c0000000-0000-4000-8000-000000000003',
     now() - interval '6 days', 4000, 'contado', 'mensual', 1, 'activa',
     'QA-E2E-92 S5 producto inactivo'),
    ('e0000000-0000-4000-8000-000000000006',
     'a0000000-0000-4000-8000-000000000002',
     'b0000000-0000-4000-8000-0000000000e2',
     'a0000000-0000-4000-8000-000000000002',
     'c0000000-0000-4000-8000-000000000003',
     now() - interval '5 days', 10000, 'contado', 'mensual', 1, 'activa',
     'QA-E2E-92 S6 venta de la empleada');

insert into public.venta_items (
    id, user_id, negocio_id, venta_id, producto_id, nombre_producto,
    cantidad, precio_unitario, subtotal
) values
    ('f0000000-0000-4000-8000-000000000001',
     'a0000000-0000-4000-8000-000000000003',
     'b0000000-0000-4000-8000-0000000000e2',
     'e0000000-0000-4000-8000-000000000001',
     'd0000000-0000-4000-8000-000000000001',
     'QA-E2E-92 Perfume Ámbar', 1, 10000, 10000),
    ('f0000000-0000-4000-8000-000000000002',
     'a0000000-0000-4000-8000-000000000004',
     'b0000000-0000-4000-8000-0000000000e2',
     'e0000000-0000-4000-8000-000000000002',
     'd0000000-0000-4000-8000-000000000001',
     'QA-E2E-92 Perfume Ámbar', 1, 10000, 10000),
    ('f0000000-0000-4000-8000-000000000003',
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     'e0000000-0000-4000-8000-000000000003',
     'd0000000-0000-4000-8000-000000000001',
     'QA-E2E-92 Perfume Ámbar', 2, 10000, 20000),
    ('f0000000-0000-4000-8000-000000000004',
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     'e0000000-0000-4000-8000-000000000003',
     'd0000000-0000-4000-8000-000000000002',
     'QA-E2E-92 Crema', 1, 5000, 5000),
    ('f0000000-0000-4000-8000-000000000005',
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     'e0000000-0000-4000-8000-000000000004',
     'd0000000-0000-4000-8000-000000000003',
     'QA-E2E-92 Set oculto', 1, 7000, 7000),
    ('f0000000-0000-4000-8000-000000000006',
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     'e0000000-0000-4000-8000-000000000005',
     'd0000000-0000-4000-8000-000000000004',
     'QA-E2E-92 Producto inactivo', 1, 4000, 4000),
    ('f0000000-0000-4000-8000-000000000007',
     'a0000000-0000-4000-8000-000000000002',
     'b0000000-0000-4000-8000-0000000000e2',
     'e0000000-0000-4000-8000-000000000006',
     'd0000000-0000-4000-8000-000000000001',
     'QA-E2E-92 Perfume Ámbar', 1, 10000, 10000);

-- El stock total lo descuenta la app al vender; el trigger de tenencia NO lo toca.
update public.productos set stock_actual = 5
 where id = 'd0000000-0000-4000-8000-000000000001';
update public.productos set stock_actual = 1
 where id = 'd0000000-0000-4000-8000-000000000002';
update public.productos set stock_actual = 4
 where id = 'd0000000-0000-4000-8000-000000000003';
update public.productos set stock_actual = 0
 where id = 'd0000000-0000-4000-8000-000000000004';

-- ----------------------------------------------------------------------------
-- 6. Cuotas y pagos de S3 (para probar que una devolución no los borra)
-- ----------------------------------------------------------------------------
insert into public.cuotas (
    id, user_id, negocio_id, venta_id, numero_cuota, monto, monto_pagado,
    fecha_vencimiento, estado, fecha_pago
) values
    ('80000000-0000-4000-8000-000000000001',
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     'e0000000-0000-4000-8000-000000000003',
     1, 8333.33, 8333.33, current_date - interval '5 days', 'pagada', now() - interval '5 days'),
    ('80000000-0000-4000-8000-000000000002',
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     'e0000000-0000-4000-8000-000000000003',
     2, 8333.33, 0, current_date + interval '25 days', 'pendiente', null),
    ('80000000-0000-4000-8000-000000000003',
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     'e0000000-0000-4000-8000-000000000003',
     3, 8333.34, 0, current_date + interval '55 days', 'pendiente', null),
    ('80000000-0000-4000-8000-000000000004',
     'a0000000-0000-4000-8000-000000000003',
     'b0000000-0000-4000-8000-0000000000e2',
     'e0000000-0000-4000-8000-000000000001',
     1, 10000, 10000, current_date - interval '3 days', 'pagada', now() - interval '3 days');

insert into public.pagos (
    id, user_id, negocio_id, cuota_id, venta_id, monto, fecha_pago,
    metodo_pago, notas
) values
    ('70000000-0000-4000-8000-000000000001',
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-0000000000e2',
     '80000000-0000-4000-8000-000000000001',
     'e0000000-0000-4000-8000-000000000003',
     8333.33, now() - interval '5 days', 'efectivo', 'QA-E2E-92 pago que no se debe borrar'),
    ('70000000-0000-4000-8000-000000000002',
     'a0000000-0000-4000-8000-000000000003',
     'b0000000-0000-4000-8000-0000000000e2',
     '80000000-0000-4000-8000-000000000004',
     'e0000000-0000-4000-8000-000000000001',
     10000, now() - interval '3 days', 'transferencia', 'QA-E2E-92 pago de venta de Ana');

commit;
