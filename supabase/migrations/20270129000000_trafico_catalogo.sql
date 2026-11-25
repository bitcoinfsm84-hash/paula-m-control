-- ============================================================================
-- Fase 83 · Tráfico y catálogo (visitas, vistas y clics agregados)
--
-- Señales anónimas para la dueña y el Superadmin, sin datos personales:
--   * catalogo_trafico_diario : un contador por negocio y día.
--   * producto_vistas_diarias : un contador por producto y día.
--
-- No se guarda una fila por evento (eso inflaría Disk IO): la RPC pública
-- hace un único upsert sobre el contador del día. El cliente deduplica
-- visitas y vistas en sessionStorage (6 h); los clics se cuentan siempre.
--
--   registrar_evento_catalogo(slug, evento, producto?) -> anon/authenticated
--   trafico_catalogo_admin(dias)                       -> dueña (admin)
--   admin_trafico_saas(dias)                           -> superadmin
--   limpiar_trafico_antiguo(dias)                      -> superadmin (retención)
--
-- Privacidad: sin IP, cookies, user-agent ni user id. IDEMPOTENTE.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Contadores agregados
-- ----------------------------------------------------------------------------
create table if not exists public.catalogo_trafico_diario (
    negocio_id      uuid not null references public.negocios(id) on delete cascade,
    dia             date not null default current_date,
    visitas         integer not null default 0,
    vistas_producto integer not null default 0,
    clics_whatsapp  integer not null default 0,
    clics_compartir integer not null default 0,
    actualizado_en  timestamptz not null default now(),
    primary key (negocio_id, dia)
);

create index if not exists idx_trafico_diario_dia
    on public.catalogo_trafico_diario (dia desc);

create table if not exists public.producto_vistas_diarias (
    producto_id uuid not null references public.productos(id) on delete cascade,
    negocio_id  uuid not null references public.negocios(id) on delete cascade,
    dia         date not null default current_date,
    vistas      integer not null default 0,
    ultima_vez  timestamptz not null default now(),
    primary key (producto_id, dia)
);

create index if not exists idx_vistas_producto_negocio
    on public.producto_vistas_diarias (negocio_id, dia desc);

alter table public.catalogo_trafico_diario enable row level security;
alter table public.producto_vistas_diarias enable row level security;

revoke all on table public.catalogo_trafico_diario from public;
revoke all on table public.catalogo_trafico_diario from anon, authenticated;
revoke all on table public.producto_vistas_diarias from public;
revoke all on table public.producto_vistas_diarias from anon, authenticated;

comment on table public.catalogo_trafico_diario is
    'Fase 83: visitas, vistas de producto y clics del catálogo, agregados por negocio y día (sin datos del visitante).';
comment on table public.producto_vistas_diarias is
    'Fase 83: vistas por producto y día, agregadas y anónimas.';

