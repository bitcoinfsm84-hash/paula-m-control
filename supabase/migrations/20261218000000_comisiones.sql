-- ============================================================================
-- FASE 36 — COMISIONES Y LIQUIDACIONES DE REVENDEDORAS
-- ============================================================================
-- Regla: la clienta paga a la revendedora; ella retiene su comisión y
-- transfiere el neto a la dueña. Todo se calcula sobre ventas.creado_por.
-- ============================================================================

begin;

alter table public.miembros_negocio
    add column if not exists porcentaje_comision numeric(5, 2) not null default 0;

do $chk$
begin
    if not exists (
        select 1 from pg_constraint
         where conrelid = 'public.miembros_negocio'::regclass
           and conname = 'miembros_comision_valida'
    ) then
        alter table public.miembros_negocio
            add constraint miembros_comision_valida
            check (porcentaje_comision >= 0 and porcentaje_comision <= 100)
            not valid;
    end if;
end;
$chk$;

create table if not exists public.liquidaciones_revendedoras (
    id uuid primary key default gen_random_uuid(),
    negocio_id uuid not null references public.negocios(id) on delete cascade,
    revendedora_id uuid not null,
    monto_pagado_a_duena numeric(12, 2) not null check (monto_pagado_a_duena > 0),
    fecha timestamptz not null default timezone('utc'::text, now()),
    notas text,
    creado_por uuid not null default auth.uid()
);

create index if not exists idx_liquidaciones_revendedora
    on public.liquidaciones_revendedoras (negocio_id, revendedora_id, fecha desc);

alter table public.liquidaciones_revendedoras enable row level security;

drop policy if exists lr_select_admin_o_rev on public.liquidaciones_revendedoras;
create policy lr_select_admin_o_rev on public.liquidaciones_revendedoras
    for select using (
        public.es_superadmin()
        or public.es_admin_negocio(negocio_id)
        or revendedora_id = auth.uid()
    );

drop policy if exists lr_insert_admin on public.liquidaciones_revendedoras;
create policy lr_insert_admin on public.liquidaciones_revendedoras
    for insert with check (public.es_admin_negocio(negocio_id));

