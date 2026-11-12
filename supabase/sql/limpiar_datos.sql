-- ============================================================================
-- PAULA M CONTROL — LIMPIEZA DE DATOS DE NEGOCIO
-- ============================================================================
-- Deja la app en CERO: 0 clientes, 0 productos, 0 ventas, 0 cuotas, 0 pagos.
--
-- NO toca:
--   - la estructura de las tablas;
--   - las políticas RLS;
--   - el bucket de Storage;
--   - auth.users (las cuentas para iniciar sesión);
--   - public.profiles (el perfil de la dueña).
--
-- Los IDs son UUID: no hay secuencias numéricas que "reiniciar". El
-- RESTART IDENTITY es inofensivo y queda por si alguna tabla usara serial.
--
-- Ejecutar UNA sola vez en Supabase → SQL Editor.
-- Hacer backup antes si hubiera datos reales.
-- ============================================================================

begin;

truncate table
  public.pagos,
  public.cuotas,
  public.venta_items,
  public.ventas,
  public.clientes,
  public.productos
restart identity cascade;

-- La app no tiene tabla de gastos; si en el futuro se agrega, esta bloque la
-- limpia sin fallar cuando todavía no existe.
do $$
begin
  if to_regclass('public.gastos') is not null then
    execute 'truncate table public.gastos restart identity cascade';
  end if;
end;
$$;

commit;

-- ----------------------------------------------------------------------------
-- Verificación (debería devolver 0 en todas las filas)
-- ----------------------------------------------------------------------------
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
select 'pagos', count(*) from public.pagos;
