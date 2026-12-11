-- ============================================================================
-- GADU Control — Fase 111 · Plan Pro escalonado por cupos
-- ============================================================================
-- Reglas confirmadas:
--   * Cupos 1–20: $15.000/mes · 21–40: $20.000/mes · 41–60: $25.000/mes
--     · 61+: $35.000/mes (tarifa estándar).
--   * El número de cupo avanza SOLO hacia adelante y NO se recicla.
--   * Los Pro actuales quedan fuera del contador promocional:
--     numero = null, origen = 'grandfathered', precio $35.000.
--   * El tramo rige 12 meses desde la asignación; al renovar el ciclo anual
--     se aplica la tarifa estándar vigente.
--
-- Aditivo e idempotente. No toca zonas protegidas ni migraciones anteriores.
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
        raise exception 'Faltan negocios/suscripciones/planes: aplicá la fase 4 y la fase 98 antes de la 111';
    end if;
end
$dep$;

-- ----------------------------------------------------------------------------
-- 1. Catálogo de tramos
-- ----------------------------------------------------------------------------
create table if not exists public.pro_tramos (
    tramo       smallint primary key check (tramo between 1 and 4),
    desde_cupo  bigint not null check (desde_cupo >= 1),
    hasta_cupo  bigint,
    precio_ars  numeric(12, 2) not null check (precio_ars between 1000 and 5000000),
    etiqueta    text not null,
    constraint pro_tramo_rango check (hasta_cupo is null or hasta_cupo >= desde_cupo)
);

comment on table public.pro_tramos is
    'Fase 111: precio mensual del Plan Pro por tramo de cupo. Editable solo por superadmin.';

-- No se pisan precios editados a mano en una re-ejecución.
insert into public.pro_tramos (tramo, desde_cupo, hasta_cupo, precio_ars, etiqueta) values
    (1, 1,  20,   15000, 'Lanzamiento 1–20'),
    (2, 21, 40,   20000, 'Crecimiento 21–40'),
    (3, 41, 60,   25000, 'Expansión 41–60'),
    (4, 61, null, 35000, 'Estándar 61+')
on conflict (tramo) do nothing;

-- ----------------------------------------------------------------------------
-- 2. Contador monotónico (nunca se decrementa)
-- ----------------------------------------------------------------------------
create table if not exists public.pro_contador (
    id              boolean primary key default true check (id),
    ultimo_numero   bigint not null default 0 check (ultimo_numero >= 0),
    actualizado_en  timestamptz not null default timezone('utc'::text, now())
);

comment on table public.pro_contador is
    'Fase 111: último cupo promocional asignado. Singleton; solo avanza.';

insert into public.pro_contador (id) values (true)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 3. Cupos asignados
-- ----------------------------------------------------------------------------
create table if not exists public.pro_cupos (
    id            uuid primary key default gen_random_uuid(),
    negocio_id    uuid not null unique references public.negocios(id) on delete cascade,
    numero        bigint unique,
    tramo         smallint not null references public.pro_tramos(tramo),
    precio_ars    numeric(12, 2) not null check (precio_ars between 1000 and 5000000),
    origen        text not null default 'escalonado'
                  check (origen in ('escalonado', 'grandfathered', 'manual')),
    vigente_desde timestamptz not null default timezone('utc'::text, now()),
    vigente_hasta timestamptz,
    asignado_por  uuid references auth.users(id) on delete set null,
    motivo        text,
    estado        text not null default 'activo' check (estado in ('activo', 'baja')),
    creado_en     timestamptz not null default timezone('utc'::text, now()),
    constraint pro_cupo_numero_origen
        check ((numero is null) = (origen <> 'escalonado'))
);

comment on table public.pro_cupos is
    'Fase 111: cupo Pro de cada negocio. numero null = grandfather/manual. No se recicla.';

create index if not exists idx_pro_cupos_tramo on public.pro_cupos(tramo);
create index if not exists idx_pro_cupos_creado on public.pro_cupos(creado_en desc);

-- Sin políticas: el acceso es solo por RPC SECURITY DEFINER.
alter table public.pro_tramos enable row level security;
alter table public.pro_contador enable row level security;
alter table public.pro_cupos enable row level security;

