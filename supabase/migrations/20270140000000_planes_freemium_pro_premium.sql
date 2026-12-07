-- ============================================================================
-- GADU Control — Fase 98: planes Freemium / Pro / Premium
-- ============================================================================
-- Prepara la base para el modelo de 3 planes:
--   Freemium $0    : 30 productos, 1 empleado, 1 revendedor, sin landing pública.
--   Pro      $35k  : 100 productos, 2 empleados, 2 revendedores, landing + QR.
--   Premium  $70k  : 1.000 productos, 10 empleados, 10 revendedores, landing + QR.
--
-- Incluye:
--   1. Columnas nuevas en `planes` y `negocios`.
--   2. Upsert de los 3 planes y mapeo de suscripciones actuales.
--   3. Trials existentes -> Freemium activo sin vencimiento.
--   4. RPCs de suscripción, planes públicos, landing y SuperAdmin.
--   5. Trigger de tope de productos dinámico por plan.
--
-- Idempotente. NO borra datos. Se aplica DESPUÉS de fase97.
-- No ejecutar contra Supabase remoto desde la app: es una migración local.
-- ============================================================================

begin;

-- Compatibilidad con instalaciones que ya tenían Fase 97 aplicada.
alter table public.negocios
    add column if not exists landing_tiktok text;

alter table public.negocios
    add column if not exists landing_video_url text;

-- ----------------------------------------------------------------------------
-- 1. Columnas nuevas
-- ----------------------------------------------------------------------------
alter table public.planes
    add column if not exists codigo text;

alter table public.planes
    add column if not exists limite_productos integer not null default 30;

alter table public.planes
    add column if not exists libera_landing boolean not null default false;

alter table public.planes
    add column if not exists temas_landing jsonb not null default '[]'::jsonb;

alter table public.planes
    add column if not exists disenos_landing jsonb not null default '[]'::jsonb;

create unique index if not exists planes_codigo_key
    on public.planes (codigo)
    where codigo is not null;

alter table public.negocios
    add column if not exists plan_codigo text not null default 'freemium';

alter table public.negocios
    add column if not exists landing_tema text not null default 'libreta';

alter table public.negocios
    add column if not exists landing_diseno text not null default 'clasico';

alter table public.negocios
    add column if not exists landing_mostrar_resenas boolean not null default false;

alter table public.negocios
    add column if not exists landing_google_resenas_url text;

alter table public.negocios
    add column if not exists landing_comentarios jsonb not null default '[]'::jsonb;

alter table public.negocios
    add column if not exists landing_mostrar_galeria boolean not null default false;

alter table public.negocios
    add column if not exists landing_galeria jsonb not null default '[]'::jsonb;

alter table public.negocios
    add column if not exists landing_mostrar_consulta boolean not null default false;

alter table public.negocios
    add column if not exists landing_tipos_consulta jsonb not null default '[]'::jsonb;

alter table public.negocios
    add column if not exists landing_preguntas_frecuentes jsonb not null default '[]'::jsonb;

alter table public.negocios
    add column if not exists landing_formas_pago text;

alter table public.negocios
    add column if not exists landing_envios text;

comment on column public.planes.limite_productos is
    'Tope de productos activos del plan (30/100/1000).';
comment on column public.planes.libera_landing is
    'Pro y Premium publican la landing; Freemium solo la previsualiza.';
comment on column public.negocios.plan_codigo is
    'Plan vigente del negocio: freemium | pro | premium.';

-- ----------------------------------------------------------------------------
-- 1.b Precio 0 permitido SOLO para Freemium (los pagos siguen estrictos)
-- ----------------------------------------------------------------------------
-- La Fase 82 creó `planes_precio_usd_rango` con un piso de 1.000 ARS. El plan
-- Freemium es $0, así que se reemplaza el constraint de forma idempotente:
--   * Freemium: precio_usd = 0.
--   * Pagos (Pro/Premium/legacy): 1.000 a 5.000.000 ARS.
alter table public.planes
    drop constraint if exists planes_precio_usd_rango;

alter table public.planes
    add constraint planes_precio_usd_rango
    check (
        (precio_usd = 0 and lower(coalesce(codigo, '')) = 'freemium')
        or (precio_usd >= 1000 and precio_usd <= 5000000)
    );

comment on constraint planes_precio_usd_rango on public.planes is
    'Precio base: $0 sólo para Freemium; planes pagos entre 1.000 y 5.000.000 ARS.';

