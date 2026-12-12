-- ============================================================================
-- FASE 118D — SUPERADMIN AAL2: RPC COBROS, SOPORTE, ANALÍTICA Y QA
-- ============================================================================
-- Requiere 20270141500000_superadmin_aal2_base.sql (helper + RLS).
-- No toca gastos_select_admin (excepción protegida).
-- ============================================================================

begin;

-- admin_solicitudes_acceso (definición vigente: 20270120000000_solicitudes_acceso.sql)
create or replace function public.admin_solicitudes_acceso(p_limit integer default 100)
returns setof public.solicitudes_acceso
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    if not public.es_superadmin_aal2() then
        raise exception 'Solo superadmin' using errcode = '42501';
    end if;

    return query
        select s.*
          from public.solicitudes_acceso s
         order by s.creado_en desc
         limit greatest(1, least(coalesce(p_limit, 100), 500));
end;
$fn$;

-- actualizar_solicitud_acceso (definición vigente: 20270130000000_solicitudes_estado.sql)
create or replace function public.actualizar_solicitud_acceso(
    p_id     uuid,
    p_estado text default null,
    p_notas  text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_estado       text := nullif(lower(btrim(coalesce(p_estado, ''))), '');
    v_notas        text := nullif(btrim(coalesce(p_notas, '')), '');
    v_estado_final text;
    v_notas_final  text;
begin
    if not public.es_superadmin_aal2() then
        raise exception 'Solo superadmin' using errcode = '42501';
    end if;

    if p_id is null then
        return jsonb_build_object('ok', false, 'motivo', 'id');
    end if;

    if v_estado is not null
       and v_estado not in ('nuevo', 'contactado', 'convertido', 'descartado') then
        return jsonb_build_object('ok', false, 'motivo', 'estado');
    end if;

    if char_length(coalesce(v_notas, '')) > 500 then
        return jsonb_build_object('ok', false, 'motivo', 'notas');
    end if;

    update public.solicitudes_acceso s
       set estado         = coalesce(v_estado, s.estado),
           notas          = case when p_notas is null then s.notas else v_notas end,
           actualizado_en = timezone('utc'::text, now())
     where s.id = p_id
    returning s.estado, s.notas into v_estado_final, v_notas_final;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    return jsonb_build_object(
        'ok', true,
        'estado', v_estado_final,
        'notas', v_notas_final
    );
end;
$fn$;

-- crear_solicitud_soporte (definición vigente: 20261213000000_soporte_consentimiento.sql)
create or replace function public.crear_solicitud_soporte(
    p_negocio_id uuid,
    p_motivo text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_id uuid;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id) then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    if length(btrim(coalesce(p_motivo, ''))) < 3 then
        return jsonb_build_object('ok', false, 'motivo', 'motivo_corto');
    end if;

    -- Una solicitud pendiente por negocio, para no inundar a la dueÃ±a.
    select s.id into v_id
      from public.solicitudes_soporte s
     where s.negocio_id = p_negocio_id
       and s.estado = 'pendiente'
       and s.creado_en > timezone('utc'::text, now()) - interval '30 minutes'
     order by s.creado_en desc
     limit 1;

    if v_id is null then
        insert into public.solicitudes_soporte
            (negocio_id, superadmin_id, motivo)
        values
            (p_negocio_id, v_self, btrim(p_motivo))
        returning id into v_id;
    end if;

    return jsonb_build_object(
        'ok', true,
        'solicitud_id', v_id,
        'estado', 'pendiente'
    );
end;
$fn$;

-- crear_solicitud_soporte_por_usuario (definición vigente: 20261213000000_soporte_consentimiento.sql)
create or replace function public.crear_solicitud_soporte_por_usuario(
    p_target_user_id uuid,
    p_motivo text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio uuid;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    select n.id into v_negocio
      from public.negocios n
     where n.dueno_id = p_target_user_id
     order by n.creado_en
     limit 1;

    if v_negocio is null then
        select m.negocio_id into v_negocio
          from public.miembros_negocio m
         where m.usuario_id = p_target_user_id
           and m.rol = 'admin'
           and m.activo
         order by m.creado_en
         limit 1;
    end if;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    return public.crear_solicitud_soporte(v_negocio, p_motivo);
end;
$fn$;

-- admin_ajustar_cupo (definición vigente: 20270141170000_pro_cupos.sql)
create or replace function public.admin_ajustar_cupo(
    p_negocio_id uuid,
    p_precio_ars numeric,
    p_meses integer default 12,
    p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_meses  integer := greatest(0, coalesce(p_meses, 0));
    v_hasta  timestamptz;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id) then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    if p_precio_ars is null or p_precio_ars < 1000 or p_precio_ars > 5000000 then
        return jsonb_build_object('ok', false, 'motivo', 'precio_invalido');
    end if;

    perform public.f4_asegurar_suscripcion(p_negocio_id);

    v_hasta := case when v_meses > 0
                    then timezone('utc'::text, now()) + (v_meses || ' months')::interval
                    else null
               end;

    insert into public.pro_cupos (
        negocio_id, numero, tramo, precio_ars, origen,
        vigente_desde, vigente_hasta, asignado_por, motivo
    ) values (
        p_negocio_id, null, 4, p_precio_ars, 'manual',
        timezone('utc'::text, now()), v_hasta, auth.uid(), p_motivo
    )
    on conflict (negocio_id) do update
       set precio_ars = excluded.precio_ars,
           vigente_hasta = excluded.vigente_hasta,
           asignado_por = excluded.asignado_por,
           motivo = excluded.motivo,
           estado = 'activo';

    update public.suscripciones s
       set precio_pactado_ars = p_precio_ars,
           precio_pactado_hasta = v_hasta,
           precio_origen = 'manual',
           tramo = coalesce(
               (select c.tramo from public.pro_cupos c where c.negocio_id = p_negocio_id),
               4
           )
     where s.negocio_id = p_negocio_id;

    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, detalle
    ) values (
        auth.uid(),
        (select email from auth.users where id = auth.uid()),
        'cupo_pro_ajustado',
        'suscripcion',
        p_negocio_id::text,
        jsonb_build_object(
            'precio_ars', p_precio_ars,
            'meses', v_meses,
            'motivo', p_motivo
        )
    );

    return jsonb_build_object(
        'ok', true,
        'negocio_id', p_negocio_id,
        'precio_ars', p_precio_ars,
        'vigente_hasta', v_hasta
    );
end;
$fn$;

-- contratar_plan_pro (definición vigente: 20270141300000_prueba_pro_15_dias.sql)
create or replace function public.contratar_plan_pro(
    p_negocio_id uuid,
    p_dias integer default 30,
    p_monto numeric default null,
    p_alias text default null,
    p_comprobante_url text default null,
    p_referencia text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_res jsonb;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;
    v_res := public.contratar_plan_pro_base(
        p_negocio_id, p_dias, p_monto, p_alias, p_comprobante_url, p_referencia
    );

    if coalesce((v_res->>'ok')::boolean, false) then
        update public.suscripciones s
           set pro_trial_hasta = null,
               pro_trial_terminado_en = coalesce(
                   s.pro_trial_terminado_en,
                   timezone('utc'::text, now())
               ),
               pro_trial_convertido_en = coalesce(
                   s.pro_trial_convertido_en,
                   timezone('utc'::text, now())
               )
         where s.negocio_id = p_negocio_id
           and (s.pro_trial_hasta is not null or s.pro_trial_usado);

        perform public.limpiar_excedentes_productos(p_negocio_id);

        -- RepublicaciÃ³n automÃ¡tica: si la landing estuvo publicada alguna vez,
        -- vuelve a estar online al confirmarse el pago Pro.
        update public.negocios n
           set landing_publicada = true,
               actualizado_en = timezone('utc'::text, now())
         where n.id = p_negocio_id
           and coalesce(n.landing_publicada_previa, false);
    end if;

    return v_res;
end;
$fn$;

-- admin_cancelar_suscripcion (definición vigente: 20270141180000_suscripcion_pagos_garantia.sql)
create or replace function public.admin_cancelar_suscripcion(
    p_negocio_id uuid,
    p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_susc public.suscripciones%rowtype;
    v_free public.planes%rowtype;
    v_fin  timestamptz;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id) then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    perform 1 from public.negocios n where n.id = p_negocio_id for update;

    select * into v_susc
      from public.suscripciones s
     where s.negocio_id = p_negocio_id
     for update;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'sin_suscripcion');
    end if;

    if coalesce(v_susc.es_lifetime, false) then
        return jsonb_build_object('ok', false, 'motivo', 'es_founder');
    end if;

    v_fin := case
        when v_susc.fecha_visible_hasta is not null
             and v_susc.fecha_visible_hasta > timezone('utc'::text, now())
            then v_susc.fecha_visible_hasta
        else timezone('utc'::text, now())
    end;

    if v_fin <= timezone('utc'::text, now()) then
        select * into v_free from public.planes p where p.codigo = 'freemium' limit 1;

        update public.suscripciones s
           set plan_id = coalesce(v_free.id, plan_id),
               estado = 'cancelado',
               fecha_visible_hasta = timezone('utc'::text, now()),
               fecha_vencimiento = timezone('utc'::text, now()),
               cancelado_en = timezone('utc'::text, now()),
               actualizado_en = timezone('utc'::text, now())
         where s.negocio_id = p_negocio_id;

        update public.negocios n
           set plan_codigo = 'freemium',
               plan_pro = false,
               landing_publicada = false,
               actualizado_en = timezone('utc'::text, now())
         where n.id = p_negocio_id;
    else
        update public.suscripciones s
           set estado = 'cancelado',
               fecha_vencimiento = v_fin,
               cancelado_en = timezone('utc'::text, now()),
               actualizado_en = timezone('utc'::text, now())
         where s.negocio_id = p_negocio_id;
    end if;

    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, detalle
    ) values (
        auth.uid(),
        (select email from auth.users where id = auth.uid()),
        'suscripcion_cancelada',
        'suscripcion',
        p_negocio_id::text,
        jsonb_build_object('motivo', p_motivo, 'acceso_hasta', v_fin)
    );

    return jsonb_build_object(
        'ok', true,
        'negocio_id', p_negocio_id,
        'estado', 'cancelado',
        'acceso_hasta', v_fin
    );
