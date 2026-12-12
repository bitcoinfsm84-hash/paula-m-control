-- ============================================================================
-- 621_entitlement_turnos.sql — VERIFICACIÓN LOCAL DE LA FASE 117
-- ============================================================================
-- SOLO PARA .pgtest. No ejecutar en Supabase remoto.
-- Requiere 110–113 + 115.
--
-- Verifica:
--   * contrato y matriz: founder / pro / premium / trial / freemium / vencido
--   * la prueba usa pro_trial_hasta exacto, sin cupos ni precios
--   * el entitlement es read-only: no cierra trials ni toca landing/productos
--   * no expone pagos, precios, cupos ni clientes
--   * permisos: anon no ejecuta; authenticated sí
-- ============================================================================

set client_min_messages = notice;

begin;

do $qa$
declare
    v_user              uuid := gen_random_uuid();
    v_user_sin_negocio  uuid := gen_random_uuid();
    v_negocio           uuid;
    v_plan_freemium     uuid;
    v_plan_pro          uuid;
    v_plan_premium      uuid;
    v_res               jsonb;
    v_trial_hasta       timestamptz;
    v_visible_antes     timestamptz;
    v_landing_antes     boolean;
    v_pausados_antes    bigint;
    v_terminado_antes   timestamptz;
    v_landing_despues   boolean;
    v_pausados_despues  bigint;
    v_terminado_despues timestamptz;
    v_cupos_antes       bigint;
    v_cupos_despues     bigint;
    v_precio_antes      numeric;
    v_precio_despues    numeric;
    v_seg_definer       boolean;
    v_volatilidad       char;
