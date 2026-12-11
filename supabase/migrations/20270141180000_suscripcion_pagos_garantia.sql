-- ============================================================================
-- GADU Control — Fase 112 · Pagos, garantía de 20 días y cancelación
-- ============================================================================
-- Reglas confirmadas:
--   * Garantía: devolución de UN MES PRORRATEADO si se cancela dentro de los
--     primeros 20 días desde la activación inicial.
--   * Al aprobar el reembolso: baja inmediata del acceso Pro y
--     landing_publicada = false.
--   * Cancelación sin permanencia: conserva el acceso hasta el fin del período
--     visible pagado; no hay renovación automática.
--
-- Aditivo e idempotente. No toca zonas protegidas ni migraciones anteriores.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 0. Dependencias mínimas
-- ----------------------------------------------------------------------------
do $dep$
begin
    if to_regclass('public.suscripciones') is null
       or to_regclass('public.planes') is null
       or to_regclass('public.pro_cupos') is null then
        raise exception 'Faltan suscripciones/planes/pro_cupos: aplicá la fase 111 antes de la 112';
    end if;
end
$dep$;

-- ----------------------------------------------------------------------------
-- 1. Libro append-only de pagos de suscripción
-- ----------------------------------------------------------------------------
create table if not exists public.suscripcion_pagos (
    id              uuid primary key default gen_random_uuid(),
    negocio_id      uuid not null references public.negocios(id) on delete cascade,
    cupo_numero     bigint,
    tipo            text not null
                    check (tipo in ('alta', 'renovacion', 'ajuste', 'reembolso')),
    monto_ars       numeric(12, 2) not null check (monto_ars <> 0),
    periodo_dias    integer not null check (periodo_dias between 1 and 730),
    metodo          text not null default 'transferencia'
                    check (metodo in ('transferencia', 'efectivo', 'mercadopago', 'otro')),
    alias_usado     text,
    comprobante_url text,
    referencia      text,
    desde           timestamptz not null,
    hasta           timestamptz not null,
    estado          text not null default 'confirmado'
                    check (estado in ('confirmado', 'anulado')),
    reembolso_de    uuid references public.suscripcion_pagos(id) on delete set null,
    registrado_por  uuid references auth.users(id) on delete set null,
    creado_en       timestamptz not null default timezone('utc'::text, now()),
    constraint suscripcion_pago_reembolso_negativo
        check ((tipo = 'reembolso') = (monto_ars < 0))
);

comment on table public.suscripcion_pagos is
    'Fase 112: pagos y reembolsos de la suscripción. Append-only, solo por RPC.';

create index if not exists idx_suscripcion_pagos_negocio
    on public.suscripcion_pagos(negocio_id, creado_en desc);
create index if not exists idx_suscripcion_pagos_tipo
    on public.suscripcion_pagos(tipo, creado_en desc);

-- Sin políticas: el acceso es solo por RPC SECURITY DEFINER.
alter table public.suscripcion_pagos enable row level security;

-- ----------------------------------------------------------------------------
-- 2. Columnas de garantía y baja
-- ----------------------------------------------------------------------------
alter table public.suscripciones
    add column if not exists garantia_hasta timestamptz,
    add column if not exists garantia_estado text,
    add column if not exists garantia_motivo text,
    add column if not exists garantia_resuelta_en timestamptz,
    add column if not exists cancelado_en timestamptz;

comment on column public.suscripciones.garantia_hasta is
    'Fase 112: fin de la garantía de 20 días desde la activación inicial.';
comment on column public.suscripciones.garantia_estado is
    'Fase 112: vigente | solicitada | aprobada | rechazada | vencida.';

alter table public.suscripciones
    drop constraint if exists suscripciones_garantia_estado_check;

-- Estado `cancelado`: el CHECK original se creó inline y su nombre es
-- autogenerado, así que se busca por definición en vez de asumir el nombre.
-- La garantía se agrega después del DO para que este no la vuelva a borrar.
do $estado$
declare
    v_conname text;
begin
    for v_conname in
        select c.conname
          from pg_constraint c
         where c.conrelid = 'public.suscripciones'::regclass
           and c.contype = 'c'
           and pg_get_constraintdef(c.oid) ilike '%estado%'
    loop
        execute format('alter table public.suscripciones drop constraint %I', v_conname);
    end loop;