end;
$fn$;

-- admin_reembolsar_primer_mes (definición vigente: 20270141180000_suscripcion_pagos_garantia.sql)
create or replace function public.admin_reembolsar_primer_mes(
    p_negocio_id uuid,
    p_motivo text default null,
    p_comprobante_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_susc       public.suscripciones%rowtype;
    v_pago       public.suscripcion_pagos%rowtype;
    v_free       public.planes%rowtype;
    v_monto      numeric;
    v_reembolso  uuid;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id) then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    perform 1 from public.negocios n where n.id = p_negocio_id for update;

    select * into v_susc
      from public.suscripciones s
     where s.negocio_id = p_negocio_id
     for update;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'sin_suscripcion');
    end if;

    if coalesce(v_susc.es_lifetime, false) then
        return jsonb_build_object('ok', false, 'motivo', 'es_founder');
    end if;

    if coalesce(v_susc.garantia_estado, '') = 'aprobada' then
        return jsonb_build_object('ok', false, 'motivo', 'ya_reembolsado');
    end if;

    if v_susc.garantia_hasta is null
       or v_susc.garantia_hasta < timezone('utc'::text, now()) then
        return jsonb_build_object('ok', false, 'motivo', 'fuera_de_garantia');
    end if;

    select * into v_pago
      from public.suscripcion_pagos p
     where p.negocio_id = p_negocio_id
       and p.tipo = 'alta'
       and p.estado = 'confirmado'
     order by p.creado_en asc
     limit 1;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'sin_pago');
    end if;

    -- Un mes prorrateado del primer pago.
    v_monto := round(v_pago.monto_ars * 30.0 / greatest(v_pago.periodo_dias, 1), 2);
    if v_monto <= 0 then
        v_monto := v_pago.monto_ars;
    end if;

    insert into public.suscripcion_pagos (
        negocio_id, cupo_numero, tipo, monto_ars, periodo_dias, metodo,
        alias_usado, comprobante_url, referencia, desde, hasta, estado,
        reembolso_de, registrado_por
    ) values (
        p_negocio_id, v_pago.cupo_numero, 'reembolso', -v_monto, 30, v_pago.metodo,
        v_pago.alias_usado,
        nullif(btrim(coalesce(p_comprobante_url, '')), ''),
        'garantia_primer_mes',
        timezone('utc'::text, now()), timezone('utc'::text, now()),
        'confirmado', v_pago.id, auth.uid()
    )
    returning id into v_reembolso;

    select * into v_free from public.planes p where p.codigo = 'freemium' limit 1;

    update public.suscripciones s
       set plan_id = coalesce(v_free.id, plan_id),
           estado = 'cancelado',
           cupo_numero = null,
           tramo = null,
           precio_pactado_ars = null,
           precio_pactado_hasta = null,
           precio_origen = null,
           fecha_visible_hasta = timezone('utc'::text, now()),
           fecha_vencimiento = timezone('utc'::text, now()),
           garantia_estado = 'aprobada',
           garantia_motivo = p_motivo,
           garantia_resuelta_en = timezone('utc'::text, now()),
           cancelado_en = timezone('utc'::text, now()),
           actualizado_en = timezone('utc'::text, now())
     where s.negocio_id = p_negocio_id;

    update public.negocios n
       set plan_codigo = 'freemium',
           plan_pro = false,
           landing_publicada = false,
           actualizado_en = timezone('utc'::text, now())
     where n.id = p_negocio_id;

    -- El cupo queda en baja y NO se recicla: conserva su nÃºmero para siempre.
    update public.pro_cupos c
       set estado = 'baja'
     where c.negocio_id = p_negocio_id;

    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, detalle
    ) values (
        auth.uid(),
        (select email from auth.users where id = auth.uid()),
        'suscripcion_reembolsada',
        'suscripcion',
        p_negocio_id::text,
        jsonb_build_object(
            'motivo', p_motivo,
            'monto_reembolsado', v_monto,
            'pago_original', v_pago.id,
            'cupo', v_pago.cupo_numero
        )
    );

    return jsonb_build_object(
        'ok', true,
        'negocio_id', p_negocio_id,
        'monto_reembolsado', v_monto,
        'pago_original', v_pago.id,
        'reembolso_id', v_reembolso,
        'estado', 'cancelado',
        'garantia_estado', 'aprobada'
    );
