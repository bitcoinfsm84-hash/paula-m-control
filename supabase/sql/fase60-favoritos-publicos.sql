-- ============================================================================
-- FASE 60 — FAVORITOS DEL PÚBLICO (AGREGADOS Y ANÓNIMOS)
-- ============================================================================
-- Cuenta los "corazoncitos" del catálogo de forma **anónima y agregada**:
--   * No guarda IP, cookies, user-agent, user id ni ningún dato personal.
--   * Una fila por producto con el total.
--   * Freno anti-spam: como máximo un incremento por producto cada 3 segundos
--     (freno global, sin identificar visitantes). El cliente además deduplica
--     por producto en `localStorage`.
--
-- RPCs:
--   * `registrar_favorito_publico(slug, producto)` → anon/authenticated.
--   * `catalogo_favoritos_top(slug, límite, umbral)` → tira pública.
--   * `favoritos_ranking(límite)` → sólo admin, para /admin.
--
-- No toca stock, ventas, contabilidad ni sync. IDEMPOTENTE.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Tabla agregada
-- ----------------------------------------------------------------------------
create table if not exists public.favoritos_producto (
    producto_id       uuid primary key references public.productos(id) on delete cascade,
    negocio_id        uuid not null references public.negocios(id) on delete cascade,
    total             integer not null default 0,
    actualizado_en    timestamptz not null default now(),
    ultimo_incremento timestamptz
);

create index if not exists idx_favoritos_negocio_total
    on public.favoritos_producto (negocio_id, total desc);

alter table public.favoritos_producto enable row level security;

comment on table public.favoritos_producto is
    'Fase 60: contador agregado y anónimo de favoritos por producto.';

-- ----------------------------------------------------------------------------
-- 2. Registrar un favorito (público, con freno)
-- ----------------------------------------------------------------------------
create or replace function public.registrar_favorito_publico(
    p_slug        text,
    p_producto_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio uuid;
    v_total   integer;
begin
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

    -- Sólo productos publicados (activo, con stock y no ocultos).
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

    insert into public.favoritos_producto
        (producto_id, negocio_id, total, actualizado_en, ultimo_incremento)
    values
        (p_producto_id, v_negocio, 1, now(), now())
    on conflict (producto_id) do update
        set total             = public.favoritos_producto.total + 1,
            actualizado_en    = now(),
            ultimo_incremento = now()
        where public.favoritos_producto.ultimo_incremento is null
           or public.favoritos_producto.ultimo_incremento < now() - interval '3 seconds';

    select f.total
      into v_total
      from public.favoritos_producto f
     where f.producto_id = p_producto_id;

    return jsonb_build_object(
        'ok', true,
        'total', coalesce(v_total, 0)
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 3. Tira pública "más guardados"
-- ----------------------------------------------------------------------------
create or replace function public.catalogo_favoritos_top(
    p_slug    text,
    p_limite  integer default 8,
    p_umbral  integer default 3
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio uuid;
    v_limite  integer := greatest(1, least(coalesce(p_limite, 8), 20));
    v_umbral  integer := greatest(1, coalesce(p_umbral, 3));
    v_items   jsonb;
begin
    select n.id
      into v_negocio
      from public.negocios n
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
     order by n.creado_en, n.id
     limit 1;

    if v_negocio is null then
        return null;
    end if;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'id',              p.id,
                       'nombre',          p.nombre,
                       'categoria',       p.categoria,
                       'descripcion',     p.descripcion,
                       'precio_venta',    p.precio_venta,
                       'precio_oferta',   p.precio_oferta,
                       'precio_cuotas',   p.precio_cuotas,
                       'cantidad_cuotas', p.cantidad_cuotas,
                       'stock_actual',    p.stock_actual,
                       'imagen_url',      p.imagen_url,
                       'codigo',          p.codigo,
                       'slug',            p.slug,
                       'variantes',       p.variantes,
                       'etiquetas',       coalesce(p.etiquetas, '[]'::jsonb),
                       'guia_talles',     p.guia_talles,
                       'favoritos',       f.total
                   )
                   order by f.total desc, p.nombre asc
               ),
               '[]'::jsonb
           )
      into v_items
      from public.favoritos_producto f
      join public.productos p on p.id = f.producto_id
     where f.negocio_id = v_negocio
       and f.total >= v_umbral
       and p.activo = true
       and p.stock_actual > 0
       and not (
           p.oculto
           and (p.oculto_hasta is null or p.oculto_hasta > current_date)
       )
     limit v_limite;

    return jsonb_build_object(
        'negocio',   public.catalogo_negocio_json(v_negocio),
        'productos', v_items
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 4. Ranking para /admin (sólo la dueña)
-- ----------------------------------------------------------------------------
create or replace function public.favoritos_ranking(
    p_limite integer default 20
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
    v_limite  integer := greatest(1, least(coalesce(p_limite, 20), 100));
    v_items   jsonb;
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

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'producto_id',   p.id,
                       'nombre',        p.nombre,
                       'categoria',     p.categoria,
                       'imagen_url',    p.imagen_url,
                       'precio_venta',  p.precio_venta,
                       'stock_actual',  p.stock_actual,
                       'activo',        p.activo,
                       'oculto',        p.oculto,
                       'favoritos',     f.total
                   )
                   order by f.total desc, p.nombre asc
               ),
               '[]'::jsonb
           )
      into v_items
      from public.favoritos_producto f
      join public.productos p on p.id = f.producto_id
     where f.negocio_id = v_negocio
     limit v_limite;

    return jsonb_build_object(
        'ok',      true,
        'negocio_id', v_negocio,
        'productos',  v_items
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 5. Permisos
-- ----------------------------------------------------------------------------
revoke all on function public.registrar_favorito_publico(text, uuid) from public;
revoke all on function public.catalogo_favoritos_top(text, integer, integer) from public;
revoke all on function public.favoritos_ranking(integer) from public;

grant execute on function public.registrar_favorito_publico(text, uuid) to anon, authenticated;
grant execute on function public.catalogo_favoritos_top(text, integer, integer) to anon, authenticated;
grant execute on function public.favoritos_ranking(integer) to authenticated;

notify pgrst, 'reload schema';

commit;
