-- ============================================================================
-- FASE 65 — UNIFICACIÓN DE MONEDA A ARS (PLANES / MÉTRICAS SAAS)
-- ============================================================================
-- Los planes, saldos y movimientos de la billetera SaaS venían en USD.
-- A partir de esta fase se guardan en ARS:
--
--   * precio de plan: USD × 1.000  (7 → 7.000, 15 → 15.000, 30 → 30.000)
--   * saldo prepago y movimientos existentes: × 1.000
--
-- La columna histórica `planes.precio_usd` conserva su nombre por
-- compatibilidad, pero desde ahora contiene ARS. Las RPC no cambian: siguen
-- devolviendo `precio_usd` / `mrr_usd` con valores en pesos.
--
-- Se ejecuta UNA sola vez (tabla marcador), así no reconvierte saldos chicos
-- legítimos si la migración se vuelve a correr.
--
-- NO toca gastos, caja ni balance del negocio, ni el motor de sync.
-- ============================================================================

begin;

create table if not exists public.migraciones_aplicadas (
    clave        text primary key,
    aplicada_en  timestamptz not null default now()
);

do $fn$
declare
    v_aplicada boolean;
begin
    select exists(
        select 1 from public.migraciones_aplicadas where clave = 'fase65_ars'
    ) into v_aplicada;

    if v_aplicada then
        return;
    end if;

    update public.planes
       set precio_usd = round(precio_usd * 1000, 2)
     where precio_usd > 0
       and precio_usd < 1000;

    update public.suscripciones
       set saldo_disponible = round(saldo_disponible * 1000, 2)
     where saldo_disponible > 0
       and saldo_disponible < 1000;

    update public.billetera_movimientos
       set monto = round(monto * 1000, 2)
     where abs(monto) > 0
       and abs(monto) < 1000;

    insert into public.migraciones_aplicadas (clave)
    values ('fase65_ars')
    on conflict (clave) do nothing;
end;
$fn$;

comment on column public.planes.precio_usd is
    'Importe del plan en ARS desde Fase 65 (nombre histórico de la columna).';
comment on column public.suscripciones.saldo_disponible is
    'Saldo prepago en ARS desde Fase 65.';
comment on column public.billetera_movimientos.monto is
    'Importe del movimiento de billetera en ARS desde Fase 65.';

notify pgrst, 'reload schema';

commit;
