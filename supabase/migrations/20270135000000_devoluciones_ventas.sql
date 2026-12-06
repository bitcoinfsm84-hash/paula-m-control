-- ============================================================================
-- Fase 90 · Devoluciones trazables de ventas
--
-- - La venta NO se borra: se marcan columnas de devolución y se conserva el
--   historial de items/pagos/cuotas.
-- - Devolución parcial por item; `estado = 'devuelta'` sólo cuando se devuelve
--   el total de la venta.
-- - El stock vuelve a `productos.stock_actual` sin tocar `oculto` ni `activo`.
-- - RPC online (`security definer`) para que también funcione con revendedoras
--   (que por RLS no pueden actualizar productos).
-- - Todo queda en `audit_log` (Fase 88).
--
-- NO toca gastos, caja, balance, cuotas, pagos ni el motor de sync.
-- ============================================================================

alter table public.ventas
  add column if not exists devuelta_en timestamptz,
  add column if not exists devuelta_por uuid references auth.users(id) on delete set null,
  add column if not exists devolucion_total boolean not null default false,
  add column if not exists devuelto_total numeric(12, 2) not null default 0,
  add column if not exists devolucion_items jsonb not null default '[]'::jsonb;

comment on column public.ventas.devolucion_items is
  'Fase 90: historial de devoluciones (array de entradas por item con fecha, autor, motivo y cantidad).';
comment on column public.ventas.devuelto_total is
  'Fase 90: monto acumulado devuelto de la venta.';

create index if not exists idx_ventas_devuelta
    on public.ventas (negocio_id, devuelta_en)
    where devuelta_en is not null;

