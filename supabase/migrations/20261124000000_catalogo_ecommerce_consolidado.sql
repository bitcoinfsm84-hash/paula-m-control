-- ============================================================================
-- PAULA M CONTROL — FASE 10 CONSOLIDADA (10 + 10.1): CATÁLOGO E-COMMERCE CON ROLES DE STORAGE
-- ============================================================================
-- Archivo: supabase/sql/fase10-consolidada.sql
-- Copia formal (idéntica): supabase/migrations/20261124000000_catalogo_ecommerce_consolidado.sql
--
-- QUÉ HACE (aditivo puro, sobre una base con Fases 1, 2.1, 3, 4, 5, 6 y 9):
--   1. Agrega `productos.codigo` (SKU/código interno visible en el catálogo).
--   2. Índice único POR NEGOCIO, case-insensitive y sólo para códigos no nulos:
--        (negocio_id, lower(codigo)) WHERE codigo IS NOT NULL
--      Las filas existentes quedan con codigo NULL (no se tocan).
--   3. Reemplaza las RPC públicas `catalogo_publico(text)` y
--      `catalogo_producto_publico(text, uuid)` para agregar `codigo` a cada
--      producto, manteniendo EXACTAMENTE el resto del contrato, filtros,
--      orden, límite, SECURITY DEFINER y search_path.
--      Los productos devuelven ahora 8 claves:
--        id, nombre, categoria, descripcion, precio_venta, stock_actual,
--        imagen_url, codigo
--   4. Storage de fotos de producto: bucket público `productos` y políticas de
--      `storage.objects` con la convención de path `<negocio_id>/<archivo>`:
--        * SELECT público para el bucket 'productos'.
--        * INSERT/UPDATE/DELETE para `authenticated` sólo si el primer folder
--          del path es el negocio_id y el usuario es admin o empleado ACTIVO.
--        * Sin escritura para revendedores ni anon.
--      Si el entorno no tiene `storage.objects` / `storage.foldername` (por
--      ejemplo un PostgreSQL pelado), el script NO rompe: avisa por NOTICE y
--      omite bucket/políticas. En Supabase real sí existen.
--
-- SEGURIDAD
--   * Las RPC siguen sin exponer `pin_contabilidad`, `user_id`, costos ni
--     datos privados; sólo agregan el SKU público.
--   * Las políticas de Storage usan helpers internos que validan el negocio
--     del path contra la membresía activa (admin o empleado).
--
-- IDEMPOTENTE: ADD COLUMN IF NOT EXISTS, CREATE UNIQUE INDEX IF NOT EXISTS,
-- CREATE OR REPLACE, bucket ON CONFLICT, políticas DROP IF EXISTS + CREATE.
-- No hay DROP TABLE / TRUNCATE / DELETE.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. SKU / CÓDIGO DEL PRODUCTO
-- ----------------------------------------------------------------------------
alter table public.productos add column if not exists codigo text;

comment on column public.productos.codigo is
    'SKU/código interno del producto, visible en el catálogo público. Único por negocio, case-insensitive; NULL permitido.';

create unique index if not exists idx_productos_codigo_negocio
    on public.productos (negocio_id, lower(codigo))
    where codigo is not null;

-- ----------------------------------------------------------------------------
-- 2. STORAGE DE FOTOS DE PRODUCTO (bucket + políticas)
-- ----------------------------------------------------------------------------
do $f10$
declare
    v_storage boolean;
