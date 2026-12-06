-- ============================================================================
-- Fase 92 · Tenencia / consignación de stock por revendedora
--
-- - `tenencia_movimientos`: historial (entrega, venta, devolución, ajuste).
-- - `tenencia_saldos`: saldo actual por negocio + producto + revendedora.
-- - Trigger en `venta_items`: al vender, descuenta la tenencia de la
--   revendedora atribuida. NO toca `productos.stock_actual` (la venta ya lo
--   descuenta en la app).
-- - RPCs `security definer`: asignar, devolver y leer el informe agregado.
-- - Tablas cerradas a anon/authenticated; todo pasa por RPC.
--
-- NO toca gastos, caja, balance, cuotas ni el motor de sync.
-- ============================================================================

create table if not exists public.tenencia_movimientos (
    id            uuid primary key default gen_random_uuid(),
    negocio_id    uuid not null references public.negocios(id) on delete cascade,
    producto_id   uuid not null references public.productos(id) on delete cascade,
    revendedor_id uuid not null references auth.users(id) on delete cascade,
    tipo          text not null
                  check (tipo in ('entrega', 'venta', 'devolucion', 'ajuste')),
    cantidad      integer not null check (cantidad > 0),
    venta_id      uuid references public.ventas(id) on delete set null,
    venta_item_id uuid references public.venta_items(id) on delete set null,
    creado_por    uuid default auth.uid(),
    creado_en     timestamptz not null default timezone('utc'::text, now()),
    nota          text,
    constraint tenencia_mov_venta_unica unique (venta_id, venta_item_id, tipo)
);

create index if not exists idx_tenencia_mov_negocio_producto
    on public.tenencia_movimientos (negocio_id, producto_id);
create index if not exists idx_tenencia_mov_negocio_revendedor
    on public.tenencia_movimientos (negocio_id, revendedor_id);
create index if not exists idx_tenencia_mov_venta
    on public.tenencia_movimientos (venta_id);

create table if not exists public.tenencia_saldos (
    negocio_id     uuid not null references public.negocios(id) on delete cascade,
    producto_id    uuid not null references public.productos(id) on delete cascade,
    revendedor_id  uuid not null references auth.users(id) on delete cascade,
    cantidad       integer not null default 0,
    actualizado_en timestamptz not null default timezone('utc'::text, now()),
    primary key (negocio_id, producto_id, revendedor_id)
);

create index if not exists idx_tenencia_saldos_negocio_producto
    on public.tenencia_saldos (negocio_id, producto_id);
create index if not exists idx_tenencia_saldos_negocio_revendedor
    on public.tenencia_saldos (negocio_id, revendedor_id);

comment on table public.tenencia_movimientos is
    'Fase 92: historial de entregas, ventas y devoluciones de stock en mano por revendedora.';
comment on table public.tenencia_saldos is
    'Fase 92: saldo actual de unidades en mano por producto y revendedora. Puede quedar negativo si se vende sin asignación previa (se marca en el informe).';

alter table public.tenencia_movimientos enable row level security;
alter table public.tenencia_saldos enable row level security;

revoke all on table public.tenencia_movimientos from anon, authenticated;
revoke all on table public.tenencia_saldos from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. Venta: descuenta la tenencia de la revendedora atribuida.
--    No toca stock total (la app ya lo descontó al crear la venta).
-- ----------------------------------------------------------------------------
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

    -- El ítem debe pertenecer al mismo negocio que la venta.
    if new.negocio_id is distinct from v_negocio then
        raise exception 'item_ajeno' using errcode = '23514';
    end if;

    -- Misma atribución que comisiones: primero quien cargó la venta, luego
    -- el link (`origen_ref`). Sólo si es revendedora activa del negocio.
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

    -- `FOUND` queda en false si el ON CONFLICT no insertó (reintento de sync).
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

