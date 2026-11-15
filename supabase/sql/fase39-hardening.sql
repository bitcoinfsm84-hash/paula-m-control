-- ============================================================================
-- FASE 39 — HARDENING DE STORAGE
-- ============================================================================
-- Límite server-side del bucket de fotos de productos.
-- La app valida magic bytes y 5 MB en el cliente; esta configuración evita que
-- un cliente manipulado suba archivos más grandes o de tipos no permitidos.
--
-- Ejecutar en Supabase después de crear el bucket `productos`.
-- ============================================================================

update storage.buckets
   set file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']::text[]
 where id = 'productos';

-- Diagnóstico: debe devolver 5242880 y los tres MIME permitidos.
select id, file_size_limit, allowed_mime_types
  from storage.buckets
 where id = 'productos';
