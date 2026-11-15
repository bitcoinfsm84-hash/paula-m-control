-- ============================================================================
-- CURADURÍA DEL CATÁLOGO — LIMPIEZA + FOTOS UNSPLASH
-- ============================================================================
-- Seguro: NO borra filas. Solo:
--   1. Oculta (activo = false) los productos de prueba sin SKU COU-*.
--   2. Reactiva los 20 productos curados COU-* (+ el agotado COU-ROP-005).
--   3. Asigna una foto Unsplash única y temática a cada producto curado.
--
-- IMPORTANTE: se limita al negocio de Paula para no ocultar productos de otros
-- tenants. Si tu slug es distinto, cambiá `v_slug` en el bloque.
-- Ejecutar en Supabase SQL Editor. Idempotente.
-- ============================================================================

begin;

do $curaduria$
declare
    v_slug    text := 'paula-m-control';
    v_negocio uuid;
    v_ocultos integer := 0;
    v_fotos   integer := 0;
    v_dups    integer := 0;
begin
    -- Resolver el negocio de Paula (acepta el nombre viejo de la demo).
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
    -- A. Soft delete de pruebas viejas: todo lo que no sea COU-*.
    -- ------------------------------------------------------------------------
    update public.productos p
       set activo = false
     where p.negocio_id = v_negocio
       and (p.codigo is null or p.codigo not like 'COU-%')
       and p.activo = true;

    get diagnostics v_ocultos = row_count;

    -- Los curados siempre quedan visibles (el stock 0 igual lo filtra la RPC).
    update public.productos p
       set activo = true
     where p.negocio_id = v_negocio
       and p.codigo like 'COU-%'
       and p.activo = false;

    -- ------------------------------------------------------------------------
    -- B. Fotos únicas por producto, según nombre/categoría.
    --    Cada URL aparece una sola vez en los 21 productos del seed.
    -- ------------------------------------------------------------------------
    update public.productos p
       set imagen_url = case p.codigo
           when 'COU-ROP-001' then 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-ROP-002' then 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-ROP-003' then 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-ROP-004' then 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-ROP-005' then 'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-ACC-001' then 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-ACC-002' then 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-ACC-003' then 'https://images.unsplash.com/photo-1566150905458-1bf1fc113f0d?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-ACC-004' then 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-PER-001' then 'https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-PER-002' then 'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-PER-003' then 'https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-PER-004' then 'https://images.unsplash.com/photo-1615634260167-c8cdede054de?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-CAL-001' then 'https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-CAL-002' then 'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-CAL-003' then 'https://images.unsplash.com/photo-1600269452121-4f2416e55c28?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-CAL-004' then 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-HOG-001' then 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-HOG-002' then 'https://images.unsplash.com/photo-1519710164239-da123dc03ef4?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-HOG-003' then 'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=800&h=1000&q=80'
           when 'COU-HOG-004' then 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&h=1000&q=80'
           else p.imagen_url
         end,
         updated_at = now()
     where p.negocio_id = v_negocio
       and p.codigo like 'COU-%';

    get diagnostics v_fotos = row_count;

    -- Verificación: ninguna foto repetida entre los curados.
    select count(*)
      into v_dups
      from (
        select p.imagen_url
          from public.productos p
         where p.negocio_id = v_negocio
           and p.codigo like 'COU-%'
           and p.imagen_url is not null
         group by p.imagen_url
        having count(*) > 1
      ) repetidas;

    if v_dups > 0 then
        raise exception 'Hay % URL(s) de foto repetidas en los productos COU-*', v_dups;
    end if;

    raise notice 'Curaduría lista: % producto(s) oculto(s), % foto(s) asignada(s), 0 duplicadas.', v_ocultos, v_fotos;
end
$curaduria$;

-- Diagnóstico para copiar/pegar en el reporte.
select count(*) filter (where activo) as productos_activos,
       count(*) filter (where codigo like 'COU-%') as curados,
       count(*) filter (where codigo like 'COU-%' and activo) as curados_activos,
       count(*) filter (where codigo is null or codigo not like 'COU-%') as pruebas_viejas
  from public.productos
 where negocio_id = (
     select id from public.negocios
      where slug in ('paula-m-control', 'couture-boutique')
         or nombre_negocio ilike 'Couture%'
      order by case when slug = 'paula-m-control' then 0 else 1 end
      limit 1
 );

select count(distinct imagen_url) as fotos_unicas,
       count(*) as productos_curados
  from public.productos
 where negocio_id = (
     select id from public.negocios
      where slug in ('paula-m-control', 'couture-boutique')
         or nombre_negocio ilike 'Couture%'
      order by case when slug = 'paula-m-control' then 0 else 1 end
      limit 1
 )
   and codigo like 'COU-%';

commit;