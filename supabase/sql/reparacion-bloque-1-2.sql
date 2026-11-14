-- ============================================================================
-- Reparación Bloques 1 y 2 — Cierre de caja, sobrepagos y sincronización
-- Ejecutar en el SQL Editor de Supabase, en este orden. Es idempotente.
-- No borra datos: solo completa columnas y te muestra qué revisar.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0) DRY RUN: estado antes de tocar nada
-- ---------------------------------------------------------------------------

-- Cierres con auditoría incompleta (columna agregada después de crearlos).
SELECT
    count(*) FILTER (WHERE creado_por IS NULL) AS sin_creado_por,
    count(*) FILTER (WHERE estado IS NULL)     AS sin_estado,
    count(*)                                   AS total
FROM public.cash_closures;

-- Cierres huérfanos: user_id que ya no existe en auth.users.
-- (Si aparece algo acá, ese cierre no lo puede ver nadie por RLS.)
SELECT cc.id, cc.user_id, cc.fecha
FROM public.cash_closures cc
LEFT JOIN auth.users u ON u.id = cc.user_id
WHERE u.id IS NULL
LIMIT 50;

-- Cuotas cuyo total pagado supera su monto: síntoma del bug de sobrepago.
SELECT
    c.id              AS cuota_id,
    c.venta_id,
    c.numero_cuota,
    c.monto,
    COALESCE(SUM(p.monto), 0) AS total_pagos
FROM public.cuotas c
JOIN public.pagos p ON p.cuota_id = c.id
GROUP BY c.id, c.venta_id, c.numero_cuota, c.monto
HAVING COALESCE(SUM(p.monto), 0) > c.monto + 0.01
ORDER BY (COALESCE(SUM(p.monto), 0) - c.monto) DESC
LIMIT 100;

-- ---------------------------------------------------------------------------
-- 1) BACKFILL: columnas de auditoría del cierre
-- ---------------------------------------------------------------------------

UPDATE public.cash_closures
   SET creado_por = user_id
 WHERE creado_por IS NULL;

UPDATE public.cash_closures
   SET estado = 'cerrado'
 WHERE estado IS NULL;

-- ---------------------------------------------------------------------------
-- 2) VERIFICACIÓN: un solo cierre por día y cuenta
-- ---------------------------------------------------------------------------

-- Duplicados (no deberían existir: hay UNIQUE(user_id, fecha)).
SELECT user_id, fecha, count(*) AS cierres
FROM public.cash_closures
GROUP BY user_id, fecha
HAVING count(*) > 1;

-- ---------------------------------------------------------------------------
-- 3) OPCIONAL (comentado): recalcular monto_pagado desde pagos
--
-- Solo si querés alinear cuotas con el detalle de pagos. Hacelo DESPUÉS de
-- exportar un respaldo. Recorre todas las cuotas, así que es pesado.
-- ---------------------------------------------------------------------------

-- UPDATE public.cuotas c
--    SET monto_pagado = LEAST(
--            c.monto,
--            COALESCE((SELECT SUM(p.monto) FROM public.pagos p WHERE p.cuota_id = c.id), 0)
--        )
--  WHERE c.monto_pagado IS DISTINCT FROM LEAST(
--            c.monto,
--            COALESCE((SELECT SUM(p.monto) FROM public.pagos p WHERE p.cuota_id = c.id), 0)
--        );

-- Después de eso, sincronizá el estado de las cuotas:
-- UPDATE public.cuotas
--    SET estado = CASE
--            WHEN monto_pagado >= monto - 0.01 THEN 'pagada'::public.estado_cuota
--            ELSE 'pendiente'::public.estado_cuota
--        END
--  WHERE estado <> CASE
--            WHEN monto_pagado >= monto - 0.01 THEN 'pagada'::public.estado_cuota
--            ELSE 'pendiente'::public.estado_cuota
--        END;

-- ---------------------------------------------------------------------------
-- 4) NOTA SOBRE LOS SOBREPAGOS HISTÓRICOS
--
-- El bug viejo grababa en `pagos.monto` el importe entregado, no el imputado.
-- Corregir eso automáticamente es peligroso: son registros de plata cobrada.
-- Lo que corresponde:
--   1. Correr la consulta de "cuotas con total_pagos > monto" de arriba.
--   2. Si el sobrante existe, ajustar a mano el pago puntual (o dejarlo
--      documentado como "vuelto entregado").
-- A partir de esta versión la app ya no puede generar esos registros.
-- ---------------------------------------------------------------------------
