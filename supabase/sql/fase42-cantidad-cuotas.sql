-- ============================================================================
-- FASE 42 — CANTIDAD DE CUOTAS POR PRODUCTO (N x $M)
-- ============================================================================
-- Archivo: supabase/sql/fase42-cantidad-cuotas.sql
-- Copia formal (idéntica): supabase/migrations/20261223000000_cantidad_cuotas.sql
--
-- QUÉ HACE (aditivo puro; NO borra datos y NO toca el costo):
--   1. `productos.cantidad_cuotas integer` — cantidad de cuotas del plan (N).
--      El total financiado sigue en `productos.precio_cuotas`; el valor de cada
--      cuota (M) se deriva: M = precio_cuotas / cantidad_cuotas.
--      NULL en ambas columnas = el producto sólo se vende al contado.
--   2. Las 3 RPC públicas del catálogo suman la clave `cantidad_cuotas`
--      (14 → 15 claves por producto). Siguen SIN exponer `precio_costo`.
--
-- SEMÁNTICA
--   * El plan se configura como **N x $M** en el editor: se guarda
--     `cantidad_cuotas = N` y `precio_cuotas = N * M` (invariante de la app).
--   * `cantidad_cuotas` NULL con `precio_cuotas` cargado = fila legada (Fase 41,
--     cuando el plan era 6 fijo). El catálogo cae al total sin inventar N.
--   * No hay CHECK cruzado entre `cantidad_cuotas` y `precio_cuotas`: el editor
--     y el importador garantizan la coherencia y un constraint cruzado
--     rechazaría ajustes parciales válidos (mismo criterio que la Fase 41 con
--     `precio_cuotas >= precio_venta`).
--   * La columna NO es sensible: hereda la RLS de `productos` y se publica en el
--     catálogo. `precio_costo` sigue protegido por el trigger de la Fase 19.
--
-- SEGURIDAD
--   * RPC SECURITY DEFINER + search_path fijo, revocadas de PUBLIC y otorgadas
--     a anon/authenticated (el catálogo es público).
--
-- IDEMPOTENTE: `add column if not exists`, constraint en bloque protegido,
-- `create or replace` de las funciones. Sin DROP/TRUNCATE/DELETE.
--
-- REQUISITOS: Fase 41 (columna `precio_cuotas` y RPC con 14 claves).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. COLUMNA
-- ----------------------------------------------------------------------------
alter table public.productos
    add column if not exists cantidad_cuotas integer;

comment on column public.productos.cantidad_cuotas is
    'Cantidad de cuotas del plan del producto (N). El total está en precio_cuotas; el valor por cuota es precio_cuotas / cantidad_cuotas. NULL = sin plan.';

do $f42$
begin
    if not exists (
        select 1
          from pg_constraint
         where conrelid = 'public.productos'::regclass
           and conname  = 'productos_cantidad_cuotas_positiva'
    ) then
        alter table public.productos
            add constraint productos_cantidad_cuotas_positiva
            check (cantidad_cuotas is null or cantidad_cuotas > 0);
    end if;
end
$f42$;

-- ----------------------------------------------------------------------------
-- 2. CATÁLOGO PÚBLICO: suma `cantidad_cuotas`
-- ----------------------------------------------------------------------------
-- Listado del catálogo.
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
                 p.cantidad_cuotas, p.stock_actual, p.imagen_url, p.codigo,
                 p.slug, p.variantes, p.etiquetas, p.guia_talles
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

-- ----------------------------------------------------------------------------
-- 3. PERMISOS
-- ----------------------------------------------------------------------------
revoke all on function public.catalogo_publico(text) from public;
revoke all on function public.catalogo_producto_publico(text, uuid) from public;
revoke all on function public.catalogo_producto_publico_por_slug(text, text) from public;

grant execute on function public.catalogo_publico(text) to anon, authenticated;
grant execute on function public.catalogo_producto_publico(text, uuid) to anon, authenticated;
grant execute on function public.catalogo_producto_publico_por_slug(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- DIAGNÓSTICO (solo lectura)
-- ============================================================================
select 'FASE 42 — CANTIDAD DE CUOTAS COMPLETA' as resultado;

select column_name, data_type, is_nullable
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'productos'
   and column_name in ('precio_venta', 'precio_cuotas', 'cantidad_cuotas', 'precio_costo')
 order by column_name;

select count(*) filter (where cantidad_cuotas is not null) as productos_con_cantidad,
       count(*) filter (where precio_cuotas is not null) as productos_con_total,
       count(*) as productos_total
  from public.productos;
