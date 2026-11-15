-- ============================================================================
-- FIX FOTOS DE PRUEBA: PICSUM -> UNSPLASH
-- ============================================================================
-- Seguro e idempotente: sólo actualiza productos del seed que todavía
-- tengan la URL placeholder de Picsum. No toca fotos propias de la boutique
-- ni borra datos. Ejecutar en Supabase SQL Editor.
-- ============================================================================

begin;

update public.productos
   set imagen_url = case codigo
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
       else imagen_url
     end,
     updated_at = now()
 where codigo in (
       'COU-ROP-001',
       'COU-ROP-002',
       'COU-ROP-003',
       'COU-ROP-004',
       'COU-ROP-005',
       'COU-ACC-001',
       'COU-ACC-002',
       'COU-ACC-003',
       'COU-ACC-004',
       'COU-PER-001',
       'COU-PER-002',
       'COU-PER-003',
       'COU-PER-004',
       'COU-CAL-001',
       'COU-CAL-002',
       'COU-CAL-003',
       'COU-CAL-004',
       'COU-HOG-001',
       'COU-HOG-002',
       'COU-HOG-003',
       'COU-HOG-004'
     )
   and imagen_url like 'https://picsum.photos/seed/couture-%';

-- Diagnóstico: deben quedar 21 fotos Unsplash del seed.
select count(*) as fotos_unsplash
  from public.productos
 where codigo in (
       'COU-ROP-001',
       'COU-ROP-002',
       'COU-ROP-003',
       'COU-ROP-004',
       'COU-ROP-005',
       'COU-ACC-001',
       'COU-ACC-002',
       'COU-ACC-003',
       'COU-ACC-004',
       'COU-PER-001',
       'COU-PER-002',
       'COU-PER-003',
       'COU-PER-004',
       'COU-CAL-001',
       'COU-CAL-002',
       'COU-CAL-003',
       'COU-CAL-004',
       'COU-HOG-001',
       'COU-HOG-002',
       'COU-HOG-003',
       'COU-HOG-004'
     )
   and imagen_url like 'https://images.unsplash.com/photo-%';

commit;
