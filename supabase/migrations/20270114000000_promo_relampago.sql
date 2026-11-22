-- Fase 73: Promoción relámpago del segundo cuadro del catálogo.
--
-- Una sola promo configurable por negocio. La dueña/admin la administra desde
-- el editor de catálogo; el público sólo puede leerla a través de una RPC que
-- valida vigencia, stock, producto activo y producto no oculto.
--
-- No toca gastos, caja, balance ni el motor de sync.

create table if not exists public.promociones_relampago (
    negocio_id     uuid primary key references public.negocios(id) on delete cascade,
    producto_id    uuid not null references public.productos(id) on delete cascade,
    termina_en     timestamptz not null,
    mensaje        text not null default '',
    activa         boolean not null default false,
    creado_por     uuid default auth.uid(),
    actualizado_en timestamptz not null default now(),
    constraint promociones_relampago_mensaje_largo
        check (char_length(mensaje) <= 180)
);

create index if not exists promociones_relampago_vigencia_idx
    on public.promociones_relampago (activa, termina_en);

alter table public.promociones_relampago enable row level security;

revoke all on public.promociones_relampago from anon;
grant select, insert, update, delete on public.promociones_relampago to authenticated;

drop policy if exists promociones_relampago_admin on public.promociones_relampago;
create policy promociones_relampago_admin
    on public.promociones_relampago
    for all
    using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));

/**
 * Devuelve la promo vigente con el producto ya validado y sin datos internos.
 * Devuelve null si no hay promo, venció, el producto está agotado u oculto.
 */
create or replace function public.catalogo_promo_activa(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_promo jsonb;
begin
    select n.id into v_negocio_id
      from public.negocios n
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_id is null then
        return null;
    end if;

    select jsonb_build_object(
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
               'mensaje', pr.mensaje
           )
      into v_promo
      from public.promociones_relampago pr
      join public.productos p on p.id = pr.producto_id
     where pr.negocio_id = v_negocio_id
       and pr.activa
       and pr.termina_en > now()
       and p.activo
       and p.stock_actual > 0
       and not coalesce(p.oculto, false)
       and (p.oculto_hasta is null or p.oculto_hasta >= current_date)
     order by pr.termina_en
     limit 1;

    return v_promo;
end;
$fn$;

revoke all on function public.catalogo_promo_activa(text) from public;
grant execute on function public.catalogo_promo_activa(text) to anon, authenticated;

notify pgrst, 'reload schema';
