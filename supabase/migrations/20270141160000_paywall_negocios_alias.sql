-- ============================================================================
-- GADU Control — Fase 110 · Blindaje del paywall y auditoría de cobro
-- ============================================================================
-- Objetivo:
--   1. Un admin de negocio NO puede cambiar plan_pro / plan_codigo /
--      landing_publicada por PostgREST: solo las RPC SECURITY DEFINER.
--   2. Toda modificación de los datos de cobro queda auditada con actor.
--   3. Dejar preparado el alias efectivo en la billetera legacy.
--
-- Aditivo e idempotente. NO toca la fase 101 (tests de igualdad SQL↔migración).
-- No toca zonas protegidas (gastos, caja, balance, syncEngine, /productos).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 0. Dependencias mínimas
-- ----------------------------------------------------------------------------
do $dep$
begin
    if to_regclass('public.negocios') is null
       or to_regclass('public.suscripciones') is null
       or to_regclass('public.planes') is null then
        raise exception 'Faltan negocios/suscripciones/planes: aplicá la fase 4 y la fase 98 antes de la 110';
    end if;
    if to_regclass('public.audit_log') is null then
        raise exception 'Falta public.audit_log: aplicá supabase/sql/reparar-superadmin.sql antes de la 110';
    end if;
    if to_regclass('public.configuracion_plataforma') is null then
        raise exception 'Falta configuracion_plataforma: aplicá la fase 101 antes de la 110';
    end if;
end
$dep$;

-- ----------------------------------------------------------------------------
-- 1. UPDATE por columna en `negocios`
-- ----------------------------------------------------------------------------
-- RLS protege filas, no columnas. Un `update negocios set plan_pro = true`
-- pasaba la política del admin y publicaba la landing sin pagar. Se revoca el
-- UPDATE de tabla y se conceden solo las columnas que la app edita de verdad.
revoke update on public.negocios from public, authenticated;

do $grants$
declare
    v_columna record;
begin
    for v_columna in
        select column_name
          from information_schema.columns
         where table_schema = 'public'
           and table_name = 'negocios'
           and column_name in (
               'nombre_negocio', 'telefono', 'logo_url', 'tema_catalogo',
               'modo_catalogo', 'instagram_url', 'envios_texto', 'moneda',
               'moneda_confirmada_en', 'actualizado_en'
           )
    loop
        execute format(
            'grant update (%I) on public.negocios to authenticated',
            v_columna.column_name
        );
    end loop;
end
$grants$;

-- ----------------------------------------------------------------------------
-- 2. Reconciliación previa (antes de crear el trigger)
-- ----------------------------------------------------------------------------
-- Corrige el drift histórico entre `negocios.plan_pro` y la suscripción real.
-- Se ejecuta con auth.uid() nulo (SQL Editor / migración) y el trigger todavía
-- no existe. Deja auditoría normal de `trg_audit_negocios`.
update public.negocios n
   set plan_pro = (coalesce(s.es_lifetime, false) or coalesce(p.libera_landing, false)),
       plan_codigo = coalesce(p.codigo, 'freemium'),
       landing_publicada = case
           when coalesce(s.es_lifetime, false) or coalesce(p.libera_landing, false)
               then n.landing_publicada
           else false
       end
  from public.suscripciones s
  join public.planes p on p.id = s.plan_id
 where s.negocio_id = n.id
   and (
       n.plan_pro is distinct from (coalesce(s.es_lifetime, false) or coalesce(p.libera_landing, false))
       or n.plan_codigo is distinct from coalesce(p.codigo, 'freemium')
       or (
           not (coalesce(s.es_lifetime, false) or coalesce(p.libera_landing, false))
           and n.landing_publicada
       )
   );

-- ----------------------------------------------------------------------------
-- 3. Trigger de consistencia (defensa en profundidad)
-- ----------------------------------------------------------------------------
-- Regla: subir a Pro exige suscripción que lo respalde; bajar siempre se puede
-- (reembolsos y bajas). Un superadmin puede forzar el valor para soporte.
create or replace function public.proteger_plan_negocio()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_permitido_pro boolean := false;
    v_codigo        text := 'freemium';
    v_vigente       boolean := false;