end;
$fn$;

-- admin_suscripciones_resumen (definición vigente: 20270141300000_prueba_pro_15_dias.sql)
create or replace function public.admin_suscripciones_resumen()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocios jsonb;
    v_bloques  jsonb;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'negocio_id', n.id,
                       'nombre_negocio', n.nombre_negocio,
                       'slug', n.slug,
                       'dueno_email', u.email,
                       'plan_codigo', coalesce(pl.codigo, n.plan_codigo),
                       'es_lifetime', coalesce(s.es_lifetime, false),
                       'cupo_numero', c.numero,
                       'tramo', c.tramo,
                       'precio_pactado_ars', s.precio_pactado_ars,
                       'fecha_visible_hasta', s.fecha_visible_hasta,
                       'fecha_vencimiento', s.fecha_vencimiento,
                       'dias_restantes', case
                           when s.fecha_visible_hasta is null then null
                           else (s.fecha_visible_hasta::date - current_date)
                       end,
                       'en_gracia', (
                           s.fecha_visible_hasta is not null
                           and s.fecha_visible_hasta < timezone('utc'::text, now())
                           and s.fecha_vencimiento >= timezone('utc'::text, now())
                       ),
                       'estado_efectivo', pan.panel->>'estado_efectivo',
                       'bloqueada', coalesce((pan.panel->>'bloqueada')::boolean, false),
                       'motivo', pan.panel->>'motivo',
                       'garantia_hasta', s.garantia_hasta,
                       'garantia_estado', s.garantia_estado,
                       'estado_cobro', coalesce(
                           public.pro_estado_cobro(n.id),
                           'sin_suscripcion'
                       ),
                       'es_prueba_pro', public.es_prueba_pro_activa(n.id),
                       'pro_trial_hasta', s.pro_trial_hasta,
                       'pro_trial_usado', coalesce(s.pro_trial_usado, false),
                       'ultimo_pago', ult.pago
                   )
                   order by n.creado_en, n.id
               ),
               '[]'::jsonb
           )
      into v_negocios
      from public.negocios n
      left join auth.users u on u.id = n.dueno_id
      left join public.suscripciones s on s.negocio_id = n.id
      left join public.planes pl on pl.id = s.plan_id
      left join public.pro_cupos c on c.negocio_id = n.id
      cross join lateral (
          select public.f4_panel_suscripcion_json(n.id) as panel
      ) pan
      left join lateral (
          select jsonb_build_object(
                     'fecha', p.creado_en,
                     'monto_ars', p.monto_ars,
                     'periodo_dias', p.periodo_dias,
                     'alias_usado', p.alias_usado,
                     'metodo', p.metodo,
                     'comprobante_url', p.comprobante_url
                 ) as pago
            from public.suscripcion_pagos p
           where p.negocio_id = n.id
           order by p.creado_en desc
           limit 1
      ) ult on true;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'tramo', t.tramo,
                       'desde_cupo', t.desde_cupo,
                       'hasta_cupo', t.hasta_cupo,
                       'precio_ars', t.precio_ars,
                       'etiqueta', t.etiqueta,
                       'cupos_asignados', coalesce(agg.cupos, 0),
                       'cupos_activos', coalesce(agg.activos, 0),
                       'mrr_ars', coalesce(agg.mrr, 0)
                   )
                   order by t.tramo
               ),
               '[]'::jsonb
           )
      into v_bloques
      from public.pro_tramos t
      left join (
          select c.tramo,
                 count(*) filter (where c.numero is not null) as cupos,
                 count(*) filter (where c.estado = 'activo') as activos,
                 coalesce(sum(c.precio_ars) filter (where c.estado = 'activo'), 0) as mrr
            from public.pro_cupos c
           group by c.tramo
      ) agg on agg.tramo = t.tramo;

    return jsonb_build_object(
        'ok', true,
        'bloques', v_bloques,
        'negocios', v_negocios
    );