-- ----------------------------------------------------------------------------
-- 2. Upsert de los 3 planes
-- ----------------------------------------------------------------------------
insert into public.planes (
    nombre, codigo, precio_usd, precio_base_usd, limite_empleados,
    limite_revendedores, limite_productos, libera_landing,
    temas_landing, disenos_landing, dias_duracion, activo
)
values
    ('Freemium', 'freemium', 0, null, 1, 1, 30, false,
     '["libreta"]'::jsonb, '["clasico"]'::jsonb, 30, true),
    ('Pro', 'pro', 35000, 35, 2, 2, 100, true,
     '["libreta","noir","rose"]'::jsonb,
     '["clasico","editorial"]'::jsonb, 30, true),
    ('Premium', 'premium', 70000, 70, 10, 10, 1000, true,
     '["libreta","noir","tinta","rose","bosque","pizarra","cobalto","lavanda","violeta","durazno","fucsia","turquesa"]'::jsonb,
     '["clasico","editorial","minimal","vidriera"]'::jsonb, 30, true)
on conflict (nombre) do update set
    codigo = excluded.codigo,
    precio_usd = excluded.precio_usd,
    precio_base_usd = excluded.precio_base_usd,
    limite_empleados = excluded.limite_empleados,
    limite_revendedores = excluded.limite_revendedores,
    limite_productos = excluded.limite_productos,
    libera_landing = excluded.libera_landing,
    temas_landing = excluded.temas_landing,
    disenos_landing = excluded.disenos_landing,
    dias_duracion = excluded.dias_duracion,
    activo = true,
    actualizado_en = timezone('utc'::text, now());

-- ----------------------------------------------------------------------------
-- 3. Mapeo de suscripciones actuales
-- ----------------------------------------------------------------------------
-- 3.1 Emprendedor -> Pro.
update public.suscripciones s
   set plan_id = (select p.id from public.planes p where p.codigo = 'pro' limit 1),
       actualizado_en = timezone('utc'::text, now())
 where s.plan_id in (
       select p.id from public.planes p where p.nombre = 'Emprendedor'
 );

-- 3.2 Equipo y Mayorista -> Premium.
update public.suscripciones s
   set plan_id = (select p.id from public.planes p where p.codigo = 'premium' limit 1),
       actualizado_en = timezone('utc'::text, now())
 where s.plan_id in (
       select p.id from public.planes p where p.nombre in ('Equipo', 'Mayorista')
 );

-- 3.3 Trials existentes -> Freemium activo sin vencimiento.
update public.suscripciones s
   set plan_id = (select p.id from public.planes p where p.codigo = 'freemium' limit 1),
       estado = 'activo',
       fecha_vencimiento = timezone('utc'::text, now()) + interval '100 years',
       saldo_disponible = 0,
       actualizado_en = timezone('utc'::text, now())
 where s.estado = 'trial';

-- 3.4 Legacy: los planes viejos quedan inactivos (no se borran).
update public.planes
   set activo = false,
       actualizado_en = timezone('utc'::text, now())
 where nombre in ('Emprendedor', 'Equipo', 'Mayorista');

-- 3.5 Backfill de negocios.plan_codigo y compatibilidad con plan_pro.
update public.negocios n
   set plan_codigo = coalesce(
           (select p.codigo
              from public.suscripciones s
              join public.planes p on p.id = s.plan_id
             where s.negocio_id = n.id
             limit 1),
           'freemium'
       ),
       plan_pro = coalesce(
           (select p.libera_landing
              from public.suscripciones s
              join public.planes p on p.id = s.plan_id
             where s.negocio_id = n.id
             limit 1),
           false
       );

-- ----------------------------------------------------------------------------
-- 4. Suscripción: Freemium activo sin vencimiento
-- ----------------------------------------------------------------------------
create or replace function public.f4_asegurar_suscripcion(p_negocio_id uuid)
returns public.suscripciones
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_plan  uuid;
    v_susc  public.suscripciones%rowtype;
begin
    select * into v_susc
      from public.suscripciones s
     where s.negocio_id = p_negocio_id;

    if v_susc.id is not null then
        return v_susc;
    end if;

    select p.id into v_plan
      from public.planes p
     where p.codigo = 'freemium'
       and coalesce(p.activo, true) = true
     limit 1;

    if v_plan is null then
        select p.id into v_plan
          from public.planes p
         where coalesce(p.activo, true) = true
         order by p.precio_usd asc, p.nombre asc, p.id asc
         limit 1;
    end if;

    if v_plan is null then
        raise exception 'No hay planes configurados en public.planes';
    end if;

    insert into public.suscripciones
        (negocio_id, plan_id, estado, fecha_inicio, fecha_vencimiento, saldo_disponible)
    values
        (p_negocio_id, v_plan, 'activo', timezone('utc'::text, now()),
         timezone('utc'::text, now()) + interval '100 years', 0)
    on conflict (negocio_id) do nothing
    returning * into v_susc;

    if v_susc.id is null then
        select * into v_susc
          from public.suscripciones s
         where s.negocio_id = p_negocio_id;
    end if;

    return v_susc;
