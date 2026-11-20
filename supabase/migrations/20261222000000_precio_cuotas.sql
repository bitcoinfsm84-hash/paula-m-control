-- ============================================================================
-- FASE 41 — PRECIO EN CUOTAS (SEGUNDO PRECIO DE VENTA)
-- ============================================================================
-- Archivo: supabase/sql/fase41-precio-cuotas.sql
-- Copia formal (idéntica): supabase/migrations/20261222000000_precio_cuotas.sql
--
-- QUÉ HACE (aditivo puro; NO borra datos y NO toca el costo):
--   1. `productos.precio_cuotas numeric(12,2)` — total del plan en cuotas.
--      NULL = el producto sólo se vende al contado.
--      `precio_venta` pasa a leerse como "precio de contado" (mismo dato, mismo
--      nombre: no se migran filas ni cambia ningún contrato existente).
--   2. Las 3 RPC públicas del catálogo suman la clave `precio_cuotas`
--      (13 → 14 claves por producto). Siguen SIN exponer `precio_costo`.
--
-- SEMÁNTICA
--   * `precio_cuotas` es el TOTAL que paga el cliente al financiar, no el monto
--     por cuota. El monto por cuota se deriva: precio_cuotas / cantidad.
--   * No se agrega un CHECK cruzado contra `precio_venta`: con ofertas, el
--     precio en cuotas puede quedar legítimamente entre la oferta y el contado.
--     La regla de negocio (cuotas >= contado) se valida en la UI del editor.
--   * La columna hereda la RLS de `productos` (multi-tenant): no hay políticas
--     nuevas. El trigger F19 sigue protegiendo sólo `precio_costo`.
--
-- SEGURIDAD
--   * Las RPC del catálogo siguen SECURITY DEFINER + search_path fijo, revocadas
--     de PUBLIC y otorgadas a anon/authenticated (el catálogo es público).
--   * El costo NO se agrega al contrato público.
--
-- IDEMPOTENTE: `add column if not exists`, constraint dentro de un bloque
-- protegido, `create or replace` de las funciones. Sin DROP/TRUNCATE/DELETE.
--
-- REQUISITOS: Fases 2.1, 10, 13, 17, 18 y 34 (columnas del catálogo).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. COLUMNA
-- ----------------------------------------------------------------------------
alter table public.productos
    add column if not exists precio_cuotas numeric(12, 2);

comment on column public.productos.precio_cuotas is
    'Precio total del plan en cuotas (no el monto por cuota). NULL = sin precio en cuotas (sólo contado).';

-- Sólo se exige "no negativo". No hay CHECK cruzado con precio_venta a
-- propósito: con una oferta, el precio en cuotas puede quedar entre la oferta
-- y el contado, y un CHECK cruzado bloquearía ediciones válidas de precio.
do $f41$
begin
    if not exists (
        select 1
          from pg_constraint
         where conrelid = 'public.productos'::regclass
           and conname  = 'productos_precio_cuotas_no_negativo'
    ) then
        alter table public.productos
            add constraint productos_precio_cuotas_no_negativo
            check (precio_cuotas is null or precio_cuotas >= 0);
    end if;
end
$f41$;

-- ----------------------------------------------------------------------------
-- 2. CATÁLOGO PÚBLICO: suma `precio_cuotas`
-- ----------------------------------------------------------------------------
-- Listado del catálogo.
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
                       'precio_oferta', pr.precio_oferta,
                       'precio_cuotas', pr.precio_cuotas,
                       'stock_actual', pr.stock_actual,
                       'imagen_url',   pr.imagen_url,
                       'codigo',       pr.codigo,
                       'slug',         pr.slug,
                       'variantes',    pr.variantes,
                       'etiquetas',    coalesce(pr.etiquetas, '[]'::jsonb),
                       'guia_talles',  pr.guia_talles
                   )
                   order by pr.categoria asc, pr.nombre asc
               ),
               '[]'::jsonb
           )
      into v_productos
      from (
          select p.id, p.nombre, p.categoria, p.descripcion,
                 p.precio_venta, p.precio_oferta, p.precio_cuotas,
                 p.stock_actual, p.imagen_url, p.codigo, p.slug, p.variantes,
                 p.etiquetas, p.guia_talles
            from public.productos p
           where p.negocio_id = v_negocio_id
             and p.activo = true
             and p.stock_actual > 0
           order by p.categoria asc, p.nombre asc
           limit 200
      ) pr;

    return jsonb_build_object(
        'negocio',   public.catalogo_negocio_json(v_negocio_id),
        'productos', v_productos
    );
end;
$fn$;

-- Ficha por UUID.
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
               'precio_oferta', p.precio_oferta,
               'precio_cuotas', p.precio_cuotas,
               'stock_actual', p.stock_actual,
               'imagen_url',   p.imagen_url,
               'codigo',       p.codigo,
               'slug',         p.slug,
               'variantes',    p.variantes,
               'etiquetas',    coalesce(p.etiquetas, '[]'::jsonb),
               'guia_talles',  p.guia_talles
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

-- Ficha por slug legible.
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
               'precio_oferta', p.precio_oferta,
               'precio_cuotas', p.precio_cuotas,
               'stock_actual', p.stock_actual,
               'imagen_url',   p.imagen_url,
               'codigo',       p.codigo,
               'slug',         p.slug,
               'variantes',    p.variantes,
               'etiquetas',    coalesce(p.etiquetas, '[]'::jsonb),
               'guia_talles',  p.guia_talles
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

-- ----------------------------------------------------------------------------
-- 3. PERMISOS (el catálogo es público; las funciones ya estaban revocadas)
-- ----------------------------------------------------------------------------
revoke all on function public.catalogo_publico(text) from public;
revoke all on function public.catalogo_producto_publico(text, uuid) from public;
revoke all on function public.catalogo_producto_publico_por_slug(text, text) from public;

grant execute on function public.catalogo_publico(text) to anon, authenticated;
grant execute on function public.catalogo_producto_publico(text, uuid) to anon, authenticated;
grant execute on function public.catalogo_producto_publico_por_slug(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- DIAGNÓSTICO (solo lectura)
-- ============================================================================
select 'FASE 41 — PRECIO EN CUOTAS COMPLETA' as resultado;

select column_name, data_type, is_nullable
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'productos'
   and column_name in ('precio_venta', 'precio_cuotas', 'precio_costo', 'precio_oferta')
 order by column_name;

select p.proname,
       pg_get_function_identity_arguments(p.oid) as argumentos,
       p.prosecdef as security_definer
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('catalogo_publico', 'catalogo_producto_publico',
                     'catalogo_producto_publico_por_slug')
 order by p.proname;

select count(*) filter (where precio_cuotas is not null) as productos_con_cuotas,
       count(*) as productos_total
  from public.productos;