end
$estado$;

alter table public.suscripciones
    add constraint suscripciones_estado_check
    check (estado in ('trial', 'activo', 'vencido', 'cancelado'));

alter table public.suscripciones
    add constraint suscripciones_garantia_estado_check
    check (
        garantia_estado is null
        or garantia_estado in ('vigente', 'solicitada', 'aprobada', 'rechazada', 'vencida')
    );

-- ----------------------------------------------------------------------------
-- 3. Estado de cobro para el panel
-- ----------------------------------------------------------------------------
create or replace function public.pro_estado_cobro(p_negocio_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select case
        when s.garantia_estado = 'solicitada' then 'garantia'
        when s.estado = 'cancelado' then 'cancelado'
        when s.fecha_vencimiento is not null
             and s.fecha_vencimiento < timezone('utc'::text, now()) then 'pendiente'
        when s.fecha_visible_hasta is not null
             and s.fecha_visible_hasta < timezone('utc'::text, now()) then 'en_gracia'
        else 'al_dia'
    end
      from public.suscripciones s
     where s.negocio_id = p_negocio_id;
$fn$;

-- ----------------------------------------------------------------------------
-- 4. Contratar / renovar Plan Pro (cobro manual confirmado)
-- ----------------------------------------------------------------------------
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
    v_susc        public.suscripciones%rowtype;
    v_plan        public.planes%rowtype;
    v_plan_actual text;
    v_cupo        public.pro_cupos%rowtype;
    v_inicio      timestamptz;
    v_visible     timestamptz;
    v_corte       timestamptz;
    v_monto       numeric;
    v_precio      numeric;
    v_tipo        text;
    v_pago_id     uuid;
    v_id          uuid;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id) then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    if p_dias is null or p_dias < 1 or p_dias > 730 then
        return jsonb_build_object('ok', false, 'motivo', 'dias_invalidos');
    end if;

    select * into v_plan
      from public.planes p
     where p.codigo = 'pro'
       and coalesce(p.activo, true)
     limit 1;

    if v_plan.id is null then
        return jsonb_build_object('ok', false, 'motivo', 'plan_invalido');
    end if;

    perform 1
       from public.negocios n
      where n.id = p_negocio_id
      for update;

    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);
    v_id := v_susc.id;

    select * into v_susc
      from public.suscripciones s
     where s.id = v_id
     for update;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'sin_suscripcion');
    end if;

    if coalesce(v_susc.es_lifetime, false) then
        return jsonb_build_object('ok', false, 'motivo', 'es_founder');
    end if;

    select coalesce(p.codigo, 'freemium') into v_plan_actual
      from public.planes p
     where p.id = v_susc.plan_id;
    v_plan_actual := coalesce(v_plan_actual, 'freemium');

    v_cupo := public.asegurar_cupo_pro(p_negocio_id);
    v_precio := public.precio_vigente_pro(p_negocio_id);

    v_monto := coalesce(p_monto, round(v_precio * p_dias / 30.0, 2));
    if v_monto is null or v_monto <= 0 then
        return jsonb_build_object('ok', false, 'motivo', 'monto_invalido');
    end if;

    -- Si el plan pago está vigente, el nuevo período arranca al terminar el
    -- visible; si estaba en Freemium o vencido, arranca ahora.
    v_inicio := case
        when v_plan_actual = 'freemium' then timezone('utc'::text, now())
        else greatest(
            coalesce(v_susc.fecha_visible_hasta, timezone('utc'::text, now())),
            timezone('utc'::text, now())
        )
    end;
    v_visible := v_inicio + (p_dias || ' days')::interval;
    v_corte := v_visible + interval '10 days';
    v_tipo := case when v_plan_actual = 'pro' then 'renovacion' else 'alta' end;

    update public.suscripciones s
       set plan_id = v_plan.id,
           estado = 'activo',
           fecha_inicio = coalesce(fecha_inicio, v_inicio),
           fecha_visible_hasta = v_visible,
           fecha_vencimiento = v_corte,
           cupo_numero = v_cupo.numero,
           tramo = v_cupo.tramo,
           precio_pactado_ars = v_precio,
           precio_pactado_hasta = v_cupo.vigente_hasta,
           precio_origen = v_cupo.origen,
           garantia_hasta = case
               when v_tipo = 'alta' then timezone('utc'::text, now()) + interval '20 days'
               else garantia_hasta
           end,
           garantia_estado = case
               when v_tipo = 'alta' then 'vigente'
               else garantia_estado
           end,
           cancelado_en = null,
           actualizado_en = timezone('utc'::text, now())
     where s.id = v_id;

    update public.negocios n
       set plan_codigo = 'pro',
           plan_pro = true,
           actualizado_en = timezone('utc'::text, now())
     where n.id = p_negocio_id;

    insert into public.suscripcion_pagos (
        negocio_id, cupo_numero, tipo, monto_ars, periodo_dias, metodo,
        alias_usado, comprobante_url, referencia, desde, hasta, estado,
        registrado_por
    ) values (
        p_negocio_id, v_cupo.numero, v_tipo, v_monto, p_dias, 'transferencia',
        nullif(btrim(coalesce(p_alias, '')), ''),
        nullif(btrim(coalesce(p_comprobante_url, '')), ''),
        nullif(btrim(coalesce(p_referencia, '')), ''),
        v_inicio, v_visible, 'confirmado', auth.uid()
    )
    returning id into v_pago_id;

    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, detalle
    ) values (
        auth.uid(),
        (select email from auth.users where id = auth.uid()),
        case when v_tipo = 'alta' then 'pro_activado' else 'pro_renovado' end,
        'suscripcion',
        p_negocio_id::text,
        jsonb_build_object(
            'cupo', v_cupo.numero,
            'tramo', v_cupo.tramo,
            'precio_ars', v_precio,
            'monto_ars', v_monto,
            'dias', p_dias,
            'alias', p_alias,
            'referencia', p_referencia,
            'desde', v_inicio,
            'hasta', v_visible
        )
    );

    return jsonb_build_object(
        'ok', true,
        'negocio_id', p_negocio_id,
        'plan_codigo', 'pro',
        'cupo_numero', v_cupo.numero,
        'tramo', v_cupo.tramo,
        'precio_ars', v_precio,
        'monto_ars', v_monto,
        'periodo_dias', p_dias,
        'fecha_visible_hasta', v_visible,
        'fecha_vencimiento', v_corte,
        'pago_id', v_pago_id,
        'tipo', v_tipo
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 5. Cancelación sin permanencia
-- ----------------------------------------------------------------------------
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
    if not public.es_superadmin() then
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

-- ----------------------------------------------------------------------------
-- 6. Reembolso de garantía (primer mes prorrateado)
-- ----------------------------------------------------------------------------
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
    if not public.es_superadmin() then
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

    -- El cupo queda en baja y NO se recicla: conserva su número para siempre.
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

-- ----------------------------------------------------------------------------
-- 7. Permisos
-- ----------------------------------------------------------------------------
revoke all on table public.suscripcion_pagos from public, anon, authenticated;

revoke all on function public.pro_estado_cobro(uuid) from public;
grant execute on function public.pro_estado_cobro(uuid) to authenticated;

revoke all on function public.contratar_plan_pro(uuid, integer, numeric, text, text, text)
    from public, anon;
grant execute on function public.contratar_plan_pro(uuid, integer, numeric, text, text, text)
    to authenticated;

revoke all on function public.admin_cancelar_suscripcion(uuid, text) from public, anon;
grant execute on function public.admin_cancelar_suscripcion(uuid, text) to authenticated;

revoke all on function public.admin_reembolsar_primer_mes(uuid, text, text) from public, anon;
grant execute on function public.admin_reembolsar_primer_mes(uuid, text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 8. Comentarios
-- ----------------------------------------------------------------------------
comment on function public.contratar_plan_pro(uuid, integer, numeric, text, text, text) is
    'Fase 112: activa/renueva Pro con cobro manual confirmado, asigna cupo y registra el pago.';
comment on function public.admin_cancelar_suscripcion(uuid, text) is
    'Fase 112: cancela sin permanencia; conserva el acceso hasta el fin del período pagado.';
comment on function public.admin_reembolsar_primer_mes(uuid, text, text) is
    'Fase 112: reembolso de garantía (un mes prorrateado) con baja inmediata del acceso Pro.';

notify pgrst, 'reload schema';

commit;
