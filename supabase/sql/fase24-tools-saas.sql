-- ============================================================================
-- FASE 24 — FOUNDERS, CUPONES PREPAGO, MÓDULOS Y MODO DEMO
-- ============================================================================
-- Aditivo. No borra datos.
--   * suscripciones.es_lifetime
--   * negocios.modulos (feature flags)
--   * cupones_prepago + RPC de generación/canje
--   * RPCs de superadmin para Founder y módulos
-- ============================================================================

begin;

alter table public.suscripciones
    add column if not exists es_lifetime boolean not null default false;

comment on column public.suscripciones.es_lifetime is
    'Founder/Lifetime: nunca se bloquea por saldo ni vencimiento.';

alter table public.negocios
    add column if not exists modulos jsonb not null default
    '{"catalogo": true, "variantes": true, "pitch_mode": true}'::jsonb;

comment on column public.negocios.modulos is
    'Feature flags por negocio: catalogo, variantes y pitch_mode.';

create table if not exists public.cupones_prepago (
    id uuid primary key default gen_random_uuid(),
    codigo text not null unique,
    dias_duracion integer not null check (dias_duracion > 0),
    monto_saldo numeric(12, 2) not null default 0 check (monto_saldo >= 0),
    usos_totales integer not null default 1 check (usos_totales > 0),
    usos_restantes integer not null default 1 check (usos_restantes >= 0),
    activo boolean not null default true,
    creado_en timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_cupones_prepago_codigo
    on public.cupones_prepago (upper(btrim(codigo)));

alter table public.cupones_prepago enable row level security;

drop policy if exists cp_select_superadmin on public.cupones_prepago;
create policy cp_select_superadmin on public.cupones_prepago
    for select using (public.es_superadmin());

drop policy if exists cp_insert_superadmin on public.cupones_prepago;
create policy cp_insert_superadmin on public.cupones_prepago
    for insert with check (public.es_superadmin());

drop policy if exists cp_update_superadmin on public.cupones_prepago;
create policy cp_update_superadmin on public.cupones_prepago
    for update using (public.es_superadmin())
    with check (public.es_superadmin());

-- ----------------------------------------------------------------------------
-- 1. Panel de suscripción con lifetime.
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
            'es_lifetime', v_susc.es_lifetime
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
            'empleados', v_plan.limite_empleados,
            'revendedores', v_plan.limite_revendedores
        ),
        'sin_suscripcion', false
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 2. admin_negocios con modulos + es_lifetime.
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
                    'motivo', pan.panel->'motivo'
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
-- 3. RPC: marcar Founder/Lifetime (solo superadmin).
-- ----------------------------------------------------------------------------
create or replace function public.admin_marcar_lifetime(
    p_negocio_id uuid,
    p_es_lifetime boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_susc public.suscripciones%rowtype;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if not exists (select 1 from public.negocios n where n.id = p_negocio_id) then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);

    update public.suscripciones s
       set es_lifetime = coalesce(p_es_lifetime, false),
           actualizado_en = timezone('utc'::text, now())
     where s.id = v_susc.id
     returning * into v_susc;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', p_negocio_id,
        'es_lifetime', v_susc.es_lifetime
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 4. RPC: feature flags por negocio (solo superadmin).
-- ----------------------------------------------------------------------------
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
    if not public.es_superadmin() then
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

-- ----------------------------------------------------------------------------
-- 5. RPC: generar cupón prepago (solo superadmin).
-- ----------------------------------------------------------------------------
create or replace function public.admin_generar_cupon(
    p_dias int,
    p_monto numeric default 0,
    p_usos int default 1
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_codigo text;
    v_id uuid;
    v_intentos int := 0;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;
    if p_dias is null or p_dias <= 0 then
        return jsonb_build_object('ok', false, 'motivo', 'dias_invalidos');
    end if;
    if p_monto is null or p_monto < 0 then
        return jsonb_build_object('ok', false, 'motivo', 'monto_invalido');
    end if;
    if p_usos is null or p_usos <= 0 then
        return jsonb_build_object('ok', false, 'motivo', 'usos_invalidos');
    end if;

    while v_id is null and v_intentos < 8 loop
        v_intentos := v_intentos + 1;
        v_codigo := 'PROMO-' || p_dias || 'D-' ||
            upper(substr(md5(random()::text), 1, 6));
        begin
            insert into public.cupones_prepago
                (codigo, dias_duracion, monto_saldo, usos_totales, usos_restantes, activo)
            values
                (v_codigo, p_dias, p_monto, p_usos, p_usos, true)
            returning id into v_id;
        exception when unique_violation then
            v_id := null;
        end;
    end loop;

    if v_id is null then
        return jsonb_build_object('ok', false, 'motivo', 'error');
    end if;

    return jsonb_build_object(
        'ok', true,
        'id', v_id,
        'codigo', v_codigo,
        'dias_duracion', p_dias,
        'monto_saldo', p_monto,
        'usos_totales', p_usos,
        'usos_restantes', p_usos
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 6. RPC: canjear cupón (cualquier miembro activo del negocio).
-- ----------------------------------------------------------------------------
create or replace function public.canjear_cupon_prepago(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid uuid := auth.uid();
    v_negocio uuid;
    v_cupon public.cupones_prepago%rowtype;
    v_susc public.suscripciones%rowtype;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select * into v_cupon
      from public.cupones_prepago c
     where upper(btrim(c.codigo)) = upper(btrim(coalesce(p_codigo, '')))
     for update;

    if not found or not v_cupon.activo or v_cupon.usos_restantes <= 0 then
        return jsonb_build_object('ok', false, 'motivo', 'codigo_invalido');
    end if;

    v_negocio := public.f4_negocio_del_usuario();
    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    v_susc := public.f4_asegurar_suscripcion(v_negocio);

    update public.cupones_prepago c
       set usos_restantes = c.usos_restantes - 1,
           activo = case when c.usos_restantes - 1 <= 0 then false else c.activo end
     where c.id = v_cupon.id;

    update public.suscripciones s
       set saldo_disponible = s.saldo_disponible + v_cupon.monto_saldo,
           estado = 'activo',
           fecha_inicio = coalesce(s.fecha_inicio, timezone('utc'::text, now())),
           fecha_vencimiento = greatest(
               coalesce(s.fecha_vencimiento, timezone('utc'::text, now())),
               timezone('utc'::text, now())
           ) + (v_cupon.dias_duracion || ' days')::interval,
           actualizado_en = timezone('utc'::text, now())
     where s.id = v_susc.id
     returning * into v_susc;

    return jsonb_build_object(
        'ok', true,
        'motivo', 'canjeado',
        'dias_agregados', v_cupon.dias_duracion,
        'monto_agregado', v_cupon.monto_saldo,
        'saldo_disponible', v_susc.saldo_disponible,
        'fecha_vencimiento', v_susc.fecha_vencimiento,
        'es_lifetime', v_susc.es_lifetime
    );
end;
$fn$;

revoke all on function public.admin_marcar_lifetime(uuid, boolean) from public;
revoke all on function public.admin_actualizar_modulos(uuid, jsonb) from public;
revoke all on function public.admin_generar_cupon(int, numeric, int) from public;
revoke all on function public.canjear_cupon_prepago(text) from public;

grant execute on function public.admin_marcar_lifetime(uuid, boolean) to authenticated;
grant execute on function public.admin_actualizar_modulos(uuid, jsonb) to authenticated;
grant execute on function public.admin_generar_cupon(int, numeric, int) to authenticated;
grant execute on function public.canjear_cupon_prepago(text) to authenticated;

notify pgrst, 'reload schema';

commit;
