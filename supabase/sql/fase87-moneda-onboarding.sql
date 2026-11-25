-- ============================================================================
-- Fase 87 · Moneda confirmada en los primeros pasos
--
-- La moneda del negocio nace con default 'ARS' (Fase 85), pero eso no
-- distingue "default" de "elegida por la dueña". Esta fase agrega el momento
-- de confirmación para mostrar un paso obligatorio antes de cargar catálogo u
-- operación.
--
-- - Aditiva e idempotente: sólo agrega una columna nullable.
-- - Backfill: los negocios que ya existen al aplicar la fase no ven el paso.
-- - Sin RPC nueva ni tabla nueva: se actualiza con el UPDATE de la dueña.
-- ============================================================================

alter table public.negocios
  add column if not exists moneda_confirmada_en timestamptz;

comment on column public.negocios.moneda_confirmada_en is
  'Fase 87: cuándo la dueña confirmó la moneda en sus primeros pasos (null = pendiente).';

-- Los negocios existentes ya operan: se marcan como confirmados para no
-- interrumpirlos. Los que se creen después quedan en null y ven el paso.
update public.negocios
   set moneda_confirmada_en = coalesce(moneda_confirmada_en, timezone('utc', now()))
 where moneda_confirmada_en is null;

notify pgrst, 'reload schema';
