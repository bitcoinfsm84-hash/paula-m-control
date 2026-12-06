-- ============================================================================
-- Fase 82.1 · Permitir el plan Freemium en las restricciones de precios
--
-- Fase 81 actualiza `precios_periodos` en todos los planes. El plan Freemium
-- tiene `precio_usd = 0`, por lo que sus períodos quedan en 0 y no pueden
-- cumplir los mínimos de $1.000 pensados para planes pagos.
--
-- Esta migración conserva los rangos para los planes pagos, pero permite
-- explícitamente `precio_usd = 0` (Freemium).
-- ============================================================================

begin;

-- Precio base: 0 para Freemium; rango comercial desde $1.000 para el resto.
alter table public.planes
  drop constraint if exists planes_precio_usd_rango;

alter table public.planes
  add constraint planes_precio_usd_rango
  check (
    precio_usd = 0
    or (precio_usd between 1000 and 5000000)
  );

-- Precios por período: Freemium no necesita cumplir los mínimos.
alter table public.planes
  drop constraint if exists planes_precios_periodos_rango;

alter table public.planes
  add constraint planes_precios_periodos_rango
  check (
    precio_usd = 0
    or (
      (precios_periodos ->> '30')::numeric between 1000 and 5000000
      and (precios_periodos ->> '90')::numeric between 1000 and 15000000
      and (precios_periodos ->> '120')::numeric between 1000 and 20000000
      and (precios_periodos ->> '180')::numeric between 1000 and 30000000
      and (precios_periodos ->> '365')::numeric between 1000 and 60000000
    )
  );

comment on constraint planes_precio_usd_rango on public.planes is
  'Precio mensual base 0 (Freemium) o entre 1.000 y 5.000.000 ARS';

comment on constraint planes_precios_periodos_rango on public.planes is
  'Precios por plazo en rangos razonables; Freemium puede estar en 0';

commit;

notify pgrst, 'reload schema';