-- ----------------------------------------------------------------------------
-- Rendimiento de una revendedora.
-- ----------------------------------------------------------------------------
create or replace function public.calcular_rendimiento_revendedora(
    p_revendedora_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_negocio uuid;
    v_pct numeric(5,2) := 0;
    v_nombre text;
    v_email text;
    v_total numeric(12,2) := 0;
    v_comision numeric(12,2) := 0;
    v_neto numeric(12,2) := 0;
    v_pagado numeric(12,2) := 0;
    v_pendiente numeric(12,2) := 0;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select m.negocio_id, m.porcentaje_comision
      into v_negocio, v_pct
      from public.miembros_negocio m
     where m.usuario_id = p_revendedora_id
       and m.rol = 'revendedor'
       and m.activo = true
     order by m.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_revendedora');
    end if;

    if v_self <> p_revendedora_id
       and not public.es_admin_negocio(v_negocio)
       and not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    select coalesce(sum(v.total), 0)
      into v_total
      from public.ventas v
     where v.negocio_id = v_negocio
       and v.creado_por = p_revendedora_id
       and coalesce(v.estado, 'activa') <> 'cancelada';

    select coalesce(sum(l.monto_pagado_a_duena), 0)
      into v_pagado
      from public.liquidaciones_revendedoras l
     where l.negocio_id = v_negocio
       and l.revendedora_id = p_revendedora_id;

    v_comision := round(v_total * coalesce(v_pct, 0) / 100, 2);
    v_neto := round(greatest(0, v_total - v_comision), 2);
    v_pendiente := round(greatest(0, v_neto - v_pagado), 2);

    select coalesce(nullif(btrim(p.nombre), ''), nullif(split_part(coalesce(u.email, ''), '@', 1), ''), 'Revendedora'),
           u.email
      into v_nombre, v_email
      from auth.users u
      left join public.profiles p on p.id = u.id
     where u.id = p_revendedora_id;

    return jsonb_build_object(
        'ok', true,
        'revendedora_id', p_revendedora_id,
        'negocio_id', v_negocio,
        'nombre', coalesce(v_nombre, 'Revendedora'),
        'email', v_email,
        'porcentaje_comision', coalesce(v_pct, 0),
        'ventas_totales', v_total,
        'comision', v_comision,
        'monto_a_transferir', v_neto,
        'total_liquidado', v_pagado,
        'saldo_pendiente', v_pendiente
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Rendimiento de todas las revendedoras del negocio (solo dueña).
-- ----------------------------------------------------------------------------
create or replace function public.rendimiento_revendedoras()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_negocio uuid;
    v_items jsonb;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion', 'revendedoras', '[]'::jsonb);
    end if;

    select m.negocio_id into v_negocio
      from public.miembros_negocio m
     where m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo = true
     order by m.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado', 'revendedoras', '[]'::jsonb);
    end if;

    select coalesce(jsonb_agg(
               public.calcular_rendimiento_revendedora(m.usuario_id)
               order by m.creado_en
           ), '[]'::jsonb)
      into v_items
      from public.miembros_negocio m
     where m.negocio_id = v_negocio
       and m.rol = 'revendedor'
       and m.activo = true;

    return jsonb_build_object('ok', true, 'revendedoras', v_items);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Registrar una transferencia de la revendedora a la dueña.
-- ----------------------------------------------------------------------------
create or replace function public.registrar_liquidacion_revendedora(
    p_revendedora_id uuid,
    p_monto numeric,
    p_notas text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_negocio uuid;
    v_id uuid;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select m.negocio_id into v_negocio
      from public.miembros_negocio m
     where m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo = true
     order by m.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if p_monto is null or p_monto <= 0 then
        return jsonb_build_object('ok', false, 'motivo', 'monto_invalido');
    end if;
    if not exists (
        select 1 from public.miembros_negocio m
         where m.negocio_id = v_negocio
           and m.usuario_id = p_revendedora_id
           and m.rol = 'revendedor'
           and m.activo = true
    ) then
        return jsonb_build_object('ok', false, 'motivo', 'no_revendedora');
    end if;

    insert into public.liquidaciones_revendedoras
        (negocio_id, revendedora_id, monto_pagado_a_duena, notas, creado_por)
    values
        (v_negocio, p_revendedora_id, round(p_monto, 2), nullif(btrim(p_notas), ''), v_self)
    returning id into v_id;

    return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Historial de liquidaciones de la revendedora logueada.
-- ----------------------------------------------------------------------------
create or replace function public.mis_liquidaciones_revendedora()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_items jsonb;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'liquidaciones', '[]'::jsonb);
    end if;

    select coalesce(jsonb_agg(
               jsonb_build_object(
                   'id', l.id,
                   'monto_pagado_a_duena', l.monto_pagado_a_duena,
                   'fecha', l.fecha,
                   'notas', l.notas
               )
               order by l.fecha desc
           ), '[]'::jsonb)
      into v_items
      from public.liquidaciones_revendedoras l
     where l.revendedora_id = v_self;

    return jsonb_build_object('ok', true, 'liquidaciones', v_items);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Actualizar comisión (solo admin del negocio).
-- ----------------------------------------------------------------------------
create or replace function public.actualizar_comision_revendedora(
    p_usuario_id uuid,
    p_porcentaje numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_negocio uuid;
begin
    if p_porcentaje is null or p_porcentaje < 0 or p_porcentaje > 100 then
        return jsonb_build_object('ok', false, 'motivo', 'porcentaje_invalido');
    end if;

    select m.negocio_id into v_negocio
      from public.miembros_negocio m
     where m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo = true
     order by m.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    update public.miembros_negocio m
       set porcentaje_comision = round(p_porcentaje, 2)
     where m.negocio_id = v_negocio
       and m.usuario_id = p_usuario_id
       and m.rol = 'revendedor';

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_revendedora');
    end if;

    return jsonb_build_object('ok', true, 'porcentaje_comision', round(p_porcentaje, 2));
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Comisiones por revendedora para la pantalla Mi equipo.
-- ----------------------------------------------------------------------------
create or replace function public.comisiones_equipo()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_negocio uuid;
    v_items jsonb;
begin
    select m.negocio_id into v_negocio
      from public.miembros_negocio m
     where m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo = true
     order by m.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'comisiones', '[]'::jsonb);
    end if;

    select coalesce(jsonb_agg(
               jsonb_build_object(
                   'usuario_id', m.usuario_id,
                   'porcentaje_comision', m.porcentaje_comision
               )
           ), '[]'::jsonb)
      into v_items
      from public.miembros_negocio m
     where m.negocio_id = v_negocio
       and m.rol = 'revendedor'
       and m.activo = true;

    return jsonb_build_object('ok', true, 'comisiones', v_items);
end;
$fn$;

revoke all on function public.comisiones_equipo() from public;
grant execute on function public.comisiones_equipo() to authenticated;

revoke all on function public.calcular_rendimiento_revendedora(uuid) from public;
revoke all on function public.rendimiento_revendedoras() from public;
revoke all on function public.registrar_liquidacion_revendedora(uuid, numeric, text) from public;
revoke all on function public.mis_liquidaciones_revendedora() from public;
revoke all on function public.actualizar_comision_revendedora(uuid, numeric) from public;

grant execute on function public.calcular_rendimiento_revendedora(uuid) to authenticated;
grant execute on function public.rendimiento_revendedoras() to authenticated;
grant execute on function public.registrar_liquidacion_revendedora(uuid, numeric, text) to authenticated;
grant execute on function public.mis_liquidaciones_revendedora() to authenticated;
grant execute on function public.actualizar_comision_revendedora(uuid, numeric) to authenticated;

notify pgrst, 'reload schema';

commit;
