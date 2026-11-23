-- Fase 74: cola de promociones relámpago.
--
-- La tabla original tenía una fila por negocio (negocio_id PRIMARY KEY).
-- Ahora admite varias filas con inicio/fin y orden de cola. La promo pública
-- es siempre la primera fila activa cuyo intervalo contiene el momento actual.
--
-- Aditivo: conserva la fila existente y la convierte en la primera de la cola.

do $migracion$
declare
    v_pk text;
begin
    select conname into v_pk
      from pg_constraint
     where conrelid = 'public.promociones_relampago'::regclass
       and contype = 'p';

    if v_pk is not null then
        execute format(
            'alter table public.promociones_relampago drop constraint %I',
            v_pk
        );
    end if;
end;
$migracion$;

alter table public.promociones_relampago
    add column if not exists id uuid default gen_random_uuid();

update public.promociones_relampago
   set id = gen_random_uuid()
 where id is null;

alter table public.promociones_relampago
    alter column id set not null;

alter table public.promociones_relampago
    add constraint promociones_relampago_pkey primary key (id);

alter table public.promociones_relampago
    add column if not exists inicia_en timestamptz;

update public.promociones_relampago
   set inicia_en = now()
 where inicia_en is null;

alter table public.promociones_relampago
    alter column inicia_en set default now(),
    alter column inicia_en set not null;

alter table public.promociones_relampago
    add column if not exists orden integer;

drop index if exists promociones_relampago_cola_unica;

with ordenadas as (
    select id,
           row_number() over (
               partition by negocio_id
               order by termina_en, actualizado_en, id
           ) as numero
      from public.promociones_relampago
)
update public.promociones_relampago pr
   set orden = ordenadas.numero
  from ordenadas
 where ordenadas.id = pr.id;

alter table public.promociones_relampago
    alter column orden set default 0,
    alter column orden set not null;

create unique index if not exists promociones_relampago_cola_unica
    on public.promociones_relampago (negocio_id, orden);

create index if not exists promociones_relampago_cola_idx
    on public.promociones_relampago (negocio_id, activa, inicia_en, termina_en);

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
     order by pr.orden, pr.inicia_en, pr.termina_en
     limit 1;

    return v_promo;
end;
$fn$;

revoke all on function public.catalogo_promo_activa(text) from public;
grant execute on function public.catalogo_promo_activa(text) to anon, authenticated;

notify pgrst, 'reload schema';
