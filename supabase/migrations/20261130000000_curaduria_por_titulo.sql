-- ============================================================================
-- CURADURÍA POR TÍTULO: FOTO COHERENTE PARA CADA PRODUCTO
-- ============================================================================
-- Seguro: NO borra filas y NO toca los productos curados COU-*.
--
-- Clasifica cada producto de prueba por palabras clave del nombre y, si no
-- alcanza, por categoría. Dentro de cada grupo usa ROW_NUMBER() para repartir
-- las fotos del array temático (puede repetir cuando se agotan las variantes).
--
-- Esto reemplaza el reparto aleatorio ROW_NUMBER() % 21.
-- Ejecutar en Supabase SQL Editor. Limitado al negocio de Paula.
-- ============================================================================

begin;

do $titulo$
declare
    v_slug         text := 'paula-m-control';
    v_negocio      uuid;
    v_actualizados integer := 0;
    v_cou_antes    integer := 0;
    v_cou_despues  integer := 0;
    v_no_cou       integer := 0;
    v_unsplash     integer := 0;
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
                   -- Accesorios: cartera, bolso, aros, pañuelo, cinturón...
                   when p.nombre ilike '%cartera%'
                     or p.nombre ilike '%bolso%'
                     or p.nombre ilike '%aros%'
                     or p.nombre ilike '%pañuelo%'
                     or p.nombre ilike '%panuelo%'
                     or p.nombre ilike '%cinturón%'
                     or p.nombre ilike '%cinturon%'
                     or p.categoria ilike '%accesorio%'
                       then 'accesorios'

                   -- Perfumes y fragancias.
                   when p.nombre ilike '%perfume%'
                     or p.nombre ilike '%fragancia%'
                     or p.nombre ilike '%colonia%'
                     or p.nombre ilike '%eau de parfum%'
                     or p.categoria ilike '%perfume%'
                       then 'perfumes'

                   -- Calzado.
                   when p.nombre ilike '%zapat%'
                     or p.nombre ilike '%botineta%'
                     or p.nombre ilike '%bota%'
                     or p.nombre ilike '%sandalia%'
                     or p.nombre ilike '%mule%'
                     or p.nombre ilike '%calzado%'
                     or p.categoria ilike '%calzado%'
                       then 'calzado'

                   -- Ropa.
                   when p.nombre ilike '%vestido%'
                     or p.nombre ilike '%ropa%'
                     or p.nombre ilike '%blusa%'
                     or p.nombre ilike '%falda%'
                     or p.nombre ilike '%blazer%'
                     or p.nombre ilike '%camisa%'
                     or p.categoria ilike '%ropa%'
                       then 'ropa'

                   -- Termo / botella.
                   when p.nombre ilike '%termo%'
                     or p.nombre ilike '%botella%'
                       then 'termo'

                   -- Hogar / muebles.
                   when p.nombre ilike '%mueble%'
                     or p.nombre ilike '%escalera%'
                     or p.nombre ilike '%hogar%'
                     or p.nombre ilike '%taza%'
                     or p.nombre ilike '%manta%'
                     or p.nombre ilike '%espejo%'
                     or p.nombre ilike '%vela%'
                     or p.nombre ilike '%silla%'
                     or p.categoria ilike '%hogar%'
                       then 'hogar'

                   -- Autos.
                   when p.nombre ilike '%auto%'
                     or p.nombre ilike '%coche%'
                     or p.nombre ilike '%vehículo%'
                     or p.nombre ilike '%vehiculo%'
                     or p.categoria ilike '%auto%'
                       then 'auto'

                   -- Resto: moda / lifestyle genérico.
                   else 'general'
               end as grupo
          from public.productos p
         where p.negocio_id = v_negocio
           and (p.codigo is null or p.codigo not like 'COU-%')
    ),
    clasificados as (
        select id,
               grupo,
               row_number() over (partition by grupo order by id) as rn
          from base
    ),
    fotos (grupo, urls) as (
        values
            ('ropa', array[
                'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=800&q=80'
            ]::text[]),
            ('accesorios', array[
                'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1566150905458-1bf1fc113f0d?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=800&q=80'
            ]::text[]),
            ('perfumes', array[
                'https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1615634260167-c8cdede054de?auto=format&fit=crop&w=800&q=80'
            ]::text[]),
            ('calzado', array[
                'https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1600269452121-4f2416e55c28?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&q=80'
            ]::text[]),
            ('termo', array[
                'https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1523362628745-0c100150b504?auto=format&fit=crop&w=800&q=80'
            ]::text[]),
            ('hogar', array[
                'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1519710164239-da123dc03ef4?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80'
            ]::text[]),
            ('auto', array[
                'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1494976388531-d1058494cdd8?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=800&q=80'
            ]::text[]),
            ('general', array[
                'https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=800&q=80'
            ]::text[])
    )
    update public.productos p
       set imagen_url = f.urls[1 + (((c.rn - 1) % array_length(f.urls, 1))::int)],
           updated_at = now()
      from clasificados c
      join fotos f on f.grupo = c.grupo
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

    select count(*) into v_unsplash
      from public.productos p
     where p.negocio_id = v_negocio
       and (p.codigo is null or p.codigo not like 'COU-%')
       and p.imagen_url like 'https://images.unsplash.com/%';

    if v_cou_despues <> v_cou_antes then
        raise exception 'Cambió la cantidad de productos curados (% -> %).',
            v_cou_antes, v_cou_despues;
    end if;

    if v_unsplash <> v_no_cou then
        raise exception 'Solo % de % productos no curados quedaron con Unsplash.',
            v_unsplash, v_no_cou;
    end if;

    raise notice
        'Curaduría por título: % producto(s) actualizados; % no curados con Unsplash; % curados intactos.',
        v_actualizados, v_unsplash, v_cou_despues;
end
$titulo$;

-- Diagnóstico final
select count(*) filter (where codigo like 'COU-%') as curados,
       count(*) filter (where codigo is null or codigo not like 'COU-%') as pruebas,
       count(*) filter (where imagen_url like '%picsum.photos%') as quedan_picsum,
       count(*) filter (
           where (codigo is null or codigo not like 'COU-%')
             and imagen_url like 'https://images.unsplash.com/%'
       ) as pruebas_unsplash
  from public.productos
 where negocio_id = (
     select id from public.negocios
      where slug in ('paula-m-control', 'couture-boutique')
         or nombre_negocio ilike 'Couture%'
      order by case when slug = 'paula-m-control' then 0 else 1 end
      limit 1
 );

commit;