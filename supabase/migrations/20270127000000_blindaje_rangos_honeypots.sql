-- ============================================================================
-- Fase 82 · Validación de rangos en precios/montos y honeypots en formularios
--
-- Refuerza la validación de rangos en precios/montos a nivel de base de datos
-- y prepara el terreno para honeypots en formularios públicos.
-- Idempotente.
-- ============================================================================

-- Validación de rangos en precios/montos en la tabla planes
-- Los precios deben estar en un rango razonable para el mercado argentino
alter table public.planes
  add constraint if not exists planes_precio_usd_rango
  check (precio_usd >= 1000 and precio_usd <= 5000000);

-- Validación de rangos en descuentos (ya existe en fase81, pero reforzamos)
-- Los descuentos deben estar entre 0 y 95%
alter table public.planes
  add constraint if not exists planes_descuentos_rango
  check (
    (descuentos_periodos ->> '30')::numeric between 0 and 95
    and (descuentos_periodos ->> '90')::numeric between 0 and 95
    and (descuentos_periodos ->> '120')::numeric between 0 and 95
    and (descuentos_periodos ->> '180')::numeric between 0 and 95
    and (descuentos_periodos ->> '365')::numeric between 0 and 95
  );

-- Validación de rangos en precios por plazo
alter table public.planes
  add constraint if not exists planes_precios_periodos_rango
  check (
    (precios_periodos ->> '30')::numeric between 1000 and 5000000
    and (precios_periodos ->> '90')::numeric between 1000 and 15000000
    and (precios_periodos ->> '120')::numeric between 1000 and 20000000
    and (precios_periodos ->> '180')::numeric between 1000 and 30000000
    and (precios_periodos ->> '365')::numeric between 1000 and 60000000
  );

-- Validación de rangos en precios de cupones prepago
alter table public.cupones_prepago
  add constraint if not exists cupones_monto_rango
  check (monto_saldo >= 0 and monto_saldo <= 10000000);

alter table public.cupones_prepago
  add constraint if not exists cupones_dias_rango
  check (dias_duracion >= 1 and dias_duracion <= 730);

alter table public.cupones_prepago
  add constraint if not exists cupones_usos_rango
  check (usos_totales >= 1 and usos_totales <= 1000);

-- Validación de rangos en movimientos de billetera
alter table public.billetera_movimientos
  add constraint if not exists billetera_monto_rango
  check (monto >= -10000000 and monto <= 10000000);

-- Comentarios para documentación
comment on constraint planes_precio_usd_rango on public.planes is
  'Precio mensual base debe estar entre 1.000 y 5.000.000 ARS';

comment on constraint planes_descuentos_rango on public.planes is
  'Descuentos por plazo entre 0% y 95%';

comment on constraint planes_precios_periodos_rango on public.planes is
  'Precios por plazo en rangos razonables por duración';

notify pgrst, 'reload schema';