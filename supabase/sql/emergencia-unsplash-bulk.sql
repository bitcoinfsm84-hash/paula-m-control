-- ============================================================================
-- EMERGENCIA: ELIMINAR PICSUM Y USAR SOLO UNSPLASH
-- ============================================================================
-- Seguro: NO borra filas.
--   * Actualiza SOLO productos con `picsum.photos` en la URL.
--   * NO toca los productos curados `COU-*` (quedan con sus fotos).
--   * Elige una URL del array de Unsplash de forma determinística con
--     ROW_NUMBER(); se aceptan repeticiones (hay 21 fotos para N productos).
--   * Al terminar verifica que no quede ninguna URL de Picsum.
--
-- Ejecutar en Supabase SQL Editor. Limitado al negocio de Paula para no tocar
-- fotos de otros tenants. Idempotente.
-- ============================================================================

begin;

do $emergencia$
declare
    v_slug           text := 'paula-m-control';
    v_negocio        uuid;
    v_urls           text[];
    v_picsum_antes   integer := 0;
    v_actualizados   integer := 0;
    v_picsum_despues integer := 0;
    v_cou_antes      integer := 0;
    v_cou_despues    integer := 0;
begin
    -- Array de fotos Unsplash ya usadas en la curaduría (todas verificadas
    -- como parte del catálogo de los 20 productos).
    v_urls := array[
        'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1566150905458-1bf1fc113f0d?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1615634260167-c8cdede054de?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1600269452121-4f2416e55c28?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1519710164239-da123dc03ef4?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80'
    ];

    -- Resolver negocio de Paula (acepta slug/nombre de la demo).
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

    select count(*) into v_picsum_antes
      from public.productos p
     where p.negocio_id = v_negocio
       and p.imagen_url like '%picsum.photos%';

    select count(*) into v_cou_antes
      from public.productos p
     where p.negocio_id = v_negocio
       and p.codigo like 'COU-%';

    -- UPDATE determinístico: cada fila recibe una foto del array según su
    -- posición; no se toca ningún COU-*.
    with candidatos as (
        select p.id,
               row_number() over (order by p.id) as rn
          from public.productos p
         where p.negocio_id = v_negocio
           and (p.codigo is null or p.codigo not like 'COU-%')
           and p.imagen_url like '%picsum.photos%'
    )
    update public.productos p
       set imagen_url = v_urls[1 + (((c.rn - 1) % array_length(v_urls, 1))::int)],
           updated_at = now()
      from candidatos c
     where p.id = c.id;

    get diagnostics v_actualizados = row_count;

    select count(*) into v_picsum_despues
      from public.productos p
     where p.negocio_id = v_negocio
       and p.imagen_url like '%picsum.photos%';

    select count(*) into v_cou_despues
      from public.productos p
     where p.negocio_id = v_negocio
       and p.codigo like 'COU-%';

    if v_picsum_despues > 0 then
        raise exception 'Quedaron % producto(s) con Picsum; revisar antes de continuar.', v_picsum_despues;
    end if;

    if v_cou_despues <> v_cou_antes then
        raise exception 'Cambió la cantidad de productos curados (% -> %).', v_cou_antes, v_cou_despues;
    end if;

    raise notice
        'Emergencia Picsum->Unsplash: % producto(s) actualizados; quedan % Picsum; % curados intactos.',
        v_actualizados, v_picsum_despues, v_cou_despues;
end
$emergencia$;

-- Diagnóstico final
select count(*) filter (where imagen_url like '%picsum.photos%') as quedan_picsum,
       count(*) filter (where codigo like 'COU-%') as curados,
       count(*) as total
  from public.productos
 where negocio_id = (
     select id from public.negocios
      where slug in ('paula-m-control', 'couture-boutique')
         or nombre_negocio ilike 'Couture%'
      order by case when slug = 'paula-m-control' then 0 else 1 end
      limit 1
 );

commit;