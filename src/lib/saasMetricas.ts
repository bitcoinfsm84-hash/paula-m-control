/** Cálculos puros de unit economics para el panel de inversores. */

export type SaludMetrica = "positive" | "warning" | "negative" | "neutral";

export interface EntradaUnitEconomics {
  mrrUsd: number;
  activos: number;
  vencidos: number;
  total: number;
  cacUsd: number;
}

export interface UnitEconomics {
  mrrUsd: number;
  arrUsd: number;
  churnPct: number;
  ticketPromedioUsd: number;
  mesesRetencion: number;
  ltvUsd: number;
  cacUsd: number;
  ltvCac: number | null;
  saludChurn: SaludMetrica;
  saludLtv: SaludMetrica;
}

function noNegativo(valor: number): number {
  return Number.isFinite(valor) ? Math.max(0, valor) : 0;
}

export function calcularUnitEconomics({
  mrrUsd,
  activos,
  vencidos,
  total,
  cacUsd,
}: EntradaUnitEconomics): UnitEconomics {
  const mrr = noNegativo(mrrUsd);
  const activosSeguro = Math.max(0, Math.trunc(activos));
  const vencidosSeguro = Math.max(0, Math.trunc(vencidos));
  const totalSeguro = Math.max(0, Math.trunc(total));
  const cac = noNegativo(cacUsd);

  const churnPct = totalSeguro > 0 ? (vencidosSeguro / totalSeguro) * 100 : 0;
  const ticketPromedioUsd = activosSeguro > 0 ? mrr / activosSeguro : 0;
  const mesesRetencion =
    churnPct > 0 ? Math.min(24, Math.max(1, 100 / churnPct)) : 12;
  const ltvUsd = ticketPromedioUsd * mesesRetencion;
  const ltvCac = cac > 0 ? ltvUsd / cac : null;

  const saludChurn: SaludMetrica =
    churnPct <= 5 ? "positive" : churnPct <= 10 ? "warning" : "negative";
  const saludLtv: SaludMetrica =
    ltvCac === null
      ? "neutral"
      : ltvCac >= 3
        ? "positive"
        : ltvCac >= 1
          ? "warning"
          : "negative";

  return {
    mrrUsd: mrr,
    arrUsd: mrr * 12,
    churnPct,
    ticketPromedioUsd,
    mesesRetencion,
    ltvUsd,
    cacUsd: cac,
    ltvCac,
    saludChurn,
    saludLtv,
  };
}
