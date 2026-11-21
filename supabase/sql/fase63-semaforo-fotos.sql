-- ============================================================================
-- FASE 63 — SEMÁFORO INTERNO DE FOTOS
-- ============================================================================
-- Estado manual de revisión de fotos por producto (sólo editor interno):
--   * `foto_estado`: NULL = automático, o 'rojo' | 'amarillo' | 'verde'.
--   * `foto_actualizada_en`: cuándo se subió/cambió la foto desde la app.
--
-- Reglas automáticas en el cliente:
--   * sin foto                     → rojo
--   * foto previa sin timestamp    → amarillo
--   * foto subida/cambiada         → verde
--   * manual rojo/amarillo/verde   → gana sobre lo automático
--
-- Las RPC públicas NO exponen estas columnas (siguen con su lista explícita
-- de campos). No toca contabilidad ni el motor de sync.
--
-- IDEMPOTENTE.
-- ============================================================================

begin;

alter table public.productos
    add column if not exists foto_estado text;

alter table public.productos
    add column if not exists foto_actualizada_en timestamptz;

alter table public.productos
    drop constraint if exists productos_foto_estado_valido;
alter table public.productos
    add constraint productos_foto_estado_valido
    check (
        foto_estado is null
        or foto_estado in ('rojo', 'amarillo', 'verde')
    );

comment on column public.productos.foto_estado is
    'Semáforo interno de fotos: NULL automático, o rojo/amarillo/verde manual.';
comment on column public.productos.foto_actualizada_en is
    'Fecha en que se subió/cambió la foto desde la app (para el verde automático).';

notify pgrst, 'reload schema';

commit;
