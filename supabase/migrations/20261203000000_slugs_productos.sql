-- ============================================================================
-- PAULA M CONTROL — FASE 13: SLUGS LEGIBLES DE PRODUCTOS
-- ============================================================================
-- Archivo: supabase/sql/fase13-slugs-productos.sql
-- Copia formal (idéntica): supabase/migrations/20261203000000_slugs_productos.sql
--
-- QUÉ HACE (aditivo puro, sobre una base con Fases 1, 2.1, 3, 4, 5, 6, 9, 10):
--   1. Agrega `productos.slug` (URL legible de la ficha pública).
--   2. Reemplaza `public.slugify(text)` por la versión estricta: minúsculas,
--      sin acentos, sólo [a-z0-9-], y devuelve '' cuando el texto no produce
--      nada (el trigger decide el fallback). Mantiene el tope de 60 caracteres
--      que ya usaban los slugs de negocio.
--   3. Trigger `f13_producto_slug` BEFORE INSERT OR UPDATE:
--        * slug vacío/NULL → se genera desde el nombre; si el nombre no
--          produce nada → 'producto'.
--        * slug manual → se normaliza.
--        * único POR NEGOCIO y case-insensitive, con sufijo -2, -3, …
--        * en UPDATE, si el slug no cambió, NO se regenera (se conserva la URL
--          aunque cambie el nombre); sólo se normaliza si viene distinto.
--   4. Backfill determinístico de todos los productos con slug NULL/'':
--      slugify(nombre) y sufijos -2, -3, … dentro de cada negocio, ordenado
--      por nombre, created_at e id.
--   5. Índice único `(negocio_id, lower(slug)) WHERE slug IS NOT NULL`.
--   6. RPC públicas con `slug` (9 claves por producto):
--        id, nombre, categoria, descripcion, precio_venta, stock_actual,
--        imagen_url, codigo, slug
--      - catalogo_publico(text)
--      - catalogo_producto_publico(text, uuid)   (compatibilidad/redirect)
--      - catalogo_producto_publico_por_slug(text, text)  (NUEVA, búsqueda por
--        slug legible del producto)
--      Las 3 son SECURITY DEFINER, STABLE, search_path fijo; anon + authenticated.
--      No exponen costos, user_id ni pin_contabilidad.
--
-- NOTA DE COMPATIBILIDAD: `public.slugify` ya existía desde Fase 2.1 devolviendo
-- 'negocio' para textos vacíos. Fase 13 la reemplaza por la versión estricta
-- ('' para vacío). El trigger de slugs de NEGOCIO (Fase 2.1) ya contempla el
-- fallback a 'negocio' cuando recibe '', así que los slugs de negocios no
-- cambian. Los productos usan su propio fallback ('producto').
--
-- IDEMPOTENTE: ADD COLUMN IF NOT EXISTS, CREATE UNIQUE INDEX IF NOT EXISTS,
-- CREATE OR REPLACE, DROP TRIGGER IF EXISTS + CREATE. No borra datos.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. COLUMNA NUEVA
-- ----------------------------------------------------------------------------
alter table public.productos add column if not exists slug text;

comment on column public.productos.slug is
    'Slug legible del producto para la URL de su ficha pública (/catalogo/<slug-negocio>/<slug-producto>). Único por negocio, case-insensitive; se genera desde el nombre y el trigger lo mantiene normalizado.';