-- ----------------------------------------------------------------------------
-- 2. Registro público (una escritura por evento, contador del día)
-- ----------------------------------------------------------------------------
create or replace function public.registrar_evento_catalogo(
    p_slug        text,
    p_evento      text,
    p_producto_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio uuid;
    v_evento  text := lower(btrim(coalesce(p_evento, '')));
    v_visita  integer;
    v_vista   integer;
    v_whats   integer;
    v_comp    integer;
begin
    if v_evento not in ('visita', 'vista', 'click_whatsapp', 'click_compartir') then
        return jsonb_build_object('ok', false, 'motivo', 'evento_invalido');
    end if;

    select n.id
      into v_negocio
      from public.negocios n
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
     order by n.creado_en, n.id
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    -- Producto: sólo si pertenece al negocio y está publicado.
    if p_producto_id is not null then
        if not exists (
            select 1
              from public.productos p
             where p.id = p_producto_id
               and p.negocio_id = v_negocio
               and p.activo = true
               and p.stock_actual > 0
               and not (
                   p.oculto
                   and (p.oculto_hasta is null or p.oculto_hasta > current_date)
               )
        ) then
            return jsonb_build_object('ok', false, 'motivo', 'no_publico');
        end if;

        if v_evento = 'vista' then
            insert into public.producto_vistas_diarias
                (producto_id, negocio_id, dia, vistas, ultima_vez)
            values
                (p_producto_id, v_negocio, current_date, 1, now())
            on conflict (producto_id, dia) do update
                set vistas     = least(public.producto_vistas_diarias.vistas + 1, 1000000),
                    ultima_vez = now();
        end if;
    elsif v_evento = 'vista' then
        -- Una vista de producto sin producto no tiene sentido.
        return jsonb_build_object('ok', false, 'motivo', 'producto_requerido');
    end if;

    v_visita := (v_evento = 'visita')::int;
    v_vista  := (v_evento = 'vista')::int;
    v_whats  := (v_evento = 'click_whatsapp')::int;
    v_comp   := (v_evento = 'click_compartir')::int;

    insert into public.catalogo_trafico_diario
        (negocio_id, dia, visitas, vistas_producto, clics_whatsapp, clics_compartir, actualizado_en)
    values
        (v_negocio, current_date, v_visita, v_vista, v_whats, v_comp, now())
    on conflict (negocio_id, dia) do update
        set visitas         = least(public.catalogo_trafico_diario.visitas + v_visita, 1000000),
            vistas_producto = least(public.catalogo_trafico_diario.vistas_producto + v_vista, 1000000),
            clics_whatsapp  = least(public.catalogo_trafico_diario.clics_whatsapp + v_whats, 1000000),
            clics_compartir = least(public.catalogo_trafico_diario.clics_compartir + v_comp, 1000000),
            actualizado_en  = now();

    return jsonb_build_object('ok', true);
end;
$fn$;

revoke all on function public.registrar_evento_catalogo(text, text, uuid) from public;
grant execute on function public.registrar_evento_catalogo(text, text, uuid) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Lectura de la dueña (serie completa, top de productos y ventas)
-- ----------------------------------------------------------------------------
create or replace function public.trafico_catalogo_admin(
    p_dias integer default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self    uuid := auth.uid();
    v_negocio uuid;
    v_dias    integer := greatest(1, least(coalesce(p_dias, 30), 365));
    v_desde   date;
    v_totales jsonb;
    v_serie   jsonb;
    v_top     jsonb;
    v_ventas  bigint;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select m.negocio_id
      into v_negocio
      from public.miembros_negocio m
     where m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo = true
     order by m.creado_en
     limit 1;

    if v_negocio is null then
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
     where t.negocio_id = v_negocio
       and t.dia >= v_desde;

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
      left join public.catalogo_trafico_diario t
        on t.negocio_id = v_negocio
       and t.dia = d.dia::date;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'producto_id',  v.producto_id,
                       'nombre',       p.nombre,
                       'categoria',    p.categoria,
                       'imagen_url',   p.imagen_url,
                       'precio_venta', p.precio_venta,
                       'vistas',       v.vistas
                   )
                   order by v.vistas desc
               ),
               '[]'::jsonb
           )
      into v_top
      from (
          select pv.producto_id, sum(pv.vistas)::int as vistas
            from public.producto_vistas_diarias pv
           where pv.negocio_id = v_negocio
             and pv.dia >= v_desde
           group by pv.producto_id
           order by sum(pv.vistas) desc
           limit 5
      ) v
      left join public.productos p on p.id = v.producto_id;

    select count(*)
      into v_ventas
      from public.ventas v
     where v.negocio_id = v_negocio
       and coalesce(v.estado, 'activa') <> 'cancelada'
       and v.fecha >= v_desde;

    return jsonb_build_object(
        'ok', true,
        'dias', v_dias,
        'desde', to_char(v_desde, 'YYYY-MM-DD'),
        'totales', v_totales,
        'serie', v_serie,
        'top_productos', v_top,
        'ventas', v_ventas
    );
end;
$fn$;

revoke all on function public.trafico_catalogo_admin(integer) from public;
grant execute on function public.trafico_catalogo_admin(integer) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Lectura global del Superadmin
-- ----------------------------------------------------------------------------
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
    if not public.es_superadmin() then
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

revoke all on function public.admin_trafico_saas(integer) from public;
grant execute on function public.admin_trafico_saas(integer) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Retención (sólo superadmin, sin depender de pg_cron)
-- ----------------------------------------------------------------------------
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
    if not public.es_superadmin() then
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

revoke all on function public.limpiar_trafico_antiguo(integer) from public;
grant execute on function public.limpiar_trafico_antiguo(integer) to authenticated;

comment on function public.registrar_evento_catalogo(text, text, uuid) is
    'Fase 83: registra visita, vista o clic del catálogo en contadores diarios (sin datos del visitante).';
comment on function public.trafico_catalogo_admin(integer) is
    'Fase 83: tráfico del catálogo para la dueña (totales, serie diaria, top de productos y ventas del período).';
comment on function public.admin_trafico_saas(integer) is
    'Fase 83: tráfico global del catálogo para el superadmin.';
comment on function public.limpiar_trafico_antiguo(integer) is
    'Fase 83: borra contadores de tráfico más viejos que N días (retención, sólo superadmin).';

notify pgrst, 'reload schema';
