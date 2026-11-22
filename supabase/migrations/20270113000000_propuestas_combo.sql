-- ============================================================================
-- FASE 72 — PROPUESTAS DE COMBO DESDE LA CONSULTA
-- ============================================================================
-- El visitante puede enviar una selección de 2..8 productos como BORRADOR de
-- combo. El combo nace inactivo: nunca se publica solo. La dueña lo revisa,
-- ajusta descuento/imagen y lo publica.
--
-- * combos.origen: 'panel' | 'consulta'.
-- * combos.propuesta_clave_hash: dedupe por dispositivo/negocio.
-- * RPC pública `proponer_combo` (SECURITY DEFINER, anon).
-- * RPC `publicar_combo` sólo dueña; valida al menos 2 productos disponibles.
-- * Trigger: una propuesta de consulta no puede publicarse desde una sesión
--   de empleada, aunque llame a la tabla o a guardar_combo.
--
-- No toca gastos, caja, balance ni sync.
-- ============================================================================

begin;

alter table public.combos
    add column if not exists origen text not null default 'panel';
alter table public.combos
    add column if not exists propuesta_clave_hash text;

do $f72$
begin
    if not exists (
        select 1 from pg_constraint
         where conrelid = 'public.combos'::regclass
           and conname = 'combos_origen_valido'
    ) then
        alter table public.combos
            add constraint combos_origen_valido
            check (origen in ('panel', 'consulta'))
            not valid;
    end if;

    if not exists (
        select 1 from pg_constraint
         where conrelid = 'public.combos'::regclass
           and conname = 'combos_propuesta_clave_largo'
    ) then
        alter table public.combos
            add constraint combos_propuesta_clave_largo
            check (
                propuesta_clave_hash is null
                or char_length(propuesta_clave_hash) = 32
            )
            not valid;
    end if;
end;
$f72$;

create unique index if not exists idx_combos_propuesta_unica
    on public.combos (negocio_id, propuesta_clave_hash)
    where origen = 'consulta' and propuesta_clave_hash is not null;

comment on column public.combos.origen is
    'Origen del combo: panel (creado por el equipo) o consulta (propuesta pública).';
comment on column public.combos.propuesta_clave_hash is
    'Hash de la clave del dispositivo que propuso el combo; sólo para dedupe.';

