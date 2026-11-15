-- ============================================================================
-- VARIEDAD MASIVA DE FOTOS: LOREMFLICKR POR PALABRA CLAVE
-- ============================================================================
-- Seguro: NO borra filas y NO toca los productos curados COU-*.
--
-- Para qué:
--   Los arrays fijos de Unsplash se agotaban y repetían la misma modelo.
--   LoremFlickr devuelve una imagen distinta por `lock` y temática porkeyword.
--   Cada producto de prueba recibe una URL única y coherente con su nombre.
--
-- Por qué no hay un array de 100/50 URLs:
--   No hacen falta IDs inventados: LoremFlickr genera variedad prácticamente
--   ilimitada con `lock`. Cada lock es un entero único derivado del UUID.
--
-- Formato:
--   https://loremflickr.com/800/1000/<keyword>?lock=<lock>
--   - 800x1000 fuerza la proporción 4:5.
--   - keyword se elige por nombre/categoría.
--   - lock = hash(UUID) * 1000 + row_number, único por producto.
--
-- Ejecutar en Supabase SQL Editor. Limitado al negocio de Paula. Idempotente.
-- ============================================================================

begin;

do $loremflickr$
declare
    v_slug         text := 'paula-m-control';
    v_negocio      uuid;
    v_actualizados integer := 0;
    v_cou_antes    integer := 0;
    v_cou_despues  integer := 0;
    v_no_cou       integer := 0;
    v_lorem        integer := 0;
    v_duplicadas   integer := 0;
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

    -- Clasificación + lock único.
    -- hash(UUID) reparte; row_number garantiza que dos productos distintos
    -- nunca compartan el mismo lock aunque el hash coincida.
    with base as (
        select p.id,
               case
                   -- Ropa
                   when p.nombre ilike '%vestido%' then 'dress'
                   when p.nombre ilike '%blusa%'
                     or p.nombre ilike '%falda%'
                     or p.nombre ilike '%blazer%'
                     or p.nombre ilike '%camisa%'
                     or p.nombre ilike '%ropa%'
                     or p.categoria ilike '%ropa%'
                       then 'fashion'

                   -- Accesorios
                   when p.nombre ilike '%cartera%'
                     or p.nombre ilike '%bolso%'
                       then 'handbag'
                   when p.nombre ilike '%aros%'
                     or p.nombre ilike '%joya%'
                       then 'jewelry'
                   when p.nombre ilike '%pañuelo%'
                     or p.nombre ilike '%panuelo%'
                       then 'scarf'
                   when p.nombre ilike '%cinturón%'
                     or p.nombre ilike '%cinturon%'
                       then 'belt'
                   when p.categoria ilike '%accesorio%'
                       then 'accessories'

                   -- Perfumes
                   when p.nombre ilike '%perfume%'
                     or p.nombre ilike '%fragancia%'
                     or p.nombre ilike '%colonia%'
                     or p.nombre ilike '%eau de parfum%'
                     or p.categoria ilike '%perfume%'
                       then 'perfume'

                   -- Calzado
                   when p.nombre ilike '%zapat%'
                     or p.nombre ilike '%botineta%'
                     or p.nombre ilike '%bota%'
                     or p.nombre ilike '%sandalia%'
                     or p.nombre ilike '%mule%'
                     or p.nombre ilike '%calzado%'
                     or p.categoria ilike '%calzado%'
                       then 'shoes'

                   -- Termo / botella
                   when p.nombre ilike '%termo%'
                     or p.nombre ilike '%botella%'
                       then 'bottle'

                   -- Hogar
                   when p.nombre ilike '%mueble%'
                     or p.nombre ilike '%escalera%'
                     or p.nombre ilike '%silla%'
                       then 'furniture'
                   when p.nombre ilike '%taza%'
                     or p.nombre ilike '%manta%'
                     or p.nombre ilike '%espejo%'
                     or p.nombre ilike '%vela%'
                     or p.nombre ilike '%hogar%'
                     or p.categoria ilike '%hogar%'
                       then 'home'

                   -- Auto
                   when p.nombre ilike '%auto%'
                     or p.nombre ilike '%coche%'
                     or p.nombre ilike '%vehículo%'
                     or p.nombre ilike '%vehiculo%'
                     or p.categoria ilike '%auto%'
                       then 'car'

                   -- Resto: moda/lifestyle.
                   else 'fashion'
               end as keyword,
               row_number() over (order by p.id) as rn,
               abs(hashtext(p.id::text)::bigint) % 2000000 as hash_base
          from public.productos p
         where p.negocio_id = v_negocio
           and (p.codigo is null or p.codigo not like 'COU-%')
    ),
    candidatos as (
        select id,
               keyword,
               (hash_base * 1000 + rn) as lock
          from base
    )
    update public.productos p
       set imagen_url =
             'https://loremflickr.com/800/1000/'
             || c.keyword
             || '?lock='
             || c.lock::text,
           updated_at = now()
      from candidatos c
     where p.id = c.id;

    get diagnostics v_actualizados = row_count;

    select count(*) into v_cou_despues
      from public.productos p
     where p.negocio_id = v_negocio
       and p.codigo like 'COU-%';

    select count(*) into v_no_cou
      from public.productos p
     where p.negocio_id = v_negocio
       and (p.codigo is null or p.codigo not like 'COU-%');

    select count(*) into v_lorem
      from public.productos p
     where p.negocio_id = v_negocio
       and (p.codigo is null or p.codigo not like 'COU-%')
       and p.imagen_url like 'https://loremflickr.com/%';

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

    if v_cou_despues <> v_cou_antes then
        raise exception 'Cambió la cantidad de productos curados (% -> %).',
            v_cou_antes, v_cou_despues;
    end if;

    if v_lorem <> v_no_cou then
        raise exception 'Solo % de % productos no curados quedaron con LoremFlickr.',
            v_lorem, v_no_cou;
    end if;

    if v_duplicadas > 0 then
        raise exception 'Hay % URL(s) repetidas en los productos no curados.', v_duplicadas;
    end if;

    raise notice
        'LoremFlickr: % producto(s) actualizados; % no curados con foto única; % curados intactos.',
        v_actualizados, v_lorem, v_cou_despues;
end
$loremflickr$;

-- Diagnóstico
select count(*) filter (where codigo like 'COU-%') as curados,
       count(*) filter (where codigo is null or codigo not like 'COU-%') as pruebas,
       count(*) filter (
           where codigo is null or codigo not like 'COU-%'
       ) as no_curados,
       count(distinct imagen_url) filter (
           where codigo is null or codigo not like 'COU-%'
       ) as fotos_unicas
  from public.productos
 where negocio_id = (
     select id from public.negocios
      where slug in ('paula-m-control', 'couture-boutique')
         or nombre_negocio ilike 'Couture%'
      order by case when slug = 'paula-m-control' then 0 else 1 end
      limit 1
 );

-- Verificación explícita de duplicados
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