begin
    v_storage := to_regclass('storage.objects') is not null
                 and to_regprocedure('storage.foldername(text)') is not null;

    if not v_storage then
        raise notice 'Fase 10: storage.objects/storage.foldername no existen en esta base; se omiten el bucket "productos" y sus políticas (en Supabase real sí existen).';
        return;
    end if;

    -- 2.1 Bucket público para las fotos de producto.
    insert into storage.buckets (id, name, public)
    values ('productos', 'productos', true)
    on conflict (id) do update set public = excluded.public;

    -- 2.2 RLS en storage.objects (en Supabase ya está activa; acá la aseguramos).
    -- IMPORTANTE: NO ejecutar `alter table storage.objects enable row level security`.
    -- Supabase ya la tiene activada y el rol del SQL Editor no es owner de
    -- storage.objects (error 42501). Solo se crean/reemplazan políticas.

    -- 2.3 Helper: extrae el negocio_id del path `<negocio_id>/<archivo>`.
    --     Devuelve NULL si la primera carpeta no es un UUID válido.
    execute $h$
        create or replace function public.f10_negocio_id_desde_path(p_name text)
        returns uuid
        language plpgsql
        stable
        set search_path = public, pg_temp
        as $fn$
        declare
            v_carpeta text;
        begin
            v_carpeta := (storage.foldername(p_name))[1];

            if v_carpeta is null
               or v_carpeta !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then
                return null;
            end if;

            return v_carpeta::uuid;
        exception when others then
            return null;
        end;
        $fn$;
    $h$;

    -- 2.4 Helper: ¿el usuario actual puede escribir la foto de ese path?
    --     Sólo admin o empleado ACTIVO del negocio de la primera carpeta.
    execute $h$
        create or replace function public.f10_puede_escribir_foto(p_name text)
        returns boolean
        language plpgsql
        stable
        security definer
        set search_path = public, pg_temp
        as $fn$
        declare
            v_negocio_id uuid;
        begin
            v_negocio_id := public.f10_negocio_id_desde_path(p_name);

            if v_negocio_id is null then
                return false;
            end if;

            return public.es_admin_negocio(v_negocio_id)
                or public.rol_en_negocio(v_negocio_id) = 'empleado';
        end;
        $fn$;
    $h$;

    execute 'revoke all on function public.f10_negocio_id_desde_path(text) from public';
    execute 'revoke all on function public.f10_puede_escribir_foto(text) from public';
    execute 'grant execute on function public.f10_puede_escribir_foto(text) to authenticated';

    -- En Supabase, `anon` ya tiene SELECT sobre storage.objects. No se otorga
    -- desde acá porque el rol del SQL Editor puede no ser owner de la tabla;
    -- la política pública del bucket limita la lectura a 'productos'.

    -- 2.5 Políticas de storage.objects (idempotentes).
    -- Eliminar las políticas viejas de schema.sql: su cast directo
    -- `(storage.foldername(name))[1]::uuid` rompe con un path inválido (22P02)
    -- y permitía escribir en una carpeta propia sin validar el negocio.
    execute 'drop policy if exists "storage_productos_select_public" on storage.objects';
    execute 'drop policy if exists "storage_productos_insert_own" on storage.objects';
    execute 'drop policy if exists "storage_productos_update_own" on storage.objects';
    execute 'drop policy if exists "storage_productos_delete_own" on storage.objects';

    -- SELECT público del bucket productos (para que las URLs públicas funcionen).
    execute 'drop policy if exists "f10_productos_select_publico" on storage.objects';
    execute $p$
        create policy "f10_productos_select_publico" on storage.objects
            for select to public using (bucket_id = 'productos')
    $p$;

    -- Escritura: sólo admin/empleado activo del negocio del primer folder.
    execute 'drop policy if exists "f10_productos_insert_admin_empleado" on storage.objects';
    execute $p$
        create policy "f10_productos_insert_admin_empleado" on storage.objects
            for insert to authenticated with check (
                bucket_id = 'productos'
                and public.f10_puede_escribir_foto(name)
            )
    $p$;

    execute 'drop policy if exists "f10_productos_update_admin_empleado" on storage.objects';
    execute $p$
        create policy "f10_productos_update_admin_empleado" on storage.objects
            for update
            to authenticated
            using (
                bucket_id = 'productos'
                and public.f10_puede_escribir_foto(name)
            )
            with check (
                bucket_id = 'productos'
                and public.f10_puede_escribir_foto(name)
            )
    $p$;

    execute 'drop policy if exists "f10_productos_delete_admin_empleado" on storage.objects';
    execute $p$
        create policy "f10_productos_delete_admin_empleado" on storage.objects
            for delete to authenticated
            using (
                bucket_id = 'productos'
                and public.f10_puede_escribir_foto(name)
            )
    $p$;

    raise notice 'Fase 10: bucket "productos" y políticas de storage verificadas.';
