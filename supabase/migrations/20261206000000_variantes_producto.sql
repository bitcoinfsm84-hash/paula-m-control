-- ============================================================================
-- FASE 17 — VARIANTES DE PRODUCTO (COLOR + FOTO OPCIONAL)
-- ============================================================================
-- Aditivo e idempotente:
--   * columna `productos.variantes jsonb` con default '[]'
--   * CHECK de array
--   * RPC públicas devuelven `variantes` (10 claves en vez de 9)
-- No borra datos. Las variantes existentes quedan en [].
-- ============================================================================

begin;

alter table public.productos
    add column if not exists variantes jsonb not null default '[]'::jsonb;

comment on column public.productos.variantes is
    'Array JSON de variantes: [{"color":"Negro","imagen":"https://..."}]. La imagen es opcional; el color es el dato mínimo para la ficha pública.';

do $f17$
begin
    if not exists (
        select 1
          from pg_constraint
         where conrelid = 'public.productos'::regclass
           and conname = 'productos_variantes_array'
    ) then
        alter table public.productos
            add constraint productos_variantes_array
            check (jsonb_typeof(variantes) = 'array') not valid;
    end if;
end;
$f17$;

-- ----------------------------------------------------------------------------
-- 1. Catálogo público (mismas 10 claves, ordenado por categoría/nombre).
-- ----------------------------------------------------------------------------
create or replace function public.catalogo_publico(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_productos  jsonb;
begin
    select n.id
      into v_negocio_id
      from public.negocios n
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_id is null then
        return null;
    end if;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'id',           pr.id,
                       'nombre',       pr.nombre,
                       'categoria',    pr.categoria,
                       'descripcion',  pr.descripcion,
                       'precio_venta', pr.precio_venta,
                       'stock_actual', pr.stock_actual,
                       'imagen_url',   pr.imagen_url,
                       'codigo',       pr.codigo,
                       'slug',         pr.slug,
                       'variantes',    pr.variantes
                   )
                   order by pr.categoria asc, pr.nombre asc
               ),
               '[]'::jsonb
           )
      into v_productos
      from (
          select p.id, p.nombre, p.categoria, p.descripcion,
                 p.precio_venta, p.stock_actual, p.imagen_url, p.codigo, p.slug,
                 p.variantes
            from public.productos p
           where p.negocio_id = v_negocio_id
             and p.activo = true
             and p.stock_actual > 0
           order by p.categoria asc, p.nombre asc
           limit 200
      ) pr;

    return jsonb_build_object(
        'negocio',   public.catalogo_negocio_json(v_negocio_id),
        'productos', v_productos
    );
end;
$fn$;

comment on function public.catalogo_publico(text) is
    'Catálogo público por slug (SECURITY DEFINER). Productos activos con stock, ordenados por categoría ASC y nombre ASC; incluye variantes y 10 claves. NULL si el slug del negocio no existe.';

-- ----------------------------------------------------------------------------
-- 2. Ficha pública por UUID (compatibilidad/redirect).
-- ----------------------------------------------------------------------------
create or replace function public.catalogo_producto_publico(
    p_slug text,
    p_producto_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_producto   jsonb;
begin
    select n.id
      into v_negocio_id
      from public.negocios n
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_id is null then
        return null;
    end if;

    select jsonb_build_object(
               'id',           p.id,
               'nombre',       p.nombre,
               'categoria',    p.categoria,
               'descripcion',  p.descripcion,
               'precio_venta', p.precio_venta,
               'stock_actual', p.stock_actual,
               'imagen_url',   p.imagen_url,
               'codigo',       p.codigo,
               'slug',         p.slug,
               'variantes',    p.variantes
           )
      into v_producto
      from public.productos p
     where p.id = p_producto_id
       and p.negocio_id = v_negocio_id
       and p.activo = true
       and p.stock_actual > 0;

    if v_producto is null then
        return null;
    end if;

    return jsonb_build_object(
        'negocio',  public.catalogo_negocio_json(v_negocio_id),
        'producto', v_producto
    );
end;
$fn$;

comment on function public.catalogo_producto_publico(text, uuid) is
    'Ficha pública por UUID de producto (SECURITY DEFINER, compatibilidad). Incluye variantes y 10 claves; NULL si no es visible.';

-- ----------------------------------------------------------------------------
-- 3. Ficha pública por slug legible del producto.
-- ----------------------------------------------------------------------------
create or replace function public.catalogo_producto_publico_por_slug(
    p_slug text,
    p_producto_slug text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_producto   jsonb;
begin
    select n.id
      into v_negocio_id
      from public.negocios n
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_id is null then
        return null;
    end if;

    if p_producto_slug is null or btrim(p_producto_slug) = '' then
        return null;
    end if;

    select jsonb_build_object(
               'id',           p.id,
               'nombre',       p.nombre,
               'categoria',    p.categoria,
               'descripcion',  p.descripcion,
               'precio_venta', p.precio_venta,
               'stock_actual', p.stock_actual,
               'imagen_url',   p.imagen_url,
               'codigo',       p.codigo,
               'slug',         p.slug,
               'variantes',    p.variantes
           )
      into v_producto
      from public.productos p
     where p.negocio_id = v_negocio_id
       and p.activo = true
       and p.stock_actual > 0
       and p.slug is not null
       and lower(btrim(p.slug)) = lower(btrim(p_producto_slug));

    if v_producto is null then
        return null;
    end if;

    return jsonb_build_object(
        'negocio',  public.catalogo_negocio_json(v_negocio_id),
        'producto', v_producto
    );
end;
$fn$;

comment on function public.catalogo_producto_publico_por_slug(text, text) is
    'Ficha pública por slug legible del producto (SECURITY DEFINER). Incluye variantes y 10 claves; NULL si no existe.';

commit;
