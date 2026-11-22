-- ============================================================================
-- FASE 66 — GESTIÓN UNIFICADA DE LA DUEÑA
-- ============================================================================
-- Presupuestos de inversión (con seña/adelanto opcional y pagos parciales por
-- avance), proveedores y depósito. Todo en ARS y separado de `gastos`, caja y
-- balance: no toca contabilidad operativa ni el motor de sync.
--
--   * proveedores: nombre, teléfono y notas por negocio.
--   * presupuestos_inversion: proyecto, monto total, proveedor/depósito, estado.
--   * presupuesto_pagos: seña y avances (monto, fecha, nota).
--
-- Permisos: la dueña administra; admin/empleado pueden leer desde el panel.
-- IDEMPOTENTE.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Tablas
-- ----------------------------------------------------------------------------
create table if not exists public.proveedores (
    id          uuid primary key default gen_random_uuid(),
    negocio_id  uuid not null references public.negocios(id) on delete cascade,
    nombre      text not null,
    telefono    text,
    notas       text,
    activo      boolean not null default true,
    creado_en   timestamptz not null default now(),
    actualizado_en timestamptz not null default now()
);

create unique index if not exists idx_proveedores_negocio_nombre
    on public.proveedores (negocio_id, lower(btrim(nombre)));

create table if not exists public.presupuestos_inversion (
    id            uuid primary key default gen_random_uuid(),
    negocio_id    uuid not null references public.negocios(id) on delete cascade,
    nombre        text not null,
    descripcion   text,
    monto_total   numeric(12, 2) not null check (monto_total > 0),
    proveedor_id  uuid references public.proveedores(id) on delete set null,
    deposito      text,
    estado        text not null default 'activo'
                  check (estado in ('activo', 'completado', 'cancelado')),
    creado_por    uuid,
    creado_en     timestamptz not null default now(),
    actualizado_en timestamptz not null default now()
);

create index if not exists idx_presupuestos_negocio
    on public.presupuestos_inversion (negocio_id, creado_en desc);

create table if not exists public.presupuesto_pagos (
    id             uuid primary key default gen_random_uuid(),
    presupuesto_id uuid not null references public.presupuestos_inversion(id) on delete cascade,
    negocio_id     uuid not null references public.negocios(id) on delete cascade,
    monto          numeric(12, 2) not null check (monto > 0),
    tipo           text not null default 'avance'
                   check (tipo in ('sena', 'avance')),
    fecha          date not null default current_date,
    nota           text,
    creado_por     uuid,
    creado_en      timestamptz not null default now()
);

create index if not exists idx_presupuesto_pagos_presupuesto
    on public.presupuesto_pagos (presupuesto_id, fecha);

-- ----------------------------------------------------------------------------
-- 2. RLS: proveedores lectura del equipo; inversiones sólo dueña
-- ----------------------------------------------------------------------------
alter table public.proveedores enable row level security;
alter table public.presupuestos_inversion enable row level security;
alter table public.presupuesto_pagos enable row level security;

drop policy if exists proveedores_select_staff on public.proveedores;
create policy proveedores_select_staff on public.proveedores
    for select using (public.rol_en_negocio(negocio_id) is not null);

drop policy if exists proveedores_write_admin on public.proveedores;
create policy proveedores_write_admin on public.proveedores
    for all using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));

drop policy if exists presupuestos_select_staff on public.presupuestos_inversion;
drop policy if exists presupuestos_select_admin on public.presupuestos_inversion;
create policy presupuestos_select_admin on public.presupuestos_inversion
    for select using (public.es_admin_negocio(negocio_id));

drop policy if exists presupuestos_write_admin on public.presupuestos_inversion;
create policy presupuestos_write_admin on public.presupuestos_inversion
    for all using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));

drop policy if exists pagos_select_staff on public.presupuesto_pagos;
drop policy if exists pagos_select_admin on public.presupuesto_pagos;
create policy pagos_select_admin on public.presupuesto_pagos
    for select using (public.es_admin_negocio(negocio_id));

drop policy if exists pagos_write_admin on public.presupuesto_pagos;
create policy pagos_write_admin on public.presupuesto_pagos
    for all using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));

