-- ============================================================================
-- PAULA M CONTROL — FASE 2.1: CATÁLOGO PÚBLICO
-- ============================================================================
-- Archivo: supabase/sql/fase2-1-catalogo-publico.sql
-- Copia formal (idéntica): supabase/migrations/20261116000000_catalogo_publico.sql
--
-- QUÉ HACE (aditivo puro, sobre una base que YA tiene la Fase 1 multi-tenant):
--   1. `negocios.slug` (URL pública del catálogo) y `negocios.telefono`.
--   2. `slugify(text)`: normaliza un texto a slug URL-safe (sin extensiones).
--   3. Backfill: slug único para cada negocio + teléfono desde profiles/usuarios.
--   4. Trigger: mantiene el slug normalizado y único en INSERT/UPDATE.
--   5. `productos.descripcion`: texto libre nullable para la ficha pública.
--   6. RPC públicas `catalogo_publico(text)` y `catalogo_producto_publico(text, uuid)`
--      (SECURITY DEFINER, search_path fijo). Devuelven SOLO campos públicos y
--      SOLO productos visibles (activo = true AND stock_actual > 0).
--   7. Grants a anon/authenticated SOLO para las RPC. Las tablas siguen cerradas
--      a anon por RLS (anon ve 0 filas en negocios/productos/clientes).
--
-- CONTRATO JSON (la UI está programada contra esto; NO cambiar sin avisar):
--   catalogo_publico(p_slug) →
--     { "negocio":   { "id", "nombre_negocio", "slug", "telefono", "logo_url" },
--       "productos": [ { "id", "nombre", "categoria", "descripcion",
--                        "precio_venta", "stock_actual", "imagen_url" } ] }
--     NULL si el slug no existe. Búsqueda case-insensitive y con trim.
--
--   catalogo_producto_publico(p_slug, p_producto_id) →
--     { "negocio": {...igual...}, "producto": {...igual...} }
--     NULL si el slug no existe, el producto no es de ese negocio o no está
--     activo/con stock.
--
-- SEGURIDAD
--   * Nunca se devuelve `pin_contabilidad`, `user_id`, `dueno_id` ni costos.
--   * `telefono` público = coalesce(negocios.telefono, profiles.telefono,
--     usuarios.telefono). `logo_url` = profiles.foto_url del dueño.
--   * Las tablas NO se abren a anon: el único camino público son las RPC.
--
-- IDEMPOTENTE: se puede correr varias veces (columnas IF NOT EXISTS, funciones
-- CREATE OR REPLACE, índice IF NOT EXISTS, trigger DROP/CREATE, backfill solo
-- toca slug null/'' y teléfono null). No hay DROP TABLE / TRUNCATE / DELETE.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. COLUMNAS NUEVAS
-- ----------------------------------------------------------------------------
alter table public.negocios add column if not exists slug text;
alter table public.negocios add column if not exists telefono text;

-- Texto libre nullable, SIN default: las filas viejas quedan null y la UI
-- pública muestra un fallback (ver src/lib/catalogo.ts → descripcionProducto).
alter table public.productos add column if not exists descripcion text;

comment on column public.negocios.slug is
    'Slug público del catálogo (/catalogo/<slug>). Único, minúsculas, números y guiones simples; se genera desde nombre_negocio y el trigger lo mantiene normalizado.';
comment on column public.negocios.telefono is
    'Teléfono público del negocio (WhatsApp del catálogo). Se completa desde profiles.telefono o usuarios.telefono si está vacío.';
comment on column public.productos.descripcion is
    'Descripción libre para la ficha pública del catálogo. Nullable, sin default: las filas viejas quedan NULL y la UI usa un texto de reemplazo.';