begin
    -- ------------------------------------------------------------------
    -- 0. Fixtures mínimos: usuario, negocio y suscripción automática
    -- ------------------------------------------------------------------
    -- El bootstrap local no siempre trae raw_app_meta_data (Supabase sí).
    execute 'alter table auth.users add column if not exists raw_app_meta_data jsonb default ''{}''::jsonb';

    insert into auth.users (id, email)
    values
        (v_user, 'entitlement-turnos@test.local'),
        (v_user_sin_negocio, 'entitlement-sin-negocio@test.local')
    on conflict (id) do nothing;

    perform set_config('request.jwt.claim.sub', v_user::text, true);

    insert into public.negocios (dueno_id, nombre_negocio, slug)
    values (v_user, 'QA Entitlement Turnos', 'qa-entitlement-turnos-' || left(v_user::text, 8))
    returning id into v_negocio;

    select id into v_plan_freemium from public.planes where codigo = 'freemium' limit 1;
    select id into v_plan_pro from public.planes where codigo = 'pro' limit 1;
    select id into v_plan_premium from public.planes where codigo = 'premium' limit 1;

    if v_plan_freemium is null or v_plan_pro is null or v_plan_premium is null then
        raise exception 'Faltan los planes base freemium/pro/premium (110-113)';
    end if;

    select count(*) into v_cupos_antes
      from public.pro_cupos c
     where c.negocio_id = v_negocio;

    select s.precio_pactado_ars into v_precio_antes
      from public.suscripciones s
     where s.negocio_id = v_negocio;

    -- ------------------------------------------------------------------
    -- 1. Freemium
    -- ------------------------------------------------------------------
    v_res := public.mi_entitlement_turnos();

    if coalesce((v_res->>'ok')::boolean, false) is not true then
        raise exception 'Freemium: ok esperado true: %', v_res;
    end if;
    if (v_res->>'version')::integer <> 1 then
        raise exception 'Versión inesperada: %', v_res->>'version';
    end if;
    if (v_res->>'subject')::uuid <> v_user then
        raise exception 'subject inesperado: %', v_res->>'subject';
    end if;
    if (v_res->>'negocio_id')::uuid <> v_negocio then
        raise exception 'negocio_id inesperado: %', v_res->>'negocio_id';
    end if;
    if (v_res->>'plan') <> 'freemium' then
        raise exception 'Freemium: plan inesperado: %', v_res->>'plan';
    end if;
    if coalesce((v_res->>'pro')::boolean, true) then
        raise exception 'Freemium: pro debe ser false: %', v_res;
    end if;
    if coalesce((v_res->>'trial')::boolean, true) then
        raise exception 'Freemium: trial debe ser false: %', v_res;
    end if;
    if (v_res->>'source') <> 'freemium' then
        raise exception 'Freemium: source inesperado: %', v_res->>'source';
    end if;
    if v_res->>'valid_until' is not null then
        raise exception 'Freemium no debe tener valid_until: %', v_res->>'valid_until';
    end if;
    if not coalesce((v_res->'features'->>'turnos_pro')::boolean, false) is false then
        raise exception 'Freemium: features.turnos_pro debe ser false: %', v_res;
    end if;

    if v_res ? 'precio_pactado_ars'
       or v_res ? 'cupo_numero'
       or v_res ? 'cbu'
       or v_res ? 'pagos'
       or v_res ? 'clientes' then
        raise exception 'El contrato expone campos sensibles: %', v_res;
    end if;

    -- ------------------------------------------------------------------
    -- 2. Founder
    -- ------------------------------------------------------------------
    update public.suscripciones s
       set plan_id = v_plan_freemium,
           es_lifetime = true,
           pro_trial_hasta = null,
           pro_trial_usado = false,
           pro_trial_terminado_en = null
     where s.negocio_id = v_negocio;

    v_res := public.mi_entitlement_turnos();

    if (v_res->>'plan') <> 'founder'
       or coalesce((v_res->>'pro')::boolean, false) is not true
       or coalesce((v_res->>'trial')::boolean, true) is not false
       or (v_res->>'source') <> 'founder'
       or v_res->>'valid_until' is not null
       or not coalesce((v_res->'features'->>'turnos_pro')::boolean, false) then
        raise exception 'Founder mal resuelto: %', v_res;
    end if;

    -- ------------------------------------------------------------------
    -- 3. Pro pago vigente
    -- ------------------------------------------------------------------
    update public.suscripciones s
       set plan_id = v_plan_pro,
           es_lifetime = false,
           estado = 'activo',
           fecha_vencimiento = timezone('utc'::text, now()) + interval '30 days',
           fecha_visible_hasta = timezone('utc'::text, now()) + interval '30 days',
           pro_trial_hasta = null,
           pro_trial_usado = false,
           pro_trial_terminado_en = null
     where s.negocio_id = v_negocio;

    v_res := public.mi_entitlement_turnos();

    if (v_res->>'plan') <> 'pro'
       or coalesce((v_res->>'pro')::boolean, false) is not true
       or coalesce((v_res->>'trial')::boolean, true) is not false
       or (v_res->>'source') <> 'paid'
       or v_res->>'valid_until' is null
       or not coalesce((v_res->'features'->>'turnos_pro')::boolean, false) then
        raise exception 'Pro pago mal resuelto: %', v_res;
    end if;

    -- ------------------------------------------------------------------
    -- 4. Premium pago vigente
    -- ------------------------------------------------------------------
    update public.suscripciones s
       set plan_id = v_plan_premium,
           fecha_vencimiento = timezone('utc'::text, now()) + interval '60 days',
           fecha_visible_hasta = timezone('utc'::text, now()) + interval '60 days'
     where s.negocio_id = v_negocio;

    v_res := public.mi_entitlement_turnos();

    if (v_res->>'plan') <> 'premium'
       or coalesce((v_res->>'pro')::boolean, false) is not true
       or (v_res->>'source') <> 'paid' then
        raise exception 'Premium mal resuelto: %', v_res;
    end if;

    -- ------------------------------------------------------------------
    -- 5. Prueba Pro vigente, con fecha exacta
    -- ------------------------------------------------------------------
    v_trial_hasta := timezone('utc'::text, now()) + interval '15 days';

    update public.suscripciones s
       set plan_id = v_plan_freemium,
           es_lifetime = false,
           estado = 'activo',
           fecha_vencimiento = timezone('utc'::text, now()) + interval '30 days',
           fecha_visible_hasta = timezone('utc'::text, now()) + interval '30 days'
     where s.negocio_id = v_negocio;

    -- El trigger de cambio de plan limpia la prueba; se carga después.
    update public.suscripciones s
       set pro_trial_hasta = v_trial_hasta,
           pro_trial_usado = true,
           pro_trial_terminado_en = null
     where s.negocio_id = v_negocio;

    v_res := public.mi_entitlement_turnos();

    if (v_res->>'plan') <> 'pro'
       or coalesce((v_res->>'pro')::boolean, false) is not true
       or coalesce((v_res->>'trial')::boolean, false) is not true
       or (v_res->>'source') <> 'trial'
       or (v_res->>'valid_until')::timestamptz <> v_trial_hasta
       or (v_res->>'trial_hasta')::timestamptz <> v_trial_hasta
       or not coalesce((v_res->'features'->>'turnos_pro')::boolean, false) then
        raise exception 'Trial vigente mal resuelto: %', v_res;
    end if;

    -- ------------------------------------------------------------------
    -- 6. Prueba vencida: freemium, sin efectos secundarios
    -- ------------------------------------------------------------------
    select s.pro_trial_terminado_en, n.landing_publicada
      into v_terminado_antes, v_landing_antes
      from public.suscripciones s
      join public.negocios n on n.id = s.negocio_id
     where s.negocio_id = v_negocio;

    select count(*) into v_pausados_antes
      from public.productos p
     where p.negocio_id = v_negocio
       and coalesce(p.pausado_por_plan, false);

    update public.suscripciones s
       set pro_trial_hasta = timezone('utc'::text, now()) - interval '1 day'
     where s.negocio_id = v_negocio;

    v_res := public.mi_entitlement_turnos();

    if (v_res->>'plan') <> 'freemium'
       or coalesce((v_res->>'pro')::boolean, true)
       or coalesce((v_res->>'trial')::boolean, true)
       or (v_res->>'source') <> 'trial'
       or (v_res->>'valid_until')::timestamptz >= timezone('utc'::text, now())
       or (v_res->>'trial_hasta')::timestamptz >= timezone('utc'::text, now()) then
        raise exception 'Trial vencido mal resuelto: %', v_res;
    end if;

    select s.pro_trial_terminado_en, n.landing_publicada
      into v_terminado_despues, v_landing_despues
      from public.suscripciones s
      join public.negocios n on n.id = s.negocio_id
     where s.negocio_id = v_negocio;

    select count(*) into v_pausados_despues
      from public.productos p
     where p.negocio_id = v_negocio
       and coalesce(p.pausado_por_plan, false);

    if v_terminado_despues is distinct from v_terminado_antes then
        raise exception 'El entitlement cerró la prueba (no debe escribir): % -> %',
            v_terminado_antes, v_terminado_despues;
    end if;
    if v_landing_despues is distinct from v_landing_antes then
        raise exception 'El entitlement tocó la landing (no debe escribir): % -> %',
            v_landing_antes, v_landing_despues;
    end if;
    if v_pausados_despues <> v_pausados_antes then
        raise exception 'El entitlement tocó productos pausados: % -> %',
            v_pausados_antes, v_pausados_despues;
    end if;

    -- ------------------------------------------------------------------
    -- 7. Pro pago vencido
    -- ------------------------------------------------------------------
    update public.suscripciones s
       set plan_id = v_plan_pro,
           pro_trial_hasta = null,
           pro_trial_usado = false,
           pro_trial_terminado_en = null,
           fecha_visible_hasta = timezone('utc'::text, now()) - interval '1 day',
           fecha_vencimiento = timezone('utc'::text, now()) + interval '9 days'
     where s.negocio_id = v_negocio;

    v_res := public.mi_entitlement_turnos();

    if (v_res->>'plan') <> 'freemium'
       or coalesce((v_res->>'pro')::boolean, true)
       or (v_res->>'source') <> 'paid'
       or v_res->>'valid_until' is null
       or (v_res->>'valid_until')::timestamptz >= timezone('utc'::text, now()) then
        raise exception 'Pro vencido mal resuelto: %', v_res;
    end if;

    -- ------------------------------------------------------------------
    -- 8. Sin sesión y sin negocio
    -- ------------------------------------------------------------------
    perform set_config('request.jwt.claim.sub', '', true);
    v_res := public.mi_entitlement_turnos();
    if (v_res->>'motivo') <> 'sin_sesion' then
        raise exception 'Sin sesión: motivo inesperado: %', v_res;
    end if;

    perform set_config('request.jwt.claim.sub', v_user_sin_negocio::text, true);
    v_res := public.mi_entitlement_turnos();
    if coalesce((v_res->>'ok')::boolean, true)
       or (v_res->>'motivo') <> 'sin_negocio' then
        raise exception 'Sin negocio: respuesta inesperada: %', v_res;
    end if;

    perform set_config('request.jwt.claim.sub', v_user::text, true);

    -- ------------------------------------------------------------------
    -- 9. No se tocaron cupos ni precio pactado
    -- ------------------------------------------------------------------
    -- Se mide justo antes/después de la RPC: los cambios de plan del fixture
    -- pueden asignar un cupo legítimamente, pero la RPC no debe mover nada.
    select count(*) into v_cupos_antes
      from public.pro_cupos c
     where c.negocio_id = v_negocio;

    select s.precio_pactado_ars into v_precio_antes
      from public.suscripciones s
     where s.negocio_id = v_negocio;

    v_res := public.mi_entitlement_turnos();

    select count(*) into v_cupos_despues
      from public.pro_cupos c
     where c.negocio_id = v_negocio;

    select s.precio_pactado_ars into v_precio_despues
      from public.suscripciones s
     where s.negocio_id = v_negocio;

    if v_cupos_despues <> v_cupos_antes then
        raise exception 'El entitlement movió pro_cupos: % -> %',
            v_cupos_antes, v_cupos_despues;
    end if;
    if v_precio_despues is distinct from v_precio_antes then
        raise exception 'El entitlement tocó precio_pactado_ars: % -> %',
            v_precio_antes, v_precio_despues;
    end if;

    -- ------------------------------------------------------------------
    -- 10. Función segura y permisos
    -- ------------------------------------------------------------------
    select p.prosecdef, p.provolatile
      into v_seg_definer, v_volatilidad
      from pg_proc p
     where p.oid = 'public.mi_entitlement_turnos()'::regprocedure;

    if v_seg_definer is not true or v_volatilidad <> 's' then
        raise exception 'La función debe ser stable y security definer: %, %',
            v_seg_definer, v_volatilidad;
    end if;

    if has_function_privilege('anon', 'public.mi_entitlement_turnos()', 'EXECUTE') then
        raise exception 'anon no debe poder ejecutar mi_entitlement_turnos()';
    end if;
    if not has_function_privilege('authenticated', 'public.mi_entitlement_turnos()', 'EXECUTE') then
        raise exception 'authenticated debe poder ejecutar mi_entitlement_turnos()';
    end if;

    raise notice 'TODO OK — 621 entitlement Turnos (read-only, founder/pro/premium/trial/vencido)';
end;
$qa$;

rollback;
