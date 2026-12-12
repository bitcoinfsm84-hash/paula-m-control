-- ============================================================================
-- FASE 117 — ENTITLEMENT READ-ONLY PARA GADU TURNOS
-- ============================================================================
-- Expone el Plan Pro efectivo de GADU Control a GADU Turnos sin compartir
-- bases ni datos de negocio.
--
-- Reglas:
--   * Solo lectura: no toca suscripciones, cupos, precios, pagos ni clientes.
--   * No modifica planes, pro_cupos ni suscripcion_pagos.
--   * Founder -> founder vitalicio.
--   * Prueba Pro -> pro + trial + valid_until = pro_trial_hasta exacto.
--   * Pro/Premium vencidos -> freemium para el consumidor.
--   * Sin datos de pago, precios, cupos, CBU ni clientes.
--
-- Depende de 110–113 y de la 115 (columnas pro_trial_*). No se ejecuta contra
-- Supabase remoto desde este repo: se aplica manualmente cuando corresponda.
-- ============================================================================

begin;

do $dep$
begin
    if to_regclass('public.suscripciones') is null
       or to_regclass('public.planes') is null then
        raise exception 'Faltan las tablas de suscripciones/planes (110-113)';
    end if;

    if to_regprocedure('public.f4_negocio_del_usuario()') is null then
        raise exception 'Falta public.f4_negocio_del_usuario() (110-113)';
    end if;

    if not exists (
        select 1
          from information_schema.columns
         where table_schema = 'public'
           and table_name = 'suscripciones'
           and column_name = 'pro_trial_hasta'
    ) or not exists (
        select 1
          from information_schema.columns
         where table_schema = 'public'
           and table_name = 'suscripciones'
           and column_name = 'pro_trial_usado'
    ) then
        raise exception 'Falta la 115: columnas pro_trial_hasta/pro_trial_usado';
    end if;
end
$dep$;

create or replace function public.mi_entitlement_turnos()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid              uuid := auth.uid();
    v_negocio          uuid;
    v_ahora            timestamptz := timezone('utc'::text, now());
    v_plan_codigo      text;
    v_es_lifetime      boolean := false;
    v_pro_trial_hasta  timestamptz;
    v_pro_trial_usado  boolean := false;
    v_fecha_visible    timestamptz;
    v_fecha_vencimiento timestamptz;
    v_plan             text;
    v_pro              boolean := false;
    v_trial            boolean := false;
    v_source           text;
    v_valid_until      timestamptz;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_negocio := public.f4_negocio_del_usuario();
    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    select p.codigo,
           coalesce(s.es_lifetime, false),
           s.pro_trial_hasta,
           coalesce(s.pro_trial_usado, false),
           s.fecha_visible_hasta,
           s.fecha_vencimiento
      into v_plan_codigo,
           v_es_lifetime,
           v_pro_trial_hasta,
           v_pro_trial_usado,
           v_fecha_visible,
           v_fecha_vencimiento
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.negocio_id = v_negocio
     limit 1;

    if not found then
        return jsonb_build_object(
            'ok', false,
            'motivo', 'sin_negocio',
            'error', 'El negocio no tiene una suscripción asociada.'
        );
    end if;

    if v_es_lifetime then
        v_plan := 'founder';
        v_pro := true;
        v_trial := false;
        v_source := 'founder';
        v_valid_until := null;
    elsif v_plan_codigo in ('pro', 'premium') then
        -- Un plan pago manda sobre cualquier resto de prueba.
        v_source := 'paid';
        v_valid_until := coalesce(v_fecha_visible, v_fecha_vencimiento);
        if v_valid_until is not null and v_valid_until > v_ahora then
            v_plan := v_plan_codigo;
            v_pro := true;
            v_trial := false;
        else
            v_plan := 'freemium';
            v_pro := false;
            v_trial := false;
        end if;
    elsif v_pro_trial_hasta is not null then
        -- La prueba conserva plan_id Freemium; se reconoce por su fecha.
        v_source := 'trial';
        v_valid_until := v_pro_trial_hasta;
        if v_pro_trial_usado and v_pro_trial_hasta > v_ahora then
            v_plan := 'pro';
            v_pro := true;
            v_trial := true;
        else
            v_plan := 'freemium';
            v_pro := false;
            v_trial := false;
        end if;
    else
        v_plan := 'freemium';
        v_pro := false;
        v_trial := false;
        v_source := 'freemium';
        v_valid_until := null;
    end if;

    return jsonb_build_object(
        'ok', true,
        'version', 1,
        'subject', v_uid,
        'negocio_id', v_negocio,
        'plan', v_plan,
        'pro', v_pro,
        'trial', v_trial,
        'source', v_source,
        'valid_until', v_valid_until,
        'trial_hasta', case
            when v_source = 'trial' then v_valid_until
            else null
        end,
        'features', jsonb_build_object('turnos_pro', v_pro),
        'issued_at', v_ahora
    );
end;
$fn$;

comment on function public.mi_entitlement_turnos() is
    'FASE 117: entitlement read-only del Plan Pro para GADU Turnos. No expone pagos, precios, cupos ni clientes.';

revoke all on function public.mi_entitlement_turnos() from public, anon;
grant execute on function public.mi_entitlement_turnos() to authenticated;

notify pgrst, 'reload schema';

commit;