-- ----------------------------------------------------------------------------
-- 2. SLUGIFY (sin extensiones; IMMUTABLE para poder usarse en índices/triggers)
-- ----------------------------------------------------------------------------
-- Reglas: minúsculas, sin acentos (áéíóúüñ/ÁÉÍÓÚÜÑ), todo lo que no sea
-- [a-z0-9] pasa a '-', se colapsan guiones repetidos, se recortan los guiones
-- de los extremos, máximo 60 caracteres y, si queda vacío, 'negocio'.
-- OJO: la acentuación se traduce ANTES de lower() para que funcione igual en
-- bases con locale C (donde lower() no sabe de acentos Unicode).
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
    select coalesce(
               nullif(btrim(left(texto, 60), '-'), ''),
               'negocio'
           )
      from paso3;
$fn$;

comment on function public.slugify(text) is
    'Normaliza un texto a slug URL-safe (minúsculas, sin acentos, guiones simples, máx. 60, fallback "negocio"). Sin extensiones.';

-- ----------------------------------------------------------------------------
-- 3. BACKFILL
-- ----------------------------------------------------------------------------

-- 3.1 Teléfono: negocios.telefono vacío ← profiles.telefono ← usuarios.telefono.
--     Se encapsula en una función para que el backfill sea idempotente y
--     verificable (el test la vuelve a llamar).
create or replace function public.f2_backfill_telefono_negocios()
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_filas bigint := 0;
begin
    if to_regclass('public.usuarios') is not null then
        execute $sql$
            update public.negocios n
               set telefono = coalesce(
                     (select p.telefono from public.profiles p where p.id = n.dueno_id),
                     (select u.telefono from public.usuarios u
                       where u.user_id = n.dueno_id
                       order by u.creado_en, u.id
                       limit 1)
                   )
             where n.telefono is null
               and coalesce(
                     (select p.telefono from public.profiles p where p.id = n.dueno_id),
                     (select u.telefono from public.usuarios u
                       where u.user_id = n.dueno_id
                       order by u.creado_en, u.id
                       limit 1)
                   ) is not null
        $sql$;
    else
        update public.negocios n
           set telefono = (select p.telefono from public.profiles p where p.id = n.dueno_id)
         where n.telefono is null
           and (select p.telefono from public.profiles p where p.id = n.dueno_id) is not null;
    end if;

    get diagnostics v_filas = row_count;
    return v_filas;
end;
$fn$;

select public.f2_backfill_telefono_negocios() as telefonos_completados;

-- 3.2 Slug: a cada negocio con slug null/'' se le genera uno único.
--     Se recorre ordenado por antigüedad para que el resultado sea estable y
--     se resuelven colisiones con -2, -3, … (respetando el máximo de 60 chars).
do $f2$
declare
    v_negocio   record;
    v_base      text;
    v_candidato text;
    v_sufijo    text;
    v_n         int;
    v_cuantos   int := 0;
begin
    for v_negocio in
        select n.id, n.nombre_negocio
          from public.negocios n
         where n.slug is null or btrim(n.slug) = ''
         order by n.creado_en, n.id
    loop
        v_base      := public.slugify(v_negocio.nombre_negocio);
        v_candidato := v_base;
        v_n         := 2;

        while exists (
            select 1
              from public.negocios x
             where x.slug = v_candidato
               and x.id <> v_negocio.id
        ) loop
            v_sufijo    := '-' || v_n::text;
            v_candidato := btrim(left(v_base, greatest(1, 60 - length(v_sufijo))), '-') || v_sufijo;
            v_n         := v_n + 1;

            if v_n > 10000 then
                raise exception 'No se pudo generar un slug único para el negocio %', v_negocio.nombre_negocio;
            end if;
        end loop;

        update public.negocios set slug = v_candidato where id = v_negocio.id;
        v_cuantos := v_cuantos + 1;
    end loop;

    raise notice 'Backfill de slug: % negocio(s) recibieron slug nuevo.', v_cuantos;
end
$f2$;

-- 3.3 Índice único parcial (null permitido mientras se backfillea; después ya
--     no queda ninguno null). Se crea DESPUÉS del backfill para no chocar con
--     datos viejos a medio normalizar.
create unique index if not exists idx_negocios_slug
    on public.negocios(slug)
    where slug is not null;

