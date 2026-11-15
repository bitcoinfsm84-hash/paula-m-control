-- ============================================================================
-- FASE 16 — ORDEN DEL CATÁLOGO PÚBLICO
-- ============================================================================
-- La RPC `catalogo_publico` ya agrupaba por categoría y nombre, pero acá se
-- deja explícito el `ORDER BY categoria ASC, nombre ASC` y se agrega el índice
-- parcial que acompaña exactamente ese orden.
--
-- Aditivo e idempotente: CREATE OR REPLACE + CREATE INDEX IF NOT EXISTS.
-- No borra datos ni modifica categorías.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Índice para la vidriera (mismo filtro que usa la RPC y mismo orden).
-- ----------------------------------------------------------------------------
create index if not exists idx_productos_catalogo_orden
    on public.productos (negocio_id, categoria asc, nombre asc)
    where activo = true and stock_actual > 0;

-- ----------------------------------------------------------------------------
-- 2. RPC pública con orden explícito.
--    Devuelve las mismas 9 claves que la Fase 13.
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
                       'slug',         pr.slug
                   )
                   order by pr.categoria asc, pr.nombre asc
               ),
               '[]'::jsonb
           )
      into v_productos
      from (
          select p.id, p.nombre, p.categoria, p.descripcion,
                 p.precio_venta, p.stock_actual, p.imagen_url, p.codigo, p.slug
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
    'Catálogo público por slug (SECURITY DEFINER). Productos activos con stock, ordenados por categoría ASC y nombre ASC; cada producto incluye id, nombre, categoria, descripcion, precio_venta, stock_actual, imagen_url, codigo y slug. NULL si el slug del negocio no existe.';

-- ----------------------------------------------------------------------------
-- 3. Diagnóstico de categorías visibles (solo lectura; no cambia datos).
--    Sirve para decidir si hace falta una limpieza manual de categorías.
-- ----------------------------------------------------------------------------
select categoria, count(*) as productos_visibles
  from public.productos
 where activo = true
   and stock_actual > 0
 group by categoria
 order by categoria asc;

-- OPCIONAL — limpieza de categorías basura.
-- Revisá primero el diagnóstico anterior. Si querés agrupar esas categorías
-- en "Otros", descomentá y ejecutá el bloque dentro de la misma transacción:
--
-- update public.productos
--    set categoria = 'Otros'
--  where lower(btrim(categoria)) in ('autos', 'camping', 'electro', 'electronica', 'general')
--    and activo = true
--    and stock_actual > 0;
--
-- La app también agrupa esas categorías en "Otros" del lado visual, sin
-- modificar los datos históricos.

commit;
