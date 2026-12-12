-- ============================================================================
-- FASE 118 — ENTITLEMENT POR EMAIL VERIFICADO (GADU Control -> GADU Turnos)
-- ============================================================================
-- Motivo: Control y Turnos tienen Auth SEPARADO. El `auth.users.id` de Turnos
-- no existe en Control, así que `mi_entitlement_turnos()` (que depende de
-- `auth.uid()`) no sirve para un llamado servidor a servidor.
--
-- Esta fase agrega, sin cambiar el contrato:
--
--   1. `_entitlement_turnos_de(p_uid)` — mismo cálculo de la 117, pero con el
--      uid explícito. Interno: no tiene grants.
--   2. `mi_entitlement_turnos()` — pasa a delegar en la 1. Misma respuesta,
--      mismos motivos, mismos grants (lo sigue usando la app de Control).
--   3. `entitlement_turnos_por_email(p_email)` — resuelve email verificado ->
--      `auth.users.id` y devuelve el mismo contrato. Solo `service_role`.
--
-- Reglas:
--   · Solo lectura: no toca suscripciones, cupos, precios, pagos ni clientes.
--   · El email se compara normalizado y exige `email_confirmed_at`.
--   · Sigue sin exponerse precio, cupo, CBU, comprobantes ni clientes.
--   · Idempotente: `create or replace`, sin DROP ni DELETE.
--
-- Depende de 110-113, 115 y 117. Se aplica a mano en el SQL Editor: este repo
-- no ejecuta nada contra Supabase remoto.
-- ============================================================================

begin;

do $dep$
begin
    if to_regclass('public.suscripciones') is null
       or to_regclass('public.planes') is null
       or to_regclass('public.negocios') is null then
        raise exception 'Faltan las tablas base (110-113)';
    end if;

    if to_regprocedure('public.f4_panel_suscripcion_json(uuid)') is null then
        raise exception 'Falta public.f4_panel_suscripcion_json(uuid) (110-113)';
    end if;

    if to_regprocedure('public.mi_entitlement_turnos()') is null then
        raise exception 'Falta public.mi_entitlement_turnos() (117)';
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