-- Defensa transversal: ningún movimiento de tenencia puede mezclar negocio,
-- producto, venta o ítem de otro tenant, incluso si se inserta por una vía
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
-- 2. Entrega de mercadería a una revendedora (no cambia el stock total).
-- ----------------------------------------------------------------------------
create or replace function public.asignar_tenencia(
    p_revendedor_id uuid,
    p_producto_id uuid,
    p_cantidad integer,
    p_nota text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid         uuid := auth.uid();
    v_negocio     uuid;
    v_stock       integer;
    v_en_mano     integer;
    v_disponible  integer;
    v_saldo       integer;
    v_email       text;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select p.negocio_id, p.stock_actual
      into v_negocio, v_stock
      from public.productos p
     where p.id = p_producto_id;

    if not found or v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'producto_no_existe');
    end if;

    if not public.es_admin_negocio(v_negocio) then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    if p_cantidad is null or p_cantidad <= 0 then
        return jsonb_build_object('ok', false, 'motivo', 'cantidad');
    end if;

    if not exists (
        select 1 from public.miembros_negocio m
         where m.negocio_id = v_negocio
           and m.usuario_id = p_revendedor_id
           and m.activo
           and m.rol = 'revendedor'
    ) then
        return jsonb_build_object('ok', false, 'motivo', 'no_es_revendedora');
    end if;

    select coalesce(sum(s.cantidad), 0)
      into v_en_mano
      from public.tenencia_saldos s
     where s.negocio_id = v_negocio
       and s.producto_id = p_producto_id;

    v_disponible := coalesce(v_stock, 0) - v_en_mano;
    if p_cantidad > v_disponible then
        return jsonb_build_object(
            'ok', false, 'motivo', 'sin_disponible',
            'disponible', v_disponible
        );
    end if;

    insert into public.tenencia_movimientos (
        negocio_id, producto_id, revendedor_id, tipo, cantidad, creado_por, nota
    ) values (
        v_negocio, p_producto_id, p_revendedor_id, 'entrega', p_cantidad,
        v_uid, nullif(btrim(coalesce(p_nota, '')), '')
    );

    insert into public.tenencia_saldos (
        negocio_id, producto_id, revendedor_id, cantidad, actualizado_en
    ) values (
        v_negocio, p_producto_id, p_revendedor_id, p_cantidad, timezone('utc'::text, now())
    )
    on conflict (negocio_id, producto_id, revendedor_id) do update
        set cantidad = public.tenencia_saldos.cantidad + excluded.cantidad,
            actualizado_en = timezone('utc'::text, now())
    returning cantidad into v_saldo;

    select email into v_email from auth.users where id = v_uid;
    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, detalle
    ) values (
        v_uid, v_email, 'tenencia_entrega', 'tenencia', p_producto_id::text,
        jsonb_build_object(
            'revendedor_id', p_revendedor_id,
            'cantidad', p_cantidad,
            'saldo', v_saldo
        )
    );

    return jsonb_build_object('ok', true, 'saldo', v_saldo);
end;
$fn$;

revoke all on function public.asignar_tenencia(uuid, uuid, integer, text) from public;
grant execute on function public.asignar_tenencia(uuid, uuid, integer, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Devolución de mercadería sin vender (no cambia el stock total).
-- ----------------------------------------------------------------------------
create or replace function public.devolver_tenencia(
    p_revendedor_id uuid,
    p_producto_id uuid,
    p_cantidad integer,
    p_nota text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid      uuid := auth.uid();
    v_negocio  uuid;
    v_saldo    integer;
    v_nuevo    integer;
    v_email    text;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select p.negocio_id into v_negocio
      from public.productos p
     where p.id = p_producto_id;

    if not found or v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'producto_no_existe');
    end if;

    if not (public.es_admin_negocio(v_negocio) or v_uid = p_revendedor_id) then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    if p_cantidad is null or p_cantidad <= 0 then
        return jsonb_build_object('ok', false, 'motivo', 'cantidad');
    end if;

    if not exists (
        select 1 from public.miembros_negocio m
         where m.negocio_id = v_negocio
           and m.usuario_id = p_revendedor_id
           and m.activo
           and m.rol = 'revendedor'
    ) then
        return jsonb_build_object('ok', false, 'motivo', 'no_es_revendedora');
    end if;

    select s.cantidad into v_saldo
      from public.tenencia_saldos s
     where s.negocio_id = v_negocio
       and s.producto_id = p_producto_id
       and s.revendedor_id = p_revendedor_id;

    if coalesce(v_saldo, 0) < p_cantidad then
        return jsonb_build_object(
            'ok', false, 'motivo', 'sin_tenencia',
            'en_mano', coalesce(v_saldo, 0)
        );
    end if;

    insert into public.tenencia_movimientos (
        negocio_id, producto_id, revendedor_id, tipo, cantidad, creado_por, nota
    ) values (
        v_negocio, p_producto_id, p_revendedor_id, 'devolucion', p_cantidad,
        v_uid, nullif(btrim(coalesce(p_nota, '')), '')
    );

    update public.tenencia_saldos s
       set cantidad = s.cantidad - p_cantidad,
           actualizado_en = timezone('utc'::text, now())
     where s.negocio_id = v_negocio
       and s.producto_id = p_producto_id
       and s.revendedor_id = p_revendedor_id
     returning s.cantidad into v_nuevo;

    select email into v_email from auth.users where id = v_uid;
    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, detalle
    ) values (
        v_uid, v_email, 'tenencia_devolucion', 'tenencia', p_producto_id::text,
        jsonb_build_object(
            'revendedor_id', p_revendedor_id,
            'cantidad', p_cantidad,
            'saldo', v_nuevo
        )
    );

    return jsonb_build_object('ok', true, 'saldo', v_nuevo);