end;
$fn$;

-- admin_tramos_pro (definición vigente: 20270141200000_tramos_pro_usd.sql)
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
    if not public.es_superadmin_aal2() then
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

-- admin_guardar_tramo_pro (definición vigente: 20270141200000_tramos_pro_usd.sql)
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
    if not public.es_superadmin_aal2() then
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

-- admin_trafico_saas (definición vigente: 20270129000000_trafico_catalogo.sql)
create or replace function public.admin_trafico_saas(
    p_dias integer default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_dias    integer := greatest(1, least(coalesce(p_dias, 30), 365));
    v_desde   date;
    v_totales jsonb;
    v_serie   jsonb;
    v_top     jsonb;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    v_desde := current_date - (v_dias - 1);

    select jsonb_build_object(
               'visitas',         coalesce(sum(t.visitas), 0),
               'vistas_producto', coalesce(sum(t.vistas_producto), 0),
               'clics_whatsapp',  coalesce(sum(t.clics_whatsapp), 0),
               'clics_compartir', coalesce(sum(t.clics_compartir), 0)
           )
      into v_totales
      from public.catalogo_trafico_diario t
     where t.dia >= v_desde;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'dia',             to_char(d.dia, 'YYYY-MM-DD'),
                       'visitas',         coalesce(t.visitas, 0),
                       'vistas_producto', coalesce(t.vistas_producto, 0),
                       'clics_whatsapp',  coalesce(t.clics_whatsapp, 0),
                       'clics_compartir', coalesce(t.clics_compartir, 0)
                   )
                   order by d.dia
               ),
               '[]'::jsonb
           )
      into v_serie
      from generate_series(v_desde, current_date, interval '1 day') as d(dia)
      left join (
          select dia,
                 sum(visitas)         as visitas,
                 sum(vistas_producto) as vistas_producto,
                 sum(clics_whatsapp)  as clics_whatsapp,
                 sum(clics_compartir) as clics_compartir
            from public.catalogo_trafico_diario
           where dia >= v_desde
           group by dia
      ) t on t.dia = d.dia::date;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'negocio_id', x.negocio_id,
                       'nombre',     n.nombre_negocio,
                       'visitas',    x.visitas,
                       'clics',      x.clics
                   )
                   order by x.visitas desc
               ),
               '[]'::jsonb
           )
      into v_top
      from (
          select negocio_id,
                 sum(visitas)::int as visitas,
                 sum(clics_whatsapp + clics_compartir)::int as clics
            from public.catalogo_trafico_diario
           where dia >= v_desde
           group by negocio_id
           order by sum(visitas) desc
           limit 10
      ) x
      left join public.negocios n on n.id = x.negocio_id;

    return jsonb_build_object(
        'ok', true,
        'dias', v_dias,
        'desde', to_char(v_desde, 'YYYY-MM-DD'),
        'totales', v_totales,
        'serie', v_serie,
        'top_negocios', v_top
    );
end;
$fn$;

