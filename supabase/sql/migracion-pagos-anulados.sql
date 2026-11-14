-- ============================================================================
-- Migración ADITIVA: anulación lógica de pagos (soft delete)
-- ============================================================================
-- Seguro en producción: solo agrega columnas e índices.
-- No borra ni modifica datos existentes.
--
-- Qué habilita: que "Anular pago" deje de borrar la fila en Supabase y pase a
-- marcarla con `anulado_en`. Los pagos anulados se conservan para auditoría y
-- quedan excluidos de saldos, totales y cierre de caja.
--
-- Ejecutar UNA vez en Supabase → SQL Editor.
-- ============================================================================

ALTER TABLE public.pagos
    ADD COLUMN IF NOT EXISTS anulado_en TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS anulado_por UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- Índice parcial: acelera los totales del día sin cargar los anulados.
CREATE INDEX IF NOT EXISTS idx_pagos_vigentes_fecha
    ON public.pagos (user_id, fecha_pago)
    WHERE anulado_en IS NULL;

COMMENT ON COLUMN public.pagos.anulado_en IS
    'Soft delete: si tiene fecha, el pago no cuenta en saldos, totales ni cierre de caja.';

COMMENT ON COLUMN public.pagos.anulado_por IS
    'Usuario que anuló el pago (auditoría).';

-- Verificación: los pagos existentes quedan vigentes (anulado_en NULL).
SELECT
    count(*)                                        AS pagos_totales,
    count(*) FILTER (WHERE anulado_en IS NULL)      AS vigentes,
    count(*) FILTER (WHERE anulado_en IS NOT NULL)  AS anulados
FROM public.pagos;
