-- ============================================================================
-- Fase 89 · Gestión de planes y plazos
--
-- - Catálogo global de plazos (`planes_plazos`): prender/apagar, agregar,
--   editar días y eliminar.
-- - Elimina el plazo 120 (cargado por error): lo saca del catálogo y de las
--   claves JSONB de todos los planes.
-- - `planes_publicos()` devuelve los plazos activos en la misma llamada, así
--   la landing no suma consultas.
-- - `guardar_plan_periodos_v2()` valida contra el catálogo (ya no exige 120).
-- - RPC para eliminar un plan de verdad, bloqueada si tiene suscripciones.
--
-- No toca suscripciones existentes, gastos, caja, balance ni sync.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Catálogo de plazos (global: el selector de la landing es único).
-- ----------------------------------------------------------------------------
create table if not exists public.planes_plazos (
    dias      integer primary key check (dias between 7 and 730),
    activo    boolean not null default true,
    orden     integer not null default 0,
    creado_en timestamptz not null default timezone('utc'::text, now())
);

comment on table public.planes_plazos is
    'Fase 89: plazos publicados (30/90/180/365 y los que agregue el superadmin). Sólo se escribe por RPC.';

alter table public.planes_plazos enable row level security;
revoke all on table public.planes_plazos from anon, authenticated;

insert into public.planes_plazos (dias, activo, orden)
values
    (30, true, 1),
    (90, true, 2),
    (180, true, 3),
    (365, true, 4)
on conflict (dias) do nothing;

-- El 120 se cargó por error en la Fase 81: se elimina del catálogo y de todos
-- los planes. Es destructivo sólo sobre las claves '120' de precios/descuentos.
delete from public.planes_plazos where dias = 120;

update public.planes p
   set precios_periodos = coalesce(p.precios_periodos, '{}'::jsonb) - '120',
       descuentos_periodos = coalesce(p.descuentos_periodos, '{}'::jsonb) - '120'
 where (p.precios_periodos ? '120')
    or (p.descuentos_periodos ? '120');

-- ----------------------------------------------------------------------------
-- 2. Landing: plazos activos en la misma respuesta de planes.
-- ----------------------------------------------------------------------------
drop function if exists public.planes_publicos();

create or replace function public.planes_publicos()
returns table (
  nombre text,
  precio_ars numeric,
  limite_empleados integer,
  limite_revendedores integer,
  dias_duracion integer,
  precios_periodos jsonb,
  descuentos_periodos jsonb,
  plazos jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.nombre::text,
    p.precio_usd::numeric as precio_ars,
    greatest(0, coalesce(p.limite_empleados, 0))::integer as limite_empleados,
    greatest(0, coalesce(p.limite_revendedores, 0))::integer as limite_revendedores,
    greatest(1, coalesce(p.dias_duracion, 30))::integer as dias_duracion,
    coalesce(p.precios_periodos, '{}'::jsonb) as precios_periodos,
    coalesce(p.descuentos_periodos, '{}'::jsonb) as descuentos_periodos,
    (
      select coalesce(
                 jsonb_agg(pp.dias order by pp.orden, pp.dias),
                 '[]'::jsonb
             )
        from public.planes_plazos pp
       where pp.activo
    ) as plazos
  from public.planes p
  where coalesce(p.activo, true) = true
    and p.precio_usd > 0
  order by p.precio_usd asc, p.nombre asc;
$$;

revoke all on function public.planes_publicos() from public;
grant execute on function public.planes_publicos() to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Lectura del editor: base, totales, descuentos y catálogo de plazos.
-- ----------------------------------------------------------------------------
create or replace function public.planes_periodos_admin_v2()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_superadmin() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  return (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'plan_id', p.id,
          'nombre', p.nombre,
          'precio_base', p.precio_usd,
          'precios', coalesce(p.precios_periodos, '{}'::jsonb),
          'descuentos', coalesce(p.descuentos_periodos, '{}'::jsonb),
          'activo', p.activo,
          'actualizado_en', p.actualizado_en,
          'plazos', (
            select coalesce(
                       jsonb_agg(
                           jsonb_build_object(
                               'dias', pp.dias,
                               'activo', pp.activo,
                               'orden', pp.orden
                           )
                           order by pp.orden, pp.dias
                       ),
                       '[]'::jsonb
                   )
              from public.planes_plazos pp
          )
        )
        order by p.precio_usd asc, p.nombre asc
      ),
      '[]'::jsonb
    )
    from public.planes p
  );
