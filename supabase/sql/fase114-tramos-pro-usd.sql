-- ============================================================================
-- GADU Control — Fase 114 · Precios Pro editables en USD
-- ============================================================================
-- Objetivo:
--   * Editar el precio mensual de los 4 tramos Pro en USD + tasa ARS/USD.
--   * Calcular y guardar el ARS cobrable de los PRÓXIMOS cupos.
--   * NO tocar `pro_cupos.precio_ars` ni `suscripciones.precio_pactado_ars`
--     de cupos ya asignados.
--   * Mantener los rangos 1–20 / 21–40 / 41–60 / 61+ fijos.
--
-- Principios:
--   - `pro_tramos` manda para el precio real de cupo.
--   - `planes` queda como precio de lista/fallback, sin sincronización.
--   - El ARS se calcula con USD × tasa ingresada por SuperAdmin.
--   - Si no hay USD configurado, `precio_usd`/`ars_por_usd` quedan null y el
--     contador público sigue mostrando el ARS existente.
--
-- Aditivo e idempotente. No toca zonas protegidas.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 0. Dependencias
-- ----------------------------------------------------------------------------
do $dep$
begin
    if to_regclass('public.pro_tramos') is null
       or to_regclass('public.pro_cupos') is null
       or to_regclass('public.suscripciones') is null then
        raise exception 'Faltan pro_tramos/pro_cupos/suscripciones: aplicá la Fase 111 antes de la 114';
    end if;
    if to_regclass('public.audit_log') is null then
        raise exception 'Falta public.audit_log: aplicá la Fase 110 antes de la 114';
    end if;
    if to_regprocedure('public.es_superadmin()') is null then
        raise exception 'Falta public.es_superadmin(): aplicá la Fase 110 antes de la 114';
    end if;
end
$dep$;

-- ----------------------------------------------------------------------------
-- 1. Columnas nuevas (nullable: no inventar tasa histórica)
-- ----------------------------------------------------------------------------
alter table public.pro_tramos
    add column if not exists precio_usd numeric(12, 2),
    add column if not exists ars_por_usd numeric(12, 4),
    add column if not exists actualizado_en timestamptz not null
        default timezone('utc'::text, now()),
    add column if not exists actualizado_por uuid
        references auth.users(id) on delete set null;

do $constraints$
begin
    if not exists (
        select 1 from pg_constraint
         where conname = 'pro_tramos_precio_usd_rango'
           and conrelid = 'public.pro_tramos'::regclass
    ) then
        alter table public.pro_tramos
            add constraint pro_tramos_precio_usd_rango
            check (precio_usd is null or (precio_usd > 0 and precio_usd <= 100000));
    end if;

    if not exists (
        select 1 from pg_constraint
         where conname = 'pro_tramos_ars_por_usd_rango'
           and conrelid = 'public.pro_tramos'::regclass
    ) then
        alter table public.pro_tramos
            add constraint pro_tramos_ars_por_usd_rango
            check (ars_por_usd is null or (ars_por_usd > 0 and ars_por_usd <= 1000000));
    end if;

    if not exists (
        select 1 from pg_constraint
         where conname = 'pro_tramos_usd_y_tasa_juntos'
           and conrelid = 'public.pro_tramos'::regclass
    ) then
        alter table public.pro_tramos
            add constraint pro_tramos_usd_y_tasa_juntos
            check ((precio_usd is null) = (ars_por_usd is null));
    end if;
end
$constraints$;

comment on column public.pro_tramos.precio_usd is
    'Fase 114: precio mensual comercial en USD del tramo. NULL = aún no configurado.';
comment on column public.pro_tramos.ars_por_usd is
    'Fase 114: tasa ARS por USD usada al guardar el precio del tramo.';
comment on column public.pro_tramos.actualizado_por is
    'Fase 114: superadmin que editó el precio del tramo.';

-- No backfill de USD/tasa: los precios ARS existentes siguen intactos.

-- ----------------------------------------------------------------------------
-- 2. Lectura interna de tramos (solo superadmin)
-- ----------------------------------------------------------------------------
create or replace function public.admin_tramos_pro()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_tramos jsonb;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'tramo', t.tramo,
                       'desde_cupo', t.desde_cupo,
                       'hasta_cupo', t.hasta_cupo,
                       'precio_ars', t.precio_ars,
                       'precio_usd', t.precio_usd,
                       'ars_por_usd', t.ars_por_usd,
                       'etiqueta', t.etiqueta,
                       'actualizado_en', t.actualizado_en,
                       'actualizado_por', t.actualizado_por
                   )
                   order by t.tramo
               ),
               '[]'::jsonb
           )
      into v_tramos
      from public.pro_tramos t;

    return jsonb_build_object('ok', true, 'tramos', v_tramos);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 3. Edición de un tramo (solo superadmin)