-- limpiar_trafico_antiguo (definición vigente: 20270129000000_trafico_catalogo.sql)
create or replace function public.limpiar_trafico_antiguo(
    p_dias integer default 400
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_dias  integer := greatest(30, least(coalesce(p_dias, 400), 3650));
    v_corte date;
    v_trafico integer;
    v_vistas  integer;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    v_corte := current_date - v_dias;

    delete from public.catalogo_trafico_diario where dia < v_corte;
    get diagnostics v_trafico = row_count;

    delete from public.producto_vistas_diarias where dia < v_corte;
    get diagnostics v_vistas = row_count;

    return jsonb_build_object(
        'ok', true,
        'dias', v_dias,
        'trafico', v_trafico,
        'vistas', v_vistas
    );
end;
$fn$;

-- admin_trafico_catalogo_global (definición vigente: 20270141140000_analitica_catalogo.sql)
create or replace function public.admin_trafico_catalogo_global(
    p_dias integer default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_dias    integer := greatest(1, least(coalesce(p_dias, 30), 365));
    v_desde   date;
    v_totales jsonb;
    v_serie   jsonb;
    v_horas   jsonb;
    v_negocios jsonb;
    v_total_negocios bigint;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    v_desde := current_date - (v_dias - 1);

    select jsonb_build_object(
               'visitas',          coalesce(sum(t.visitas), 0),
               'vistas_producto',  coalesce(sum(t.vistas_producto), 0),
               'clics_whatsapp',   coalesce(sum(t.clics_whatsapp), 0),
               'clics_compartir',  coalesce(sum(t.clics_compartir), 0),
               'compartidos',      coalesce(sum(t.compartidos), 0),
               'guardados',        coalesce(sum(t.guardados), 0),
               'sesiones_tiempo',  coalesce(sum(t.sesiones_tiempo), 0),
               'segundos_total',   coalesce(sum(t.segundos_total), 0),
               'promedio_segundos', case
                   when coalesce(sum(t.sesiones_tiempo), 0) > 0
                   then round(
                       coalesce(sum(t.segundos_total), 0)::numeric
                       / sum(t.sesiones_tiempo)
                   )::int
                   else 0
               end
           )
      into v_totales
      from public.catalogo_trafico_diario t
     where t.dia >= v_desde;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'dia',              to_char(d.dia, 'YYYY-MM-DD'),
                       'visitas',          coalesce(t.visitas, 0),
                       'vistas_producto',  coalesce(t.vistas_producto, 0),
                       'clics_whatsapp',   coalesce(t.clics_whatsapp, 0),
                       'clics_compartir',  coalesce(t.clics_compartir, 0),
                       'compartidos',      coalesce(t.compartidos, 0),
                       'guardados',        coalesce(t.guardados, 0),
                       'sesiones_tiempo',  coalesce(t.sesiones_tiempo, 0),
                       'segundos_total',   coalesce(t.segundos_total, 0),
                       'promedio_segundos', case
                           when coalesce(t.sesiones_tiempo, 0) > 0
                           then round(
                               coalesce(t.segundos_total, 0)::numeric
                               / t.sesiones_tiempo
                           )::int
                           else 0
                       end
                   )
                   order by d.dia
               ),
               '[]'::jsonb
           )
      into v_serie
      from generate_series(v_desde, current_date, interval '1 day') as d(dia)
      left join (
          select dia,
                 sum(visitas)::int          as visitas,
                 sum(vistas_producto)::int  as vistas_producto,
                 sum(clics_whatsapp)::int   as clics_whatsapp,
                 sum(clics_compartir)::int  as clics_compartir,
                 sum(compartidos)::int      as compartidos,
                 sum(guardados)::int        as guardados,
                 sum(sesiones_tiempo)::int  as sesiones_tiempo,
                 sum(segundos_total)::bigint as segundos_total
            from public.catalogo_trafico_diario
           where dia >= v_desde
           group by dia
      ) t on t.dia = d.dia::date;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'hora',     h.hora,
                       'visitas',  h.visitas,
                       'sesiones', h.sesiones
                   )
                   order by h.visitas desc, h.hora
               ),
               '[]'::jsonb
           )
      into v_horas
      from (
          select extract(hour from hora)::int as hora,
                 sum(visitas)::int            as visitas,
                 sum(sesiones)::int           as sesiones
            from public.catalogo_trafico_horario
           where hora >= v_desde::timestamptz
           group by 1
           order by sum(visitas) desc
           limit 6
      ) h;

    with susc as (
        select distinct on (s.negocio_id)
               s.negocio_id, s.plan_id, s.estado,
               s.fecha_vencimiento, s.fecha_visible_hasta,
               coalesce(s.es_lifetime, false) as es_lifetime
          from public.suscripciones s
         order by s.negocio_id, s.actualizado_en desc nulls last
    ),
    prod as (
        select p.negocio_id,
               count(*)::int as cargados,
               count(*) filter (
                   where p.activo = true
                     and p.stock_actual > 0
                     and not (
                         coalesce(p.oculto, false)
                         and (p.oculto_hasta is null or p.oculto_hasta > current_date)
                     )
               )::int as publicados
          from public.productos p
         group by p.negocio_id
    ),
    trafico as (
        select t.negocio_id,
               sum(t.visitas)::int           as visitas,
               sum(t.vistas_producto)::int   as vistas,
               sum(t.guardados)::int         as guardados,
               sum(t.compartidos)::int       as compartidos,
               sum(t.clics_whatsapp)::int    as whatsapp,
               sum(t.segundos_total)::bigint as segundos,
               sum(t.sesiones_tiempo)::int   as sesiones_tiempo
          from public.catalogo_trafico_diario t
         where t.dia >= v_desde
         group by t.negocio_id
    ),
    gadu as (
        select distinct on (c.negocio_id)
               c.negocio_id, c.codigo, c.plan_id, c.expira_en, c.activo,
               c.usos_restantes, c.inicio_ciclo, c.visible_hasta, c.corte_real
          from public.cupones_prepago c
         where c.negocio_id is not null
           and upper(c.codigo) like 'GADU-%'
         order by c.negocio_id, c.creado_en desc
    )
    select coalesce(
               jsonb_agg(
                   x.fila
                   order by x.visitas desc, x.nombre asc
               ),
               '[]'::jsonb
           )
      into v_negocios
      from (
          select jsonb_build_object(
                     'negocio_id', n.id,
                     'nombre', n.nombre_negocio,
                     'slug', n.slug,
                     'dueno', jsonb_build_object(
                         'user_id', n.dueno_id,
                         'email', u.email,
                         'nombre', coalesce(
                             nullif(btrim(p.nombre), ''),
                             nullif(split_part(coalesce(u.email, ''), '@', 1), '')
                         ),
                         'telefono', coalesce(n.telefono, p.telefono)
                     ),
                     'redes', jsonb_build_object(
                         'instagram', coalesce(n.landing_instagram, n.instagram_url),
                         'facebook', n.landing_facebook,
                         'tiktok', n.landing_tiktok
                     ),
                     'plan', jsonb_build_object(
                         'codigo', case
                             when coalesce(s.es_lifetime, false) then 'premium'
                             else coalesce(pl.codigo, 'freemium')
                         end,
                         'nombre', case
                             when coalesce(s.es_lifetime, false) then 'Founder'
                             else coalesce(pl.nombre, 'Freemium')
                         end,
                         'es_lifetime', coalesce(s.es_lifetime, false),
                         'estado', s.estado,
                         'fecha_visible_hasta', s.fecha_visible_hasta,
                         'fecha_vencimiento', s.fecha_vencimiento
                     ),
                     'productos', jsonb_build_object(
                         'cargados', coalesce(pc.cargados, 0),
                         'publicados', coalesce(pc.publicados, 0)
                     ),
                     'metricas', jsonb_build_object(
                         'visitas', coalesce(t.visitas, 0),
                         'vistas', coalesce(t.vistas, 0),
                         'guardados', coalesce(t.guardados, 0),
                         'compartidos', coalesce(t.compartidos, 0),
                         'whatsapp', coalesce(t.whatsapp, 0),
                         'segundos', coalesce(t.segundos, 0),
                         'sesiones_tiempo', coalesce(t.sesiones_tiempo, 0),
                         'promedio_segundos', case
                             when coalesce(t.sesiones_tiempo, 0) > 0
                             then round(
                                 t.segundos::numeric / t.sesiones_tiempo
                             )::int
                             else 0
                         end
                     ),
                     'gadu', case
                         when g.codigo is null then 'null'::jsonb
                         else jsonb_build_object(
                             'codigo', g.codigo,
                             'plan_codigo', gp.codigo,
                             'plan_nombre', gp.nombre,
                             'activo', g.activo,
                             'expira_en', g.expira_en,
                             'usos_restantes', g.usos_restantes,
                             'inicio_ciclo', g.inicio_ciclo,
                             'visible_hasta', g.visible_hasta,
                             'corte_real', g.corte_real
                         )
                     end
                 ) as fila,
                 coalesce(t.visitas, 0) as visitas,
                 n.nombre_negocio as nombre
            from public.negocios n
            left join auth.users u on u.id = n.dueno_id
            left join public.profiles p on p.id = n.dueno_id
            left join susc s on s.negocio_id = n.id
            left join public.planes pl on pl.id = s.plan_id
            left join prod pc on pc.negocio_id = n.id
            left join trafico t on t.negocio_id = n.id
            left join gadu g on g.negocio_id = n.id
            left join public.planes gp on gp.id = g.plan_id
           order by coalesce(t.visitas, 0) desc, n.nombre_negocio asc
           limit 200
      ) x;

    select count(*) into v_total_negocios from public.negocios;

    return jsonb_build_object(
        'ok', true,
        'dias', v_dias,
        'desde', to_char(v_desde, 'YYYY-MM-DD'),
        'total_negocios', v_total_negocios,
        'totales', v_totales,
        'serie', v_serie,
        'top_horas', v_horas,
        'negocios', v_negocios
    );
