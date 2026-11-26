-- ============================================================================
-- Fase 91 · Precio comercial en USD por plan
--
-- Problema que resuelve: el plan se guarda solo en ARS (`planes.precio_usd`,
-- contrato de la Fase 65), así que la landing tenía que reconstruir el USD con
-- el blue del momento. Si el blue cambiaba (o la cotización fallaba y caía al
-- fallback de $1.000), el USD publicado dejaba de ser el comercial
-- (15/30/60) y aparecían valores inventados como 26/51/103.
--
-- Esta fase agrega `planes.precio_base_usd` (USD comercial) y lo expone en las
-- RPC. El ARS guardado sigue siendo la fuente de verdad para el cobro; el USD
-- base solo se usa para mostrar. `planes_publicos()` queda `stable` (sólo lee)
-- y el TTL de la landing lo maneja el cache server-side de 5 minutos.
--
-- Idempotente. No toca suscripciones, gastos, caja, balance ni sync.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Columna USD comercial (nullable: se completa al guardar desde el panel).
-- ----------------------------------------------------------------------------
alter table public.planes
  add column if not exists precio_base_usd numeric;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'planes_precio_base_usd_rango'
       and conrelid = 'public.planes'::regclass
  ) then
    alter table public.planes
      add constraint planes_precio_base_usd_rango
      check (
        precio_base_usd is null
        or (precio_base_usd > 0 and precio_base_usd <= 100000)
      );
  end if;
end $$;

comment on column public.planes.precio_base_usd is
  'Fase 91: precio comercial mensual en USD (15/30/60). NULL = todavía no guardado; la landing deriva el USD con el blue vigente.';

-- ----------------------------------------------------------------------------
-- 2. Landing: devuelve el USD base. stable porque sólo lee; el TTL lo pone
--    unstable_cache en la página (M3).
-- ----------------------------------------------------------------------------
drop function if exists public.planes_publicos();

create or replace function public.planes_publicos()
returns table (
  nombre text,
  precio_ars numeric,
  precio_base_usd numeric,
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
    p.precio_base_usd::numeric as precio_base_usd,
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

comment on function public.planes_publicos() is
  'Precios y límites de los planes activos para la landing (ARS, USD base y plazos). Sin ids.';

-- ----------------------------------------------------------------------------
-- 3. Editor: base ARS, USD base, totales, descuentos y catálogo de plazos.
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
          'precio_usd_base', p.precio_base_usd,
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
-- 4. Guardado: agrega el USD base (opcional) sin cambiar el contrato del ARS.
--    Se dropea la firma vieja para no dejar un overload ambiguo.
-- ----------------------------------------------------------------------------
drop function if exists public.guardar_plan_periodos_v2(uuid, numeric, jsonb, jsonb);

create or replace function public.guardar_plan_periodos_v2(
  p_plan_id uuid,
  p_precio_base numeric,
  p_descuentos jsonb,
  p_precios jsonb,
  p_precio_base_usd numeric default null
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

  if p_precio_base_usd is not null
     and (p_precio_base_usd <= 0 or p_precio_base_usd > 100000)
  then
    raise exception 'precio_base_usd_invalido' using errcode = '22023';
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

  if not (p_precios ? '30' and p_descuentos ? '30') then
    raise exception 'faltan_plazos' using errcode = '22023';
  end if;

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
         precio_base_usd = coalesce(p_precio_base_usd, precio_base_usd),
         precios_periodos = p_precios,
         descuentos_periodos = p_descuentos,
         actualizado_en = timezone('utc'::text, now())
   where id = p_plan_id;
end;
$$;

revoke all on function public.guardar_plan_periodos_v2(uuid, numeric, jsonb, jsonb, numeric) from public;
grant execute on function public.guardar_plan_periodos_v2(uuid, numeric, jsonb, jsonb, numeric) to authenticated;

comment on function public.guardar_plan_periodos_v2(uuid, numeric, jsonb, jsonb, numeric) is
  'Guarda base ARS, USD comercial (opcional), descuentos y totales por plazo; solo superadmin.';

notify pgrst, 'reload schema';