end;
$fn$;

comment on function public.f4_asegurar_suscripcion(uuid) is
    'Fase 98: devuelve la suscripción del negocio; si no existe crea Freemium activo sin vencimiento.';

-- ----------------------------------------------------------------------------
-- 5. Panel de suscripción (Freemium no se bloquea)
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
    v_es_gratis boolean;
    v_es_lifetime boolean;
    v_admin     bigint;
    v_emp       bigint;
    v_rev       bigint;
begin
    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);

    select * into v_plan from public.planes p where p.id = v_susc.plan_id;

    v_es_lifetime := coalesce(v_susc.es_lifetime, false);
    v_es_gratis := (not v_es_lifetime)
                   and (coalesce(v_plan.codigo = 'freemium', false)
                        or coalesce(v_plan.precio_usd <= 0, false));

    v_efectivo := case
        when v_es_lifetime then 'activo'
        when v_es_gratis then 'activo'
        when v_susc.fecha_vencimiento < timezone('utc'::text, now()) then 'vencido'
        else v_susc.estado
    end;
    v_dias := case when v_es_lifetime or v_es_gratis then 0
                   else greatest(0, (v_susc.fecha_vencimiento::date - current_date))
              end;
    v_vencida := (v_efectivo = 'vencido');

    if v_es_lifetime then
        v_bloqueada := false;
        v_motivo := 'ok';
    elsif v_es_gratis then
        v_bloqueada := false;
        v_motivo := 'ok';
    elsif v_vencida then
        v_bloqueada := true;
        v_motivo := 'vencida';
    elsif v_efectivo = 'activo' and v_susc.saldo_disponible <= 0 then
        v_bloqueada := true;
        v_motivo := 'sin_saldo';
    else
        v_bloqueada := false;
        v_motivo := 'ok';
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
            'codigo', case when v_es_lifetime then 'premium' else v_plan.codigo end,
            'nombre', case when v_es_lifetime then 'Founder' else v_plan.nombre end,
            'precio_usd', v_plan.precio_usd,
            'limite_empleados', case when v_es_lifetime then 2147483647 else v_plan.limite_empleados end,
            'limite_revendedores', case when v_es_lifetime then 2147483647 else v_plan.limite_revendedores end,
            'limite_productos', case when v_es_lifetime then 1000 else v_plan.limite_productos end,
            'libera_landing', (v_es_lifetime or coalesce(v_plan.libera_landing, false)),
            'temas_landing', case
                                 when v_es_lifetime then
                                     '["libreta","noir","tinta","rose","bosque","pizarra","cobalto","lavanda","violeta","durazno","fucsia","turquesa"]'::jsonb
                                 else coalesce(v_plan.temas_landing, '[]'::jsonb)
                             end,
            'disenos_landing', case
                                   when v_es_lifetime then
                                       '["clasico","editorial","minimal","vidriera"]'::jsonb
                                   else coalesce(v_plan.disenos_landing, '[]'::jsonb)
                               end,
            'dias_duracion', v_plan.dias_duracion,
            'es_gratis', v_es_gratis,
            'es_lifetime', v_es_lifetime
        ),
        'suscripcion', jsonb_build_object(
            'estado', v_susc.estado,
            'fecha_inicio', v_susc.fecha_inicio,
            'fecha_vencimiento', v_susc.fecha_vencimiento,
            'saldo_disponible', v_susc.saldo_disponible,
            'es_lifetime', v_es_lifetime
        ),
        'estado_efectivo', v_efectivo,
        'dias_restantes', v_dias,
        'vencida', v_vencida,
        'bloqueada', v_bloqueada,
        'motivo', v_motivo,
        'es_gratis', v_es_gratis,
        'es_lifetime', v_es_lifetime,
        'uso', jsonb_build_object(
            'administradores', v_admin,
            'empleados', v_emp,
            'revendedores', v_rev
        ),
        'limites', jsonb_build_object(
            'empleados', case when v_es_lifetime then 2147483647 else v_plan.limite_empleados end,
            'revendedores', case when v_es_lifetime then 2147483647 else v_plan.limite_revendedores end,
            'productos', case when v_es_lifetime then 1000 else v_plan.limite_productos end
        ),
        'sin_suscripcion', false
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 6. mi_suscripcion()
-- ----------------------------------------------------------------------------
create or replace function public.mi_suscripcion()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid     uuid := auth.uid();
    v_negocio uuid;
    v_nombre  text;
    v_panel   jsonb;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_negocio := public.f4_negocio_del_usuario();
    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    select n.nombre_negocio into v_nombre
      from public.negocios n
     where n.id = v_negocio;

    v_panel := public.f4_panel_suscripcion_json(v_negocio);

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_negocio,
        'nombre_negocio', v_nombre,
        'plan', v_panel->'plan',
        'suscripcion', v_panel->'suscripcion',
        'estado_efectivo', v_panel->'estado_efectivo',
        'dias_restantes', v_panel->'dias_restantes',
        'vencida', v_panel->'vencida',
        'bloqueada', v_panel->'bloqueada',
        'motivo', v_panel->'motivo',
        'es_gratis', v_panel->'es_gratis',
        'es_lifetime', v_panel->'es_lifetime',
        'uso', v_panel->'uso',
        'limites', v_panel->'limites',
        'sin_suscripcion', v_panel->'sin_suscripcion'
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 7. planes_publicos() con los campos nuevos
-- ----------------------------------------------------------------------------
drop function if exists public.planes_publicos();