end;
$fn$;

-- admin_trafico_negocio (definición vigente: 20270141140000_analitica_catalogo.sql)
create or replace function public.admin_trafico_negocio(
    p_negocio_id uuid,
    p_dias integer default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_dias    integer := greatest(1, least(coalesce(p_dias, 30), 365));
    v_desde   date;
    v_negocio jsonb;
    v_serie   jsonb;
    v_top     jsonb;
    v_horas   jsonb;
    v_ventas  bigint;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    v_desde := current_date - (v_dias - 1);

    with susc as (
        select distinct on (s.negocio_id)
               s.negocio_id, s.plan_id, s.estado,
               s.fecha_vencimiento, s.fecha_visible_hasta,
               coalesce(s.es_lifetime, false) as es_lifetime
          from public.suscripciones s
         where s.negocio_id = p_negocio_id
         order by s.negocio_id, s.actualizado_en desc nulls last
    ),
    prod as (
        select p.negocio_id,
               count(*)::int as cargados,
               count(*) filter (
                   where p.activo = true
                     and p.stock_actual > 0
                     and not (
                         coalesce(p.oculto, false)
                         and (p.oculto_hasta is null or p.oculto_hasta > current_date)
                     )
               )::int as publicados
          from public.productos p
         where p.negocio_id = p_negocio_id
         group by p.negocio_id
    ),
    trafico as (
        select t.negocio_id,
               sum(t.visitas)::int           as visitas,
               sum(t.vistas_producto)::int   as vistas,
               sum(t.guardados)::int         as guardados,
               sum(t.compartidos)::int       as compartidos,
               sum(t.clics_whatsapp)::int    as whatsapp,
               sum(t.segundos_total)::bigint as segundos,
               sum(t.sesiones_tiempo)::int   as sesiones_tiempo
          from public.catalogo_trafico_diario t
         where t.negocio_id = p_negocio_id
           and t.dia >= v_desde
         group by t.negocio_id
    ),
    gadu as (
        select distinct on (c.negocio_id)
               c.negocio_id, c.codigo, c.plan_id, c.expira_en, c.activo,
               c.usos_restantes, c.inicio_ciclo, c.visible_hasta, c.corte_real
          from public.cupones_prepago c
         where c.negocio_id = p_negocio_id
           and upper(c.codigo) like 'GADU-%'
         order by c.negocio_id, c.creado_en desc
    )
    select jsonb_build_object(
               'negocio_id', n.id,
               'nombre', n.nombre_negocio,
               'slug', n.slug,
               'dueno', jsonb_build_object(
                   'user_id', n.dueno_id,
                   'email', u.email,
                   'nombre', coalesce(
                       nullif(btrim(p.nombre), ''),
                       nullif(split_part(coalesce(u.email, ''), '@', 1), '')
                   ),
                   'telefono', coalesce(n.telefono, p.telefono)
               ),
               'redes', jsonb_build_object(
                   'instagram', coalesce(n.landing_instagram, n.instagram_url),
                   'facebook', n.landing_facebook,
                   'tiktok', n.landing_tiktok
               ),
               'plan', jsonb_build_object(
                   'codigo', case
                       when coalesce(s.es_lifetime, false) then 'premium'
                       else coalesce(pl.codigo, 'freemium')
                   end,
                   'nombre', case
                       when coalesce(s.es_lifetime, false) then 'Founder'
                       else coalesce(pl.nombre, 'Freemium')
                   end,
                   'es_lifetime', coalesce(s.es_lifetime, false),
                   'estado', s.estado,
                   'fecha_visible_hasta', s.fecha_visible_hasta,
                   'fecha_vencimiento', s.fecha_vencimiento
               ),
               'productos', jsonb_build_object(
                   'cargados', coalesce(pc.cargados, 0),
                   'publicados', coalesce(pc.publicados, 0)
               ),
               'metricas', jsonb_build_object(
                   'visitas', coalesce(t.visitas, 0),
                   'vistas', coalesce(t.vistas, 0),
                   'guardados', coalesce(t.guardados, 0),
                   'compartidos', coalesce(t.compartidos, 0),
                   'whatsapp', coalesce(t.whatsapp, 0),
                   'segundos', coalesce(t.segundos, 0),
                   'sesiones_tiempo', coalesce(t.sesiones_tiempo, 0),
                   'promedio_segundos', case
                       when coalesce(t.sesiones_tiempo, 0) > 0
                       then round(t.segundos::numeric / t.sesiones_tiempo)::int
                       else 0
                   end
               ),
               'gadu', case
                   when g.codigo is null then 'null'::jsonb
                   else jsonb_build_object(
                       'codigo', g.codigo,
                       'plan_codigo', gp.codigo,
                       'plan_nombre', gp.nombre,
                       'activo', g.activo,
                       'expira_en', g.expira_en,
                       'usos_restantes', g.usos_restantes,
                       'inicio_ciclo', g.inicio_ciclo,
                       'visible_hasta', g.visible_hasta,
                       'corte_real', g.corte_real
                   )
               end
           )
      into v_negocio
      from public.negocios n
      left join auth.users u on u.id = n.dueno_id
      left join public.profiles p on p.id = n.dueno_id
      left join susc s on s.negocio_id = n.id
      left join public.planes pl on pl.id = s.plan_id
      left join prod pc on pc.negocio_id = n.id
      left join trafico t on t.negocio_id = n.id
      left join gadu g on g.negocio_id = n.id
      left join public.planes gp on gp.id = g.plan_id
     where n.id = p_negocio_id;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'dia',              to_char(d.dia, 'YYYY-MM-DD'),
                       'visitas',          coalesce(t.visitas, 0),
                       'vistas_producto',  coalesce(t.vistas_producto, 0),
                       'clics_whatsapp',   coalesce(t.clics_whatsapp, 0),
                       'compartidos',      coalesce(t.compartidos, 0),
                       'guardados',        coalesce(t.guardados, 0),
                       'sesiones_tiempo',  coalesce(t.sesiones_tiempo, 0),
                       'segundos_total',   coalesce(t.segundos_total, 0),
                       'promedio_segundos', case
                           when coalesce(t.sesiones_tiempo, 0) > 0
                           then round(
                               coalesce(t.segundos_total, 0)::numeric
                               / t.sesiones_tiempo
                           )::int
                           else 0
                       end
                   )
                   order by d.dia
               ),
               '[]'::jsonb
           )
      into v_serie
      from generate_series(v_desde, current_date, interval '1 day') as d(dia)
      left join public.catalogo_trafico_diario t
        on t.negocio_id = p_negocio_id
       and t.dia = d.dia::date;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'producto_id',    v.producto_id,
                       'nombre',         p.nombre,
                       'categoria',      p.categoria,
                       'imagen_url',     p.imagen_url,
                       'precio_venta',   p.precio_venta,
                       'vistas',         v.vistas,
                       'guardados',      v.guardados,
                       'compartidos',    v.compartidos,
                       'clics_whatsapp', v.clics_whatsapp
                   )
                   order by v.vistas desc, p.nombre asc
               ),
               '[]'::jsonb
           )
      into v_top
      from (
          select pv.producto_id,
                 sum(pv.vistas)::int         as vistas,
                 sum(pv.guardados)::int      as guardados,
                 sum(pv.compartidos)::int    as compartidos,
                 sum(pv.clics_whatsapp)::int as clics_whatsapp
            from public.producto_vistas_diarias pv
           where pv.negocio_id = p_negocio_id
             and pv.dia >= v_desde
           group by pv.producto_id
           order by sum(pv.vistas) desc
           limit 5
      ) v
      left join public.productos p on p.id = v.producto_id;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'hora',     h.hora,
                       'visitas',  h.visitas,
                       'sesiones', h.sesiones
                   )
                   order by h.visitas desc, h.hora
               ),
               '[]'::jsonb
           )
      into v_horas
      from (
          select extract(hour from hora)::int as hora,
                 sum(visitas)::int            as visitas,
                 sum(sesiones)::int           as sesiones
            from public.catalogo_trafico_horario
           where negocio_id = p_negocio_id
             and hora >= v_desde::timestamptz
           group by 1
           order by sum(visitas) desc
           limit 6
      ) h;

    select count(*)
      into v_ventas
      from public.ventas v
     where v.negocio_id = p_negocio_id
       and coalesce(v.estado, 'activa') <> 'cancelada'
       and v.fecha >= v_desde;

    return jsonb_build_object(
        'ok', true,
        'dias', v_dias,
        'desde', to_char(v_desde, 'YYYY-MM-DD'),
        'negocio', v_negocio,
        'serie', v_serie,
        'top_productos', v_top,
        'top_horas', v_horas,
        'ventas', v_ventas
    );