create or replace function public.proponer_combo(
    p_slug text,
    p_nombre text,
    p_items jsonb,
    p_clave text,
    p_descuento_pct numeric default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_combo_id uuid;
    v_nombre text;
    v_hash text;
    v_total integer;
    v_item jsonb;
    v_producto_id uuid;
    v_cantidad integer;
    v_descuento numeric;
    v_orden integer := 0;
begin
    select n.id into v_negocio_id
      from public.negocios n
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_id is null then
        raise exception 'El catálogo no está disponible.' using errcode = 'P0002';
    end if;

    v_total := coalesce(jsonb_array_length(p_items), 0);
    if v_total < 2 or v_total > 8 then
        raise exception 'Elegí entre 2 y 8 productos para el combo.' using errcode = '22023';
    end if;
    if char_length(btrim(coalesce(p_clave, ''))) < 8
       or char_length(btrim(coalesce(p_clave, ''))) > 128 then
        raise exception 'Identificador de sesión inválido.' using errcode = '22023';
    end if;

    v_hash := md5(btrim(p_clave));
    select id into v_combo_id
      from public.combos
     where negocio_id = v_negocio_id
       and origen = 'consulta'
       and propuesta_clave_hash = v_hash
     limit 1;
    if v_combo_id is not null then
        return jsonb_build_object('ok', true, 'id', v_combo_id, 'repetida', true);
    end if;

    v_nombre := left(
        btrim(regexp_replace(coalesce(p_nombre, ''), '<[^>]*>', '', 'g')),
        120
    );
    if char_length(v_nombre) < 3 then
        v_nombre := 'Combo propuesto';
    end if;
    v_descuento := least(50, greatest(0, coalesce(p_descuento_pct, 10)));

    insert into public.combos
        (negocio_id, nombre, descripcion, descuento_pct, activo, origen,
         propuesta_clave_hash, etiqueta)
    values
        (v_negocio_id, v_nombre, 'Propuesta enviada desde la consulta del catálogo.',
         v_descuento, false, 'consulta', v_hash, 'Propuesta')
    returning id into v_combo_id;

    for v_item in select value from jsonb_array_elements(p_items)
    loop
        v_producto_id := null;
        begin
            v_producto_id := (v_item->>'producto_id')::uuid;
        exception when others then
            raise exception 'Producto inválido en la propuesta.' using errcode = '22023';
        end;

        v_cantidad := greatest(
            1,
            least(99, coalesce((v_item->>'cantidad')::int, 1))
        );

        if not exists (
            select 1 from public.productos p
             where p.id = v_producto_id
               and p.negocio_id = v_negocio_id
               and p.activo = true
               and p.stock_actual > 0
        ) then
            raise exception 'Uno de los productos ya no está disponible.' using errcode = '22023';
        end if;

        if exists (
            select 1 from public.combo_items ci
             where ci.combo_id = v_combo_id and ci.producto_id = v_producto_id
        ) then
            raise exception 'No repitas productos en el combo.' using errcode = '22023';
        end if;

        insert into public.combo_items
            (combo_id, negocio_id, producto_id, cantidad, orden)
        values
            (v_combo_id, v_negocio_id, v_producto_id, v_cantidad, v_orden);
        v_orden := v_orden + 1;
    end loop;

    return jsonb_build_object('ok', true, 'id', v_combo_id, 'repetida', false);
end;
$fn$;

revoke all on function public.proponer_combo(text, text, jsonb, text, numeric) from public;
grant execute on function public.proponer_combo(text, text, jsonb, text, numeric) to anon, authenticated;

create or replace function public.publicar_combo(
    p_id uuid,
    p_negocio_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_disponibles integer;
begin
    if auth.uid() is null or not public.es_admin_negocio(p_negocio_id) then
        raise exception 'Sólo la dueña puede aprobar y publicar el combo.' using errcode = '42501';
    end if;

    select count(*) into v_disponibles
      from public.combo_items ci
      join public.productos p on p.id = ci.producto_id
     where ci.combo_id = p_id
       and ci.negocio_id = p_negocio_id
       and p.activo = true
       and p.stock_actual > 0
       and coalesce(p.oculto, false) = false
       and (p.oculto_hasta is null or p.oculto_hasta <= current_date);

    if v_disponibles < 2 then
        raise exception 'El combo necesita al menos 2 productos disponibles para publicarse.' using errcode = '22023';
    end if;

    update public.combos
       set activo = true, actualizado_en = now()
     where id = p_id and negocio_id = p_negocio_id;

    if not found then
        raise exception 'No encontramos el combo.' using errcode = 'P0002';
    end if;

    return jsonb_build_object('ok', true);
end;
$fn$;

revoke all on function public.publicar_combo(uuid, uuid) from public;
grant execute on function public.publicar_combo(uuid, uuid) to authenticated;

create or replace function public.f72_propuesta_solo_admin()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $fn$
begin
    if new.activo
       and coalesce(old.origen, 'panel') = 'consulta'
       and not public.es_admin_negocio(new.negocio_id) then
        raise exception 'Sólo la dueña puede publicar una propuesta de consulta.'
            using errcode = '42501';
    end if;
    return new;
end;
$fn$;

drop trigger if exists trg_f72_propuesta_solo_admin on public.combos;
create trigger trg_f72_propuesta_solo_admin
    before update of activo on public.combos
    for each row execute function public.f72_propuesta_solo_admin();

notify pgrst, 'reload schema';

commit;
