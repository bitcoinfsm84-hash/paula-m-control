-- ============================================================================
-- FASE 71 — REPROGRAMACIÓN DE CUOTAS E HISTORIAL DE ACUERDOS
-- ============================================================================
-- Aditivo e idempotente:
--   * cuotas.nota_promesa: nota corta del acuerdo (máx. 120).
--   * cuotas.reprogramada_en: timestamp del último cambio de fecha.
--   * cuotas.historial_reprogramaciones: JSON array con cada evento
--     {id, fecha_original, fecha_nueva, nota, reprogramada_en, reprogramada_por}.
--
-- Se guarda en la misma fila de `cuotas` para que el motor de sync existente
-- lo suba como un UPDATE normal. No toca gastos, caja, balance ni sync.
-- ============================================================================

begin;

alter table public.cuotas
    add column if not exists nota_promesa text;
alter table public.cuotas
    add column if not exists reprogramada_en timestamptz;
alter table public.cuotas
    add column if not exists historial_reprogramaciones jsonb not null default '[]'::jsonb;

do $f71$
begin
    if not exists (
        select 1 from pg_constraint
         where conrelid = 'public.cuotas'::regclass
           and conname = 'cuotas_nota_promesa_largo'
    ) then
        alter table public.cuotas
            add constraint cuotas_nota_promesa_largo
            check (nota_promesa is null or char_length(btrim(nota_promesa)) <= 120)
            not valid;
    end if;

    if not exists (
        select 1 from pg_constraint
         where conrelid = 'public.cuotas'::regclass
           and conname = 'cuotas_historial_array'
    ) then
        alter table public.cuotas
            add constraint cuotas_historial_array
            check (jsonb_typeof(historial_reprogramaciones) = 'array')
            not valid;
    end if;
end;
$f71$;

comment on column public.cuotas.nota_promesa is
    'Nota corta de acuerdo/promesa de pago (máx. 120 caracteres).';
comment on column public.cuotas.reprogramada_en is
    'Última reprogramación de la fecha de vencimiento.';
comment on column public.cuotas.historial_reprogramaciones is
    'Array JSON de reprogramaciones: fecha original, nueva fecha, nota y auditoría.';

notify pgrst, 'reload schema';

commit;