create or replace function public.planes_publicos()
returns table (
    nombre text,
    codigo text,
    precio_ars numeric,
    precio_base_usd numeric,
    limite_empleados integer,
    limite_revendedores integer,
    limite_productos integer,
    libera_landing boolean,
    temas_landing jsonb,
    disenos_landing jsonb,
    dias_duracion integer,
    precios_periodos jsonb,
    descuentos_periodos jsonb,
    plazos jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.nombre::text,
    coalesce(p.codigo, '')::text,
    p.precio_usd::numeric as precio_ars,
    p.precio_base_usd::numeric as precio_base_usd,
    greatest(0, coalesce(p.limite_empleados, 0))::integer as limite_empleados,
    greatest(0, coalesce(p.limite_revendedores, 0))::integer as limite_revendedores,
    greatest(0, coalesce(p.limite_productos, 30))::integer as limite_productos,
    coalesce(p.libera_landing, false) as libera_landing,
    coalesce(p.temas_landing, '[]'::jsonb) as temas_landing,
    coalesce(p.disenos_landing, '[]'::jsonb) as disenos_landing,
    greatest(1, coalesce(p.dias_duracion, 30))::integer as dias_duracion,
    coalesce(p.precios_periodos, '{}'::jsonb) as precios_periodos,
    coalesce(p.descuentos_periodos, '{}'::jsonb) as descuentos_periodos,
    (
      select coalesce(jsonb_agg(pp.dias order by pp.orden, pp.dias), '[]'::jsonb)
        from public.planes_plazos pp
       where pp.activo
    ) as plazos
  from public.planes p
  where coalesce(p.activo, true) = true
  order by p.precio_usd asc, p.nombre asc;
$$;

revoke all on function public.planes_publicos() from public;
grant execute on function public.planes_publicos() to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 8. Trigger de productos: límite dinámico por plan
-- ----------------------------------------------------------------------------
create or replace function public.f98_limite_productos_plan()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_limite integer;
    v_total  integer;
    v_es_lifetime boolean;
begin
    if new.negocio_id is null then
        return new;
    end if;

    select coalesce(s.es_lifetime, false), p.limite_productos
      into v_es_lifetime, v_limite
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.negocio_id = new.negocio_id
     limit 1;

    -- Founder/Lifetime no tiene tope de productos.
    if coalesce(v_es_lifetime, false) then
        return new;
    end if;

    v_limite := coalesce(v_limite, 30);

    select count(*) into v_total
      from public.productos pr
     where pr.negocio_id = new.negocio_id;

    if v_total >= v_limite then
        raise exception 'plan_limite_productos'
            using errcode = 'P0001',
                  detail = format('El plan permite %s productos activos.', v_limite),
                  hint = 'Pasá a Pro o Premium para cargar más productos.';
    end if;

    return new;
end;
$fn$;

drop trigger if exists trg_f97_limite_productos on public.productos;
drop trigger if exists trg_f98_limite_productos on public.productos;
create trigger trg_f98_limite_productos
    before insert on public.productos
    for each row
    execute function public.f98_limite_productos_plan();

-- ----------------------------------------------------------------------------
-- 9. SuperAdmin: asignar plan por código
-- ----------------------------------------------------------------------------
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
    v_plan public.planes%rowtype;
    v_susc public.suscripciones%rowtype;
    v_saldo_anterior numeric;
    v_saldo_nuevo numeric;
    v_credito numeric := 0;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id)
    then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    select * into v_plan
      from public.planes p
     where p.codigo = lower(btrim(coalesce(p_plan_codigo, '')))
       and coalesce(p.activo, true) = true
     limit 1;

    if v_plan.id is null then
        return jsonb_build_object('ok', false, 'motivo', 'plan_invalido');
    end if;

    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);

    -- F1: un plan pago asignado por soporte no puede quedar bloqueado por
    -- saldo 0. Se acredita como mínimo el precio de un período, con movimiento
    -- de billetera para que el saldo y el historial sigan cuadrando.
    v_saldo_anterior := v_susc.saldo_disponible;
    v_saldo_nuevo := case
        when v_plan.codigo = 'freemium' then 0
        when v_plan.precio_usd > v_saldo_anterior then v_plan.precio_usd
        else v_saldo_anterior
    end;
    v_credito := greatest(0, v_saldo_nuevo - v_saldo_anterior);

    update public.suscripciones s
       set plan_id = v_plan.id,
           estado = 'activo',
           fecha_vencimiento = timezone('utc'::text, now())
               + case when v_plan.codigo = 'freemium'
                      then interval '100 years'
                      else interval '30 days'
                 end,
           saldo_disponible = v_saldo_nuevo,
           actualizado_en = timezone('utc'::text, now())
     where s.id = v_susc.id;

    if v_credito > 0 then
        insert into public.billetera_movimientos
            (negocio_id, monto, tipo, creado_por, notas)
        values
            (p_negocio_id, v_credito, 'recarga', auth.uid(),
             format('Activación manual del plan %s', v_plan.nombre));
    end if;

    update public.negocios n
       set plan_codigo = v_plan.codigo,
           plan_pro = (coalesce(v_susc.es_lifetime, false) or coalesce(v_plan.libera_landing, false)),
           landing_publicada = case
                                   when coalesce(v_susc.es_lifetime, false) then true
                                   when coalesce(v_plan.libera_landing, false) then n.landing_publicada
                                   else false
                               end,
           actualizado_en = timezone('utc'::text, now())
     where n.id = p_negocio_id;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', p_negocio_id,
        'plan_codigo', v_plan.codigo,
        'plan_nombre', case when coalesce(v_susc.es_lifetime, false) then 'Founder' else v_plan.nombre end,
        'libera_landing', (coalesce(v_susc.es_lifetime, false) or coalesce(v_plan.libera_landing, false)),
        'limite_productos', case when coalesce(v_susc.es_lifetime, false) then 2147483647 else v_plan.limite_productos end,
        'limite_empleados', case when coalesce(v_susc.es_lifetime, false) then 2147483647 else v_plan.limite_empleados end,
        'limite_revendedores', case when coalesce(v_susc.es_lifetime, false) then 2147483647 else v_plan.limite_revendedores end,
        'saldo_acreditado', v_credito,
        'saldo_disponible', v_saldo_nuevo
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.admin_marcar_plan(uuid, text) is
    'Fase 98: asigna Freemium/Pro/Premium a un negocio. Sólo superadmin.';

