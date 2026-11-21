-- ============================================================================
-- FASE 62 — GALERÍA DE HASTA 10 FOTOS POR PRODUCTO
-- ============================================================================
-- Agrega `productos.imagenes` (JSONB array de URLs) manteniendo
-- `imagen_url` como foto principal. Las 3 RPC públicas devuelven también
-- `imagenes`; los productos viejos se backfillean con su foto principal.
--
-- Reglas:
--   * `imagenes` es un array de strings (máximo 10).
--   * `imagen_url` sigue siendo la principal; el cliente la mantiene en la
--     primera posición de `imagenes`.
--   * Sin SQL de contabilidad ni cambios en ventas/sync.
--
-- IDEMPOTENTE.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Columna + backfill + tope
-- ----------------------------------------------------------------------------
alter table public.productos
    add column if not exists imagenes jsonb not null default '[]'::jsonb;

comment on column public.productos.imagenes is
    'Galería del producto (array de URLs, máximo 10). La principal sigue en imagen_url.';

-- Backfill: la foto principal pasa a ser la primera de la galería.
update public.productos
   set imagenes = jsonb_build_array(imagen_url)
 where jsonb_array_length(imagenes) = 0
   and imagen_url is not null
   and btrim(imagen_url) <> '';

alter table public.productos
    drop constraint if exists productos_imagenes_tope;
alter table public.productos
    add constraint productos_imagenes_tope
    check (
        jsonb_typeof(imagenes) = 'array'
        and jsonb_array_length(imagenes) <= 10
    );

-- ----------------------------------------------------------------------------
-- 2. Catálogo público: incluye la galería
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
                       'precio_oferta', pr.precio_oferta,
                       'precio_cuotas', pr.precio_cuotas,
                       'cantidad_cuotas', pr.cantidad_cuotas,
                       'stock_actual', pr.stock_actual,
                       'imagen_url',   pr.imagen_url,
                       'imagenes',     coalesce(pr.imagenes, '[]'::jsonb),
                       'codigo',       pr.codigo,
                       'slug',         pr.slug,
                       'variantes',    pr.variantes,
                       'etiquetas',    coalesce(pr.etiquetas, '[]'::jsonb),
                       'guia_talles',  pr.guia_talles
                   )
                   order by pr.categoria asc, pr.nombre asc
               ),
               '[]'::jsonb
           )
      into v_productos
      from (
          select p.id, p.nombre, p.categoria, p.descripcion,
                 p.precio_venta, p.precio_oferta, p.precio_cuotas,
                 p.cantidad_cuotas, p.stock_actual, p.imagen_url, p.imagenes,
                 p.codigo, p.slug, p.variantes, p.etiquetas, p.guia_talles
            from public.productos p
           where p.negocio_id = v_negocio_id
             and p.activo = true
             and p.stock_actual > 0
             and not (p.oculto and (p.oculto_hasta is null or p.oculto_hasta > current_date))
           order by p.categoria asc, p.nombre asc
           limit 200
      ) pr;

    return jsonb_build_object(
        'negocio',   public.catalogo_negocio_json(v_negocio_id),
        'productos', v_productos
    );
end;
$fn$;

-- Ficha por UUID.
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
               'precio_oferta', p.precio_oferta,
               'precio_cuotas', p.precio_cuotas,
               'cantidad_cuotas', p.cantidad_cuotas,
               'stock_actual', p.stock_actual,
               'imagen_url',   p.imagen_url,
               'imagenes',     coalesce(p.imagenes, '[]'::jsonb),
               'codigo',       p.codigo,
               'slug',         p.slug,
               'variantes',    p.variantes,
               'etiquetas',    coalesce(p.etiquetas, '[]'::jsonb),
               'guia_talles',  p.guia_talles
           )
      into v_producto
      from public.productos p
     where p.id = p_producto_id
       and p.negocio_id = v_negocio_id
       and p.activo = true
       and p.stock_actual > 0
       and not (p.oculto and (p.oculto_hasta is null or p.oculto_hasta > current_date));

    if v_producto is null then
        return null;
    end if;

    return jsonb_build_object(
        'negocio',  public.catalogo_negocio_json(v_negocio_id),
        'producto', v_producto
    );
end;
$fn$;

-- Ficha por slug legible.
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
               'precio_oferta', p.precio_oferta,
               'precio_cuotas', p.precio_cuotas,
               'cantidad_cuotas', p.cantidad_cuotas,
               'stock_actual', p.stock_actual,
               'imagen_url',   p.imagen_url,
               'imagenes',     coalesce(p.imagenes, '[]'::jsonb),
               'codigo',       p.codigo,
               'slug',         p.slug,
               'variantes',    p.variantes,
               'etiquetas',    coalesce(p.etiquetas, '[]'::jsonb),
               'guia_talles',  p.guia_talles
           )
      into v_producto
      from public.productos p
     where p.negocio_id = v_negocio_id
       and p.activo = true
       and p.stock_actual > 0
       and p.slug is not null
       and lower(btrim(p.slug)) = lower(btrim(p_producto_slug))
       and not (p.oculto and (p.oculto_hasta is null or p.oculto_hasta > current_date));

    if v_producto is null then
        return null;
    end if;

    return jsonb_build_object(
        'negocio',  public.catalogo_negocio_json(v_negocio_id),
        'producto', v_producto
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 3. Permisos
-- ----------------------------------------------------------------------------
revoke all on function public.catalogo_publico(text) from public;
revoke all on function public.catalogo_producto_publico(text, uuid) from public;
revoke all on function public.catalogo_producto_publico_por_slug(text, text) from public;

grant execute on function public.catalogo_publico(text) to anon, authenticated;
grant execute on function public.catalogo_producto_publico(text, uuid) to anon, authenticated;
grant execute on function public.catalogo_producto_publico_por_slug(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