-- 3.4 Verificación interna: si algo quedó mal, la migración aborta.
do $f2$
declare
    v_total      bigint;
    v_sin_slug   bigint;
    v_duplicados bigint;
    v_invalidos  bigint;
begin
    select count(*) into v_total from public.negocios;

    select count(*) into v_sin_slug
      from public.negocios
     where slug is null or btrim(slug) = '';

    select count(*) into v_duplicados
      from (
          select slug
            from public.negocios
           where slug is not null
           group by slug
          having count(*) > 1
      ) d;

    select count(*) into v_invalidos
      from public.negocios
     where slug is not null
       and slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$';

    if v_sin_slug > 0 then
        raise exception 'Catálogo: quedaron % negocio(s) sin slug', v_sin_slug;
    end if;
    if v_duplicados > 0 then
        raise exception 'Catálogo: hay % slug(s) duplicado(s)', v_duplicados;
    end if;
    if v_invalidos > 0 then
        raise exception 'Catálogo: hay % slug(s) con formato inválido', v_invalidos;
    end if;

    raise notice 'Verificación del backfill de catálogo OK: % negocio(s), 0 sin slug, 0 duplicados.', v_total;
end
$f2$;

-- ----------------------------------------------------------------------------
-- 4. TRIGGER: slug normalizado y único en INSERT / UPDATE
-- ----------------------------------------------------------------------------
-- Reglas:
--   * INSERT con slug null/''  → se genera desde nombre_negocio.
--   * INSERT/UPDATE con slug   → se normaliza con slugify() y se resuelve
--                                colisión con -2, -3, …
--   * UPDATE que NO cambia slug (p. ej. cambia dueno_id, pin_contabilidad o
--     solo el nombre) → NO se recalcula el slug existente.
-- Es SECURITY DEFINER para que el chequeo de colisión vea TODOS los slugs
-- aunque quien inserta no pueda leer negocios de otros dueños por RLS.
create or replace function public.f2_slug_negocio()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_base      text;
    v_candidato text;
    v_sufijo    text;
    v_n         int := 2;
begin
    -- UPDATE que no toca el slug: se respeta el que ya tenía (aunque cambie el
    -- nombre del negocio). Evita que un rename rompa los links públicos.
    if tg_op = 'UPDATE' and new.slug is not distinct from old.slug then
        return new;
    end if;

    if new.slug is null or btrim(new.slug) = '' then
        v_base := public.slugify(new.nombre_negocio);
    else
        v_base := public.slugify(new.slug);
    end if;

    if v_base is null or v_base = '' then
        v_base := 'negocio';
    end if;

    v_candidato := v_base;

    while exists (
        select 1
          from public.negocios x
         where x.slug = v_candidato
           and (new.id is null or x.id <> new.id)
    ) loop
        v_sufijo    := '-' || v_n::text;
        v_candidato := btrim(left(v_base, greatest(1, 60 - length(v_sufijo))), '-') || v_sufijo;
        v_n         := v_n + 1;

        if v_n > 10000 then
            raise exception 'No se pudo generar un slug único para el negocio %', new.nombre_negocio;
        end if;
    end loop;

    new.slug := v_candidato;
    return new;
end;
$fn$;

drop trigger if exists trg_negocios_slug on public.negocios;
create trigger trg_negocios_slug
    before insert or update of nombre_negocio, slug on public.negocios
    for each row execute function public.f2_slug_negocio();