-- Compatibilidad con la UI anterior de dos estados.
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

-- ----------------------------------------------------------------------------
-- 10. admin_negocios() con plan y landing
-- ----------------------------------------------------------------------------
create or replace function public.admin_negocios()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocios jsonb;
begin
    if not public.es_superadmin() then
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

-- ----------------------------------------------------------------------------
-- 11. Landing propia: plan, temas y diseño
-- ----------------------------------------------------------------------------
create or replace function public.mi_landing_propia()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid uuid := auth.uid();
    v_negocio uuid;
    v_fila public.negocios%rowtype;
    v_plan public.planes%rowtype;
    v_es_lifetime boolean;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_negocio := public.f4_negocio_del_usuario();
    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    select * into v_fila from public.negocios n where n.id = v_negocio;
    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    perform public.f4_asegurar_suscripcion(v_negocio);

    select coalesce(s.es_lifetime, false)
      into v_es_lifetime
      from public.suscripciones s
     where s.negocio_id = v_negocio
     limit 1;

    select p.* into v_plan
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.negocio_id = v_negocio
     limit 1;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_fila.id,
        'nombre_negocio', v_fila.nombre_negocio,
        'slug', v_fila.slug,
        'telefono', v_fila.telefono,
        'logo_url', v_fila.logo_url,
        'plan_codigo', case when v_es_lifetime then 'premium' else coalesce(v_plan.codigo, v_fila.plan_codigo, 'freemium') end,
        'plan_nombre', case when v_es_lifetime then 'Founder' else coalesce(v_plan.nombre, 'Freemium') end,
        'plan_pro', (v_es_lifetime or coalesce(v_plan.libera_landing, false)),
        'libera_landing', (v_es_lifetime or coalesce(v_plan.libera_landing, false)),
        'temas_landing', case
                             when v_es_lifetime then
                                 '["libreta","noir","tinta","rose","bosque","pizarra","cobalto","lavanda","violeta","durazno","fucsia","turquesa"]'::jsonb
                             else coalesce(v_plan.temas_landing, '["libreta"]'::jsonb)
                         end,
        'disenos_landing', case
                               when v_es_lifetime then
                                   '["clasico","editorial","minimal","vidriera"]'::jsonb
                               else coalesce(v_plan.disenos_landing, '["clasico"]'::jsonb)
                           end,
        'es_lifetime', v_es_lifetime,
        'landing_publicada', (v_es_lifetime or coalesce(v_fila.landing_publicada, false)),
        'landing', jsonb_build_object(
            'tema', coalesce(v_fila.landing_tema, 'libreta'),
            'diseno', coalesce(v_fila.landing_diseno, 'clasico'),
            'portada_url', v_fila.landing_portada_url,
            'descripcion', v_fila.landing_descripcion,
            'horarios', v_fila.landing_horarios,
            'direccion', v_fila.landing_direccion,
            'mapa_url', v_fila.landing_mapa_url,
            'formas_pago', v_fila.landing_formas_pago,
            'envios', v_fila.landing_envios,
            'whatsapp', v_fila.landing_whatsapp,
            'instagram', v_fila.landing_instagram,
            'facebook', v_fila.landing_facebook,
            'tiktok', v_fila.landing_tiktok,
            'video_url', v_fila.landing_video_url,
            'destacados', (
                select coalesce(jsonb_agg(value), '[]'::jsonb)
                  from (
                      select value
                        from jsonb_array_elements(
                            coalesce(v_fila.landing_destacados, '[]'::jsonb)
                        )
                       limit 6
                  ) destacados
            ),
            'mostrar_resenas', coalesce(v_fila.landing_mostrar_resenas, false),
            'google_resenas_url', v_fila.landing_google_resenas_url,
            'comentarios', coalesce(v_fila.landing_comentarios, '[]'::jsonb),
            'mostrar_galeria', coalesce(v_fila.landing_mostrar_galeria, false),
            'galeria', coalesce(v_fila.landing_galeria, '[]'::jsonb),
            'mostrar_consulta', coalesce(v_fila.landing_mostrar_consulta, false),
            'tipos_consulta', coalesce(v_fila.landing_tipos_consulta, '[]'::jsonb),
            'preguntas_frecuentes', coalesce(v_fila.landing_preguntas_frecuentes, '[]'::jsonb)
        )
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 12. Guardar landing con validación de plan/tema/diseño
-- ----------------------------------------------------------------------------
create or replace function public.guardar_mi_landing(p_config jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid uuid := auth.uid();
    v_negocio uuid;
    v_plan public.planes%rowtype;
    v_publicar boolean;
    v_tema text;
    v_diseno text;
    v_destacados jsonb;
    v_comentarios jsonb;
    v_galeria jsonb;
    v_tipos jsonb;
    v_faqs jsonb;
    v_publicada boolean;
    v_es_lifetime boolean;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_negocio := public.f4_negocio_del_usuario();
    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    if not public.es_admin_negocio(v_negocio) then
        return jsonb_build_object('ok', false, 'motivo', 'no_admin');
    end if;

    if p_config is null or jsonb_typeof(p_config) <> 'object' then
        return jsonb_build_object('ok', false, 'motivo', 'config_invalida');
    end if;

    perform public.f4_asegurar_suscripcion(v_negocio);

    select coalesce(s.es_lifetime, false)
      into v_es_lifetime
      from public.suscripciones s
     where s.negocio_id = v_negocio
     limit 1;

    select p.* into v_plan
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.negocio_id = v_negocio
     limit 1;

    v_publicar := coalesce((p_config->>'publicar')::boolean, false);
    if v_publicar and not (v_es_lifetime or coalesce(v_plan.libera_landing, false)) then
        return jsonb_build_object('ok', false, 'motivo', 'plan_requerido');
    end if;

    v_tema := coalesce(nullif(btrim(p_config->>'tema'), ''), 'libreta');
    v_diseno := coalesce(nullif(btrim(p_config->>'diseno'), ''), 'clasico');

    if not v_es_lifetime
       and v_publicar
       and jsonb_typeof(v_plan.temas_landing) = 'array'
       and not (v_plan.temas_landing ? v_tema) then
        return jsonb_build_object('ok', false, 'motivo', 'tema_no_permitido');
    end if;

    if not v_es_lifetime
       and v_publicar
       and jsonb_typeof(v_plan.disenos_landing) = 'array'
       and not (v_plan.disenos_landing ? v_diseno) then
        return jsonb_build_object('ok', false, 'motivo', 'diseno_no_permitido');
    end if;

    v_destacados := coalesce(p_config->'destacados', '[]'::jsonb);
    if jsonb_typeof(v_destacados) <> 'array' then
        v_destacados := '[]'::jsonb;
    end if;
    v_destacados := (
        select coalesce(jsonb_agg(id), '[]'::jsonb)
          from (
              select distinct value #>> '{}' as id
                from jsonb_array_elements(v_destacados)
               where value #>> '{}' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
               limit 6
          ) seleccion
    );

    v_comentarios := case
        when jsonb_typeof(p_config->'comentarios') = 'array' then (
            select coalesce(jsonb_agg(value), '[]'::jsonb)
              from (
                  select value
                    from jsonb_array_elements(p_config->'comentarios')
                   limit 3
              ) comentarios
        )
        else '[]'::jsonb
    end;

    v_galeria := case
        when jsonb_typeof(p_config->'galeria') = 'array' then (
            select coalesce(jsonb_agg(value), '[]'::jsonb)
              from (
                  select value
                    from jsonb_array_elements(p_config->'galeria')
                   limit 6
              ) galeria
        )
        else '[]'::jsonb
    end;

    v_tipos := case
        when jsonb_typeof(p_config->'tipos_consulta') = 'array' then (
            select coalesce(jsonb_agg(value), '[]'::jsonb)
              from (
                  select value
                    from jsonb_array_elements(p_config->'tipos_consulta')
                   limit 8
              ) tipos
        )
        else '[]'::jsonb
    end;

    v_faqs := case
        when jsonb_typeof(p_config->'preguntas_frecuentes') = 'array' then (
            select coalesce(
                       jsonb_agg(
                           jsonb_build_object(
                               'pregunta', left(btrim(coalesce(value->>'pregunta', '')), 160),
                               'respuesta', left(btrim(coalesce(value->>'respuesta', '')), 600)
                           )
                       ),
                       '[]'::jsonb
                   )
              from (
                  select value
                    from jsonb_array_elements(p_config->'preguntas_frecuentes')
                   where btrim(coalesce(value->>'pregunta', '')) <> ''
                     and btrim(coalesce(value->>'respuesta', '')) <> ''
                   limit 6
              ) preguntas
        )
        else '[]'::jsonb
    end;

    update public.negocios n
       set landing_tema = v_tema,
           landing_diseno = v_diseno,
           landing_portada_url = nullif(left(btrim(coalesce(p_config->>'portada_url', '')), 1200000), ''),
           landing_descripcion = nullif(left(btrim(coalesce(p_config->>'descripcion', '')), 600), ''),
           landing_horarios = nullif(left(btrim(coalesce(p_config->>'horarios', '')), 300), ''),
           landing_direccion = nullif(left(btrim(coalesce(p_config->>'direccion', '')), 300), ''),
           landing_mapa_url = nullif(left(btrim(coalesce(p_config->>'mapa_url', '')), 1000), ''),
           landing_formas_pago = nullif(left(btrim(coalesce(p_config->>'formas_pago', '')), 200), ''),
           landing_envios = nullif(left(btrim(coalesce(p_config->>'envios', '')), 200), ''),
           landing_whatsapp = nullif(left(btrim(coalesce(p_config->>'whatsapp', '')), 40), ''),
           landing_instagram = nullif(left(btrim(coalesce(p_config->>'instagram', '')), 200), ''),
           landing_facebook = nullif(left(btrim(coalesce(p_config->>'facebook', '')), 200), ''),
           landing_tiktok = nullif(left(btrim(coalesce(p_config->>'tiktok', '')), 200), ''),
           landing_video_url = nullif(left(btrim(coalesce(p_config->>'video_url', '')), 1000), ''),
           landing_destacados = v_destacados,
           landing_mostrar_resenas = coalesce((p_config->>'mostrar_resenas')::boolean, false),
           landing_google_resenas_url = nullif(left(btrim(coalesce(p_config->>'google_resenas_url', '')), 1000), ''),
           landing_comentarios = v_comentarios,
           landing_mostrar_galeria = coalesce((p_config->>'mostrar_galeria')::boolean, false),
           landing_galeria = v_galeria,
           landing_mostrar_consulta = coalesce((p_config->>'mostrar_consulta')::boolean, false),
           landing_tipos_consulta = v_tipos,
           landing_preguntas_frecuentes = v_faqs,
           landing_publicada = case
                                   when v_es_lifetime and v_publicar then true
                                   when v_publicar and coalesce(v_plan.libera_landing, false) then true
                                   when not (v_es_lifetime or coalesce(v_plan.libera_landing, false)) then false
                                   else n.landing_publicada
                               end,
           actualizado_en = timezone('utc'::text, now())
     where n.id = v_negocio
     returning n.landing_publicada into v_publicada;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_negocio,
        'plan_pro', (v_es_lifetime or coalesce(v_plan.libera_landing, false)),
        'es_lifetime', v_es_lifetime,
        'landing_publicada', coalesce(v_publicada, false)
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 13. Landing pública: Pro y Premium
-- ----------------------------------------------------------------------------
create or replace function public.landing_publica(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_fila public.negocios%rowtype;
    v_libera boolean;
    v_es_lifetime boolean;
    v_productos jsonb;
begin
    if p_slug is null or length(btrim(p_slug)) = 0 then
        return jsonb_build_object('ok', false, 'motivo', 'slug_invalido');
    end if;

    select * into v_fila
      from public.negocios n
     where n.slug = lower(btrim(p_slug))
     limit 1;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    select coalesce(s.es_lifetime, false), coalesce(p.libera_landing, false)
      into v_es_lifetime, v_libera
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.negocio_id = v_fila.id
     limit 1;

    if not coalesce(v_es_lifetime, false)
       and (not coalesce(v_libera, false)
            or not coalesce(v_fila.landing_publicada, false)) then
        return jsonb_build_object('ok', false, 'motivo', 'no_publicada');
    end if;

    select coalesce(jsonb_agg(to_jsonb(prod) order by prod.orden), '[]'::jsonb)
      into v_productos
      from (
          select p.id,
                 p.nombre,
                 p.slug,
                 p.categoria,
                 p.descripcion,
                 p.precio_venta,
                 p.precio_oferta,
                 p.precio_cuotas,
                 p.cantidad_cuotas,
                 p.imagen_url,
                 (pos.ord) as orden
            from jsonb_array_elements_text(coalesce(v_fila.landing_destacados, '[]'::jsonb)) with ordinality as pos(id, ord)
            join public.productos p on p.id = pos.id::uuid
           where p.negocio_id = v_fila.id
             and p.stock_actual > 0
             and coalesce(p.oculto, false) = false
           order by pos.ord
           limit 6
      ) prod;

    return jsonb_build_object(
        'ok', true,
        'landing', jsonb_build_object(
            'negocio_id', v_fila.id,
            'nombre_negocio', v_fila.nombre_negocio,
            'slug', v_fila.slug,
            'telefono', v_fila.telefono,
            'logo_url', v_fila.logo_url,
            'instagram_url', v_fila.instagram_url,
            'tema', coalesce(v_fila.landing_tema, 'libreta'),
            'diseno', coalesce(v_fila.landing_diseno, 'clasico'),
            'descripcion', v_fila.landing_descripcion,
            'horarios', v_fila.landing_horarios,
            'direccion', v_fila.landing_direccion,
            'mapa_url', v_fila.landing_mapa_url,
            'formas_pago', v_fila.landing_formas_pago,
            'envios', v_fila.landing_envios,
            'whatsapp', v_fila.landing_whatsapp,
            'instagram', v_fila.landing_instagram,
            'facebook', v_fila.landing_facebook,
            'tiktok', v_fila.landing_tiktok,
            'video_url', v_fila.landing_video_url,
            'portada_url', v_fila.landing_portada_url,
            'catalogo_url', '/catalogo/' || v_fila.slug,
            'modo', coalesce(v_fila.modo_catalogo, 'dia'),
            'mostrar_resenas', coalesce(v_fila.landing_mostrar_resenas, false),
            'google_resenas_url', v_fila.landing_google_resenas_url,
            'comentarios', coalesce(v_fila.landing_comentarios, '[]'::jsonb),
            'mostrar_galeria', coalesce(v_fila.landing_mostrar_galeria, false),
            'galeria', coalesce(v_fila.landing_galeria, '[]'::jsonb),
            'mostrar_consulta', coalesce(v_fila.landing_mostrar_consulta, false),
            'tipos_consulta', coalesce(v_fila.landing_tipos_consulta, '[]'::jsonb),
            'preguntas_frecuentes', coalesce(v_fila.landing_preguntas_frecuentes, '[]'::jsonb),
            'productos', v_productos
        )
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 14. Permisos
-- ----------------------------------------------------------------------------
revoke all on function public.admin_marcar_plan(uuid, text) from public;
revoke all on function public.admin_marcar_plan(uuid, text) from anon;
grant execute on function public.admin_marcar_plan(uuid, text) to authenticated;

revoke all on function public.admin_marcar_plan_pro(uuid, boolean) from public;
revoke all on function public.admin_marcar_plan_pro(uuid, boolean) from anon;
grant execute on function public.admin_marcar_plan_pro(uuid, boolean) to authenticated;

revoke all on function public.mi_landing_propia() from public;
revoke all on function public.mi_landing_propia() from anon;
grant execute on function public.mi_landing_propia() to authenticated;

revoke all on function public.guardar_mi_landing(jsonb) from public;
revoke all on function public.guardar_mi_landing(jsonb) from anon;
grant execute on function public.guardar_mi_landing(jsonb) to authenticated;

revoke all on function public.landing_publica(text) from public;
grant execute on function public.landing_publica(text) to anon, authenticated;

revoke all on function public.admin_negocios() from public;
revoke all on function public.admin_negocios() from anon;
grant execute on function public.admin_negocios() to authenticated;

notify pgrst, 'reload schema';

commit;
