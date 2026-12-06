-- ============================================================================
-- Tanda 2 · C1 — Aislamiento de devoluciones, venta_items y tenencia
--
-- Refuerza las funciones existentes de Fase 90 y Fase 92:
--   - valida negocio de cada venta_item contra su venta;
--   - bloquea los ítems durante la devolución;
--   - revalida el producto antes de reponer stock;
--   - impide que la tenencia mezcle producto/venta/ítem de otro negocio.
--
-- Las definiciones de Fase 90 y Fase 92 se mantienen también en sus archivos
-- SQL y migraciones espejo.
-- ============================================================================

begin;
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

    -- Idempotencia: si ya se procesÃ³ esta clave, devolvemos el estado actual.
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

        -- Coherencia de tenant del Ã­tem: no confiar solo en el trigger histÃ³rico.
        if v_venta_item.negocio_id is distinct from v_venta.negocio_id then
            return jsonb_build_object('ok', false, 'motivo', 'item_ajeno');
        end if;

        -- Aislamiento multitenant: el producto del item tiene que ser del
        -- mismo negocio que la venta. Sin esto, una venta propia podÃ­a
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

    -- Segunda pasada: reciÃ©n cuando TODO estÃ¡ validado se toca el stock.
    -- AsÃ­ un error a mitad de camino no deja unidades devueltas sin registrar.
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

    -- Â¿Ya se devolviÃ³ el total de todos los items?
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

    -- La venta y el Ã­tem deben pertenecer al mismo negocio.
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
    -- se rechaza para no crear Ã­tems sin aislamiento.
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
create or replace function public.fn_tenencia_venta_item()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio  uuid;
    v_creado   uuid;
    v_origen   uuid;
    v_rev      uuid;
begin
    if new.producto_id is null or coalesce(new.cantidad, 0) <= 0 then
        return new;
    end if;

    select v.negocio_id, v.creado_por, v.origen_ref
      into v_negocio, v_creado, v_origen
      from public.ventas v
     where v.id = new.venta_id;

    if not found or v_negocio is null then
        return new;
    end if;

    -- El Ã­tem debe pertenecer al mismo negocio que la venta.
    if new.negocio_id is distinct from v_negocio then
        raise exception 'item_ajeno' using errcode = '23514';
    end if;

    -- Misma atribuciÃ³n que comisiones: primero quien cargÃ³ la venta, luego
    -- el link (`origen_ref`). SÃ³lo si es revendedora activa del negocio.
    if v_creado is not null and exists (
        select 1 from public.miembros_negocio m
         where m.negocio_id = v_negocio
           and m.usuario_id = v_creado
           and m.activo
           and m.rol = 'revendedor'
    ) then
        v_rev := v_creado;
    elsif v_origen is not null and exists (
        select 1 from public.miembros_negocio m
         where m.negocio_id = v_negocio
           and m.usuario_id = v_origen
           and m.activo
           and m.rol = 'revendedor'
    ) then
        v_rev := v_origen;
    end if;

    if v_rev is null then
        return new;
    end if;

    -- Defensa extra: un item mal formado no debe crear tenencia apuntando a
    -- un producto de otro negocio (el trigger de venta_items lo bloquea antes).
    if not exists (
        select 1
          from public.productos p
         where p.id = new.producto_id
           and p.negocio_id = v_negocio
    ) then
        raise exception 'producto_ajeno' using errcode = '23514';
    end if;

    insert into public.tenencia_movimientos (
        negocio_id, producto_id, revendedor_id, tipo, cantidad,
        venta_id, venta_item_id, creado_por, nota
    ) values (
        v_negocio, new.producto_id, v_rev, 'venta', new.cantidad,
        new.venta_id, new.id, coalesce(auth.uid(), v_creado),
        'Venta registrada'
    )
    on conflict (venta_id, venta_item_id, tipo) do nothing;

    -- `FOUND` queda en false si el ON CONFLICT no insertÃ³ (reintento de sync).
    if found then
        insert into public.tenencia_saldos (
            negocio_id, producto_id, revendedor_id, cantidad, actualizado_en
        ) values (
            v_negocio, new.producto_id, v_rev, -new.cantidad, timezone('utc'::text, now())
        )
        on conflict (negocio_id, producto_id, revendedor_id) do update
            set cantidad = public.tenencia_saldos.cantidad + excluded.cantidad,
                actualizado_en = timezone('utc'::text, now());
    end if;

    return new;
end;
$fn$;

drop trigger if exists trg_tenencia_venta_item on public.venta_items;
create trigger trg_tenencia_venta_item
    after insert on public.venta_items
    for each row execute function public.fn_tenencia_venta_item();

-- Defensa transversal: ningÃºn movimiento de tenencia puede mezclar negocio,
-- producto, venta o Ã­tem de otro tenant, incluso si se inserta por una vÃ­a
-- que no sea los triggers normales.
create or replace function public.fn_tenencia_movimiento_coherente()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_producto_negocio uuid;
    v_venta_negocio    uuid;
    v_item_venta       uuid;
    v_item_negocio     uuid;
    v_item_producto    uuid;
begin
    select p.negocio_id into v_producto_negocio
      from public.productos p
     where p.id = new.producto_id;

    if not found or v_producto_negocio is distinct from new.negocio_id then
        raise exception 'producto_ajeno' using errcode = '23514';
    end if;

    if new.venta_id is not null then
        select v.negocio_id into v_venta_negocio
          from public.ventas v
         where v.id = new.venta_id;

        if not found or v_venta_negocio is distinct from new.negocio_id then
            raise exception 'venta_ajena' using errcode = '23514';
        end if;
    end if;

    if new.venta_item_id is not null then
        select vi.venta_id, vi.negocio_id, vi.producto_id
          into v_item_venta, v_item_negocio, v_item_producto
          from public.venta_items vi
         where vi.id = new.venta_item_id;

        if not found
           or v_item_venta is distinct from new.venta_id
           or v_item_negocio is distinct from new.negocio_id
           or v_item_producto is distinct from new.producto_id then
            raise exception 'item_ajeno' using errcode = '23514';
        end if;
    end if;

    return new;
end;
$fn$;

drop trigger if exists trg_tenencia_movimiento_coherente on public.tenencia_movimientos;
create trigger trg_tenencia_movimiento_coherente
    before insert on public.tenencia_movimientos
    for each row execute function public.fn_tenencia_movimiento_coherente();

-- ----------------------------------------------------------------------------
revoke all on function public.registrar_devolucion(uuid, jsonb, text, text) from public;
grant execute on function public.registrar_devolucion(uuid, jsonb, text, text) to authenticated;

commit;

notify pgrst, 'reload schema';