-- ----------------------------------------------------------------------------
-- 5. RPC PÚBLICAS DEL CATÁLOGO
-- ----------------------------------------------------------------------------
-- 5.1 Helper interno: arma el objeto "negocio" público (id, nombre, slug,
--     teléfono y logo). SECURITY DEFINER para poder leer profiles/usuarios sin
--     abrir esas tablas; NO se otorga a anon/authenticated.
create or replace function public.catalogo_negocio_json(p_negocio_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio      public.negocios%rowtype;
    v_tel_perfil   text;
    v_logo_url     text;
    v_tel_usuarios text;
begin
    select * into v_negocio
      from public.negocios n
     where n.id = p_negocio_id;

    if not found then
        return null;
    end if;

    -- Datos públicos del dueño: teléfono de contacto y foto/logo.
    select p.telefono, p.foto_url
      into v_tel_perfil, v_logo_url
      from public.profiles p
     where p.id = v_negocio.dueno_id;

    select u.telefono
      into v_tel_usuarios
      from public.usuarios u
     where u.user_id = v_negocio.dueno_id
     order by u.creado_en, u.id
     limit 1;

    return jsonb_build_object(
        'id',             v_negocio.id,
        'nombre_negocio', v_negocio.nombre_negocio,
        'slug',           v_negocio.slug,
        'telefono',       coalesce(v_negocio.telefono, v_tel_perfil, v_tel_usuarios),
        'logo_url',       v_logo_url
    );
end;
$fn$;

-- 5.2 Catálogo completo de un negocio por slug.
--     Solo productos activos y con stock; orden por categoria, nombre; máx. 200.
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
                       'imagen_url',   pr.imagen_url
                   )
                   order by pr.categoria, pr.nombre
               ),
               '[]'::jsonb
           )
      into v_productos
      from (
          select p.id, p.nombre, p.categoria, p.descripcion,
                 p.precio_venta, p.stock_actual, p.imagen_url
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

-- 5.3 Ficha pública de un producto puntual de ese negocio.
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
               'imagen_url',   p.imagen_url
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

comment on function public.catalogo_publico(text) is
    'Catálogo público por slug (SECURITY DEFINER). Devuelve negocio + productos activos con stock, sin datos privados. NULL si el slug no existe.';
comment on function public.catalogo_producto_publico(text, uuid) is
    'Ficha pública de un producto del negocio por slug (SECURITY DEFINER). NULL si el slug/producto no existe o el producto no es visible.';

-- 5.4 Permisos: SOLO las dos RPC públicas para anon/authenticated.
revoke all on function public.slugify(text) from public;
revoke all on function public.f2_backfill_telefono_negocios() from public;
revoke all on function public.catalogo_negocio_json(uuid) from public;
revoke all on function public.f2_slug_negocio() from public;
revoke all on function public.catalogo_publico(text) from public;
revoke all on function public.catalogo_producto_publico(text, uuid) from public;

grant execute on function public.catalogo_publico(text) to anon, authenticated;
grant execute on function public.catalogo_producto_publico(text, uuid) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. CIERRE
-- ----------------------------------------------------------------------------
-- PostgREST (Supabase) recarga el esquema para reconocer columnas y RPC nuevas.
notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- DIAGNÓSTICO (solo lectura; queda al final del script para que el operador lo
-- vea en el SQL Editor). No modifica nada.
-- ============================================================================
select 'FASE 2.1 — CATÁLOGO PÚBLICO COMPLETA' as resultado;

select n.nombre_negocio,
       n.slug,
       n.telefono,
       (select count(*) from public.productos p where p.negocio_id = n.id) as productos
  from public.negocios n
 order by n.creado_en, n.id;

select count(*) as negocios_sin_slug
  from public.negocios
 where slug is null or btrim(slug) = '';

select count(*) as slugs_duplicados
  from (
      select slug
        from public.negocios
       where slug is not null
       group by slug
      having count(*) > 1
  ) d;

select count(*) as productos_sin_descripcion
  from public.productos
 where descripcion is null;

-- Muestra mínima del catálogo (sin volcar logos/base64 al resultado).
with muestra as (
    select slug
      from public.negocios
     where slug is not null
     order by creado_en, id
     limit 1
)
select m.slug,
       public.catalogo_publico(m.slug)->'negocio'->>'nombre_negocio' as nombre_negocio,
       jsonb_array_length(
           coalesce(public.catalogo_publico(m.slug)->'productos', '[]'::jsonb)
       ) as productos_visibles
  from muestra m;
