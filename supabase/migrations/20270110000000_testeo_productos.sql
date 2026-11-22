-- ============================================================================
-- FASE 69 — TESTEO ORGÁNICO DE PRODUCTOS
-- ============================================================================
-- La dueña activa 1..5 productos con una consigna. El público reacciona con
-- corazón / fueguito / compartir y puede dejar un mensaje privado de hasta 140
-- caracteres. Todo pasa por RPC: las tablas no tienen escritura pública.
--
-- Privacidad: los mensajes sólo los lee la dueña del negocio (y service_role).
-- Métricas: conteos agregados por producto; ningún dato personal del visitante.
--
-- No toca gastos, caja, balance ni sync. IDEMPOTENTE.
-- ============================================================================

begin;

create table if not exists public.testeos (
    id          uuid primary key default gen_random_uuid(),
    negocio_id  uuid not null references public.negocios(id) on delete cascade,
    pregunta    text not null,
    activo      boolean not null default true,
    creado_en   timestamptz not null default now(),
    actualizado_en timestamptz not null default now(),
    constraint testeos_pregunta_largo check (char_length(btrim(pregunta)) between 5 and 140)
);

create unique index if not exists idx_testeos_activo
    on public.testeos (negocio_id)
    where activo;

create table if not exists public.testeo_items (
    id          uuid primary key default gen_random_uuid(),
    testeo_id   uuid not null references public.testeos(id) on delete cascade,
    negocio_id  uuid not null references public.negocios(id) on delete cascade,
    producto_id uuid not null references public.productos(id) on delete cascade,
    orden       integer not null default 0,
    constraint testeo_items_unico unique (testeo_id, producto_id)
);

create table if not exists public.testeo_reacciones (
    id          uuid primary key default gen_random_uuid(),
    testeo_id   uuid not null references public.testeos(id) on delete cascade,
    negocio_id  uuid not null references public.negocios(id) on delete cascade,
    producto_id uuid not null references public.productos(id) on delete cascade,
    tipo        text not null check (tipo in ('corazon', 'fuego', 'compartido')),
    clave_hash  text not null,
    creado_en   timestamptz not null default now(),
    constraint testeo_reacciones_unico unique (testeo_id, producto_id, tipo, clave_hash)
);

create table if not exists public.testeo_mensajes (
    id          uuid primary key default gen_random_uuid(),
    testeo_id   uuid not null references public.testeos(id) on delete cascade,
    negocio_id  uuid not null references public.negocios(id) on delete cascade,
    producto_id uuid not null references public.productos(id) on delete cascade,
    mensaje     text not null,
    clave_hash  text not null,
    creado_en   timestamptz not null default now(),
    constraint testeo_mensajes_largo check (char_length(mensaje) between 1 and 140)
);

alter table public.testeos enable row level security;
alter table public.testeo_items enable row level security;
alter table public.testeo_reacciones enable row level security;
alter table public.testeo_mensajes enable row level security;

drop policy if exists testeos_admin on public.testeos;
create policy testeos_admin on public.testeos
    for all using (public.es_admin_negocio(negocio_id) or public.es_superadmin())
    with check (public.es_admin_negocio(negocio_id) or public.es_superadmin());

drop policy if exists testeo_items_admin on public.testeo_items;
create policy testeo_items_admin on public.testeo_items
    for all using (public.es_admin_negocio(negocio_id) or public.es_superadmin())
    with check (public.es_admin_negocio(negocio_id) or public.es_superadmin());

drop policy if exists testeo_reacciones_admin on public.testeo_reacciones;
create policy testeo_reacciones_admin on public.testeo_reacciones
    for all using (public.es_admin_negocio(negocio_id) or public.es_superadmin())
    with check (public.es_admin_negocio(negocio_id) or public.es_superadmin());

drop policy if exists testeo_mensajes_admin on public.testeo_mensajes;
create policy testeo_mensajes_admin on public.testeo_mensajes
    for all using (public.es_admin_negocio(negocio_id) or public.es_superadmin())
    with check (public.es_admin_negocio(negocio_id) or public.es_superadmin());

