-- ============================================================================
-- 86_seed_productos_catalogo.sql — SEED DE 20 PRODUCTOS + 1 AGOTADO
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest) O UN PROYECTO DE STAGING.
-- NO ejecutar en producción real.
--
-- Requiere: schema + Fase 1 + Fases 2.1/3/4/5/6/9/10 (columna productos.codigo).
--
-- Qué inserta en el negocio de Paula:
--   * 20 productos visibles (stock > 0), en 5 categorías:
--       Ropa, Accesorios, Perfumes, Calzado y Hogar.
--   * 1 producto con stock 0 para verificar que el catálogo público lo oculta.
--   * Fotos verticales 4:5 con Picsum (URLs públicas y deterministas).
--   * SKU único por producto, precios, costos y stock variados (incluye 1 y 2).
--
-- Es idempotente: UUIDs fijos + ON CONFLICT DO NOTHING. No borra nada.
-- ============================================================================

do $seed$
declare
    v_paula   uuid := '11111111-1111-1111-1111-111111111111';
    v_negocio uuid;
begin
    select n.id into v_negocio
      from public.negocios n
     where n.dueno_id = v_paula
     order by n.creado_en, n.id
     limit 1;

    if v_negocio is null then
        raise exception 'No existe el negocio de Paula. Corré las migraciones primero.';
    end if;

    -- 20 visibles + 1 agotado (stock 0).
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, codigo, descripcion,
         precio_costo, precio_venta, stock_actual, imagen_url, activo)
    values
        ('e0000000-0000-4000-8000-000000000001', v_paula, v_negocio,
         'Vestido midi de satén', 'Ropa', 'COU-ROP-001',
         'Satén fluido, escote cruzado y caída suave. Disponible en negro y verde botella.',
         42000, 88900, 5, 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000002', v_paula, v_negocio,
         'Blusa de seda marfil', 'Ropa', 'COU-ROP-002',
         'Seda natural con botones forrados; un básico que levanta cualquier jean.',
         21000, 45200, 2, 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000003', v_paula, v_negocio,
         'Falda plisada azul', 'Ropa', 'COU-ROP-003',
         'Plisado fino, tiro alto y largo midi. Ideal para media estación.',
         24500, 52400, 8, 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000004', v_paula, v_negocio,
         'Blazer oversized camel', 'Ropa', 'COU-ROP-004',
         'Sastrería suave con hombros caídos y bolsillos de plastrón.',
         58000, 118000, 3, 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000005', v_paula, v_negocio,
         'Cartera de cuero cognac', 'Accesorios', 'COU-ACC-001',
         'Cuero vacuno, asa regulable y cierre imantado. Espacio para celular y billetera.',
         56000, 124000, 1, 'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000006', v_paula, v_negocio,
         'Aros de plata trenzados', 'Accesorios', 'COU-ACC-002',
         'Plata 925 con baño de rodio; livianos para usar todo el día.',
         9500, 18900, 12, 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000007', v_paula, v_negocio,
         'Pañuelo de seda botánico', 'Accesorios', 'COU-ACC-003',
         'Estampado botánico en seda; se puede usar al cuello, en el pelo o en la cartera.',
         11200, 26900, 7, 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000008', v_paula, v_negocio,
         'Cinturón de cuero trenzado', 'Accesorios', 'COU-ACC-004',
         'Cuero trenzado con hebilla dorada, ajustable a talle.',
         15800, 34900, 6, 'https://images.unsplash.com/photo-1566150905458-1bf1fc113f0d?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000009', v_paula, v_negocio,
         'Perfume Ámbar 50 ml', 'Perfumes', 'COU-PER-001',
         'Ámbar, vainilla y madera de cedro. Proyección suave, ideal para la noche.',
         28000, 63700, 4, 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000010', v_paula, v_negocio,
         'Eau de parfum Jardín', 'Perfumes', 'COU-PER-002',
         'Notas verdes, peonía y musgo blanco. Fresco y luminoso.',
         26000, 58900, 9, 'https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000011', v_paula, v_negocio,
         'Perfume Vainilla 30 ml', 'Perfumes', 'COU-PER-003',
         'Vainilla cálida con un fondo de ámbar y haba tonka.',
         19000, 42500, 2, 'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000012', v_paula, v_negocio,
         'Bruma de rosas', 'Perfumes', 'COU-PER-004',
         'Bruma ligera de pétalos de rosa para refrescar el día.',
         9800, 21900, 15, 'https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000013', v_paula, v_negocio,
         'Botinetas de cuero negro', 'Calzado', 'COU-CAL-001',
         'Cuero suave, taco bajo y punta redondeada. Suela antideslizante.',
         48000, 98900, 4, 'https://images.unsplash.com/photo-1615634260167-c8cdede054de?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000014', v_paula, v_negocio,
         'Sandalias de tiras', 'Calzado', 'COU-CAL-002',
         'Tiras finas y taco cuadrado de 5 cm. Cómodas para eventos largos.',
         32000, 68900, 6, 'https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000015', v_paula, v_negocio,
         'Zapatillas blancas minimal', 'Calzado', 'COU-CAL-003',
         'Cuero liso, suela de goma y silueta limpia para todos los días.',
         36000, 74900, 10, 'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000016', v_paula, v_negocio,
         'Mules de terciopelo', 'Calzado', 'COU-CAL-004',
         'Terciopelo verde botella con taco bajo y punta afilada.',
         29500, 62900, 1, 'https://images.unsplash.com/photo-1600269452121-4f2416e55c28?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000017', v_paula, v_negocio,
         'Vela de soja ámbar', 'Hogar', 'COU-HOG-001',
         'Cera de soja con fragancia ámbar y madera; 40 horas de duración.',
         7800, 18500, 14, 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000018', v_paula, v_negocio,
         'Juego de tazas de cerámica', 'Hogar', 'COU-HOG-002',
         'Dos tazas artesanales esmaltadas, aptas para microondas.',
         9200, 23400, 5, 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000019', v_paula, v_negocio,
         'Manta de algodón crudo', 'Hogar', 'COU-HOG-003',
         'Tejido de algodón con flecos; suave y liviana para el sillón.',
         16500, 38900, 3, 'https://images.unsplash.com/photo-1519710164239-da123dc03ef4?auto=format&fit=crop&w=800&h=1000&q=80', true),
        ('e0000000-0000-4000-8000-000000000020', v_paula, v_negocio,
         'Espejo de pared arco', 'Hogar', 'COU-HOG-004',
         'Marco de madera clara con forma de arco; 50 × 80 cm.',
         28000, 61900, 2, 'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=800&h=1000&q=80', true),
        -- Producto agotado: la RPC pública debe ocultarlo.
        ('e0000000-0000-4000-8000-000000000021', v_paula, v_negocio,
         'Vestido de fiesta agotado', 'Ropa', 'COU-ROP-005',
         'Producto de prueba sin stock: no debe aparecer en el catálogo público.',
         50000, 105000, 0, 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&h=1000&q=80', true)
    on conflict (id) do nothing;

    raise notice 'Seed de catálogo listo: 20 productos visibles + 1 agotado en 5 categorías.';
end
$seed$;

-- Diagnóstico
select count(*) as productos_totales,
       count(*) filter (where stock_actual > 0) as visibles,
       count(*) filter (where stock_actual = 0) as agotados,
       count(distinct categoria) as categorias
  from public.productos
 where negocio_id = (
     select id from public.negocios
      where dueno_id = '11111111-1111-1111-1111-111111111111'
      limit 1
 );

select categoria, count(*) as productos, min(stock_actual) as stock_minimo
  from public.productos
 where negocio_id = (
     select id from public.negocios
      where dueno_id = '11111111-1111-1111-1111-111111111111'
      limit 1
 )
 group by categoria
 order by categoria;