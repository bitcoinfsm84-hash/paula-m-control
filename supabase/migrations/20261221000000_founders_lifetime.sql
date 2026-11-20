-- ============================================================================
-- PAULA M CONTROL — FASE A: FOUNDERS / LIFETIME (CONSOLIDACIÓN)
-- ============================================================================
-- Archivo: supabase/sql/fase40-founders-lifetime.sql
-- Copia formal (idéntica): supabase/migrations/20261221000000_founders_lifetime.sql
--
-- QUÉ HACE (aditivo puro; NO borra datos y NO toca módulos contables):
--   1. Trazabilidad del otorgamiento en `public.suscripciones`:
--        lifetime_otorgado_en, lifetime_otorgado_por, lifetime_motivo
--      + índice parcial de los negocios Founder.
--   2. `admin_marcar_lifetime(uuid, boolean, text)` — ahora con motivo,
--      trazabilidad, auditoría en `public.audit_log` e idempotencia real.
--   3. `f4_panel_suscripcion_json(uuid)` — expone la trazabilidad y
--      `limites_ilimitados`; para un Founder los límites del panel son
--      ilimitados (sin tope de equipo).
--   4. `f6_cupo(...)` — sin cupo para un negocio Founder (helper del cupo de
--      equipo usado por `invitar_miembro` y `aceptar_invitacion`).
--   5. `invitar_miembro(text, text)` — sin tope de empleados/revendedores
--      cuando el negocio es Founder (mismo contrato y mismos motivos).
--   6. `cargar_saldo_negocio(uuid, numeric, text)` — resguardo estricto:
--      un Founder devuelve `motivo:'es_founder'` y no se le modifica nada
--      (ni saldo, ni estado, ni vencimiento, ni movimientos de billetera).
--   7. `admin_metricas_saas()` — MRR y desglose por plan excluyen a los
--      Founders; nuevos contadores `founders_total` / `founders_activos`.
--
-- SEMÁNTICA (decisión cerrada con el dueño del producto):
--   * La licencia Founder vive en `public.suscripciones.es_lifetime` (1:1 con
--     `negocio_id`). No hay `is_founder` en `negocios` ni en `profiles`.
--   * Un Founder NUNCA se bloquea por vencimiento ni por saldo (eso ya estaba
--     resuelto en la Fase 24 y se conserva tal cual).
--   * Un Founder NO tiene tope de empleados ni revendedoras.
--   * NO hay cupo rígido de cantidad de Founders: el superadmin marca los que
--     quiera y no se bloquea por límite de cantidad.
--   * Al revocar se limpian las 3 columnas de trazabilidad; la historia queda
--     en `audit_log` (inmutable).
--
-- CONTRATO JSON
--   admin_marcar_lifetime(negocio, bool, motivo?) →
--     { ok, negocio_id, es_lifetime, sin_cambios, otorgado_en, motivo }
--     errores → { ok:false, motivo:'no_superadmin'|'no_existe'|'error', detalle? }
--   f4_panel_suscripcion_json(negocio) → igual que Fase 24 + dentro de
--     `suscripcion`: lifetime_otorgado_en, lifetime_motivo, limites_ilimitados.
--     Para un Founder `limites.empleados` y `limites.revendedores` valen
--     2147483647 (sin tope) y `limites_ilimitados` es true.
--   cargar_saldo_negocio(negocio, monto, comprobante?) →
--     igual que Fase 4 + { ok:false, motivo:'es_founder', es_lifetime:true }
--     para un negocio Founder (sin efectos secundarios).
--   admin_metricas_saas() → igual que Fase 12/23 + founders_total,
--     founders_activos; MRR y `planes` NO incluyen Founders y
--     negocios_activos/negocios_trial tampoco.
--     INVARIANTE: negocios_total =
--       negocios_activos + negocios_trial + negocios_vencidos + founders_total
--
-- SEGURIDAD
--   * Todo SECURITY DEFINER con `search_path = public, pg_temp`.
--   * `admin_marcar_lifetime` valida `public.es_superadmin()`, se revoca de
--     PUBLIC/anon y se otorga SOLO a authenticated.
--   * `cargar_saldo_negocio` sigue siendo exclusiva del superadmin.
--   * RLS: no se agregan ni se modifican políticas. `suscripciones` sigue sin
--     escritura para clientes: la única vía es la RPC del superadmin.
--   * `audit_log` es inmutable desde el cliente (sin UPDATE/DELETE); la RPC
--     escribe la fila con privilegios del owner de la tabla.
--
-- IDEMPOTENTE: columnas IF NOT EXISTS, funciones CREATE OR REPLACE (y
-- DROP+CREATE atómico solo para `admin_marcar_lifetime`, que suma un parámetro
-- con default y por eso no puede reemplazar la firma anterior in-place).
-- No hay DROP TABLE / TRUNCATE / DELETE.
--
-- REQUISITOS: Fase 4 (planes/suscripciones), Fase 6 (f6_cupo, invitar_miembro
-- por link), Fase 12 (admin_metricas_saas) y Fase 24 (es_lifetime, modulos).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. TRAZABILIDAD DEL OTORGAMIENTO
-- ----------------------------------------------------------------------------
alter table public.suscripciones
    add column if not exists lifetime_otorgado_en timestamptz;