create or replace function public.registrar_devolucion(
    p_venta_id uuid,
    p_items jsonb,
    p_motivo text,
    p_clave text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid            uuid := auth.uid();
    v_venta          public.ventas%rowtype;
    v_venta_item     public.venta_items%rowtype;
    v_motivo         text := btrim(coalesce(p_motivo, ''));
    v_clave          text := nullif(btrim(coalesce(p_clave, '')), '');
    v_item           jsonb;
    v_cantidad       integer;
    v_ya_devuelta    integer;
    v_entradas       jsonb;
    v_producto       uuid;
    v_stock_actual   integer;
    v_stock          jsonb := '[]'::jsonb;
    v_monto          numeric := 0;
    v_total          boolean := false;
    v_estado         text;
    v_devuelto_total numeric;
    v_devuelta_en    timestamptz;
    v_devuelta_por   uuid;
    v_entidad_email  text;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select * into v_venta
      from public.ventas
     where id = p_venta_id
     for update;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'venta_no_existe');
    end if;

    if not (
        public.es_admin_negocio(v_venta.negocio_id)
        or public.rol_en_negocio(v_venta.negocio_id) = 'empleado'
        or (
            public.rol_en_negocio(v_venta.negocio_id) = 'revendedor'
            and public.cliente_propio_en_negocio(v_venta.cliente_id, v_venta.negocio_id)
        )
    ) then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    -- Idempotencia: si ya se procesó esta clave, devolvemos el estado actual.
    if v_clave is not null and exists (
        select 1
          from jsonb_array_elements(coalesce(v_venta.devolucion_items, '[]'::jsonb)) e
         where e ->> 'clave' = v_clave
    ) then
        return jsonb_build_object(
            'ok', true,
            'idempotente', true,
            'estado', v_venta.estado,
            'devuelto_total', v_venta.devuelto_total,
            'devolucion_total', v_venta.devolucion_total,
            'devuelta_en', v_venta.devuelta_en,
            'devuelta_por', v_venta.devuelta_por,
            'items', coalesce(v_venta.devolucion_items, '[]'::jsonb),
            'productos', '[]'::jsonb
        );
    end if;

    if v_venta.estado in ('cancelada', 'devuelta') then
        return jsonb_build_object('ok', false, 'motivo', 'estado');
    end if;

    if char_length(v_motivo) < 3 or char_length(v_motivo) > 200 then
        return jsonb_build_object('ok', false, 'motivo', 'motivo');
    end if;

    if p_items is null
       or jsonb_typeof(p_items) <> 'array'
       or jsonb_array_length(p_items) = 0
    then
        return jsonb_build_object('ok', false, 'motivo', 'items');
    end if;

    if exists (
        select 1
          from jsonb_array_elements(p_items) e
         group by e ->> 'venta_item_id'
        having count(*) > 1
    ) then
        return jsonb_build_object('ok', false, 'motivo', 'item_duplicado');
    end if;

    v_entradas := coalesce(v_venta.devolucion_items, '[]'::jsonb);

    for v_item in select value from jsonb_array_elements(p_items)
    loop
        v_cantidad := coalesce((v_item ->> 'cantidad')::integer, 0);
        if v_cantidad <= 0 then
            return jsonb_build_object('ok', false, 'motivo', 'cantidad');
        end if;

        select * into v_venta_item
          from public.venta_items
         where id = nullif(v_item ->> 'venta_item_id', '')::uuid
           and venta_id = p_venta_id
           for share;

        if not found then
            return jsonb_build_object('ok', false, 'motivo', 'item_no_existe');
        end if;

        -- Coherencia de tenant del ítem: no confiar solo en el trigger histórico.
        if v_venta_item.negocio_id is distinct from v_venta.negocio_id then
            return jsonb_build_object('ok', false, 'motivo', 'item_ajeno');
        end if;

        -- Aislamiento multitenant: el producto del item tiene que ser del
        -- mismo negocio que la venta. Sin esto, una venta propia podía
        -- apuntar a un producto de otro negocio y esta RPC le tocaba stock.
        if v_venta_item.producto_id is not null and not exists (
            select 1
              from public.productos p
             where p.id = v_venta_item.producto_id
               and p.negocio_id = v_venta.negocio_id
        ) then
            return jsonb_build_object('ok', false, 'motivo', 'producto_ajeno');
        end if;

        select coalesce(sum((e ->> 'cantidad')::integer), 0)
          into v_ya_devuelta
          from jsonb_array_elements(v_entradas) e
         where e ->> 'venta_item_id' = v_venta_item.id::text;

        if v_cantidad > (v_venta_item.cantidad - v_ya_devuelta) then
            return jsonb_build_object('ok', false, 'motivo', 'cantidad_excedida');
        end if;

        v_monto := v_monto + (v_cantidad * v_venta_item.precio_unitario);

        v_entradas := v_entradas || jsonb_build_array(
            jsonb_build_object(
                'clave', v_clave,
                'fecha', timezone('utc'::text, now()),
                'autor', v_uid,
                'motivo', v_motivo,
                'venta_item_id', v_venta_item.id,
                'producto_id', v_venta_item.producto_id,
                'cantidad', v_cantidad,
                'subtotal', v_cantidad * v_venta_item.precio_unitario
            )
        );
    end loop;

    -- Segunda pasada: recién cuando TODO está validado se toca el stock.
    -- Así un error a mitad de camino no deja unidades devueltas sin registrar.
    for v_item in select value from jsonb_array_elements(p_items)
    loop
        v_cantidad := coalesce((v_item ->> 'cantidad')::integer, 0);

        select * into v_venta_item
          from public.venta_items
         where id = nullif(v_item ->> 'venta_item_id', '')::uuid
           and venta_id = p_venta_id
           for share;

        if not found then
            return jsonb_build_object('ok', false, 'motivo', 'item_no_existe');
        end if;

        v_producto := v_venta_item.producto_id;
        if v_producto is not null then
            update public.productos p
               set stock_actual = p.stock_actual + v_cantidad,
                   updated_at = timezone('utc'::text, now())
             where p.id = v_producto
               and p.negocio_id = v_venta.negocio_id
             returning p.stock_actual into v_stock_actual;

            if not found then
                return jsonb_build_object('ok', false, 'motivo', 'producto_ajeno');
            end if;

            v_stock := v_stock || jsonb_build_array(
                jsonb_build_object('id', v_producto, 'stock_actual', v_stock_actual)
            );
        end if;
    end loop;

    -- ¿Ya se devolvió el total de todos los items?
    select coalesce(
               bool_and(
                   coalesce((
                       select sum((e ->> 'cantidad')::integer)
                         from jsonb_array_elements(v_entradas) e
                        where e ->> 'venta_item_id' = vi.id::text
                   ), 0) >= vi.cantidad
               ),
               false
           )
      into v_total
      from public.venta_items vi
     where vi.venta_id = p_venta_id;

    v_estado := case when v_total then 'devuelta' else v_venta.estado end;

    update public.ventas
       set devolucion_items = v_entradas,
           devuelto_total = coalesce(devuelto_total, 0) + v_monto,
           devolucion_total = v_total,
           devuelta_en = case when v_total then timezone('utc'::text, now()) else devuelta_en end,
           devuelta_por = case when v_total then v_uid else devuelta_por end,
           estado = v_estado,
           updated_at = timezone('utc'::text, now())
     where id = p_venta_id
     returning devuelto_total, devuelta_en, devuelta_por
          into v_devuelto_total, v_devuelta_en, v_devuelta_por;

    select email into v_entidad_email from auth.users where id = v_uid;

    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, detalle
    ) values (
        v_uid,
        v_entidad_email,
        case when v_total then 'venta_devuelta' else 'venta_devuelta_parcial' end,
        'ventas',
        p_venta_id::text,
        jsonb_build_object(
            'motivo', v_motivo,
            'items', p_items,
            'monto', v_monto,
            'total', v_total
        )
    );

    return jsonb_build_object(
        'ok', true,
        'idempotente', false,
        'estado', v_estado,
        'devuelto_total', v_devuelto_total,
        'devolucion_total', v_total,
        'devuelta_en', v_devuelta_en,
        'devuelta_por', v_devuelta_por,
        'items', v_entradas,
        'productos', v_stock
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Guard de aislamiento: un venta_item no puede apuntar a un producto de otro
-- negocio. Cubre inserts de la app, sync y llamadas REST directas.
-- ----------------------------------------------------------------------------
create or replace function public.fn_venta_item_producto_negocio()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_producto_negocio uuid;
    v_venta_negocio    uuid;
begin
    if new.producto_id is null or new.negocio_id is null then
        return new;
    end if;

    -- La venta y el ítem deben pertenecer al mismo negocio.
    select v.negocio_id into v_venta_negocio
      from public.ventas v
     where v.id = new.venta_id;

    if found and v_venta_negocio is distinct from new.negocio_id then
        raise exception 'item_ajeno' using errcode = '23514';
    end if;

    select p.negocio_id into v_producto_negocio
      from public.productos p
     where p.id = new.producto_id;

    -- Producto inexistente: lo rechaza la FK. Producto legacy sin tenant:
    -- se rechaza para no crear ítems sin aislamiento.
    if found and v_producto_negocio is distinct from new.negocio_id then
        raise exception 'producto_ajeno' using errcode = '23514';
    end if;

    return new;
end;
$fn$;

drop trigger if exists trg_venta_item_producto_negocio on public.venta_items;
create trigger trg_venta_item_producto_negocio
    before insert or update of producto_id, negocio_id on public.venta_items
    for each row execute function public.fn_venta_item_producto_negocio();

revoke all on function public.registrar_devolucion(uuid, jsonb, text, text) from public;
grant execute on function public.registrar_devolucion(uuid, jsonb, text, text) to authenticated;

notify pgrst, 'reload schema';
