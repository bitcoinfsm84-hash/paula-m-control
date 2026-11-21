-- ============================================================================
-- FASE 58 — COMBOS DEL CATÁLOGO
-- ============================================================================
-- Un combo es una oferta **descriptiva**: agrupa productos con cantidades y un
-- descuento manual. NO crea ventas, NO toca stock, contabilidad ni sync: la
-- clienta ajusta el combo y envía una consulta por WhatsApp.
--
--   * `combos` (negocio, slug, nombre, descripción, imagen, etiqueta,
--     descuento 0..50, activo).
--   * `combo_items` (producto + cantidad + orden).
--   * RLS: admin/empleado crean y editan; revendedor lee; público sólo activos.
--   * RPC `catalogo_combos(slug)` / `catalogo_combo(slug, combo)`: filtran
--     productos inactivos, sin stock u ocultos (Fase 56) y **ocultan el combo
--     si quedan menos de 2 ítems disponibles**.
--
-- IDEMPOTENTE: if not exists, create or replace, drop policy if exists.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Tablas
-- ----------------------------------------------------------------------------
create table if not exists public.combos (
    id             uuid primary key default gen_random_uuid(),
    negocio_id     uuid not null references public.negocios(id) on delete cascade,
    slug           text,
    nombre         text not null,
    descripcion    text,
    imagen_url     text,
    etiqueta       text,
    descuento_pct  numeric(5,2) not null default 0,
    activo         boolean not null default true,
    creado_por     uuid,
    creado_en      timestamptz not null default now(),
    actualizado_en timestamptz not null default now(),
    constraint combos_nombre_valido
        check (char_length(btrim(nombre)) between 1 and 120),
    constraint combos_descuento_valido
        check (descuento_pct >= 0 and descuento_pct <= 50)
);

create table if not exists public.combo_items (
    id          uuid primary key default gen_random_uuid(),
    combo_id    uuid not null references public.combos(id) on delete cascade,
    negocio_id  uuid not null references public.negocios(id) on delete cascade,
    producto_id uuid not null references public.productos(id) on delete cascade,
    cantidad    integer not null default 1,
    orden       integer not null default 0,
    constraint combo_items_cantidad_valida
        check (cantidad between 1 and 99),
    constraint combo_items_producto_unico unique (combo_id, producto_id)
);

create index if not exists idx_combos_negocio
    on public.combos (negocio_id) where activo;
create index if not exists idx_combo_items_combo
    on public.combo_items (combo_id);

-- ----------------------------------------------------------------------------
-- 2. Trigger de slug + updated_at
-- ----------------------------------------------------------------------------
create or replace function public.f58_combo_slug()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_base      text;
    v_candidato text;
    v_numero    integer := 1;
begin
    v_base := public.slugify(coalesce(nullif(btrim(new.slug), ''), new.nombre));
    if v_base = '' then
        v_base := 'combo';
    end if;

    v_candidato := v_base;
    while exists (
        select 1
          from public.combos c
         where c.negocio_id = new.negocio_id
           and lower(c.slug) = lower(v_candidato)
           and (new.id is null or c.id <> new.id)
    ) loop
        v_numero := v_numero + 1;
        v_candidato := v_base || '-' || v_numero;
    end loop;

    new.slug := v_candidato;
    new.actualizado_en := now();
    return new;
end;
$fn$;

drop trigger if exists trg_combos_slug on public.combos;
create trigger trg_combos_slug
    before insert or update on public.combos
    for each row execute function public.f58_combo_slug();

comment on table public.combos is
    'Fase 58: combos descriptivos del catálogo (sin stock propio ni ventas).';
comment on column public.combos.descuento_pct is
    'Descuento manual 0..50 aplicado sólo a los ítems base del combo.';

-- ----------------------------------------------------------------------------
-- 3. RLS
-- ----------------------------------------------------------------------------
alter table public.combos enable row level security;
alter table public.combo_items enable row level security;

drop policy if exists combos_select_publico on public.combos;
create policy combos_select_publico on public.combos
    for select using (activo = true);

drop policy if exists combos_select_staff on public.combos;
create policy combos_select_staff on public.combos
    for select using (public.rol_en_negocio(negocio_id) is not null);

drop policy if exists combos_insert_staff on public.combos;
create policy combos_insert_staff on public.combos
    for insert with check (
        public.es_admin_negocio(negocio_id)
        or public.rol_en_negocio(negocio_id) = 'empleado'
    );

drop policy if exists combos_update_staff on public.combos;
create policy combos_update_staff on public.combos
    for update using (
        public.es_admin_negocio(negocio_id)
        or public.rol_en_negocio(negocio_id) = 'empleado'
    )
    with check (
        public.es_admin_negocio(negocio_id)
        or public.rol_en_negocio(negocio_id) = 'empleado'
    );

drop policy if exists combos_delete_admin on public.combos;
create policy combos_delete_admin on public.combos
    for delete using (public.es_admin_negocio(negocio_id));

drop policy if exists combo_items_select on public.combo_items;
create policy combo_items_select on public.combo_items
    for select using (
        public.rol_en_negocio(negocio_id) is not null
        or exists (
            select 1 from public.combos c
             where c.id = combo_items.combo_id and c.activo = true
        )
    );