-- ----------------------------------------------------------------------------
-- 1 · Cálculo por uid explícito (interno, sin grants)
--
-- Idéntico a la 117, con dos diferencias:
--   · no usa `auth.uid()` (recibe `p_uid`);
--   · resuelve el negocio con la misma regla que `f4_negocio_del_usuario()`
--     (dueño primero, luego membresía activa; el más antiguo).
-- ----------------------------------------------------------------------------
create or replace function public._entitlement_turnos_de(p_uid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio           uuid;
    v_ahora             timestamptz := timezone('utc'::text, now());
    v_plan_codigo       text;
    v_es_lifetime       boolean := false;
    v_pro_trial_hasta   timestamptz;
    v_pro_trial_usado   boolean := false;
    v_fecha_visible     timestamptz;
    v_fecha_vencimiento timestamptz;
    v_plan              text;
    v_pro               boolean := false;
    v_trial             boolean := false;
    v_source            text;
    v_valid_until       timestamptz;
begin
    if p_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select s.id
      into v_negocio
      from (
            select n.id, n.creado_en
              from public.negocios n
             where n.dueno_id = p_uid
            union all
            select n.id, m.creado_en
              from public.miembros_negocio m
              join public.negocios n on n.id = m.negocio_id
             where m.usuario_id = p_uid
               and m.activo
      ) s
     order by s.creado_en, s.id
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    select p.codigo,
           coalesce(su.es_lifetime, false),
           su.pro_trial_hasta,
           coalesce(su.pro_trial_usado, false),
           su.fecha_visible_hasta,
           su.fecha_vencimiento
      into v_plan_codigo,
           v_es_lifetime,
           v_pro_trial_hasta,
           v_pro_trial_usado,
           v_fecha_visible,
           v_fecha_vencimiento
      from public.suscripciones su
      join public.planes p on p.id = su.plan_id
     where su.negocio_id = v_negocio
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
        'subject', p_uid,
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

comment on function public._entitlement_turnos_de(uuid) is
    'FASE 118: cálculo interno del entitlement por uid explícito (sin grants).';

-- Nadie de afuera puede invocarlo: lo usan las dos funciones de abajo.
revoke all on function public._entitlement_turnos_de(uuid)
    from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2 · La RPC de la 117 delega (contrato y motivos sin cambios)
-- ----------------------------------------------------------------------------
create or replace function public.mi_entitlement_turnos()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid uuid := auth.uid();
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    return public._entitlement_turnos_de(v_uid);
end;
$fn$;

comment on function public.mi_entitlement_turnos() is
    'FASE 117/118: entitlement read-only del Plan Pro para GADU Turnos. No expone pagos, precios, cupos ni clientes.';

revoke all on function public.mi_entitlement_turnos() from public, anon;
grant execute on function public.mi_entitlement_turnos() to authenticated;

-- ----------------------------------------------------------------------------
-- 3 · Entitlement por email verificado (solo servidor a servidor)
--
-- Puente entre Auth separados: Turnos manda el email que ya validó en su
-- propio JWT; Control resuelve el uid y devuelve el mismo contrato.
--
-- · Exige `email_confirmed_at` (Google/OAuth lo completa).
-- · Si hay varias filas con el mismo email, toma la más antigua y activa.
-- · Si no hay cuenta o no hay negocio: `ok:false` (Turnos no habilita Pro).
-- · `motivo` usa solo los valores del contrato vigente.
-- ----------------------------------------------------------------------------
create or replace function public.entitlement_turnos_por_email(p_email text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_email text := lower(btrim(coalesce(p_email, '')));
    v_uid   uuid;
begin
    if v_email = ''
       or length(v_email) > 320
       or position('@' in v_email) = 0
       or position(' ' in v_email) > 0 then
        return jsonb_build_object(
            'ok', false,
            'motivo', 'contrato_invalido',
            'error', 'email inválido'
        );
    end if;

    select u.id
      into v_uid
      from auth.users u
     where lower(u.email) = v_email
       and u.email_confirmed_at is not null
       and u.deleted_at is null
     order by u.created_at asc
     limit 1;

    if v_uid is null then
        -- No hay cuenta verificada en Control con ese email: sin vínculo.
        return jsonb_build_object(
            'ok', false,
            'motivo', 'error',
            'error', 'sin_vinculacion'
        );
    end if;

    return public._entitlement_turnos_de(v_uid);
end;
$fn$;

comment on function public.entitlement_turnos_por_email(text) is
    'FASE 118: entitlement de Turnos resuelto por email verificado. Solo service_role; '
    'no expone pagos, precios, cupos, CBU ni clientes.';

-- Doble candado: por defecto Postgres deja EXECUTE a PUBLIC.
revoke all on function public.entitlement_turnos_por_email(text)
    from public, anon, authenticated;
grant execute on function public.entitlement_turnos_por_email(text)
    to service_role;

notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- VERIFICACIÓN (solo lectura, ejecutar después del commit)
-- ============================================================================
-- 1) Grants esperados: solo service_role en la función por email.
-- select p.proname, p.prosecdef,
--        coalesce(array_to_string(p.proacl, ' | '), '(default: PUBLIC)') as acl
--   from pg_proc p
--  where p.pronamespace = 'public'::regnamespace
--    and p.proname in ('_entitlement_turnos_de',
--                      'mi_entitlement_turnos',
--                      'entitlement_turnos_por_email');
--
-- 2) La RPC vieja sigue igual para una cuenta real (con sesión de Control):
-- select public.mi_entitlement_turnos();
--
-- 3) Email verificado (desde el SQL Editor, que corre como service_role):
-- select public.entitlement_turnos_por_email('cuenta-de-prueba@gmail.com');
--    Esperado: version 1, plan/pro/source/valid_until/trial_hasta/features.
--
-- 4) Email inexistente: devuelve ok:false, error 'sin_vinculacion'.
-- 5) Email con mayúsculas o espacios: devuelve el mismo resultado (normaliza).
-- ============================================================================