-- ----------------------------------------------------------------------------
-- 2. SLUGIFY ESTRICTO ('' cuando no produce nada; el trigger decide fallback)
-- ----------------------------------------------------------------------------
create or replace function public.slugify(p_texto text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
    with paso1 as (
        select translate(coalesce(p_texto, ''), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN') as texto
    ),
    paso2 as (
        select regexp_replace(lower(texto), '[^a-z0-9]+', '-', 'g') as texto
          from paso1
    ),
    paso3 as (
        select btrim(texto, '-') as texto from paso2
    )
    select btrim(left(texto, 60), '-')
      from paso3;
$fn$;

comment on function public.slugify(text) is
    'Normaliza un texto a slug URL-safe: minúsculas, sin acentos, sólo [a-z0-9-], guiones simples, máx. 60. Devuelve '''' si el texto no produce nada (el trigger decide el fallback). Sin extensiones.';

revoke all on function public.slugify(text) from public;

-- ----------------------------------------------------------------------------
-- 3. TRIGGER DE SLUG POR PRODUCTO
-- ----------------------------------------------------------------------------
create or replace function public.f13_producto_slug()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_origen    text;
    v_base      text;
    v_candidato text;
    v_sufijo    text;
    v_n         int := 2;
begin
    -- UPDATE que no toca el slug: se conserva la URL aunque cambie el nombre.
    if tg_op = 'UPDATE' and new.slug is not distinct from old.slug then
        return new;
    end if;

    -- Origen: el slug manual si vino, si no el nombre del producto.
    if new.slug is null or btrim(new.slug) = '' then
        v_origen := new.nombre;
    else
        v_origen := new.slug;
    end if;

    v_base := public.slugify(v_origen);

    -- Un slug manual que normaliza a vacío cae al nombre del producto.
    if v_base = '' and new.slug is not null and btrim(new.slug) <> '' then
        v_base := public.slugify(new.nombre);
    end if;

    -- Si tampoco el nombre produce nada → fallback fijo.
    if v_base = '' then
        v_base := 'producto';
    end if;

    v_candidato := v_base;

    -- Único por negocio y case-insensitive; excluye la propia fila.
    while exists (
        select 1
          from public.productos x
         where x.negocio_id is not distinct from new.negocio_id
           and lower(x.slug) = v_candidato
           and (new.id is null or x.id <> new.id)
    ) loop
        v_sufijo    := '-' || v_n::text;
        v_candidato := btrim(left(v_base, greatest(1, 60 - length(v_sufijo))), '-') || v_sufijo;
        v_n         := v_n + 1;

        if v_n > 10000 then
            raise exception 'No se pudo generar un slug único para el producto %', new.nombre;
        end if;
    end loop;

    new.slug := v_candidato;
    return new;
end;
$fn$;

drop trigger if exists f13_producto_slug on public.productos;
create trigger f13_producto_slug
    before insert or update on public.productos
    for each row execute function public.f13_producto_slug();

-- ----------------------------------------------------------------------------
-- 4. BACKFILL DETERMINÍSTICO
-- ----------------------------------------------------------------------------
create or replace function public.f13_backfill_slugs()
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_prod      record;
    v_base      text;
    v_candidato text;
    v_sufijo    text;
    v_n         int;
    v_total     bigint := 0;
begin
    -- Orden determinístico: negocio, base del nombre, created_at, id.
    for v_prod in
        select p.id,
               p.negocio_id,
               public.slugify(p.nombre) as base
          from public.productos p
         where p.slug is null or btrim(p.slug) = ''
         order by p.negocio_id, public.slugify(p.nombre), p.created_at, p.id
    loop
        v_base := coalesce(nullif(v_prod.base, ''), 'producto');
        v_candidato := v_base;
        v_n := 2;

        while exists (
            select 1
              from public.productos x
             where x.negocio_id is not distinct from v_prod.negocio_id
               and lower(x.slug) = v_candidato
               and x.id <> v_prod.id
        ) loop
            v_sufijo    := '-' || v_n::text;
            v_candidato := btrim(left(v_base, greatest(1, 60 - length(v_sufijo))), '-') || v_sufijo;
            v_n         := v_n + 1;

            if v_n > 10000 then
                raise exception 'No se pudo generar un slug único para el producto %', v_prod.id;
            end if;
        end loop;

        update public.productos set slug = v_candidato where id = v_prod.id;
        v_total := v_total + 1;
    end loop;

    return v_total;
end;
$fn$;

comment on function public.f13_backfill_slugs() is
    'Helper interno Fase 13: completa productos.slug NULL/vacío desde el nombre, con sufijos -2, -3, … determinísticos por negocio. Devuelve cuántos completó.';

do $f13$
declare
    v_copiados bigint;
begin
    v_copiados := public.f13_backfill_slugs();
    raise notice 'Backfill slugs de productos: % fila(s) completadas.', v_copiados;
end
$f13$;

-- ----------------------------------------------------------------------------
-- 5. ÍNDICE ÚNICO (por negocio, case-insensitive, sólo no null)
-- ----------------------------------------------------------------------------
create unique index if not exists idx_productos_slug_negocio
    on public.productos (negocio_id, lower(slug))
    where slug is not null;

-- Verificación interna: 0 slugs vacíos, 0 duplicados por negocio, formato válido.
do $f13$
declare
    v_sin      bigint;
    v_dupes    bigint;
    v_invalidos bigint;
begin
    select count(*) into v_sin
      from public.productos
     where slug is null or btrim(slug) = '';
    if v_sin > 0 then
        raise exception 'Fase 13: quedaron % producto(s) sin slug', v_sin;
    end if;

    select count(*) into v_dupes
      from (
          select negocio_id, lower(slug)
            from public.productos
           where slug is not null
           group by negocio_id, lower(slug)
          having count(*) > 1
      ) d;
    if v_dupes > 0 then
        raise exception 'Fase 13: hay % slug(s) duplicados por negocio', v_dupes;
    end if;

    select count(*) into v_invalidos
      from public.productos
     where slug is not null
       and slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$';
    if v_invalidos > 0 then
        raise exception 'Fase 13: hay % slug(s) con formato inválido', v_invalidos;
    end if;

    raise notice 'Verificación Fase 13 OK: todos los productos tienen slug único y URL-safe.';
end
$f13$;

-- ----------------------------------------------------------------------------
-- 6. RPC PÚBLICAS CON `slug` (9 claves por producto)
-- ----------------------------------------------------------------------------

-- 6.1 Catálogo completo por slug del negocio.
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
                       'codigo',       pr.codigo,
                       'slug',         pr.slug
                   )
                   order by pr.categoria, pr.nombre
               ),
               '[]'::jsonb
           )
      into v_productos
      from (
          select p.id, p.nombre, p.categoria, p.descripcion,
                 p.precio_venta, p.stock_actual, p.imagen_url, p.codigo, p.slug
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
    'Catálogo público por slug (SECURITY DEFINER). Productos activos con stock; cada producto incluye 9 claves: id, nombre, categoria, descripcion, precio_venta, stock_actual, imagen_url, codigo y slug. NULL si el slug del negocio no existe.';

-- 6.2 Ficha pública por UUID (compatibilidad/redirect), también con slug.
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
               'codigo',       p.codigo,
               'slug',         p.slug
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
    'Ficha pública por UUID de producto (SECURITY DEFINER, compatibilidad). Incluye las 9 claves con slug; NULL si el negocio/producto no existe o no es visible.';

-- 6.3 NUEVA: ficha pública por slug legible del producto.
create or replace function public.catalogo_producto_publico_por_slug(
    p_slug text,
    p_producto_slug text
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

    if p_producto_slug is null or btrim(p_producto_slug) = '' then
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
               'codigo',       p.codigo,
               'slug',         p.slug
           )
      into v_producto
      from public.productos p
     where p.negocio_id = v_negocio_id
       and p.activo = true
       and p.stock_actual > 0
       and p.slug is not null
       and lower(btrim(p.slug)) = lower(btrim(p_producto_slug));

    if v_producto is null then
        return null;
    end if;

    return jsonb_build_object(
        'negocio',  public.catalogo_negocio_json(v_negocio_id),
        'producto', v_producto
    );
end;
$fn$;

comment on function public.catalogo_producto_publico_por_slug(text, text) is
    'Ficha pública por slug legible del producto (SECURITY DEFINER). Misma visibilidad (activo, stock>0, negocio correcto) y 9 claves. NULL si no existe.';

-- 6.4 Permisos.
revoke all on function public.f13_producto_slug() from public;
revoke all on function public.f13_backfill_slugs() from public;

revoke all on function public.catalogo_publico(text) from public;
revoke all on function public.catalogo_producto_publico(text, uuid) from public;
revoke all on function public.catalogo_producto_publico_por_slug(text, text) from public;

grant execute on function public.catalogo_publico(text) to anon, authenticated;
grant execute on function public.catalogo_producto_publico(text, uuid) to anon, authenticated;
grant execute on function public.catalogo_producto_publico_por_slug(text, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. CIERRE
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- DIAGNÓSTICO (solo lectura)
-- ============================================================================
select 'FASE 13 — SLUGS DE PRODUCTOS COMPLETA' as resultado;

select count(*) as productos,
       count(*) filter (where slug is null or btrim(slug) = '') as sin_slug,
       count(*) filter (where slug is not null) as con_slug
  from public.productos;

select n.nombre_negocio,
       count(p.id) as productos,
       count(p.slug) as con_slug
  from public.negocios n
  left join public.productos p on p.negocio_id = n.id
 group by n.id, n.nombre_negocio
 order by n.nombre_negocio;

select p.proname, p.prosecdef, array_to_string(p.proconfig, ', ') as config
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('catalogo_publico',
                     'catalogo_producto_publico',
                     'catalogo_producto_publico_por_slug')
 order by p.proname;

select trigger_name, event_manipulation, action_timing
  from information_schema.triggers
 where event_object_schema = 'public'
   and event_object_table = 'productos'
   and trigger_name = 'f13_producto_slug';
