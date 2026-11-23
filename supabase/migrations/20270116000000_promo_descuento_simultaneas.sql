-- Fase 75: descuento y promociones simultáneas.
--
-- Aditivo sobre la cola de Fase 74. Las promos pueden convivir si
-- `simultanea = true`; la RPC devuelve la lista vigente (o la primera en cola
-- cuando no hay ninguna vigente, para no dejar un hueco).

alter table public.promociones_relampago
    add column if not exists precio_promocional numeric(12,2);

alter table public.promociones_relampago
    add column if not exists descuento_porcentaje numeric(5,2);

alter table public.promociones_relampago
    add column if not exists simultanea boolean not null default false;

alter table public.promociones_relampago
    drop constraint if exists promociones_relampago_descuento_valido;

alter table public.promociones_relampago
    add constraint promociones_relampago_descuento_valido
    check (
        (precio_promocional is null or precio_promocional > 0)
        and (
            descuento_porcentaje is null
            or (descuento_porcentaje > 0 and descuento_porcentaje <= 90)
        )
    );

create or replace function public.catalogo_promos_activas(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_promos jsonb;
begin
    select n.id into v_negocio_id
      from public.negocios n
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_id is null then
        return '[]'::jsonb;
    end if;

    select coalesce(jsonb_agg(item order by orden, termina_en), '[]'::jsonb)
      into v_promos
      from (
        select pr.orden, pr.termina_en,
               jsonb_build_object(
                   'producto', jsonb_build_object(
                       'id', p.id,
                       'slug', p.slug,
                       'nombre', p.nombre,
                       'categoria', p.categoria,
                       'descripcion', p.descripcion,
                       'codigo', p.codigo,
                       'precio_venta', p.precio_venta,
                       'precio_oferta', p.precio_oferta,
                       'precio_cuotas', p.precio_cuotas,
                       'cantidad_cuotas', p.cantidad_cuotas,
                       'stock_actual', p.stock_actual,
                       'imagen_url', p.imagen_url,
                       'imagenes', to_jsonb(p.imagenes),
                       'etiquetas', to_jsonb(p.etiquetas)
                   ),
                   'termina_en', pr.termina_en,
                   'mensaje', pr.mensaje,
                   'precio_promocional', pr.precio_promocional,
                   'descuento_porcentaje', pr.descuento_porcentaje
               ) as item
          from public.promociones_relampago pr
          join public.productos p on p.id = pr.producto_id
         where pr.negocio_id = v_negocio_id
           and pr.activa
           and pr.termina_en > now()
           and pr.inicia_en <= now()
           and p.activo
           and p.stock_actual > 0
           and not coalesce(p.oculto, false)
           and (p.oculto_hasta is null or p.oculto_hasta >= current_date)
         order by pr.orden, pr.inicia_en, pr.termina_en
      ) vigentes;

    -- Si no hay ninguna vigente, adelantar la primera de la cola para que la
    -- vidriera no quede vacía entre una promo y la siguiente.
    if v_promos = '[]'::jsonb then
        select coalesce(jsonb_agg(item order by orden, termina_en), '[]'::jsonb)
          into v_promos
          from (
            select pr.orden, pr.termina_en,
                   jsonb_build_object(
                       'producto', jsonb_build_object(
                           'id', p.id,
                           'slug', p.slug,
                           'nombre', p.nombre,
                           'categoria', p.categoria,
                           'descripcion', p.descripcion,
                           'codigo', p.codigo,
                           'precio_venta', p.precio_venta,
                           'precio_oferta', p.precio_oferta,
                           'precio_cuotas', p.precio_cuotas,
                           'cantidad_cuotas', p.cantidad_cuotas,
                           'stock_actual', p.stock_actual,
                           'imagen_url', p.imagen_url,
                           'imagenes', to_jsonb(p.imagenes),
                           'etiquetas', to_jsonb(p.etiquetas)
                       ),
                       'termina_en', pr.termina_en,
                       'mensaje', pr.mensaje,
                       'precio_promocional', pr.precio_promocional,
                       'descuento_porcentaje', pr.descuento_porcentaje
                   ) as item
              from public.promociones_relampago pr
              join public.productos p on p.id = pr.producto_id
             where pr.negocio_id = v_negocio_id
               and pr.activa
               and pr.termina_en > now()
               and p.activo
               and p.stock_actual > 0
               and not coalesce(p.oculto, false)
               and (p.oculto_hasta is null or p.oculto_hasta >= current_date)
             order by pr.orden, pr.inicia_en, pr.termina_en
             limit 1
          ) cola;
    end if;

    return coalesce(v_promos, '[]'::jsonb);
end;
$fn$;

revoke all on function public.catalogo_promos_activas(text) from public;
grant execute on function public.catalogo_promos_activas(text) to anon, authenticated;

notify pgrst, 'reload schema';
