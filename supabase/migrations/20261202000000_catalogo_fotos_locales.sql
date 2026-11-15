-- ============================================================================
-- CATÁLOGO CON FOTOS LOCALES (SIN CDN)
-- ============================================================================
-- Seguro: NO borra filas y NO toca los productos curados COU-*.
--
-- Asigna a cada producto de prueba una ruta local:
--   /catalogo/<categoria>-<1..5>.jpg
--
-- Los 25 archivos viven en public/catalogo y se descargan con:
--   node scripts/descargar-fotos.js
--
-- La categoría se deduce del nombre/categoría; el número se elige con un hash
-- del UUID, así la distribución es estable y pseudoaleatoria.
--
-- Ejecutar en Supabase SQL Editor. Limitado al negocio de Paula. Idempotente.
-- ============================================================================

begin;

do $local$
declare
    v_slug         text := 'paula-m-control';
    v_negocio      uuid;
    v_actualizados integer := 0;
    v_cou_antes    integer := 0;
    v_cou_despues  integer := 0;
    v_no_cou       integer := 0;
    v_locales      integer := 0;
begin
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

    select count(*) into v_cou_antes
      from public.productos p
     where p.negocio_id = v_negocio
       and p.codigo like 'COU-%';

    with base as (
        select p.id,
               case
                   when p.nombre ilike '%cartera%'
                     or p.nombre ilike '%bolso%'
                     or p.nombre ilike '%aros%'
                     or p.nombre ilike '%joya%'
                     or p.nombre ilike '%pañuelo%'
                     or p.nombre ilike '%panuelo%'
                     or p.nombre ilike '%cinturón%'
                     or p.nombre ilike '%cinturon%'
                     or p.categoria ilike '%accesorio%'
                       then 'cartera'

                   when p.nombre ilike '%perfume%'
                     or p.nombre ilike '%fragancia%'
                     or p.nombre ilike '%colonia%'
                     or p.nombre ilike '%eau de parfum%'
                     or p.categoria ilike '%perfume%'
                       then 'perfume'

                   when p.nombre ilike '%zapat%'
                     or p.nombre ilike '%botineta%'
                     or p.nombre ilike '%bota%'
                     or p.nombre ilike '%sandalia%'
                     or p.nombre ilike '%mule%'
                     or p.nombre ilike '%calzado%'
                     or p.categoria ilike '%calzado%'
                       then 'zapatilla'

                   when p.nombre ilike '%mueble%'
                     or p.nombre ilike '%escalera%'
                     or p.nombre ilike '%silla%'
                     or p.nombre ilike '%taza%'
                     or p.nombre ilike '%manta%'
                     or p.nombre ilike '%espejo%'
                     or p.nombre ilike '%vela%'
                     or p.nombre ilike '%hogar%'
                     or p.categoria ilike '%hogar%'
                       then 'hogar'

                   -- Autos, electro, general y ropa caen a la foto de moda.
                   else 'ropa'
               end as grupo,
               -- Hash del UUID: 0..4, estable para cada producto.
               1 + (
                   get_byte(decode(substring(md5(p.id::text), 1, 2), 'hex'), 0) % 5
               ) as indice
          from public.productos p
         where p.negocio_id = v_negocio
           and (p.codigo is null or p.codigo not like 'COU-%')
    )
    update public.productos p
       set imagen_url = '/catalogo/' || b.grupo || '-' || b.indice::text || '.jpg',
           updated_at = now()
      from base b
     where p.id = b.id;

    get diagnostics v_actualizados = row_count;

    select count(*) into v_cou_despues
      from public.productos p
     where p.negocio_id = v_negocio
       and p.codigo like 'COU-%';

    select count(*) into v_no_cou
      from public.productos p
     where p.negocio_id = v_negocio
       and (p.codigo is null or p.codigo not like 'COU-%');

    select count(*) into v_locales
      from public.productos p
     where p.negocio_id = v_negocio
       and (p.codigo is null or p.codigo not like 'COU-%')
       and p.imagen_url like '/catalogo/%';

    if v_cou_despues <> v_cou_antes then
        raise exception 'Cambió la cantidad de productos curados (% -> %).',
            v_cou_antes, v_cou_despues;
    end if;

    if v_locales <> v_no_cou then
        raise exception 'Solo % de % productos no curados quedaron locales.',
            v_locales, v_no_cou;
    end if;

    raise notice
        'Fotos locales: % producto(s) actualizados; % no curados con /catalogo; % curados intactos.',
        v_actualizados, v_locales, v_cou_despues;
end
$local$;

-- Diagnóstico
select count(*) filter (where codigo like 'COU-%') as curados,
       count(*) filter (where codigo is null or codigo not like 'COU-%') as pruebas,
       count(*) filter (
           where (codigo is null or codigo not like 'COU-%')
             and imagen_url like '/catalogo/%'
       ) as pruebas_locales,
       count(distinct imagen_url) filter (
           where codigo is null or codigo not like 'COU-%'
       ) as fotos_locales_distintas
  from public.productos
 where negocio_id = (
     select id from public.negocios
      where slug in ('paula-m-control', 'couture-boutique')
         or nombre_negocio ilike 'Couture%'
      order by case when slug = 'paula-m-control' then 0 else 1 end
      limit 1
 );

-- Distribución por archivo local
select imagen_url, count(*) as productos
  from public.productos
 where negocio_id = (
     select id from public.negocios
      where slug in ('paula-m-control', 'couture-boutique')
         or nombre_negocio ilike 'Couture%'
      order by case when slug = 'paula-m-control' then 0 else 1 end
      limit 1
 )
   and imagen_url like '/catalogo/%'
 group by imagen_url
 order by imagen_url;

commit;