-- Lectura para el panel; las altas/ediciones pasan por las RPC (validación).
-- Sólo se permite borrar presupuestos/proveedores desde la UI de la dueña.
revoke insert, update, delete on public.proveedores,
    public.presupuestos_inversion, public.presupuesto_pagos from authenticated;
grant select on public.proveedores, public.presupuestos_inversion,
    public.presupuesto_pagos to authenticated;
grant delete on public.proveedores, public.presupuestos_inversion to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Proveedores
-- ----------------------------------------------------------------------------
create or replace function public.guardar_proveedor(
    p_id         uuid,
    p_negocio_id uuid,
    p_nombre     text,
    p_telefono   text,
    p_notas      text,
    p_activo     boolean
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
begin
    if v_self is null then
        raise exception 'Iniciá sesión.' using errcode = '42501';
    end if;
    if p_negocio_id is null or not public.es_admin_negocio(p_negocio_id) then
        raise exception 'Sólo la dueña puede gestionar proveedores.' using errcode = '42501';
    end if;
    if char_length(v_nombre) < 2 or char_length(v_nombre) > 120 then
        raise exception 'El nombre del proveedor debe tener entre 2 y 120 caracteres.' using errcode = '22023';
    end if;

    if p_id is null then
        insert into public.proveedores (
            negocio_id, nombre, telefono, notas, activo
        ) values (
            p_negocio_id, v_nombre, nullif(btrim(coalesce(p_telefono, '')), ''),
            nullif(btrim(coalesce(p_notas, '')), ''), coalesce(p_activo, true)
        )
        returning id into v_id;
    else
        update public.proveedores
           set nombre = v_nombre,
               telefono = nullif(btrim(coalesce(p_telefono, '')), ''),
               notas = nullif(btrim(coalesce(p_notas, '')), ''),
               activo = coalesce(p_activo, true),
               actualizado_en = now()
         where id = p_id
           and negocio_id = p_negocio_id
        returning id into v_id;

        if v_id is null then
            raise exception 'No encontramos el proveedor.' using errcode = 'P0002';
        end if;
    end if;

    return jsonb_build_object('ok', true, 'id', v_id);
exception
    when unique_violation then
        raise exception 'Ya existe un proveedor con ese nombre.' using errcode = '22023';
end;
$fn$;

revoke all on function public.guardar_proveedor(uuid, uuid, text, text, text, boolean) from public;
grant execute on function public.guardar_proveedor(uuid, uuid, text, text, text, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Presupuestos (con seña opcional al crear)
-- ----------------------------------------------------------------------------
create or replace function public.guardar_presupuesto(
    p_id           uuid,
    p_negocio_id   uuid,
    p_nombre       text,
    p_descripcion  text,
    p_monto_total  numeric,
    p_sena         numeric,
    p_proveedor_id uuid,
    p_deposito     text,
    p_estado       text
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
    v_total  numeric := coalesce(p_monto_total, 0);
    v_sena   numeric := greatest(0, coalesce(p_sena, 0));
    v_estado text := coalesce(nullif(btrim(p_estado), ''), 'activo');
    v_pagado numeric := 0;
begin
    if v_self is null then
        raise exception 'Iniciá sesión.' using errcode = '42501';
    end if;
    if p_negocio_id is null or not public.es_admin_negocio(p_negocio_id) then
        raise exception 'Sólo la dueña puede gestionar presupuestos.' using errcode = '42501';
    end if;
    if char_length(v_nombre) < 2 or char_length(v_nombre) > 120 then
        raise exception 'El nombre del proyecto debe tener entre 2 y 120 caracteres.' using errcode = '22023';
    end if;
    if v_total <= 0 then
        raise exception 'El monto total debe ser mayor a 0.' using errcode = '22023';
    end if;
    if v_sena > v_total then
        raise exception 'La seña no puede superar el monto total.' using errcode = '22023';
    end if;
    if v_estado not in ('activo', 'completado', 'cancelado') then
        raise exception 'Estado inválido.' using errcode = '22023';
    end if;
    if p_proveedor_id is not null and not exists (
        select 1 from public.proveedores
         where id = p_proveedor_id and negocio_id = p_negocio_id
    ) then
        raise exception 'El proveedor no pertenece al negocio.' using errcode = '22023';
    end if;

    if p_id is null then
        insert into public.presupuestos_inversion (
            negocio_id, nombre, descripcion, monto_total, proveedor_id,
            deposito, estado, creado_por
        ) values (
            p_negocio_id, v_nombre,
            nullif(btrim(coalesce(p_descripcion, '')), ''),
            v_total, p_proveedor_id,
            nullif(btrim(coalesce(p_deposito, '')), ''),
            v_estado, v_self
        )
        returning id into v_id;

        if v_sena > 0 then
            insert into public.presupuesto_pagos (
                presupuesto_id, negocio_id, monto, tipo, nota, creado_por
            ) values (
                v_id, p_negocio_id, v_sena, 'sena', 'Seña inicial', v_self
            );
        end if;
    else
        select coalesce(sum(monto), 0) into v_pagado
          from public.presupuesto_pagos
         where presupuesto_id = p_id;

        if v_total < v_pagado then
            raise exception 'El monto total no puede ser menor a lo ya pagado.' using errcode = '22023';
        end if;

        update public.presupuestos_inversion
           set nombre = v_nombre,
               descripcion = nullif(btrim(coalesce(p_descripcion, '')), ''),
               monto_total = v_total,
               proveedor_id = p_proveedor_id,
               deposito = nullif(btrim(coalesce(p_deposito, '')), ''),
               estado = v_estado,
               actualizado_en = now()
         where id = p_id
           and negocio_id = p_negocio_id
        returning id into v_id;

        if v_id is null then
            raise exception 'No encontramos el presupuesto.' using errcode = 'P0002';
        end if;
    end if;

    return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

revoke all on function public.guardar_presupuesto(uuid, uuid, text, text, numeric, numeric, uuid, text, text) from public;
grant execute on function public.guardar_presupuesto(uuid, uuid, text, text, numeric, numeric, uuid, text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Pagos parciales
-- ----------------------------------------------------------------------------
create or replace function public.registrar_pago_presupuesto(
    p_presupuesto_id uuid,
    p_monto          numeric,
    p_tipo           text,
    p_fecha          date,
    p_nota           text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self    uuid := auth.uid();
    v_negocio uuid;
    v_total   numeric;
    v_estado  text;
    v_pagado  numeric;
    v_id      uuid;
    v_tipo    text := coalesce(nullif(btrim(p_tipo), ''), 'avance');
begin
    if v_self is null then
        raise exception 'Iniciá sesión.' using errcode = '42501';
    end if;

    select negocio_id, monto_total, estado
      into v_negocio, v_total, v_estado
      from public.presupuestos_inversion
     where id = p_presupuesto_id
     for update;

    if not found then
        raise exception 'No encontramos el presupuesto.' using errcode = 'P0002';
    end if;
    if not public.es_admin_negocio(v_negocio) then
        raise exception 'Sólo la dueña puede registrar pagos.' using errcode = '42501';
    end if;
    if v_estado <> 'activo' then
        raise exception 'El presupuesto no está activo.' using errcode = '22023';
    end if;
    if coalesce(p_monto, 0) <= 0 then
        raise exception 'El monto debe ser mayor a 0.' using errcode = '22023';
    end if;
    if v_tipo not in ('sena', 'avance') then
        raise exception 'Tipo de pago inválido.' using errcode = '22023';
    end if;

    select coalesce(sum(monto), 0) into v_pagado
      from public.presupuesto_pagos
     where presupuesto_id = p_presupuesto_id;

    if v_pagado + p_monto > v_total then
        raise exception 'El pago supera el saldo restante.' using errcode = '22023';
    end if;

    insert into public.presupuesto_pagos (
        presupuesto_id, negocio_id, monto, tipo, fecha, nota, creado_por
    ) values (
        p_presupuesto_id, v_negocio, p_monto, v_tipo,
        coalesce(p_fecha, current_date),
        nullif(btrim(coalesce(p_nota, '')), ''), v_self
    )
    returning id into v_id;

    return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

revoke all on function public.registrar_pago_presupuesto(uuid, numeric, text, date, text) from public;
grant execute on function public.registrar_pago_presupuesto(uuid, numeric, text, date, text) to authenticated;

notify pgrst, 'reload schema';

commit;