end;
$fn$;

revoke all on function public.devolver_tenencia(uuid, uuid, integer, text) from public;
grant execute on function public.devolver_tenencia(uuid, uuid, integer, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Informe agregado para la dueña (una sola consulta, sin N+1).
-- ----------------------------------------------------------------------------
create or replace function public.admin_tenencias(p_negocio_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio uuid := coalesce(p_negocio_id, public.negocio_actual());
begin
    if v_negocio is null or not public.es_admin_negocio(v_negocio) then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_negocio,
        'productos', coalesce((
            select jsonb_agg(
                       jsonb_build_object(
                           'id', t.id,
                           'nombre', t.nombre,
                           'stock_total', t.stock_total,
                           'en_mano', t.en_mano,
                           'disponible', t.disponible,
                           'revendedoras', t.revendedoras
                       )
                       order by t.nombre
                   )
              from (
                  select
                      p.id,
                      p.nombre,
                      p.stock_actual as stock_total,
                      coalesce(sum(s.cantidad), 0) as en_mano,
                      p.stock_actual - coalesce(sum(s.cantidad), 0) as disponible,
                      coalesce(
                          jsonb_agg(
                              jsonb_build_object(
                                  'revendedor_id', s.revendedor_id,
                                  'nombre', coalesce(
                                      nullif(btrim(pr.nombre), ''),
                                      nullif(split_part(coalesce(pr.email, ''), '@', 1), ''),
                                      'Revendedora'
                                  ),
                                  'cantidad', s.cantidad
                              )
                              order by pr.nombre, s.revendedor_id
                          ) filter (where s.revendedor_id is not null and s.cantidad <> 0),
                          '[]'::jsonb
                      ) as revendedoras
                    from public.productos p
                    left join public.tenencia_saldos s
                      on s.negocio_id = p.negocio_id
                     and s.producto_id = p.id
                    left join public.profiles pr
                      on pr.id = s.revendedor_id
                   where p.negocio_id = v_negocio
                     and (
                         coalesce(p.activo, true) = true
                         or exists (
                             select 1
                               from public.tenencia_saldos s2
                              where s2.negocio_id = p.negocio_id
                                and s2.producto_id = p.id
                                and s2.cantidad <> 0
                         )
                     )
                   group by p.id, p.nombre, p.stock_actual
              ) t
        ), '[]'::jsonb),
        'revendedoras', coalesce((
            select jsonb_agg(
                       jsonb_build_object(
                           'id', m.usuario_id,
                           'nombre', coalesce(
                               nullif(btrim(pr.nombre), ''),
                               nullif(split_part(coalesce(pr.email, ''), '@', 1), ''),
                               'Revendedora'
                           )
                       )
                       order by pr.nombre, m.usuario_id
                   )
              from public.miembros_negocio m
              left join public.profiles pr on pr.id = m.usuario_id
             where m.negocio_id = v_negocio
               and m.activo
               and m.rol = 'revendedor'
        ), '[]'::jsonb)
    );
end;
$fn$;

revoke all on function public.admin_tenencias(uuid) from public;
grant execute on function public.admin_tenencias(uuid) to authenticated;

notify pgrst, 'reload schema';