-- Sin acceso directo: todo por RPC.
revoke all on public.testeos, public.testeo_items,
    public.testeo_reacciones, public.testeo_mensajes
    from anon, authenticated;

-- ----------------------------------------------------------------------------
-- Dueña: activar / cerrar testeo
-- ----------------------------------------------------------------------------
create or replace function public.guardar_testeo(
    p_id          uuid,
    p_negocio_id  uuid,
    p_pregunta    text,
    p_productos   uuid[],
    p_activo      boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self   uuid := auth.uid();
    v_id     uuid;
    v_pregunta text := btrim(coalesce(p_pregunta, ''));
    v_total  integer;
begin
    if v_self is null then
        raise exception 'Iniciá sesión.' using errcode = '42501';
    end if;
    if p_negocio_id is null or not public.es_admin_negocio(p_negocio_id) then
        raise exception 'Sólo la dueña puede configurar el testeo.' using errcode = '42501';
    end if;
    if char_length(v_pregunta) < 5 or char_length(v_pregunta) > 140 then
        raise exception 'La consigna debe tener entre 5 y 140 caracteres.' using errcode = '22023';
    end if;

    v_total := coalesce(array_length(p_productos, 1), 0);
    if v_total < 1 or v_total > 5 then
        raise exception 'Elegí entre 1 y 5 productos para testear.' using errcode = '22023';
    end if;
    if (select count(distinct p) from unnest(p_productos) p) <> v_total then
        raise exception 'No repitas productos en el testeo.' using errcode = '22023';
    end if;
    if exists (
        select 1 from unnest(p_productos) p
         left join public.productos prod on prod.id = p
         where prod.id is null or prod.negocio_id <> p_negocio_id
    ) then
        raise exception 'Todos los productos deben ser de tu negocio.' using errcode = '22023';
    end if;

    if coalesce(p_activo, true) then
        update public.testeos
           set activo = false, actualizado_en = now()
         where negocio_id = p_negocio_id
           and activo
           and (p_id is null or id <> p_id);
    end if;

    if p_id is null then
        insert into public.testeos (negocio_id, pregunta, activo)
        values (p_negocio_id, v_pregunta, coalesce(p_activo, true))
        returning id into v_id;
    else
        update public.testeos
           set pregunta = v_pregunta,
               activo = coalesce(p_activo, true),
               actualizado_en = now()
         where id = p_id and negocio_id = p_negocio_id
        returning id into v_id;
        if v_id is null then
            raise exception 'No encontramos el testeo.' using errcode = 'P0002';
        end if;
        delete from public.testeo_items where testeo_id = v_id;
    end if;

    insert into public.testeo_items (testeo_id, negocio_id, producto_id, orden)
    select v_id, p_negocio_id, p, (ord - 1)::int
      from unnest(p_productos) with ordinality as t(p, ord);

    return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

revoke all on function public.guardar_testeo(uuid, uuid, text, uuid[], boolean) from public;
grant execute on function public.guardar_testeo(uuid, uuid, text, uuid[], boolean) to authenticated;

create or replace function public.cerrar_testeo(p_id uuid, p_negocio_id uuid)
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
    if not public.es_admin_negocio(p_negocio_id) then
        raise exception 'Sólo la dueña puede cerrar el testeo.' using errcode = '42501';
    end if;
    update public.testeos
       set activo = false, actualizado_en = now()
     where id = p_id and negocio_id = p_negocio_id;
    if not found then
        raise exception 'No encontramos el testeo.' using errcode = 'P0002';
    end if;
    return jsonb_build_object('ok', true);
end;
$fn$;

revoke all on function public.cerrar_testeo(uuid, uuid) from public;
grant execute on function public.cerrar_testeo(uuid, uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Público: leer, reaccionar, dejar mensaje
-- ----------------------------------------------------------------------------
create or replace function public.catalogo_testeo_activo(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_testeo record;
    v_items jsonb;
begin
    select n.id into v_negocio_id
      from public.negocios n
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_id is null then return null; end if;

    select id, pregunta
      into v_testeo
      from public.testeos
     where negocio_id = v_negocio_id and activo
     order by creado_en desc
     limit 1;

    if not found then return null; end if;

    select coalesce(jsonb_agg(item order by orden), '[]'::jsonb)
      into v_items
      from (
        select i.orden,
               jsonb_build_object(
                   'producto_id', i.producto_id,
                   'nombre', p.nombre,
                   'imagen_url', p.imagen_url,
                   'imagenes', to_jsonb(p.imagenes),
                   'etiquetas', to_jsonb(p.etiquetas),
                   'corazones', (select count(*) from public.testeo_reacciones r
                                  where r.testeo_id = v_testeo.id
                                    and r.producto_id = i.producto_id
                                    and r.tipo = 'corazon'),
                   'fuegos', (select count(*) from public.testeo_reacciones r
                               where r.testeo_id = v_testeo.id
                                 and r.producto_id = i.producto_id
                                 and r.tipo = 'fuego'),
                   'compartidos', (select count(*) from public.testeo_reacciones r
                                    where r.testeo_id = v_testeo.id
                                      and r.producto_id = i.producto_id
                                      and r.tipo = 'compartido'),
                   'mensajes', (select count(*) from public.testeo_mensajes m
                                 where m.testeo_id = v_testeo.id
                                   and m.producto_id = i.producto_id)
               ) as item
          from public.testeo_items i
          join public.productos p on p.id = i.producto_id
         where i.testeo_id = v_testeo.id
      ) filas;

    return jsonb_build_object(
        'id', v_testeo.id,
        'pregunta', v_testeo.pregunta,
        'items', v_items
    );
end;
$fn$;

revoke all on function public.catalogo_testeo_activo(text) from public;
grant execute on function public.catalogo_testeo_activo(text) to anon, authenticated;

create or replace function public.reaccionar_testeo(
    p_testeo_id  uuid,
    p_producto_id uuid,
    p_tipo       text,
    p_clave      text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_item uuid;
    v_clave text := nullif(btrim(coalesce(p_clave, '')), '');
    v_hash text;
begin
    if p_tipo not in ('corazon', 'fuego', 'compartido') then
        raise exception 'Reacción inválida.' using errcode = '22023';
    end if;
    if v_clave is null or char_length(v_clave) > 128 then
        raise exception 'Identificador de sesión inválido.' using errcode = '22023';
    end if;

    select i.producto_id into v_item
      from public.testeo_items i
      join public.testeos t on t.id = i.testeo_id
     where t.id = p_testeo_id and t.activo and i.producto_id = p_producto_id;

    if v_item is null then
        raise exception 'El testeo no está disponible.' using errcode = 'P0002';
    end if;

    v_hash := md5(v_clave);
    insert into public.testeo_reacciones
        (testeo_id, negocio_id, producto_id, tipo, clave_hash)
    select t.id, t.negocio_id, p_producto_id, p_tipo, v_hash
      from public.testeos t
     where t.id = p_testeo_id
    on conflict (testeo_id, producto_id, tipo, clave_hash) do nothing;

    return jsonb_build_object(
        'ok', true,
        'corazones', (select count(*) from public.testeo_reacciones
                       where testeo_id = p_testeo_id and producto_id = p_producto_id and tipo = 'corazon'),
        'fuegos', (select count(*) from public.testeo_reacciones
                    where testeo_id = p_testeo_id and producto_id = p_producto_id and tipo = 'fuego'),
        'compartidos', (select count(*) from public.testeo_reacciones
                         where testeo_id = p_testeo_id and producto_id = p_producto_id and tipo = 'compartido')
    );
end;
$fn$;

revoke all on function public.reaccionar_testeo(uuid, uuid, text, text) from public;
grant execute on function public.reaccionar_testeo(uuid, uuid, text, text) to anon, authenticated;

create or replace function public.enviar_mensaje_testeo(
    p_testeo_id  uuid,
    p_producto_id uuid,
    p_mensaje    text,
    p_clave      text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_texto text;
    v_clave text := nullif(btrim(coalesce(p_clave, '')), '');
    v_hash  text;
    v_count integer;
begin
    if v_clave is null or char_length(v_clave) > 128 then
        raise exception 'Identificador de sesión inválido.' using errcode = '22023';
    end if;

    v_texto := btrim(regexp_replace(coalesce(p_mensaje, ''), '<[^>]*>', '', 'g'));
    v_texto := btrim(regexp_replace(v_texto, '[[:cntrl:]]+', ' ', 'g'));
    v_texto := btrim(regexp_replace(v_texto, '\s+', ' ', 'g'));

    if v_texto = '' then
        raise exception 'Escribí un mensaje.' using errcode = '22023';
    end if;
    if char_length(v_texto) > 140 then
        raise exception 'El mensaje no puede superar 140 caracteres.' using errcode = '22023';
    end if;

    if not exists (
        select 1 from public.testeo_items i
          join public.testeos t on t.id = i.testeo_id
         where t.id = p_testeo_id and t.activo and i.producto_id = p_producto_id
    ) then
        raise exception 'El testeo no está disponible.' using errcode = 'P0002';
    end if;

    v_hash := md5(v_clave);
    select count(*) into v_count
      from public.testeo_mensajes
     where testeo_id = p_testeo_id
       and clave_hash = v_hash
       and creado_en > now() - interval '10 minutes';

    if v_count >= 3 then
        raise exception 'Ya dejaste varios mensajes. Probá más tarde.' using errcode = 'P0001';
    end if;

    insert into public.testeo_mensajes
        (testeo_id, negocio_id, producto_id, mensaje, clave_hash)
    select t.id, t.negocio_id, p_producto_id, v_texto, v_hash
      from public.testeos t
     where t.id = p_testeo_id;

    return jsonb_build_object('ok', true);
end;
$fn$;

revoke all on function public.enviar_mensaje_testeo(uuid, uuid, text, text) from public;
grant execute on function public.enviar_mensaje_testeo(uuid, uuid, text, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- Dueña: métricas + mensajes privados
-- ----------------------------------------------------------------------------
create or replace function public.testeo_metricas_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_json jsonb;
begin
    if v_self is null then return '[]'::jsonb; end if;

    select coalesce(jsonb_agg(t order by creado_en desc), '[]'::jsonb)
      into v_json
      from (
        select te.id,
               te.negocio_id,
               te.pregunta,
               te.activo,
               te.creado_en,
               coalesce((
                   select jsonb_agg(jsonb_build_object(
                       'producto_id', i.producto_id,
                       'nombre', p.nombre,
                       'imagen_url', p.imagen_url,
                       'corazones', (select count(*) from public.testeo_reacciones r
                                      where r.testeo_id = te.id and r.producto_id = i.producto_id and r.tipo = 'corazon'),
                       'fuegos', (select count(*) from public.testeo_reacciones r
                                   where r.testeo_id = te.id and r.producto_id = i.producto_id and r.tipo = 'fuego'),
                       'compartidos', (select count(*) from public.testeo_reacciones r
                                        where r.testeo_id = te.id and r.producto_id = i.producto_id and r.tipo = 'compartido'),
                       'mensajes', (select count(*) from public.testeo_mensajes m
                                     where m.testeo_id = te.id and m.producto_id = i.producto_id)
                   ) order by i.orden)
                     from public.testeo_items i
                     join public.productos p on p.id = i.producto_id
                    where i.testeo_id = te.id
               ), '[]'::jsonb) as items,
               coalesce((
                   select jsonb_agg(jsonb_build_object(
                       'producto_id', m.producto_id,
                       'mensaje', m.mensaje,
                       'creado_en', m.creado_en
                   ) order by m.creado_en desc)
                     from (
                       select * from public.testeo_mensajes
                        where testeo_id = te.id
                        order by creado_en desc
                        limit 50
                     ) m
               ), '[]'::jsonb) as mensajes
          from public.testeos te
         where public.es_admin_negocio(te.negocio_id) or public.es_superadmin()
      ) t;

    return v_json;
end;
$fn$;

revoke all on function public.testeo_metricas_admin() from public;
grant execute on function public.testeo_metricas_admin() to authenticated;

notify pgrst, 'reload schema';

commit;