alter table public.suscripciones
    add column if not exists lifetime_otorgado_por uuid
    references auth.users(id) on delete set null;

alter table public.suscripciones
    add column if not exists lifetime_motivo text;

comment on column public.suscripciones.lifetime_otorgado_en is
    'Fase A: cuándo se otorgó la licencia Founder/Lifetime. NULL si no es Founder o si se revocó.';
comment on column public.suscripciones.lifetime_otorgado_por is
    'Fase A: usuario superadmin que otorgó la licencia Founder/Lifetime.';
comment on column public.suscripciones.lifetime_motivo is
    'Fase A: motivo/nota libre del otorgamiento de la licencia Founder/Lifetime.';

-- Índice parcial: listar Founders es barato aunque la tabla crezca.
create index if not exists idx_suscripciones_founder
    on public.suscripciones (negocio_id)
    where es_lifetime;

-- ----------------------------------------------------------------------------
-- 2. RPC: marcar/revocar Founder con motivo, trazabilidad y auditoría
-- ----------------------------------------------------------------------------
-- La firma anterior (uuid, boolean) se reemplaza por (uuid, boolean, text) con
-- default: PostgREST resuelve las llamadas de 2 argumentos por el default, así
-- el cliente actual sigue funcionando sin cambios.
-- El DROP+CREATE va dentro de la misma transacción: no hay ventana sin función.
drop function if exists public.admin_marcar_lifetime(uuid, boolean);

