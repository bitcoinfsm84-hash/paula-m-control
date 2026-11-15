-- ============================================================================
-- ⚠️ OBSOLETO: este script usaba Picsum. NO EJECUTAR.
-- Usar `supabase/sql/emergencia-unsplash-bulk.sql` (solo Unsplash).
-- ============================================================================
-- REACTIVAR CATÁLOGO COMPLETO + FOTO ÚNICA POR PRODUCTO
-- ============================================================================
-- Seguro: NO borra filas. Solo:
--   1. Reactiva TODOS los productos del negocio de Paula (activo = true).
--   2. A los productos que NO son curados (codigo NO empieza con COU-*)
--      les asigna una URL de Picsum con seed = UUID del producto.
--   3. Deja intactas las fotos Unsplash de los 20 productos curados.
--
-- Por qué el seed es el UUID:
--   Picsum usa el seed para elegir una imagen determinística. Como el UUID es
--   único por producto, cada producto recibe una imagen distinta y la misma
--   URL se mantiene estable entre ejecuciones (idempotente).
--
-- Ejemplo de URL:
--   https://picsum.photos/seed/a1b2c3d4e5f6.../800/1000
--
-- NOTA: Picsum devuelve fotos aleatorias, no necesariamente de la categoría.
-- Para los 20 productos de vidriera se conservan las fotos Unsplash temáticas;
-- este script es para el bulk de pruebas de rendimiento.
--
-- Ejecutar en Supabase SQL Editor. Limita el cambio al negocio de Paula para
-- no reactivar ni pisar fotos de otros tenants.
-- ============================================================================

begin;

do $reactivar$
declare
    v_slug       text := 'paula-m-control';
    v_negocio    uuid;
    v_total      integer := 0;
    v_activos    integer := 0;
    v_no_curados integer := 0;
    v_asignados  integer := 0;
    v_duplicadas integer := 0;
begin
    -- Resolver negocio (acepta el slug/nombre de la demo).
    select n.id
      into v_negocio
      from public.negocios n
     where n.slug = v_slug
        or n.slug = 'couture-boutique'
        or n.nombre_negocio ilike 'Couture%'
     order by case when n.slug = v_slug then 0 else 1 end
     limit 1;

    if v_negocio is null then
        raise exception 'No encontré el negocio de Paula (slug %). Ajustá v_slug.', v_slug;
    end if;

    -- ------------------------------------------------------------------------
    -- A. Reactivar TODO el catálogo del negocio (sin borrar nada).
    -- ------------------------------------------------------------------------
    update public.productos p
       set activo = true,
           updated_at = now()
     where p.negocio_id = v_negocio
       and p.activo = false;

    get diagnostics v_activos = row_count;

    -- ------------------------------------------------------------------------
    -- B. Fotos únicas para los NO curados.
    --    `replace(id::text, '-', '')` deja un seed estable y único.
    --    Los COU-* no entran en este UPDATE.
    -- ------------------------------------------------------------------------
    update public.productos p
       set imagen_url =
             'https://picsum.photos/seed/'
             || replace(p.id::text, '-', '')
             || '/800/1000',
           updated_at = now()
     where p.negocio_id = v_negocio
       and (p.codigo is null or p.codigo not like 'COU-%');

    get diagnostics v_asignados = row_count;

    -- ------------------------------------------------------------------------
    -- Diagnóstico y validación de unicidad.
    -- ------------------------------------------------------------------------
    select count(*) into v_total
      from public.productos p
     where p.negocio_id = v_negocio;

    select count(*) into v_no_curados
      from public.productos p
     where p.negocio_id = v_negocio
       and (p.codigo is null or p.codigo not like 'COU-%');

    select count(*)
      into v_duplicadas
      from (
        select p.imagen_url
          from public.productos p
         where p.negocio_id = v_negocio
           and (p.codigo is null or p.codigo not like 'COU-%')
         group by p.imagen_url
        having count(*) > 1
      ) repetidas;

    if v_duplicadas > 0 then
        raise exception 'Hay % URL(s) repetidas en productos no curados', v_duplicadas;
    end if;

    raise notice
        'Catálogo reactivado: % producto(s) en total, % activados ahora, % no curados con foto única, 0 duplicadas.',
        v_total, v_activos, v_asignados;
end
$reactivar$;

-- Diagnóstico final para copiar/pegar.
select count(*) filter (where activo) as activos,
       count(*) filter (where codigo like 'COU-%') as curados,
       count(*) filter (where codigo is null or codigo not like 'COU-%') as pruebas,
       count(distinct imagen_url) as fotos_unicas
  from public.productos
 where negocio_id = (
     select id from public.negocios
      where slug in ('paula-m-control', 'couture-boutique')
         or nombre_negocio ilike 'Couture%'
      order by case when slug = 'paula-m-control' then 0 else 1 end
      limit 1
 );

-- Verificación explícita: ninguna URL de no curado repetida.
select count(*) as urls_repetidas
  from (
    select p.imagen_url
      from public.productos p
     where p.negocio_id = (
         select id from public.negocios
          where slug in ('paula-m-control', 'couture-boutique')
             or nombre_negocio ilike 'Couture%'
          order by case when slug = 'paula-m-control' then 0 else 1 end
          limit 1
     )
       and (p.codigo is null or p.codigo not like 'COU-%')
     group by p.imagen_url
    having count(*) > 1
  ) repetidas;

commit;