-- ----------------------------------------------------------------------------
create or replace function public.admin_guardar_tramo_pro(
    p_tramo integer,
    p_precio_usd numeric,
    p_ars_por_usd numeric,
    p_etiqueta text default null,
    p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_antes   public.pro_tramos%rowtype;
    v_ars     numeric;
    v_usd     numeric := round(coalesce(p_precio_usd, 0), 2);
    v_tasa    numeric := round(coalesce(p_ars_por_usd, 0), 4);
    v_etiqueta text := nullif(btrim(coalesce(p_etiqueta, '')), '');
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_tramo is null or p_tramo < 1 or p_tramo > 4 then
        return jsonb_build_object('ok', false, 'motivo', 'tramo_invalido');
    end if;

    if v_usd <= 0 or v_usd > 100000 then
        return jsonb_build_object('ok', false, 'motivo', 'precio_usd_invalido');
    end if;

    if v_tasa <= 0 or v_tasa > 1000000 then
        return jsonb_build_object('ok', false, 'motivo', 'tasa_invalida');
    end if;

    v_ars := round(v_usd * v_tasa, 2);
    if v_ars < 1000 or v_ars > 5000000 then
        return jsonb_build_object('ok', false, 'motivo', 'precio_ars_invalido');
    end if;

    select * into v_antes
      from public.pro_tramos t
     where t.tramo = p_tramo
     for update;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'tramo_no_existe');
    end if;

    update public.pro_tramos t
       set precio_ars = v_ars,
           precio_usd = v_usd,
           ars_por_usd = v_tasa,
           etiqueta = coalesce(v_etiqueta, t.etiqueta),
           actualizado_en = timezone('utc'::text, now()),
           actualizado_por = auth.uid()
     where t.tramo = p_tramo;

    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, detalle
    ) values (
        auth.uid(),
        (select email from auth.users where id = auth.uid()),
        'tramo_pro_actualizado',
        'pro_tramo',
        p_tramo::text,
        jsonb_build_object(
            'tramo', p_tramo,
            'precio_ars_antes', v_antes.precio_ars,
            'precio_usd_antes', v_antes.precio_usd,
            'ars_por_usd_antes', v_antes.ars_por_usd,
            'precio_ars', v_ars,
            'precio_usd', v_usd,
            'ars_por_usd', v_tasa,
            'etiqueta', coalesce(v_etiqueta, v_antes.etiqueta),
            'motivo', nullif(btrim(coalesce(p_motivo, '')), '')
        )
    );

    return jsonb_build_object(
        'ok', true,
        'tramo', p_tramo,
        'precio_ars', v_ars,
        'precio_usd', v_usd,
        'ars_por_usd', v_tasa,
        'etiqueta', coalesce(v_etiqueta, v_antes.etiqueta)
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 4. Contador público: ARS + USD del próximo cupo
-- ----------------------------------------------------------------------------
create or replace function public.contador_pro_publico()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    with c as (
        select coalesce(
            (select ultimo_numero from public.pro_contador where id),
            0
        ) as ultimo
    ),
    t as (
        select pt.*
          from public.pro_tramos pt
         where pt.tramo = public.tramo_pro((select ultimo from c) + 1)
         limit 1
    )
    select jsonb_build_object(
        'cupos_asignados', c.ultimo,
        'siguiente_cupo', c.ultimo + 1,
        'tramo', public.tramo_pro(c.ultimo + 1),
        'tramo_etiqueta', (
            select tr.etiqueta
              from public.pro_tramos tr
             where tr.tramo = public.tramo_pro(c.ultimo + 1)
        ),
        'tope_tramo', (
            select tr.hasta_cupo
              from public.pro_tramos tr
             where tr.tramo = public.tramo_pro(c.ultimo + 1)
        ),
        'precio_ars', public.precio_tramo_pro(c.ultimo + 1),
        'precio_usd', (select t.precio_usd from t),
        'ars_por_usd', (select t.ars_por_usd from t),
        'altas_7d', (
            select count(*)
              from public.pro_cupos p
             where p.numero is not null
               and p.creado_en >= timezone('utc'::text, now()) - interval '7 days'
        ),
        'altas_total', (
            select count(*)
              from public.pro_cupos p
             where p.numero is not null
        )
    )
    from c;
$fn$;

comment on function public.contador_pro_publico() is
    'Fase 114: cupo/tramo/precio ARS y referencia USD del próximo cupo. Sin PII.';

-- ----------------------------------------------------------------------------
-- 5. Permisos
-- ----------------------------------------------------------------------------
revoke all on function public.admin_tramos_pro() from public, anon;
grant execute on function public.admin_tramos_pro() to authenticated;

revoke all on function public.admin_guardar_tramo_pro(integer, numeric, numeric, text, text)
    from public, anon;
grant execute on function public.admin_guardar_tramo_pro(integer, numeric, numeric, text, text)
    to authenticated;

revoke all on function public.contador_pro_publico() from public;
grant execute on function public.contador_pro_publico() to anon, authenticated;

commit;

notify pgrst, 'reload schema';