end
$f10$;

-- ----------------------------------------------------------------------------
-- 3. RPC PÚBLICAS CON `codigo` (contrato aditivo)
-- ----------------------------------------------------------------------------

-- 3.1 Catálogo completo por slug. Sólo productos activos con stock; orden por
--     categoria/nombre; máximo 200. Se agrega 'codigo' a cada producto.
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
                       'codigo',       pr.codigo
                   )
                   order by pr.categoria, pr.nombre
               ),
               '[]'::jsonb
           )
      into v_productos
      from (
          select p.id, p.nombre, p.categoria, p.descripcion,
                 p.precio_venta, p.stock_actual, p.imagen_url, p.codigo
            from public.productos p
           where p.negocio_id = v_negocio_id
             and p.activo = true
             and p.stock_actual > 0
           order by p.categoria, p.nombre
           limit 200
      ) pr;

    return jsonb_build_object(
        'negocio',   public.catalogo_negocio_json(v_negocio_id),
        'productos', v_productos
    );
end;
$fn$;

comment on function public.catalogo_publico(text) is
    'Catálogo público por slug (SECURITY DEFINER). Devuelve negocio + productos activos con stock (incluye codigo), sin datos privados. NULL si el slug no existe.';

-- 3.2 Ficha pública de un producto puntual, también con `codigo`.
create or replace function public.catalogo_producto_publico(
    p_slug text,
    p_producto_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_producto   jsonb;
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

    select jsonb_build_object(
               'id',           p.id,
               'nombre',       p.nombre,
               'categoria',    p.categoria,
               'descripcion',  p.descripcion,
               'precio_venta', p.precio_venta,
               'stock_actual', p.stock_actual,
               'imagen_url',   p.imagen_url,
               'codigo',       p.codigo
           )
      into v_producto
      from public.productos p
     where p.id = p_producto_id
       and p.negocio_id = v_negocio_id
       and p.activo = true
       and p.stock_actual > 0;

    if v_producto is null then
        return null;
    end if;

    return jsonb_build_object(
        'negocio',  public.catalogo_negocio_json(v_negocio_id),
        'producto', v_producto
    );
end;
$fn$;

comment on function public.catalogo_producto_publico(text, uuid) is
    'Ficha pública de un producto del negocio por slug (SECURITY DEFINER). Incluye codigo; NULL si el slug/producto no existe o el producto no es visible.';

-- 3.3 Permisos: mismas RPC públicas que antes (anon + authenticated).
revoke all on function public.catalogo_publico(text) from public;
revoke all on function public.catalogo_producto_publico(text, uuid) from public;
grant execute on function public.catalogo_publico(text) to anon, authenticated;
grant execute on function public.catalogo_producto_publico(text, uuid) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. CIERRE
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- DIAGNÓSTICO (solo lectura)
-- ============================================================================
select 'FASE 10 — CATÁLOGO E-COMMERCE COMPLETA' as resultado;

-- Columna y índice del SKU.
select exists (
           select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'productos'
              and column_name = 'codigo'
       ) as tiene_columna_codigo,
       exists (
           select 1 from pg_indexes
            where schemaname = 'public' and tablename = 'productos'
              and indexname = 'idx_productos_codigo_negocio'
       ) as tiene_indice_codigo;

-- Bucket y políticas de Storage (si existe storage).
select exists (
           select 1 from storage.buckets
            where id = 'productos' and public = true
       ) as bucket_productos_publico
 where to_regclass('storage.buckets') is not null;

select policyname, cmd, roles
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
   and policyname like 'f10_productos_%'
 order by policyname;

-- RPC con codigo en su definición.
select p.proname
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('catalogo_publico', 'catalogo_producto_publico')
   and pg_get_functiondef(p.oid) like '%codigo%'
 order by p.proname;

-- Productos con SKU cargado (informativo).
select count(*) as productos_con_codigo
  from public.productos
 where codigo is not null;