create or replace function public.admin_marcar_lifetime(
    p_negocio_id  uuid,
    p_es_lifetime boolean,
    p_motivo      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_susc         public.suscripciones%rowtype;
    v_antes        boolean;
    v_es_lifetime  boolean := coalesce(p_es_lifetime, false);
    v_motivo       text;
    v_otorgado_en  timestamptz;
    v_otorgado_por uuid;
    v_actor_email  text;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id)
    then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);
    v_antes := coalesce(v_susc.es_lifetime, false);

    -- Trazabilidad anterior (para el detalle de auditoría al revocar).
    v_otorgado_en  := v_susc.lifetime_otorgado_en;
    v_otorgado_por := v_susc.lifetime_otorgado_por;

    -- Idempotente: mismo estado pedido -> no toca nada y no duplica auditoría.
    if v_antes = v_es_lifetime then
        return jsonb_build_object(
            'ok', true,
            'negocio_id', p_negocio_id,
            'es_lifetime', v_antes,
            'sin_cambios', true,
            'otorgado_en', v_susc.lifetime_otorgado_en,
            'motivo', v_susc.lifetime_motivo
        );
    end if;

    v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');

    if v_es_lifetime then
        update public.suscripciones s
           set es_lifetime = true,
               lifetime_otorgado_en = timezone('utc'::text, now()),
               lifetime_otorgado_por = auth.uid(),
               lifetime_motivo = v_motivo,
               actualizado_en = timezone('utc'::text, now())
         where s.id = v_susc.id
         returning * into v_susc;
    else
        -- Revocar: la historia queda en audit_log, la fila no arrastra datos.
        update public.suscripciones s
           set es_lifetime = false,
               lifetime_otorgado_en = null,
               lifetime_otorgado_por = null,
               lifetime_motivo = null,
               actualizado_en = timezone('utc'::text, now())
         where s.id = v_susc.id
         returning * into v_susc;
    end if;

    -- Auditoría: quién otorgó/revocó, cuándo y por qué (misma transacción).
    select u.email into v_actor_email
      from auth.users u
     where u.id = auth.uid();

    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, detalle
    ) values (
        auth.uid(),
        v_actor_email,
        case when v_es_lifetime then 'founder_activado' else 'founder_revocado' end,
        'suscripcion',
        p_negocio_id::text,
        case when v_es_lifetime then
            jsonb_build_object(
                'motivo', v_motivo,
                'plan_id', v_susc.plan_id,
                'estado', v_susc.estado,
                'fecha_vencimiento', v_susc.fecha_vencimiento,
                'otorgado_en', v_susc.lifetime_otorgado_en
            )
        else
            jsonb_build_object(
                'motivo', v_motivo,
                'otorgado_en_anterior', v_otorgado_en,
                'otorgado_por_anterior', v_otorgado_por
            )
        end
    );

    return jsonb_build_object(
        'ok', true,
        'negocio_id', p_negocio_id,
        'es_lifetime', v_susc.es_lifetime,
        'sin_cambios', false,
        'otorgado_en', v_susc.lifetime_otorgado_en,
        'motivo', v_susc.lifetime_motivo
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.admin_marcar_lifetime(uuid, boolean, text) is
    'Fase A: otorga/revoca la licencia Founder/Lifetime de un negocio (solo superadmin) con motivo, trazabilidad y auditoría. Idempotente y sin cupo de cantidad.';

-- ----------------------------------------------------------------------------
-- 3. PANEL DE SUSCRIPCIÓN: trazabilidad + límites ilimitados para Founders
-- ----------------------------------------------------------------------------
create or replace function public.f4_panel_suscripcion_json(p_negocio_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_susc      public.suscripciones%rowtype;
    v_plan      public.planes%rowtype;
    v_efectivo  text;
    v_dias      integer;
    v_vencida   boolean;
    v_bloqueada boolean;
    v_motivo    text;
    v_admin     bigint;
    v_emp       bigint;
    v_rev       bigint;
    v_lim_emp   integer;
    v_lim_rev   integer;
begin
    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);
    select * into v_plan from public.planes p where p.id = v_susc.plan_id;

    if v_susc.es_lifetime then
        v_efectivo := 'activo';
        v_dias := 9999;
        v_vencida := false;
        v_bloqueada := false;
        v_motivo := 'ok';
    else
        v_efectivo := case
            when v_susc.fecha_vencimiento < timezone('utc'::text, now()) then 'vencido'
            else v_susc.estado
        end;
        v_dias := greatest(0, (v_susc.fecha_vencimiento::date - current_date));
        v_vencida := (v_efectivo = 'vencido');

        if v_vencida then
            v_bloqueada := true;
            v_motivo := 'vencida';
        elsif v_efectivo = 'activo' and v_susc.saldo_disponible <= 0 then
            v_bloqueada := true;
            v_motivo := 'sin_saldo';
        else
            v_bloqueada := false;
            v_motivo := 'ok';
        end if;
    end if;

    -- Founder: sin tope de equipo. 2147483647 = "sin límite" para la UI.
    if v_susc.es_lifetime then
        v_lim_emp := 2147483647;
        v_lim_rev := 2147483647;
    else
        v_lim_emp := v_plan.limite_empleados;
        v_lim_rev := v_plan.limite_revendedores;
    end if;

    select count(*) filter (where m.rol = 'admin'),
           count(*) filter (where m.rol = 'empleado'),
           count(*) filter (where m.rol = 'revendedor')
      into v_admin, v_emp, v_rev
      from public.miembros_negocio m
     where m.negocio_id = p_negocio_id
       and m.activo;

    return jsonb_build_object(
        'plan', jsonb_build_object(
            'id', v_plan.id,
            'nombre', v_plan.nombre,
            'precio_usd', v_plan.precio_usd,
            'limite_empleados', v_plan.limite_empleados,
            'limite_revendedores', v_plan.limite_revendedores,
            'dias_duracion', v_plan.dias_duracion
        ),
        'suscripcion', jsonb_build_object(
            'estado', v_susc.estado,
            'fecha_inicio', v_susc.fecha_inicio,
            'fecha_vencimiento', v_susc.fecha_vencimiento,
            'saldo_disponible', v_susc.saldo_disponible,
            'es_lifetime', v_susc.es_lifetime,
            'lifetime_otorgado_en', v_susc.lifetime_otorgado_en,
            'lifetime_motivo', v_susc.lifetime_motivo,
            'limites_ilimitados', v_susc.es_lifetime
        ),
        'estado_efectivo', v_efectivo,
        'dias_restantes', v_dias,
        'vencida', v_vencida,
        'bloqueada', v_bloqueada,
        'motivo', v_motivo,
        'uso', jsonb_build_object(
            'administradores', v_admin,
            'empleados', v_emp,
            'revendedores', v_rev
        ),
        'limites', jsonb_build_object(
            'empleados', v_lim_emp,
            'revendedores', v_lim_rev
        ),
        'sin_suscripcion', false
    );
end;
$fn$;

comment on function public.f4_panel_suscripcion_json(uuid) is
    'Fase A: panel JSON de suscripción (estado efectivo, bloqueo, uso y límites). Un Founder aparece activo, sin vencimiento y con límites ilimitados.';

-- ----------------------------------------------------------------------------
-- 4. CUPO DE EQUIPO: sin tope para Founders
-- ----------------------------------------------------------------------------
-- Se usa en `invitar_miembro` (camino link) y en `aceptar_invitacion`.
create or replace function public.f6_cupo(
    p_negocio_id uuid,
    p_rol text,
    p_excluir_usuario uuid default null,
    p_excluir_email text default null,
    p_contar_pendientes boolean default false
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_susc   public.suscripciones%rowtype;
    v_limite integer;
    v_usados integer;
    v_pend   integer := 0;
begin
    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);

    -- Founder/Lifetime: sin tope de equipo (ni de empleadas ni de revendedoras).
    if coalesce(v_susc.es_lifetime, false) then
        return 2147483647;
    end if;

    select case when p_rol = 'empleado'
                then coalesce(p.limite_empleados, 0)
                else coalesce(p.limite_revendedores, 0)
           end
      into v_limite
      from public.planes p
     where p.id = v_susc.plan_id;

    select count(*)
      into v_usados
      from public.miembros_negocio m
     where m.negocio_id = p_negocio_id
       and m.activo
       and m.rol = p_rol::public.rol_negocio
       and (p_excluir_usuario is null or m.usuario_id <> p_excluir_usuario);

    if p_contar_pendientes then
        select count(*)
          into v_pend
          from public.invitaciones_pendientes i
         where i.negocio_id = p_negocio_id
           and not i.usado
           and i.rol = p_rol::public.rol_negocio
           and (p_excluir_email is null
                or lower(i.email) <> lower(p_excluir_email));
    end if;

    return v_limite - v_usados - v_pend;
end;
$fn$;

comment on function public.f6_cupo(uuid, text, uuid, text, boolean) is
    'Fase A: lugares libres del plan para un rol. Devuelve 2147483647 (sin tope) si el negocio es Founder/Lifetime.';

-- ----------------------------------------------------------------------------
-- 5. INVITAR MIEMBRO: sin tope de equipo para Founders
-- ----------------------------------------------------------------------------
-- Mismo contrato y mismos motivos que la Fase 6. El único cambio es que, en el
-- camino "correo con cuenta" (5.2), el chequeo de límites del plan se saltea
-- cuando la suscripción es Founder. El camino por link (5.1) ya usa f6_cupo.
create or replace function public.invitar_miembro(
    p_email text,
    p_rol   text default 'empleado'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid            uuid := auth.uid();
    v_email          text;
    v_rol            text;
    v_gestion        jsonb;
    v_negocio_id     uuid;
    v_dueno_id       uuid;
    v_negocio_nombre text;
    v_target_id      uuid;
    v_target_email   text;
    v_rol_actual     public.rol_negocio;
    v_activo_actual  boolean;
    v_susc           public.suscripciones%rowtype;
    v_limite_emp     integer;
    v_limite_rev     integer;
    v_limite         integer;
    v_usados         bigint;
    v_cupo           integer;
    v_pend_id        uuid;
    v_token          uuid;
    v_link           text;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_email := lower(btrim(coalesce(p_email, '')));
    if v_email = ''
       or position('@' in v_email) = 0
       or position('.' in substring(v_email from position('@' in v_email) + 1)) = 0
    then
        return jsonb_build_object('ok', false, 'motivo', 'email_invalido');
    end if;

    v_rol := lower(btrim(coalesce(p_rol, 'empleado')));
    if v_rol not in ('empleado', 'revendedor') then
        return jsonb_build_object('ok', false, 'motivo', 'rol_invalido');
    end if;

    v_gestion := public.f3_negocio_gestionable();
    if (v_gestion->>'ok')::boolean is not true then
        return v_gestion;
    end if;
    v_negocio_id := (v_gestion->>'negocio_id')::uuid;
    v_dueno_id   := (v_gestion->>'dueno_id')::uuid;

    select nb.nombre_negocio
      into v_negocio_nombre
      from public.negocios nb
     where nb.id = v_negocio_id;

    select u.id, u.email
      into v_target_id, v_target_email
      from auth.users u
     where lower(btrim(u.email)) = v_email
     order by u.created_at, u.id
     limit 1;

    -- ------------------------------------------------------------------
    -- 5.1 Correo SIN cuenta: invitación por link
    -- ------------------------------------------------------------------
    if v_target_id is null then
        v_cupo := public.f6_cupo(
            v_negocio_id, v_rol, null, v_email, true
        );

        if v_cupo <= 0 then
            if v_rol = 'empleado' then
                return jsonb_build_object(
                    'ok', false,
                    'motivo', 'limite_empleados',
                    'detalle', 'El plan no tiene más lugares para empleadas (contando invitaciones pendientes).'
                );
            end if;
            return jsonb_build_object(
                'ok', false,
                'motivo', 'limite_revendedores',
                'detalle', 'El plan no tiene más lugares para revendedoras (contando invitaciones pendientes).'
            );
        end if;

        select i.id
          into v_pend_id
          from public.invitaciones_pendientes i
         where i.negocio_id = v_negocio_id
           and lower(i.email) = v_email
           and not i.usado
         order by i.creado_en desc, i.id
         limit 1
         for update;

        if v_pend_id is not null then
            update public.invitaciones_pendientes i
               set rol = v_rol::public.rol_negocio,
                   token = gen_random_uuid(),
                   creado_por = v_uid,
                   creado_en = timezone('utc'::text, now()),
                   usado = false,
                   usado_en = null,
                   usado_por = null
             where i.id = v_pend_id
             returning i.token into v_token;
        else
            insert into public.invitaciones_pendientes
                (negocio_id, email, rol, creado_por)
            values
                (v_negocio_id, v_email, v_rol::public.rol_negocio, v_uid)
            returning token into v_token;
        end if;

        v_link := public.f6_link_invitacion(v_token);

        return jsonb_build_object(
            'ok', true,
            'pendiente', true,
            'motivo', 'invitacion_pendiente',
            'negocio_id', v_negocio_id,
            'nombre_negocio', v_negocio_nombre,
            'email', v_email,
            'rol', v_rol,
            'token', v_token,
            'link_invitacion', v_link
        );
    end if;

    -- ------------------------------------------------------------------
    -- 5.2 Correo CON cuenta: comportamiento de siempre
    -- ------------------------------------------------------------------
    if v_target_id = v_dueno_id then
        return jsonb_build_object('ok', false, 'motivo', 'es_dueno');
    end if;

    select m.rol, m.activo
      into v_rol_actual, v_activo_actual
      from public.miembros_negocio m
     where m.negocio_id = v_negocio_id
       and m.usuario_id = v_target_id;

    if v_rol_actual = 'admin' then
        return jsonb_build_object('ok', false, 'motivo', 'es_admin');
    end if;

    if not (v_rol_actual is not null
            and coalesce(v_activo_actual, false)
            and v_rol_actual::text = v_rol)
    then
        v_susc := public.f4_asegurar_suscripcion(v_negocio_id);

        -- FOUNDER/LIFETIME: sin tope de equipo (se saltea el límite del plan).
        if not coalesce(v_susc.es_lifetime, false) then
            select p.limite_empleados, p.limite_revendedores
              into v_limite_emp, v_limite_rev
              from public.planes p
             where p.id = v_susc.plan_id;

            if v_rol = 'empleado' then
                v_limite := coalesce(v_limite_emp, 0);
            else
                v_limite := coalesce(v_limite_rev, 0);
            end if;

            select count(*)
              into v_usados
              from public.miembros_negocio m
             where m.negocio_id = v_negocio_id
               and m.activo
               and m.rol = v_rol::public.rol_negocio
               and m.usuario_id <> v_target_id;

            if v_usados >= v_limite then
                if v_rol = 'empleado' then
                    return jsonb_build_object(
                        'ok', false,
                        'motivo', 'limite_empleados',
                        'detalle', format('El plan permite %s empleado(s) activo(s) (ya tenés %s).',
                                          v_limite, v_usados)
                    );
                end if;
                return jsonb_build_object(
                    'ok', false,
                    'motivo', 'limite_revendedores',
                    'detalle', format('El plan permite %s revendedor(es) activo(s) (ya tenés %s).',
                                      v_limite, v_usados)
                );
            end if;
        end if;
    end if;

    if v_rol_actual is not null then
        update public.miembros_negocio m
           set rol = v_rol::public.rol_negocio,
               activo = true,
               actualizado_en = timezone('utc'::text, now())
         where m.negocio_id = v_negocio_id
           and m.usuario_id = v_target_id;

        -- Si había un link pendiente para este correo, queda obsoleto.
        update public.invitaciones_pendientes i
           set usado = true,
               usado_en = timezone('utc'::text, now()),
               usado_por = v_target_id
         where i.negocio_id = v_negocio_id
           and lower(i.email) = v_email
           and not i.usado;

        return jsonb_build_object(
            'ok', true,
            'motivo', 'actualizado',
            'negocio_id', v_negocio_id,
            'usuario_id', v_target_id,
            'email', v_target_email,
            'rol', v_rol
        );
    end if;

    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    values (v_negocio_id, v_target_id, v_rol::public.rol_negocio, true);

    update public.invitaciones_pendientes i
       set usado = true,
           usado_en = timezone('utc'::text, now()),
           usado_por = v_target_id
     where i.negocio_id = v_negocio_id
       and lower(i.email) = v_email
       and not i.usado;

    return jsonb_build_object(
        'ok', true,
        'motivo', 'invitado',
        'negocio_id', v_negocio_id,
        'usuario_id', v_target_id,
        'email', v_target_email,
        'rol', v_rol
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.invitar_miembro(text, text) is
    'Fase A: invita/actualiza/reactiva un miembro o genera un link. Un negocio Founder no tiene tope de empleadas ni revendedoras.';

-- ----------------------------------------------------------------------------
-- 6. CARGA DE SALDO: resguardo estricto para Founder
-- ----------------------------------------------------------------------------
create or replace function public.cargar_saldo_negocio(
    p_negocio_id      uuid,
    p_monto           numeric,
    p_comprobante_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid  uuid := auth.uid();
    v_susc public.suscripciones%rowtype;
    v_plan public.planes%rowtype;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_monto is null or p_monto <= 0 then
        return jsonb_build_object('ok', false, 'motivo', 'monto_invalido');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id)
    then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);

    -- FOUNDER/LIFETIME: no se cobra ni se le extiende el vencimiento.
    -- Sin efectos secundarios: no inserta movimiento de billetera.
    if coalesce(v_susc.es_lifetime, false) then
        return jsonb_build_object(
            'ok', false,
            'motivo', 'es_founder',
            'es_lifetime', true,
            'detalle', 'El negocio es Founder (licencia gratis de por vida): no requiere recarga. Revocá Founder si necesitás cargarle saldo.'
        );
    end if;

    select * into v_plan from public.planes p where p.id = v_susc.plan_id;

    insert into public.billetera_movimientos
        (negocio_id, monto, tipo, comprobante_url, creado_por)
    values
        (p_negocio_id, p_monto, 'recarga', p_comprobante_url, v_uid);

    update public.suscripciones s
       set saldo_disponible = s.saldo_disponible + p_monto,
           estado = 'activo',
           fecha_inicio = coalesce(s.fecha_inicio, timezone('utc'::text, now())),
           fecha_vencimiento = greatest(
                                   coalesce(s.fecha_vencimiento, timezone('utc'::text, now())),
                                   timezone('utc'::text, now())
                               ) + (v_plan.dias_duracion || ' days')::interval,
           actualizado_en = timezone('utc'::text, now())
     where s.id = v_susc.id
     returning * into v_susc;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', p_negocio_id,
        'monto', p_monto,
        'saldo_disponible', v_susc.saldo_disponible,
        'fecha_vencimiento', v_susc.fecha_vencimiento,
        'estado', 'activo',
        'plan', jsonb_build_object(
            'id', v_plan.id,
            'nombre', v_plan.nombre,
            'precio_usd', v_plan.precio_usd,
            'dias_duracion', v_plan.dias_duracion
        )
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.cargar_saldo_negocio(uuid, numeric, text) is
    'Fase A: recarga prepaga (solo superadmin). Un negocio Founder devuelve motivo es_founder y no se le modifica nada.';

-- ----------------------------------------------------------------------------
-- 7. MÉTRICAS SAAS: Founders fuera del MRR
-- ----------------------------------------------------------------------------
create or replace function public.admin_metricas_saas()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_mrr       numeric;
    v_total     bigint;
    v_activos   bigint;
    v_trial     bigint;
    v_vencidos  bigint;
    v_ventas    bigint;
    v_clientes  bigint;
    v_productos bigint;
    v_planes    jsonb;
    v_founders  bigint;
    v_founders_activos bigint;
begin
    -- 1. Sólo superadmin.
    if not public.es_superadmin() then
        raise exception 'Solo el superadmin puede consultar las métricas SaaS'
            using errcode = '42501';
    end if;

    -- 2. Fase 4 aplicada (no inventar tablas).
    if to_regclass('public.planes') is null
       or to_regclass('public.suscripciones') is null
    then
        raise exception 'Faltan las tablas public.planes y/o public.suscripciones: aplicá primero supabase/sql/fase4-suscripciones.sql'
            using errcode = '42P01';
    end if;

    -- 3. MRR: sólo activas y no vencidas, y NUNCA un Founder (no factura).
    select coalesce(sum(p.precio_usd), 0)
      into v_mrr
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.estado = 'activo'
       and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
       and not s.es_lifetime;

    -- 4. Negocios por estado (una suscripción por negocio).
    select count(*) into v_total from public.negocios;

    select count(*)
      into v_activos
      from public.suscripciones s
     where s.estado = 'activo'
       and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
       and not s.es_lifetime;

    select count(*)
      into v_trial
      from public.suscripciones s
     where s.estado = 'trial'
       and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
       and not s.es_lifetime;

    -- 4.1 Founders: marcas vigentes y cuántos tienen el negocio en uso.
    select count(*)
      into v_founders
      from public.suscripciones s
     where s.es_lifetime;

    select count(*)
      into v_founders_activos
      from public.suscripciones s
     where s.es_lifetime
       and exists (
           select 1
             from public.miembros_negocio m
            where m.negocio_id = s.negocio_id
              and m.activo
       );

    -- El resto: vencidas, otros estados, negocios sin suscripción.
    -- Los Founders se restan aparte para que el invariante cierre:
    --   total = activos + trial + vencidos + founders
    v_vencidos := greatest(0, v_total - v_activos - v_trial - v_founders);

    -- 5. Counts globales (agregados).
    select count(*) into v_ventas    from public.ventas;
    select count(*) into v_clientes  from public.clientes;
    select count(*) into v_productos from public.productos;

    -- 6. Desglose por plan (mismas condiciones que el MRR).
    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'nombre',     t.nombre,
                       'precio_usd', t.precio_usd,
                       'negocios',   t.negocios,
                       'mrr_usd',    t.mrr_usd
                   )
                   order by t.precio_usd desc, t.nombre
               ),
               '[]'::jsonb
           )
      into v_planes
      from (
          select p.nombre,
                 p.precio_usd,
                 count(*)                 as negocios,
                 coalesce(sum(p.precio_usd), 0) as mrr_usd
            from public.suscripciones s
            join public.planes p on p.id = s.plan_id
           where s.estado = 'activo'
             and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
             and not s.es_lifetime
           group by p.id, p.nombre, p.precio_usd
      ) t;

    return jsonb_build_object(
        'mrr_usd',          coalesce(v_mrr, 0),
        'negocios_total',   v_total,
        'negocios_activos', v_activos,
        'negocios_trial',   v_trial,
        'negocios_vencidos', v_vencidos,
        'founders_total',   coalesce(v_founders, 0),
        'founders_activos', coalesce(v_founders_activos, 0),
        'ventas_total',     v_ventas,
        'clientes_total',   v_clientes,
        'productos_total',  v_productos,
        'planes',           v_planes
    );