-- ----------------------------------------------------------------------------
-- 4. Funciones de tramo y precio
-- ----------------------------------------------------------------------------
create or replace function public.tramo_pro(p_cupo bigint)
returns smallint
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select coalesce(
        (select t.tramo
           from public.pro_tramos t
          where greatest(1, coalesce(p_cupo, 1)) >= t.desde_cupo
            and (t.hasta_cupo is null or greatest(1, coalesce(p_cupo, 1)) <= t.hasta_cupo)
          order by t.desde_cupo
          limit 1),
        4::smallint
    );
$fn$;

create or replace function public.precio_tramo_pro(p_cupo bigint)
returns numeric
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select coalesce(
        (select t.precio_ars
           from public.pro_tramos t
          where t.tramo = public.tramo_pro(p_cupo)),
        35000::numeric
    );
$fn$;

create or replace function public.precio_estandar_pro()
returns numeric
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select coalesce(
        (select t.precio_ars
           from public.pro_tramos t
          where t.hasta_cupo is null
          order by t.desde_cupo desc
          limit 1),
        35000::numeric
    );
$fn$;

create or replace function public.precio_vigente_pro(p_negocio_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select coalesce(
        (select case
                    when c.numero is null then c.precio_ars
                    when c.vigente_hasta is null
                         or c.vigente_hasta >= timezone('utc'::text, now()) then c.precio_ars
                    else public.precio_estandar_pro()
                end
           from public.pro_cupos c
          where c.negocio_id = p_negocio_id),
        public.precio_estandar_pro()
    );
$fn$;

-- ----------------------------------------------------------------------------
-- 5. Asignación atómica del cupo
-- ----------------------------------------------------------------------------
create or replace function public.asegurar_cupo_pro(p_negocio_id uuid)
returns public.pro_cupos
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_cupo   public.pro_cupos%rowtype;
    v_numero bigint;
    v_tramo  smallint;
    v_precio numeric;
begin
    if p_negocio_id is null then
        raise exception 'negocio_requerido' using errcode = '22023';
    end if;

    -- Serializa por negocio: dos activaciones del mismo comercio no duplican.
    perform 1
       from public.negocios n
      where n.id = p_negocio_id
      for update;

    if not found then
        raise exception 'negocio_inexistente' using errcode = '23503';
    end if;

    select * into v_cupo
      from public.pro_cupos c
     where c.negocio_id = p_negocio_id;

    if found then
        if v_cupo.estado <> 'activo' then
            update public.pro_cupos c
               set estado = 'activo'
             where c.id = v_cupo.id
             returning * into v_cupo;
        end if;
        return v_cupo;
    end if;

    -- Contador singleton: atómico y sin huecos por rollback.
    update public.pro_contador
       set ultimo_numero = ultimo_numero + 1,
           actualizado_en = timezone('utc'::text, now())
     where id
     returning ultimo_numero into v_numero;

    if v_numero is null then
        raise exception 'contador_pro_no_inicializado' using errcode = '55000';
    end if;

    v_tramo := public.tramo_pro(v_numero);
    v_precio := public.precio_tramo_pro(v_numero);

    insert into public.pro_cupos (
        negocio_id, numero, tramo, precio_ars, origen,
        vigente_desde, vigente_hasta
    ) values (
        p_negocio_id, v_numero, v_tramo, v_precio, 'escalonado',
        timezone('utc'::text, now()),
        timezone('utc'::text, now()) + interval '12 months'
    )
    returning * into v_cupo;

    return v_cupo;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 6. Snapshot de precio en la suscripción
-- ----------------------------------------------------------------------------
alter table public.suscripciones
    add column if not exists cupo_numero bigint,
    add column if not exists tramo smallint,
    add column if not exists precio_pactado_ars numeric(12, 2),
    add column if not exists precio_pactado_hasta timestamptz,
    add column if not exists precio_origen text;

comment on column public.suscripciones.precio_pactado_ars is
    'Fase 111: precio mensual acordado al asignar el cupo (no se relee de planes).';
comment on column public.suscripciones.precio_pactado_hasta is
    'Fase 111: fin de la vigencia del tramo. null = sin reajuste (grandfather/manual).';

-- ----------------------------------------------------------------------------
-- 7. Backfill de Pro actuales (antes del trigger)
-- ----------------------------------------------------------------------------
insert into public.pro_cupos (
    negocio_id, numero, tramo, precio_ars, origen, vigente_desde, vigente_hasta
)
select s.negocio_id, null, 4, 35000, 'grandfathered',
       coalesce(s.fecha_inicio, timezone('utc'::text, now())), null
  from public.suscripciones s
  join public.planes p on p.id = s.plan_id
 where p.codigo = 'pro'
on conflict (negocio_id) do nothing;

update public.suscripciones s
   set cupo_numero = null,
       tramo = 4,
       precio_pactado_ars = 35000,
       precio_pactado_hasta = null,
       precio_origen = 'grandfathered'
  from public.planes p
 where p.id = s.plan_id
   and p.codigo = 'pro'
   and s.precio_pactado_ars is null;

-- ----------------------------------------------------------------------------
-- 8. Trigger: todo plan Pro obtiene cupo, venga de donde venga
-- ----------------------------------------------------------------------------
create or replace function public.pro_asignar_cupo_suscripcion()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_codigo text;
    v_cupo   public.pro_cupos%rowtype;
begin
    if tg_op = 'UPDATE' and new.plan_id is not distinct from old.plan_id then
        return new;
    end if;

    select p.codigo into v_codigo
      from public.planes p
     where p.id = new.plan_id;

    if coalesce(v_codigo, '') <> 'pro' then
        return new;
    end if;

    v_cupo := public.asegurar_cupo_pro(new.negocio_id);

    new.cupo_numero := v_cupo.numero;
    new.tramo := v_cupo.tramo;
    new.precio_pactado_ars := v_cupo.precio_ars;
    new.precio_pactado_hasta := v_cupo.vigente_hasta;
    new.precio_origen := v_cupo.origen;

    return new;
end;
$fn$;

revoke all on function public.pro_asignar_cupo_suscripcion() from public;

drop trigger if exists trg_pro_asignar_cupo on public.suscripciones;
create trigger trg_pro_asignar_cupo
    before insert or update on public.suscripciones
    for each row
    execute function public.pro_asignar_cupo_suscripcion();

-- ----------------------------------------------------------------------------
-- 9. Excepción manual (solo SuperAdmin, con auditoría)
-- ----------------------------------------------------------------------------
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
    if not public.es_superadmin() then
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

-- ----------------------------------------------------------------------------
-- 10. Permisos
-- ----------------------------------------------------------------------------
revoke all on table public.pro_tramos, public.pro_contador, public.pro_cupos
    from public, anon, authenticated;

revoke all on function public.asegurar_cupo_pro(uuid) from public, anon, authenticated;
revoke all on function public.pro_asignar_cupo_suscripcion() from public, anon, authenticated;

revoke all on function public.tramo_pro(bigint) from public;
revoke all on function public.precio_tramo_pro(bigint) from public;
revoke all on function public.precio_estandar_pro() from public;
revoke all on function public.precio_vigente_pro(uuid) from public;
grant execute on function public.tramo_pro(bigint) to authenticated;
grant execute on function public.precio_tramo_pro(bigint) to authenticated;
grant execute on function public.precio_estandar_pro() to authenticated;
grant execute on function public.precio_vigente_pro(uuid) to authenticated;

revoke all on function public.admin_ajustar_cupo(uuid, numeric, integer, text) from public, anon;
grant execute on function public.admin_ajustar_cupo(uuid, numeric, integer, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 11. Comentarios
-- ----------------------------------------------------------------------------
comment on function public.asegurar_cupo_pro(uuid) is
    'Fase 111: asigna el próximo cupo promocional o devuelve el existente. Nunca recicla.';
comment on function public.admin_ajustar_cupo(uuid, numeric, integer, text) is
    'Fase 111: excepción manual de precio para un negocio, sin consumir número. Solo superadmin.';

notify pgrst, 'reload schema';

commit;
