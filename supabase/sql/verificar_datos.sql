-- ============================================================================
-- PAULA M CONTROL — VERIFICACIÓN DE DATOS EN SUPABASE (SOLO LECTURA)
-- ============================================================================
-- Ejecutar en Supabase → SQL Editor.
-- No modifica nada: solo consulta.
--
-- Interpretación rápida:
--   - Si todo da 0 → los datos nunca llegaron a Supabase (modo local / sin sesión).
--   - Si hay filas pero la app se ve vacía → revisar cuenta/sesión/RLS.
--   - Si hay clientes pero no ventas/cuotas/pagos → sincronización parcial.
-- ============================================================================

-- 1) Resumen de filas por tabla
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
order by tabla;

-- 2) Filas por usuario (para saber a qué cuenta pertenecen)
select
  u.email,
  c.user_id,
  count(distinct c.id) as clientes,
  count(distinct p.id) as productos,
  count(distinct v.id) as ventas
from auth.users u
left join public.clientes c on c.user_id = u.id
left join public.productos p on p.user_id = u.id
left join public.ventas v on v.user_id = u.id
group by u.email, c.user_id
order by u.email nulls last;

-- 3) Usuarios de Auth (incluye cuentas de prueba y si confirmaron email)
select
  id,
  email,
  email_confirmed_at,
  created_at,
  last_sign_in_at
from auth.users
order by created_at desc;

-- 4) Perfiles
select
  p.id,
  u.email,
  p.nombre,
  p.negocio_nombre,
  p.telefono,
  p.created_at
from public.profiles p
left join auth.users u on u.id = p.id
order by p.created_at desc;

-- 5) Últimas ventas (si hay, la nube tiene ventas)
select
  v.id,
  u.email,
  v.fecha,
  v.total,
  v.estado,
  v.cantidad_cuotas,
  v.frecuencia_cuotas,
  v.cliente_id,
  v.created_at
from public.ventas v
left join auth.users u on u.id = v.user_id
order by v.created_at desc
limit 20;

-- 6) Últimos pagos (si hay, la nube tiene cobros)
select
  p.id,
  u.email,
  p.monto,
  p.fecha_pago,
  p.metodo_pago,
  p.cuota_id,
  p.venta_id,
  p.comprobante_numero,
  p.created_at
from public.pagos p
left join auth.users u on u.id = p.user_id
order by p.created_at desc
limit 20;

-- 7) Clientes y productos cargados (para ver nombres/fechas)
select id, user_id, nombre, telefono, activo, created_at
from public.clientes
order by created_at desc
limit 20;

select id, user_id, nombre, precio_venta, stock_actual, activo, created_at
from public.productos
order by created_at desc
limit 20;

-- 8) RLS activo en las tablas de negocio
select
  schemaname,
  tablename,
  rowsecurity as rls_activo
from pg_tables
where schemaname = 'public'
  and tablename in (
    'clientes', 'productos', 'ventas', 'venta_items', 'cuotas', 'pagos', 'profiles'
  )
order by tablename;

-- 9) Políticas RLS existentes (no se deben borrar)
select
  schemaname,
  tablename,
  policyname,
  cmd,
  roles,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- 10) ¿Existe tabla de gastos o cola de sync en Supabase?
--     La app actual no las tiene: la cola vive en IndexedDB, no en Supabase.
select
  to_regclass('public.gastos') as tabla_gastos,
  to_regclass('public.sync_queue') as tabla_sync_queue;

-- 11) Tablas que existen realmente en public
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_type = 'BASE TABLE'
order by table_name;