drop policy if exists combo_items_write_staff on public.combo_items;
create policy combo_items_write_staff on public.combo_items
    for all using (
        public.es_admin_negocio(negocio_id)
        or public.rol_en_negocio(negocio_id) = 'empleado'
    )
    with check (
        public.es_admin_negocio(negocio_id)
        or public.rol_en_negocio(negocio_id) = 'empleado'
    );

-- ----------------------------------------------------------------------------
-- 4. RPC públicas
-- ----------------------------------------------------------------------------
create or replace function public.catalogo_combos(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_combos     jsonb;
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

    select coalesce(jsonb_agg(x.combo order by x.nombre asc), '[]'::jsonb)
      into v_combos
      from (
          select c.nombre,
                 jsonb_build_object(
                     'id',            c.id,
                     'slug',          c.slug,
                     'nombre',        c.nombre,
                     'descripcion',   c.descripcion,
                     'imagen_url',    c.imagen_url,
                     'etiqueta',      c.etiqueta,
                     'descuento_pct', c.descuento_pct,
                     'items',         it.items_json
                 ) as combo
            from public.combos c
            cross join lateral (
                select coalesce(
                           jsonb_agg(
                               jsonb_build_object(
                                   'producto_id',      p.id,
                                   'nombre',           p.nombre,
                                   'categoria',        p.categoria,
                                   'precio_venta',     p.precio_venta,
                                   'precio_oferta',    p.precio_oferta,
                                   'precio_cuotas',    p.precio_cuotas,
                                   'cantidad_cuotas',  p.cantidad_cuotas,
                                   'imagen_url',       p.imagen_url,
                                   'codigo',           p.codigo,
                                   'slug',             p.slug,
                                   'stock_actual',     p.stock_actual,
                                   'cantidad',         ci.cantidad
                               )
                               order by ci.orden asc, p.nombre asc
                           ),
                           '[]'::jsonb
                       ) as items_json
                  from public.combo_items ci
                  join public.productos p on p.id = ci.producto_id
                 where ci.combo_id = c.id
                   and p.activo = true
                   and p.stock_actual > 0
                   and not (
                       p.oculto
                       and (p.oculto_hasta is null or p.oculto_hasta > current_date)
                   )
            ) it
           where c.negocio_id = v_negocio_id
             and c.activo = true
      ) x
     where jsonb_array_length(x.combo->'items') >= 2;

    return jsonb_build_object(
        'negocio', public.catalogo_negocio_json(v_negocio_id),
        'combos',  v_combos
    );
end;
$fn$;

create or replace function public.catalogo_combo(
    p_slug       text,
    p_combo_slug text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_combo      jsonb;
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

    if p_combo_slug is null or btrim(p_combo_slug) = '' then
        return null;
    end if;

    select x.combo
      into v_combo
      from (
          select jsonb_build_object(
                     'id',            c.id,
                     'slug',          c.slug,
                     'nombre',        c.nombre,
                     'descripcion',   c.descripcion,
                     'imagen_url',    c.imagen_url,
                     'etiqueta',      c.etiqueta,
                     'descuento_pct', c.descuento_pct,
                     'items',         it.items_json
                 ) as combo
            from public.combos c
            cross join lateral (
                select coalesce(
                           jsonb_agg(
                               jsonb_build_object(
                                   'producto_id',      p.id,
                                   'nombre',           p.nombre,
                                   'categoria',        p.categoria,
                                   'precio_venta',     p.precio_venta,
                                   'precio_oferta',    p.precio_oferta,
                                   'precio_cuotas',    p.precio_cuotas,
                                   'cantidad_cuotas',  p.cantidad_cuotas,
                                   'imagen_url',       p.imagen_url,
                                   'codigo',           p.codigo,
                                   'slug',             p.slug,
                                   'stock_actual',     p.stock_actual,
                                   'cantidad',         ci.cantidad
                               )
                               order by ci.orden asc, p.nombre asc
                           ),
                           '[]'::jsonb
                       ) as items_json
                  from public.combo_items ci
                  join public.productos p on p.id = ci.producto_id
                 where ci.combo_id = c.id
                   and p.activo = true
                   and p.stock_actual > 0
                   and not (
                       p.oculto
                       and (p.oculto_hasta is null or p.oculto_hasta > current_date)
                   )
            ) it
           where c.negocio_id = v_negocio_id
             and c.activo = true
             and (
                 lower(btrim(c.slug)) = lower(btrim(p_combo_slug))
                 or c.id::text = btrim(p_combo_slug)
             )
      ) x
     where jsonb_array_length(x.combo->'items') >= 2
     limit 1;

    if v_combo is null then
        return null;
    end if;

    return jsonb_build_object(
        'negocio', public.catalogo_negocio_json(v_negocio_id),
        'combo',   v_combo
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 5. Permisos
-- ----------------------------------------------------------------------------
revoke all on function public.catalogo_combos(text) from public;
revoke all on function public.catalogo_combo(text, text) from public;
grant execute on function public.catalogo_combos(text) to anon, authenticated;
grant execute on function public.catalogo_combo(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
