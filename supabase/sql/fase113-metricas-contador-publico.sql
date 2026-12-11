-- ============================================================================
-- GADU Control — Fase 113 · Contador público, resumen y MRR real
-- ============================================================================
-- Incluye:
--   * contador_pro_publico()  → agregados anónimos para la landing.
--   * admin_suscripciones_resumen() → vista interna por tramos y cobro.
--   * admin_metricas_saas()   → MRR con precio pactado (no precio de lista).
--
-- Aditivo e idempotente. Conserva todas las claves actuales de las RPC.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 0. Dependencias mínimas
-- ----------------------------------------------------------------------------
do $dep$
begin
    if to_regclass('public.pro_cupos') is null
       or to_regclass('public.pro_contador') is null
       or to_regclass('public.suscripcion_pagos') is null then
        raise exception 'Faltan pro_cupos/pro_contador/suscripcion_pagos: aplicá las fases 111 y 112 antes de la 113';
    end if;
end
$dep$;

-- ----------------------------------------------------------------------------
-- 1. Contador público (solo agregados, sin PII)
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
    )
    select jsonb_build_object(
        'cupos_asignados', c.ultimo,
        'siguiente_cupo', c.ultimo + 1,
        'tramo', public.tramo_pro(c.ultimo + 1),
        'tramo_etiqueta', (
            select t.etiqueta
              from public.pro_tramos t
             where t.tramo = public.tramo_pro(c.ultimo + 1)
        ),
        'tope_tramo', (
            select t.hasta_cupo
              from public.pro_tramos t
             where t.tramo = public.tramo_pro(c.ultimo + 1)
        ),
        'precio_ars', public.precio_tramo_pro(c.ultimo + 1),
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
    'Fase 113: cupo/tramo/ritmo agregados para la landing. Sin nombres ni emails.';

-- ----------------------------------------------------------------------------
-- 2. Resumen interno para SuperAdmin
-- ----------------------------------------------------------------------------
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
    if not public.es_superadmin() then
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

comment on function public.admin_suscripciones_resumen() is
    'Fase 113: vista interna por tramos, cupo, alias del último pago y estado de cobro.';

-- ----------------------------------------------------------------------------
-- 3. MRR con precio pactado (conserva claves históricas)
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
    v_tramos    jsonb;
    v_founders  bigint;
    v_founders_activos bigint;
begin
    if not public.es_superadmin() then
        raise exception 'Solo el superadmin puede consultar las métricas SaaS'
            using errcode = '42501';
    end if;

    if to_regclass('public.planes') is null
       or to_regclass('public.suscripciones') is null then
        raise exception 'Faltan las tablas public.planes y/o public.suscripciones'
            using errcode = '42P01';
    end if;

    if to_regclass('public.pro_cupos') is null then
        raise exception 'Falta public.pro_cupos: aplicá la fase 111 antes de la 113'
            using errcode = '42P01';
    end if;

    -- MRR: precio pactado real; legacy sin snapshot cae al precio de lista.
    select coalesce(sum(coalesce(s.precio_pactado_ars, p.precio_usd)), 0)
      into v_mrr
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.estado = 'activo'
       and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
       and not s.es_lifetime;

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

    v_vencidos := greatest(0, v_total - v_activos - v_trial - v_founders);

    select count(*) into v_ventas    from public.ventas;
    select count(*) into v_clientes  from public.clientes;
    select count(*) into v_productos from public.productos;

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
                 count(*) as negocios,
                 coalesce(sum(coalesce(s.precio_pactado_ars, p.precio_usd)), 0) as mrr_usd
            from public.suscripciones s
            join public.planes p on p.id = s.plan_id
           where s.estado = 'activo'
             and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
             and not s.es_lifetime
           group by p.id, p.nombre, p.precio_usd
      ) t;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'tramo', x.tramo,
                       'etiqueta', x.etiqueta,
                       'cupos', x.cupos,
                       'mrr_ars', x.mrr_ars
                   )
                   order by x.tramo
               ),
               '[]'::jsonb
           )
      into v_tramos
      from (
          select c.tramo,
                 t.etiqueta,
                 count(*) as cupos,
                 coalesce(sum(c.precio_ars), 0) as mrr_ars
            from public.pro_cupos c
            join public.pro_tramos t on t.tramo = c.tramo
            join public.suscripciones s on s.negocio_id = c.negocio_id
            join public.planes p on p.id = s.plan_id and p.codigo = 'pro'
           where c.estado = 'activo'
             and s.estado = 'activo'
             and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
             and not s.es_lifetime
           group by c.tramo, t.etiqueta
      ) x;

    return jsonb_build_object(
        'mrr_usd',           coalesce(v_mrr, 0),
        'mrr_ars',           coalesce(v_mrr, 0),
        'negocios_total',    v_total,
        'negocios_activos',  v_activos,
        'negocios_trial',    v_trial,
        'negocios_vencidos', v_vencidos,
        'founders_total',    coalesce(v_founders, 0),
        'founders_activos',  coalesce(v_founders_activos, 0),
        'ventas_total',      v_ventas,
        'clientes_total',    v_clientes,
        'productos_total',   v_productos,
        'planes',            v_planes,
        'por_tramo',         v_tramos
    );
end;
$fn$;

comment on function public.admin_metricas_saas() is
    'Fase 113: métricas SaaS con MRR por precio pactado, desglose por plan y por tramo. Founders excluidos.';

-- ----------------------------------------------------------------------------
-- 4. Permisos
-- ----------------------------------------------------------------------------
revoke all on function public.contador_pro_publico() from public;
grant execute on function public.contador_pro_publico() to anon, authenticated;

revoke all on function public.admin_suscripciones_resumen() from public, anon;
grant execute on function public.admin_suscripciones_resumen() to authenticated;

revoke all on function public.admin_metricas_saas() from public, anon;
grant execute on function public.admin_metricas_saas() to authenticated;

notify pgrst, 'reload schema';

commit;