end;
$fn$;

comment on function public.admin_metricas_saas() is
    'Fase A: métricas SaaS agregadas para el superadmin. El MRR y los conteos de activos/trial excluyen a los negocios Founder/Lifetime, que se reportan aparte en founders_total/founders_activos.';

-- ----------------------------------------------------------------------------
-- 8. PERMISOS
-- ----------------------------------------------------------------------------
revoke all on function public.admin_marcar_lifetime(uuid, boolean, text) from public;
revoke all on function public.admin_marcar_lifetime(uuid, boolean, text) from anon;
grant execute on function public.admin_marcar_lifetime(uuid, boolean, text) to authenticated;

revoke all on function public.f4_panel_suscripcion_json(uuid) from public;
revoke all on function public.f6_cupo(uuid, text, uuid, text, boolean) from public;
revoke all on function public.f6_cupo(uuid, text, uuid, text, boolean) from anon, authenticated;
revoke all on function public.invitar_miembro(text, text) from public;
revoke all on function public.cargar_saldo_negocio(uuid, numeric, text) from public;
revoke all on function public.admin_metricas_saas() from public;

grant execute on function public.invitar_miembro(text, text) to authenticated;
grant execute on function public.cargar_saldo_negocio(uuid, numeric, text) to authenticated;
grant execute on function public.admin_metricas_saas() to authenticated;

notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- DIAGNÓSTICO (solo lectura)
-- ============================================================================
select 'FASE A — FOUNDERS / LIFETIME COMPLETA' as resultado;

select column_name, data_type, is_nullable
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'suscripciones'
   and column_name in ('es_lifetime', 'lifetime_otorgado_en',
                       'lifetime_otorgado_por', 'lifetime_motivo')
 order by column_name;

select p.proname,
       pg_get_function_identity_arguments(p.oid) as argumentos,
       p.prosecdef as security_definer
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('admin_marcar_lifetime', 'f4_panel_suscripcion_json',
                     'f6_cupo', 'invitar_miembro', 'cargar_saldo_negocio',
                     'admin_metricas_saas')
 order by p.proname;

select n.nombre_negocio,
       s.es_lifetime,
       s.lifetime_otorgado_en,
       s.lifetime_motivo
  from public.negocios n
  join public.suscripciones s on s.negocio_id = n.id
 where s.es_lifetime
 order by n.creado_en, n.id;
