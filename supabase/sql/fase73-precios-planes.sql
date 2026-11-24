-- ============================================================================
-- FASE 73 — PRECIOS DE LOS PLANES (ARS, piso USD 25)
-- ============================================================================
-- Sube el tarifario de los tres planes por encima de USD 25 por negocio/mes.
--
-- Situación previa (Fase 65 convirtió USD → ARS ×1.000):
--   Emprendedor  $ 7.000    Equipo  $ 15.000    Mayorista  $ 30.000
-- Tarifario nuevo (referencia USD 50 / 100 / 150 a $1.000):
--   Emprendedor  $ 50.000   Equipo  $ 100.000   Mayorista  $ 150.000
--
-- Notas importantes:
--   * La columna `planes.precio_usd` conserva su nombre histórico, pero desde
--     la Fase 65 contiene PESOS. Acá se escribe en ARS.
--   * Solo SUBE el precio (`where precio_usd < nuevo`): si el superadmin ya
--     cargó un valor mayor a mano, no se pisa. Es idempotente.
--   * NO toca límites (`limite_empleados` / `limite_revendedores`), ni
--     suscripciones, ni saldos prepagos, ni movimientos de billetera.
--   * NO toca gastos, caja, balance, datos de negocio ni el motor de sync.
--   * Los negocios con licencia Founder/Lifetime no cambian: no pagan plan.
--
-- Copia formal (idéntica): supabase/migrations/20270118000000_precios_planes.sql
-- ============================================================================

begin;

-- Emprendedor
update public.planes
   set precio_usd = 50000,
       actualizado_en = timezone('utc'::text, now())
 where nombre = 'Emprendedor'
   and precio_usd < 50000;

-- Equipo
update public.planes
   set precio_usd = 100000,
       actualizado_en = timezone('utc'::text, now())
 where nombre = 'Equipo'
   and precio_usd < 100000;

-- Mayorista
update public.planes
   set precio_usd = 150000,
       actualizado_en = timezone('utc'::text, now())
 where nombre = 'Mayorista'
   and precio_usd < 150000;

notify pgrst, 'reload schema';

commit;

-- ----------------------------------------------------------------------------
-- Verificación (no modifica nada): los tres planes deben superar $ 25.000.
-- ----------------------------------------------------------------------------
select nombre,
       precio_usd,
       limite_empleados,
       limite_revendedores
  from public.planes
 order by precio_usd asc;