begin
    -- Nada que validar si el update no toca columnas de plan.
    if new.plan_pro is not distinct from old.plan_pro
       and new.plan_codigo is not distinct from old.plan_codigo
       and new.landing_publicada is not distinct from old.landing_publicada then
        return new;
    end if;

    -- Migraciones, service role y superadmin.
    if auth.uid() is null or public.es_superadmin() then
        return new;
    end if;

    select coalesce(s.es_lifetime, false) or coalesce(p.libera_landing, false),
           coalesce(p.codigo, 'freemium'),
           (s.fecha_vencimiento is null
            or s.fecha_vencimiento >= timezone('utc'::text, now()))
      into v_permitido_pro, v_codigo, v_vigente
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.negocio_id = new.id
     limit 1;

    if new.plan_pro and not coalesce(v_permitido_pro, false) then
        raise exception 'plan_pro_sin_suscripcion'
            using errcode = '42501',
                  hint = 'El plan se activa solo desde Superadmin o con un pago confirmado.';
    end if;

    if coalesce(new.plan_codigo, 'freemium') in ('pro', 'premium')
       and new.plan_codigo is distinct from v_codigo then
        raise exception 'plan_codigo_sin_suscripcion'
            using errcode = '42501',
                  hint = 'El plan del negocio debe coincidir con la suscripción.';
    end if;

    if new.landing_publicada
       and not (coalesce(v_permitido_pro, false) and coalesce(v_vigente, false)) then
        raise exception 'landing_sin_plan_vigente'
            using errcode = '42501',
                  hint = 'Solo un plan con landing vigente puede publicar la página.';
    end if;

    return new;
end
$fn$;

revoke all on function public.proteger_plan_negocio() from public;

drop trigger if exists trg_proteger_plan_negocio on public.negocios;
create trigger trg_proteger_plan_negocio
    before update on public.negocios
    for each row
    execute function public.proteger_plan_negocio();

-- ----------------------------------------------------------------------------
-- 4. Auditoría del cambio de datos de cobro
-- ----------------------------------------------------------------------------
alter table public.configuracion_plataforma
    add column if not exists actualizado_por uuid references auth.users(id) on delete set null;

comment on column public.configuracion_plataforma.actualizado_por is
    'Quién guardó por última vez alias/CBU/WhatsApp de cobro.';

create or replace function public.admin_guardar_configuracion_cobro(
    p_alias text,
    p_cbu text,
    p_whatsapp text,
    p_mensaje text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    insert into public.configuracion_plataforma (
        id, alias_pago, cbu, whatsapp_cobro, mensaje_activacion,
        actualizado_por, actualizado_en
    ) values (
        true,
        nullif(left(btrim(coalesce(p_alias, '')), 120), ''),
        nullif(left(btrim(coalesce(p_cbu, '')), 40), ''),
        nullif(left(btrim(coalesce(p_whatsapp, '')), 40), ''),
        nullif(left(btrim(coalesce(p_mensaje, '')), 500), ''),
        auth.uid(),
        timezone('utc'::text, now())
    )
    on conflict (id) do update
       set alias_pago = excluded.alias_pago,
           cbu = excluded.cbu,
           whatsapp_cobro = excluded.whatsapp_cobro,
           mensaje_activacion = excluded.mensaje_activacion,
           actualizado_por = excluded.actualizado_por,
           actualizado_en = excluded.actualizado_en;

    return jsonb_build_object('ok', true);
end;
$fn$;

revoke all on function public.admin_guardar_configuracion_cobro(text, text, text, text) from public;
revoke all on function public.admin_guardar_configuracion_cobro(text, text, text, text) from anon;
grant execute on function public.admin_guardar_configuracion_cobro(text, text, text, text) to authenticated;

create or replace function public.audit_configuracion_plataforma()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_actor_email text;
begin
    select email into v_actor_email
      from auth.users
     where id = auth.uid();

    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, detalle
    ) values (
        auth.uid(),
        v_actor_email,
        case when tg_op = 'INSERT' then 'configuracion_cobro_alta'
             else 'configuracion_cobro_cambio' end,
        'configuracion_plataforma',
        'singleton',
        jsonb_build_object(
            'antes', case when tg_op = 'UPDATE' then to_jsonb(old) - 'id' else null end,
            'despues', to_jsonb(new) - 'id'
        )
    );

    return new;
end;
$fn$;

revoke all on function public.audit_configuracion_plataforma() from public;

drop trigger if exists trg_audit_configuracion_plataforma on public.configuracion_plataforma;
create trigger trg_audit_configuracion_plataforma
    after insert or update on public.configuracion_plataforma
    for each row
    execute function public.audit_configuracion_plataforma();

-- ----------------------------------------------------------------------------
-- 5. Alias efectivo en la billetera legacy
-- ----------------------------------------------------------------------------
alter table public.billetera_movimientos
    add column if not exists alias_usado text;

comment on column public.billetera_movimientos.alias_usado is
    'Alias al que se transfirió la recarga (snapshot al momento del pago).';

-- ----------------------------------------------------------------------------
-- 6. Comentarios y recarga de esquema
-- ----------------------------------------------------------------------------
comment on function public.proteger_plan_negocio() is
    'Fase 110: impide que un admin de negocio cambie plan_pro/plan_codigo/landing_publicada sin respaldo de suscripción.';

comment on function public.audit_configuracion_plataforma() is
    'Fase 110: audita cambios de alias/CBU/WhatsApp/mensaje de cobro en audit_log.';

notify pgrst, 'reload schema';

commit;