end;
$$;

revoke all on function public.planes_periodos_admin_v2() from public;
grant execute on function public.planes_periodos_admin_v2() to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Guardado: valida contra el catálogo (activos obligatorios, sin 120 fijo).
-- ----------------------------------------------------------------------------
create or replace function public.guardar_plan_periodos_v2(
  p_plan_id uuid,
  p_precio_base numeric,
  p_descuentos jsonb,
  p_precios jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clave text;
begin
  if not public.es_superadmin() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  if p_plan_id is null or not exists (
    select 1 from public.planes p where p.id = p_plan_id
  ) then
    raise exception 'plan_invalido' using errcode = '22023';
  end if;

  if p_precio_base is null or p_precio_base <= 0 then
    raise exception 'precio_base_invalido' using errcode = '22023';
  end if;

  if p_descuentos is null or jsonb_typeof(p_descuentos) <> 'object'
     or p_precios is null or jsonb_typeof(p_precios) <> 'object'
  then
    raise exception 'matriz_invalida' using errcode = '22023';
  end if;

  for v_clave in select jsonb_object_keys(p_descuentos)
  loop
    if not exists (
      select 1 from public.planes_plazos pp where pp.dias::text = v_clave
    ) then
      raise exception 'plazo_invalido' using errcode = '22023';
    end if;
    if coalesce((p_descuentos ->> v_clave)::numeric, -1) < 0
       or coalesce((p_descuentos ->> v_clave)::numeric, 101) > 100
    then
      raise exception 'descuento_invalido' using errcode = '22023';
    end if;
  end loop;

  for v_clave in select jsonb_object_keys(p_precios)
  loop
    if not exists (
      select 1 from public.planes_plazos pp where pp.dias::text = v_clave
    ) then
      raise exception 'plazo_invalido' using errcode = '22023';
    end if;
    if coalesce((p_precios ->> v_clave)::numeric, 0) <= 0 then
      raise exception 'precio_invalido' using errcode = '22023';
    end if;
  end loop;

  -- El 30 es la base mensual: siempre tiene que estar.
  if not (p_precios ? '30' and p_descuentos ? '30') then
    raise exception 'faltan_plazos' using errcode = '22023';
  end if;

  -- Todos los plazos activos deben venir con precio y descuento.
  if exists (
    select 1
      from public.planes_plazos pp
     where pp.activo
       and (
         not (p_precios ? pp.dias::text)
         or not (p_descuentos ? pp.dias::text)
       )
  ) then
    raise exception 'faltan_plazos' using errcode = '22023';
  end if;

  update public.planes
     set precio_usd = p_precio_base,
         precios_periodos = p_precios,
         descuentos_periodos = p_descuentos,
         actualizado_en = timezone('utc'::text, now())
   where id = p_plan_id;
end;
$$;

revoke all on function public.guardar_plan_periodos_v2(uuid, numeric, jsonb, jsonb) from public;
grant execute on function public.guardar_plan_periodos_v2(uuid, numeric, jsonb, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Acciones del catálogo de plazos.
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_plazo(p_dias integer, p_activo boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.es_superadmin() then
    return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
  end if;

  if p_dias is null or p_dias < 7 or p_dias > 730 then
    return jsonb_build_object('ok', false, 'motivo', 'dias');
  end if;

  if not exists (select 1 from public.planes_plazos pp where pp.dias = p_dias) then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;

  -- El plazo base (30 días) no se apaga: la landing necesita el mensual.
  if p_dias = 30 and p_activo = false then
    return jsonb_build_object('ok', false, 'motivo', 'base');
  end if;

  update public.planes_plazos
     set activo = coalesce(p_activo, true)
   where dias = p_dias;

  return jsonb_build_object('ok', true, 'dias', p_dias, 'activo', coalesce(p_activo, true));
end;
$$;

revoke all on function public.admin_set_plazo(integer, boolean) from public;
grant execute on function public.admin_set_plazo(integer, boolean) to authenticated;

create or replace function public.admin_agregar_plazo(p_dias integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_orden integer;
begin
  if not public.es_superadmin() then
    return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
  end if;

  if p_dias is null or p_dias < 7 or p_dias > 730 then
    return jsonb_build_object('ok', false, 'motivo', 'dias');
  end if;

  if exists (select 1 from public.planes_plazos pp where pp.dias = p_dias) then
    return jsonb_build_object('ok', false, 'motivo', 'existe');
  end if;

  select coalesce(max(pp.orden), 0) + 1 into v_orden
    from public.planes_plazos pp;

  insert into public.planes_plazos (dias, activo, orden)
  values (p_dias, true, v_orden);

  return jsonb_build_object('ok', true, 'dias', p_dias);
end;
$$;

revoke all on function public.admin_agregar_plazo(integer) from public;
grant execute on function public.admin_agregar_plazo(integer) to authenticated;

create or replace function public.admin_editar_plazo(p_dias_viejo integer, p_dias_nuevo integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.es_superadmin() then
    return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
  end if;

  if p_dias_viejo is null or p_dias_nuevo is null
     or p_dias_nuevo < 7 or p_dias_nuevo > 730 then
    return jsonb_build_object('ok', false, 'motivo', 'dias');
  end if;

  if p_dias_viejo = 30 then
    return jsonb_build_object('ok', false, 'motivo', 'base');
  end if;

  if not exists (select 1 from public.planes_plazos pp where pp.dias = p_dias_viejo) then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;

  if p_dias_viejo <> p_dias_nuevo
     and exists (select 1 from public.planes_plazos pp where pp.dias = p_dias_nuevo)
  then
    return jsonb_build_object('ok', false, 'motivo', 'existe');
  end if;

  update public.planes_plazos
     set dias = p_dias_nuevo
   where dias = p_dias_viejo;

  update public.planes p
     set precios_periodos = case
           when p.precios_periodos ? (p_dias_viejo::text)
             then (p.precios_periodos - (p_dias_viejo::text))
               || jsonb_build_object(
                    p_dias_nuevo::text,
                    p.precios_periodos -> (p_dias_viejo::text)
                  )
           else p.precios_periodos
         end,
         descuentos_periodos = case
           when p.descuentos_periodos ? (p_dias_viejo::text)
             then (p.descuentos_periodos - (p_dias_viejo::text))
               || jsonb_build_object(
                    p_dias_nuevo::text,
                    p.descuentos_periodos -> (p_dias_viejo::text)
                  )
           else p.descuentos_periodos
         end
   where (p.precios_periodos ? (p_dias_viejo::text))
      or (p.descuentos_periodos ? (p_dias_viejo::text));

  return jsonb_build_object('ok', true, 'dias', p_dias_nuevo);
end;
$$;

revoke all on function public.admin_editar_plazo(integer, integer) from public;
grant execute on function public.admin_editar_plazo(integer, integer) to authenticated;

create or replace function public.admin_eliminar_plazo(p_dias integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total integer;
begin
  if not public.es_superadmin() then
    return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
  end if;

  if p_dias = 30 then
    return jsonb_build_object('ok', false, 'motivo', 'base');
  end if;

  if not exists (select 1 from public.planes_plazos pp where pp.dias = p_dias) then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;

  select count(*) into v_total from public.planes_plazos pp;
  if v_total <= 1 then
    return jsonb_build_object('ok', false, 'motivo', 'ultimo');
  end if;

  delete from public.planes_plazos where dias = p_dias;

  update public.planes p
     set precios_periodos = p.precios_periodos - (p_dias::text),
         descuentos_periodos = p.descuentos_periodos - (p_dias::text)
   where (p.precios_periodos ? p_dias::text)
      or (p.descuentos_periodos ? p_dias::text);

  return jsonb_build_object('ok', true, 'dias', p_dias);
end;
$$;

revoke all on function public.admin_eliminar_plazo(integer) from public;
grant execute on function public.admin_eliminar_plazo(integer) to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Eliminar un plan de verdad (bloqueado si tiene suscripciones).
-- ----------------------------------------------------------------------------
create or replace function public.admin_eliminar_plan(p_plan_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total integer;
begin
  if not public.es_superadmin() then
    return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
  end if;

  if p_plan_id is null or not exists (
    select 1 from public.planes p where p.id = p_plan_id
  ) then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;

  if exists (
    select 1 from public.suscripciones s where s.plan_id = p_plan_id
  ) then
    return jsonb_build_object('ok', false, 'motivo', 'con_suscripciones');
  end if;

  select count(*) into v_total from public.planes p;
  if v_total <= 1 then
    return jsonb_build_object('ok', false, 'motivo', 'ultimo');
  end if;

  delete from public.planes where id = p_plan_id;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_eliminar_plan(uuid) from public;
grant execute on function public.admin_eliminar_plan(uuid) to authenticated;

notify pgrst, 'reload schema';
