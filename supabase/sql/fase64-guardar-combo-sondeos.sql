-- ============================================================================
-- FASE 64 — GUARDADO ATÓMICO DE COMBOS + SONDEOS DE DEMANDA (F3b)
-- ============================================================================
-- 1) `guardar_combo`: crea/edita el combo y reemplaza sus ítems en UNA sola
--    transacción (sin estados parciales). Valida permiso, negocio e ítems.
-- 2) Sondeos de demanda: pregunta + 2..6 opciones activas por negocio, votos
--    agregados y anónimos (sin IP, cookies ni user id del visitante).
--
-- No toca contabilidad ni el motor de sync.
-- IDEMPOTENTE.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Guardado atómico de combos
-- ----------------------------------------------------------------------------
create or replace function public.guardar_combo(
    p_id            uuid,
    p_negocio_id    uuid,
    p_nombre        text,
    p_descripcion   text,
    p_imagen_url    text,
    p_etiqueta      text,
    p_descuento_pct numeric,
    p_activo        boolean,
    p_items         jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self   uuid := auth.uid();
    v_id     uuid;
    v_nombre text := btrim(coalesce(p_nombre, ''));
    v_desc   text := nullif(btrim(coalesce(p_descripcion, '')), '');
    v_img    text := nullif(btrim(coalesce(p_imagen_url, '')), '');
    v_eti    text := nullif(btrim(coalesce(p_etiqueta, '')), '');
    v_desc_pct numeric := greatest(0, least(50, coalesce(p_descuento_pct, 0)));
begin
    if v_self is null then
        raise exception 'Iniciá sesión para guardar combos.' using errcode = '42501';
    end if;
    if p_negocio_id is null then
        raise exception 'Falta el negocio del combo.' using errcode = '22023';
    end if;
    if not (
        public.es_admin_negocio(p_negocio_id)
        or public.rol_en_negocio(p_negocio_id) = 'empleado'
    ) then
        raise exception 'No tenés permiso para guardar este combo.' using errcode = '42501';
    end if;
    if v_nombre = '' or char_length(v_nombre) > 120 then
        raise exception 'El nombre del combo es obligatorio (máx. 120).' using errcode = '22023';
    end if;
    if v_desc is not null and char_length(v_desc) > 500 then
        raise exception 'La descripción es demasiado larga.' using errcode = '22023';
    end if;
    if p_items is null or jsonb_typeof(p_items) <> 'array' then
        raise exception 'El combo necesita una lista de productos.' using errcode = '22023';
    end if;
    if jsonb_array_length(p_items) < 2 or jsonb_array_length(p_items) > 20 then
        raise exception 'El combo necesita entre 2 y 20 productos.' using errcode = '22023';
    end if;
    if exists (
        select 1
          from jsonb_array_elements(p_items) e
         where jsonb_typeof(e) <> 'object'
            or not (e ? 'producto_id')
            or not (e ? 'cantidad')
            or (e->>'producto_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            or coalesce((e->>'cantidad')::int, 0) not between 1 and 99
    ) then
        raise exception 'Hay un producto o cantidad inválida en el combo.' using errcode = '22023';
    end if;
    if (
        select count(distinct e->>'producto_id')
          from jsonb_array_elements(p_items) e
    ) <> jsonb_array_length(p_items) then
        raise exception 'No se puede repetir un producto en el combo.' using errcode = '22023';
    end if;
    if exists (
        select 1
          from jsonb_array_elements(p_items) e
          left join public.productos p on p.id::text = e->>'producto_id'
         where p.id is null or p.negocio_id <> p_negocio_id
    ) then
        raise exception 'Todos los productos del combo deben ser de tu negocio.' using errcode = '22023';
    end if;

    if p_id is null then
        insert into public.combos (
            negocio_id, nombre, descripcion, imagen_url, etiqueta,
            descuento_pct, activo, creado_por, actualizado_en
        ) values (
            p_negocio_id, v_nombre, v_desc, v_img, v_eti,
            v_desc_pct, coalesce(p_activo, true), v_self, now()
        )
        returning id into v_id;
    else
        update public.combos
           set nombre = v_nombre,
               descripcion = v_desc,
               imagen_url = v_img,
               etiqueta = v_eti,
               descuento_pct = v_desc_pct,
               activo = coalesce(p_activo, true),
               actualizado_en = now()
         where id = p_id
           and negocio_id = p_negocio_id
        returning id into v_id;

        if v_id is null then
            raise exception 'No tenés permiso para editar este combo.' using errcode = '42501';
        end if;

        delete from public.combo_items where combo_id = v_id;
    end if;

    insert into public.combo_items (
        combo_id, negocio_id, producto_id, cantidad, orden
    )
    select
        v_id,
        p_negocio_id,
        (e->>'producto_id')::uuid,
        greatest(1, least(99, coalesce((e->>'cantidad')::int, 1))),
        (ord - 1)::int
      from jsonb_array_elements(p_items) with ordinality as t(e, ord);

    return jsonb_build_object('ok', true, 'id', v_id);
exception
    when unique_violation then
        raise exception 'No se pudo guardar el combo: producto repetido.' using errcode = '22023';
end;
$fn$;

revoke all on function public.guardar_combo(uuid, uuid, text, text, text, text, numeric, boolean, jsonb) from public;
grant execute on function public.guardar_combo(uuid, uuid, text, text, text, text, numeric, boolean, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Sondeos de demanda
-- ----------------------------------------------------------------------------
create table if not exists public.demanda_sondeos (
    id             uuid primary key default gen_random_uuid(),
    negocio_id     uuid not null references public.negocios(id) on delete cascade,
    pregunta       text not null,
    opciones       jsonb not null,
    votos          jsonb not null,
    activo         boolean not null default true,
    creado_en      timestamptz not null default now(),
    actualizado_en timestamptz not null default now(),
    constraint demanda_sondeos_opciones_validas
        check (
            jsonb_typeof(opciones) = 'array'
            and jsonb_array_length(opciones) between 2 and 6
        ),
    constraint demanda_sondeos_votos_validos
        check (
            jsonb_typeof(votos) = 'array'
            and jsonb_array_length(votos) = jsonb_array_length(opciones)
        )
);

create unique index if not exists idx_demanda_sondeos_activo
    on public.demanda_sondeos (negocio_id)
    where activo;

alter table public.demanda_sondeos enable row level security;
revoke all on public.demanda_sondeos from anon, authenticated;

comment on table public.demanda_sondeos is
    'Fase 64: sondeos de demanda con votos agregados y anónimos.';

-- Guardar/editar/cerrar un sondeo (sólo la dueña).
create or replace function public.guardar_sondeo(
    p_id          uuid,
    p_negocio_id  uuid,
    p_pregunta    text,
    p_opciones    jsonb,
    p_activo      boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self     uuid := auth.uid();
    v_id       uuid;
    v_pregunta text := btrim(coalesce(p_pregunta, ''));
    v_opciones jsonb := p_opciones;
begin
    if v_self is null then
        raise exception 'Iniciá sesión para guardar sondeos.' using errcode = '42501';
    end if;
    if p_negocio_id is null or not public.es_admin_negocio(p_negocio_id) then
        raise exception 'Sólo la dueña puede crear sondeos.' using errcode = '42501';
    end if;

    if p_id is not null then
        if not exists (
            select 1 from public.demanda_sondeos
             where id = p_id and negocio_id = p_negocio_id
        ) then
            raise exception 'No tenés permiso para editar este sondeo.' using errcode = '42501';
        end if;

        -- Cerrar/abrir sin cambiar pregunta ni opciones.
        if v_pregunta = '' and v_opciones is null then
            update public.demanda_sondeos
               set activo = coalesce(p_activo, false),
                   actualizado_en = now()
             where id = p_id and negocio_id = p_negocio_id
            returning id into v_id;
            return jsonb_build_object('ok', true, 'id', v_id);
        end if;
    end if;

    if char_length(v_pregunta) < 5 or char_length(v_pregunta) > 200 then
        raise exception 'La pregunta debe tener entre 5 y 200 caracteres.' using errcode = '22023';
    end if;
    if v_opciones is null
       or jsonb_typeof(v_opciones) <> 'array'
       or jsonb_array_length(v_opciones) not between 2 and 6 then
        raise exception 'El sondeo necesita entre 2 y 6 opciones.' using errcode = '22023';
    end if;
    if exists (
        select 1
          from jsonb_array_elements_text(v_opciones) o
         where btrim(o) = '' or char_length(btrim(o)) > 80
    ) then
        raise exception 'Cada opción debe tener entre 1 y 80 caracteres.' using errcode = '22023';
    end if;

    if coalesce(p_activo, true) then
        update public.demanda_sondeos
           set activo = false,
               actualizado_en = now()
         where negocio_id = p_negocio_id
           and activo
           and (p_id is null or id <> p_id);
    end if;

    if p_id is null then
        insert into public.demanda_sondeos (
            negocio_id, pregunta, opciones, votos, activo
        ) values (
            p_negocio_id,
            v_pregunta,
            v_opciones,
            (select jsonb_agg(0) from jsonb_array_elements(v_opciones)),
            coalesce(p_activo, true)
        )
        returning id into v_id;
    else
        update public.demanda_sondeos
           set pregunta = v_pregunta,
               opciones = v_opciones,
               votos = (select jsonb_agg(0) from jsonb_array_elements(v_opciones)),
               activo = coalesce(p_activo, true),
               actualizado_en = now()
         where id = p_id
           and negocio_id = p_negocio_id
        returning id into v_id;
    end if;

    return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

revoke all on function public.guardar_sondeo(uuid, uuid, text, jsonb, boolean) from public;
grant execute on function public.guardar_sondeo(uuid, uuid, text, jsonb, boolean) to authenticated;

-- Cerrar un sondeo (sólo la dueña).
create or replace function public.cerrar_sondeo(
    p_id         uuid,
    p_negocio_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
begin
    if v_self is null then
        raise exception 'Iniciá sesión.' using errcode = '42501';
    end if;
    if p_negocio_id is null or not public.es_admin_negocio(p_negocio_id) then
        raise exception 'Sólo la dueña puede cerrar sondeos.' using errcode = '42501';
    end if;

    update public.demanda_sondeos
       set activo = false,
           actualizado_en = now()
     where id = p_id
       and negocio_id = p_negocio_id;

    if not found then
        raise exception 'No encontramos el sondeo.' using errcode = 'P0002';
    end if;
    return jsonb_build_object('ok', true);
end;
$fn$;

revoke all on function public.cerrar_sondeo(uuid, uuid) from public;
grant execute on function public.cerrar_sondeo(uuid, uuid) to authenticated;

-- Sondeo activo para la vidriera pública.
create or replace function public.catalogo_sondeo_activo(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_sondeo     record;
    v_opciones   jsonb;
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

    select id, pregunta, opciones, votos
      into v_sondeo
      from public.demanda_sondeos
     where negocio_id = v_negocio_id
       and activo
     order by creado_en desc
     limit 1;

    if not found then
        return null;
    end if;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'texto', o.value,
                       'votos', coalesce((v_sondeo.votos->>((o.ord - 1)::text))::int, 0)
                   )
                   order by o.ord
               ),
               '[]'::jsonb
           )
      into v_opciones
      from jsonb_array_elements_text(v_sondeo.opciones) with ordinality as o(value, ord);

    return jsonb_build_object(
        'id', v_sondeo.id,
        'pregunta', v_sondeo.pregunta,
        'opciones', v_opciones,
        'total', coalesce(
            (select sum(x::int) from jsonb_array_elements_text(v_sondeo.votos) as t(x)),
            0
        )
    );
end;
$fn$;

revoke all on function public.catalogo_sondeo_activo(text) from public;
grant execute on function public.catalogo_sondeo_activo(text) to anon, authenticated;

-- Votar (público, agregado y anónimo).
create or replace function public.votar_sondeo(
    p_sondeo_id uuid,
    p_opcion    integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_pregunta text;
    v_opciones jsonb;
    v_votos    jsonb;
begin
    select pregunta, opciones, votos
      into v_pregunta, v_opciones, v_votos
      from public.demanda_sondeos
     where id = p_sondeo_id
       and activo
     for update;

    if not found then
        raise exception 'El sondeo no está disponible.' using errcode = 'P0002';
    end if;

    if p_opcion is null or p_opcion < 0 or p_opcion >= jsonb_array_length(v_opciones) then
        raise exception 'Opción inválida.' using errcode = '22023';
    end if;

    v_votos := jsonb_set(
        v_votos,
        array[p_opcion::text],
        to_jsonb(coalesce((v_votos->>p_opcion::text)::int, 0) + 1),
        false
    );

    update public.demanda_sondeos
       set votos = v_votos,
           actualizado_en = now()
     where id = p_sondeo_id;

    return jsonb_build_object('ok', true, 'votos', v_votos);
end;
$fn$;

revoke all on function public.votar_sondeo(uuid, integer) from public;
grant execute on function public.votar_sondeo(uuid, integer) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
