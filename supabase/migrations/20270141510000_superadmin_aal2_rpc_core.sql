-- ============================================================================
-- FASE 118B — SUPERADMIN AAL2: RPC CORE
-- ============================================================================
-- Requiere 20270141500000_superadmin_aal2_base.sql (helper + RLS).
-- No toca gastos_select_admin (excepción protegida).
-- ============================================================================

begin;

-- admin_negocios (definición vigente: 20270140000000_planes_freemium_pro_premium.sql)
create or replace function public.admin_negocios()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocios jsonb;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', n.id,
                'nombre_negocio', n.nombre_negocio,
                'slug', n.slug,
                'creado_en', n.creado_en,
                'modulos', n.modulos,
                'plan_codigo', coalesce(n.plan_codigo, 'freemium'),
                'plan_pro', coalesce(n.plan_pro, false),
                'landing_publicada', coalesce(n.landing_publicada, false),
                'dueno', jsonb_build_object(
                    'user_id', n.dueno_id,
                    'email', u.email,
                    'nombre', coalesce(
                        nullif(btrim(p.nombre), ''),
                        nullif(split_part(coalesce(u.email, ''), '@', 1), '')
                    ),
                    'telefono', coalesce(n.telefono, p.telefono)
                ),
                'plan', pan.panel->'plan',
                'suscripcion', (pan.panel->'suscripcion') || jsonb_build_object(
                    'estado_efectivo', pan.panel->'estado_efectivo',
                    'dias_restantes', pan.panel->'dias_restantes',
                    'bloqueada', pan.panel->'bloqueada',
                    'motivo', pan.panel->'motivo',
                    'es_gratis', pan.panel->'es_gratis'
                ),
                'uso', pan.panel->'uso'
            )
            order by n.creado_en, n.id
        ),
        '[]'::jsonb
    )
      into v_negocios
      from public.negocios n
      join auth.users u on u.id = n.dueno_id
      left join public.profiles p on p.id = n.dueno_id
      cross join lateral (
          select public.f4_panel_suscripcion_json(n.id) as panel
      ) pan;

    return jsonb_build_object('ok', true, 'negocios', v_negocios);
end;
$fn$;

-- cargar_saldo_negocio (definición vigente: 20261221000000_founders_lifetime.sql)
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
    if not public.es_superadmin_aal2() then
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
            'detalle', 'El negocio es Founder (licencia gratis de por vida): no requiere recarga. RevocÃ¡ Founder si necesitÃ¡s cargarle saldo.'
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

-- admin_marcar_lifetime (definición vigente: 20261221000000_founders_lifetime.sql)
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
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id)
    then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);
    v_antes := coalesce(v_susc.es_lifetime, false);

    -- Trazabilidad anterior (para el detalle de auditorÃ­a al revocar).
    v_otorgado_en  := v_susc.lifetime_otorgado_en;
    v_otorgado_por := v_susc.lifetime_otorgado_por;

    -- Idempotente: mismo estado pedido -> no toca nada y no duplica auditorÃ­a.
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

    -- AuditorÃ­a: quiÃ©n otorgÃ³/revocÃ³, cuÃ¡ndo y por quÃ© (misma transacciÃ³n).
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

-- admin_marcar_plan (definición vigente: 20270141300000_prueba_pro_15_dias.sql)
create or replace function public.admin_marcar_plan(
    p_negocio_id uuid,
    p_plan_codigo text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_res jsonb;
    v_codigo text := lower(btrim(coalesce(p_plan_codigo, '')));
    v_landing_antes boolean := false;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;
    select coalesce(n.landing_publicada, false)
      into v_landing_antes
      from public.negocios n
     where n.id = p_negocio_id;

    v_res := public.admin_marcar_plan_base(p_negocio_id, p_plan_codigo);

    if coalesce((v_res->>'ok')::boolean, false) then
        update public.suscripciones s
           set pro_trial_hasta = null,
               pro_trial_terminado_en = coalesce(
                   s.pro_trial_terminado_en,
                   timezone('utc'::text, now())
               )
         where s.negocio_id = p_negocio_id
           and s.pro_trial_hasta is not null;

        -- Si la landing estaba online antes del cambio, queda recordada para
        -- poder republicarla automÃ¡ticamente cuando vuelva a un plan pago.
        if v_landing_antes then
            update public.negocios n
               set landing_publicada_previa = true
             where n.id = p_negocio_id;
        end if;

        if v_codigo in ('pro', 'premium', 'founder') then
            perform public.limpiar_excedentes_productos(p_negocio_id);

            update public.negocios n
               set landing_publicada = true,
                   actualizado_en = timezone('utc'::text, now())
             where n.id = p_negocio_id
               and coalesce(n.landing_publicada_previa, false);
        elsif v_codigo = 'freemium' then
            perform public.marcar_excedentes_productos(p_negocio_id, 30);
        end if;
    end if;

    return v_res;
end;
$fn$;

-- admin_marcar_plan_pro (definición vigente: 20270140000000_planes_freemium_pro_premium.sql)
create or replace function public.admin_marcar_plan_pro(
    p_negocio_id uuid,
    p_plan_pro boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    return public.admin_marcar_plan(
        p_negocio_id,
        case when coalesce(p_plan_pro, false) then 'pro' else 'freemium' end
    );
end;
$fn$;

-- admin_actualizar_modulos (definición vigente: 20261212000000_tools_saas.sql)
create or replace function public.admin_actualizar_modulos(
    p_negocio_id uuid,
    p_modulos jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_modulos jsonb;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_modulos is null or jsonb_typeof(p_modulos) <> 'object' then
        return jsonb_build_object('ok', false, 'motivo', 'modulos_invalidos');
    end if;

    v_modulos := jsonb_build_object(
        'catalogo', coalesce((p_modulos->>'catalogo')::boolean, true),
        'variantes', coalesce((p_modulos->>'variantes')::boolean, true),
        'pitch_mode', coalesce((p_modulos->>'pitch_mode')::boolean, true)
    );

    update public.negocios n
       set modulos = v_modulos,
           actualizado_en = timezone('utc'::text, now())
     where n.id = p_negocio_id;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    return jsonb_build_object('ok', true, 'negocio_id', p_negocio_id, 'modulos', v_modulos);
end;
$fn$;

notify pgrst, 'reload schema';

commit;