end;
$fn$;

-- limpiar_analitica_catalogo (definición vigente: 20270141140000_analitica_catalogo.sql)
create or replace function public.limpiar_analitica_catalogo(
    p_dias integer default 400,
    p_dias_horario integer default 180
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_dias     integer := greatest(30, least(coalesce(p_dias, 400), 3650));
    v_dias_h   integer := greatest(30, least(coalesce(p_dias_horario, 180), 3650));
    v_diario   integer;
    v_producto integer;
    v_horario  integer;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    delete from public.catalogo_trafico_diario
     where dia < current_date - v_dias;
    get diagnostics v_diario = row_count;

    delete from public.producto_vistas_diarias
     where dia < current_date - v_dias;
    get diagnostics v_producto = row_count;

    delete from public.catalogo_trafico_horario
     where hora < now() - (v_dias_h || ' days')::interval;
    get diagnostics v_horario = row_count;

    return jsonb_build_object(
        'ok', true,
        'dias', v_dias,
        'dias_horario', v_dias_h,
        'diario', v_diario,
        'producto', v_producto,
        'horario', v_horario
    );
end;
$fn$;

-- calcular_rendimiento_revendedora (definición vigente: 20261231000000_auditoria_rpc_comisiones.sql)
create or replace function public.calcular_rendimiento_revendedora(
    p_revendedora_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_negocio uuid;
    v_pct numeric(5,2) := 0;
    v_nombre text;
    v_email text;
    v_total numeric(12,2) := 0;
    v_comision numeric(12,2) := 0;
    v_neto numeric(12,2) := 0;
    v_pagado numeric(12,2) := 0;
    v_pendiente numeric(12,2) := 0;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select m.negocio_id, m.porcentaje_comision
      into v_negocio, v_pct
      from public.miembros_negocio m
     where m.usuario_id = p_revendedora_id
       and m.rol = 'revendedor'
       and m.activo = true
     order by m.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_revendedora');
    end if;

    if v_self <> p_revendedora_id
       and not public.es_admin_negocio(v_negocio)
       and not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    -- Fase 59 / A4: cuenta si la cargÃ³ ella o si la venta llegÃ³ por su link.
    select coalesce(sum(v.total), 0)
      into v_total
      from public.ventas v
     where v.negocio_id = v_negocio
       and (
           v.creado_por = p_revendedora_id
           or v.origen_ref = p_revendedora_id
       )
       and coalesce(v.estado, 'activa') <> 'cancelada';

    select coalesce(sum(l.monto_pagado_a_duena), 0)
      into v_pagado
      from public.liquidaciones_revendedoras l
     where l.negocio_id = v_negocio
       and l.revendedora_id = p_revendedora_id;

    v_comision := round(v_total * coalesce(v_pct, 0) / 100, 2);
    v_neto := round(greatest(0, v_total - v_comision), 2);
    v_pendiente := round(greatest(0, v_neto - v_pagado), 2);

    select coalesce(nullif(btrim(p.nombre), ''), nullif(split_part(coalesce(u.email, ''), '@', 1), ''), 'Revendedora'),
           u.email
      into v_nombre, v_email
      from auth.users u
      left join public.profiles p on p.id = u.id
     where u.id = p_revendedora_id;

    return jsonb_build_object(
        'ok', true,
        'revendedora_id', p_revendedora_id,
        'negocio_id', v_negocio,
        'nombre', coalesce(v_nombre, 'Revendedora'),
        'email', v_email,
        'porcentaje_comision', coalesce(v_pct, 0),
        'ventas_totales', v_total,
        'comision', v_comision,
        'monto_a_transferir', v_neto,
        'total_liquidado', v_pagado,
        'saldo_pendiente', v_pendiente
    );
end;
$fn$;

-- testeo_metricas_admin (definición vigente: 20270110000000_testeo_productos.sql)
create or replace function public.testeo_metricas_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_json jsonb;
begin
    if v_self is null then return '[]'::jsonb; end if;

    select coalesce(jsonb_agg(t order by creado_en desc), '[]'::jsonb)
      into v_json
      from (
        select te.id,
               te.negocio_id,
               te.pregunta,
               te.activo,
               te.creado_en,
               coalesce((
                   select jsonb_agg(jsonb_build_object(
                       'producto_id', i.producto_id,
                       'nombre', p.nombre,
                       'imagen_url', p.imagen_url,
                       'corazones', (select count(*) from public.testeo_reacciones r
                                      where r.testeo_id = te.id and r.producto_id = i.producto_id and r.tipo = 'corazon'),
                       'fuegos', (select count(*) from public.testeo_reacciones r
                                   where r.testeo_id = te.id and r.producto_id = i.producto_id and r.tipo = 'fuego'),
                       'compartidos', (select count(*) from public.testeo_reacciones r
                                        where r.testeo_id = te.id and r.producto_id = i.producto_id and r.tipo = 'compartido'),
                       'mensajes', (select count(*) from public.testeo_mensajes m
                                     where m.testeo_id = te.id and m.producto_id = i.producto_id)
                   ) order by i.orden)
                     from public.testeo_items i
                     join public.productos p on p.id = i.producto_id
                    where i.testeo_id = te.id
               ), '[]'::jsonb) as items,
               coalesce((
                   select jsonb_agg(jsonb_build_object(
                       'producto_id', m.producto_id,
                       'mensaje', m.mensaje,
                       'creado_en', m.creado_en
                   ) order by m.creado_en desc)
                     from (
                       select * from public.testeo_mensajes
                        where testeo_id = te.id
                        order by creado_en desc
                        limit 50
                     ) m
               ), '[]'::jsonb) as mensajes
          from public.testeos te
         where public.es_admin_negocio(te.negocio_id) or public.es_superadmin_aal2()
      ) t;

    return v_json;
end;
$fn$;

-- proteger_plan_negocio (definición vigente: 20270141300000_prueba_pro_15_dias.sql)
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
    v_es_prueba     boolean := false;
begin
    if new.plan_pro is not distinct from old.plan_pro
       and new.plan_codigo is not distinct from old.plan_codigo
       and new.landing_publicada is not distinct from old.landing_publicada then
        return new;
    end if;

    if auth.uid() is null or public.es_superadmin_aal2() then
        return new;
    end if;

    v_es_prueba := public.es_prueba_pro_activa(new.id);

    select coalesce(s.es_lifetime, false) or coalesce(p.libera_landing, false) or v_es_prueba,
           case when v_es_prueba then 'pro' else coalesce(p.codigo, 'freemium') end,
           (s.fecha_vencimiento is null
            or s.fecha_vencimiento >= timezone('utc'::text, now())
            or v_es_prueba)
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
                  hint = 'El plan del negocio debe coincidir con la suscripciÃ³n.';
    end if;

    if new.landing_publicada
       and not (coalesce(v_permitido_pro, false) and coalesce(v_vigente, false)) then
        raise exception 'landing_sin_plan_vigente'
            using errcode = '42501',
                  hint = 'Solo un plan con landing vigente puede publicar la pÃ¡gina.';
    end if;

    return new;
end;
$fn$;

notify pgrst, 'reload schema';

commit;
