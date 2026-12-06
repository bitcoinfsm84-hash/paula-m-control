-- ============================================================================
-- Fase 81 · Matriz de descuentos por plazo (30/90/120/180/365)
--
-- Cada plan guarda:
--   * `precio_usd`             → precio mensual base (30 días)
--   * `precios_periodos`       → totales por plazo
--   * `descuentos_periodos`    → porcentaje aplicado por plazo (0..100)
--
-- El total puede quedar en modo manual; la landing usa el total guardado.
-- Esta fase agrega 120 días a los planes existentes y deja las RPC v2 para
-- editar base, porcentajes y totales en una sola operación.
-- Idempotente.
-- ============================================================================

alter table public.planes
  add column if not exists precios_periodos jsonb not null default '{}'::jsonb;

alter table public.planes
  add column if not exists descuentos_periodos jsonb not null default '{}'::jsonb;

-- Backfill completo solo si el plan nunca tuvo precios por plazo.
update public.planes p
   set precios_periodos = jsonb_build_object(
         '30', p.precio_usd,
         '90', round(p.precio_usd * 3 * 0.95),
         '120', round(p.precio_usd * 4 * 0.92),
         '180', round(p.precio_usd * 6 * 0.91),
         '365', round(p.precio_usd * 12 * 0.85)
       )
 where (p.precios_periodos = '{}'::jsonb
        or p.precios_periodos is null)
   and p.precio_usd > 0;

-- Incorpora 120 días a los planes que ya venían de la Fase 78.
update public.planes p
   set precios_periodos = p.precios_periodos
     || jsonb_build_object('120', round(p.precio_usd * 4 * 0.92))
 where not (p.precios_periodos ? '120')
   and p.precio_usd > 0;

-- Deriva el porcentaje que corresponde a los totales actuales.
update public.planes p
   set descuentos_periodos = jsonb_build_object(
         '30', 0,
         '90', greatest(0, least(100, round(
           (1 - coalesce((p.precios_periodos ->> '90')::numeric, p.precio_usd * 3)
                / (p.precio_usd * 3)) * 100
         ))),
         '120', greatest(0, least(100, round(
           (1 - coalesce((p.precios_periodos ->> '120')::numeric, p.precio_usd * 4)
                / (p.precio_usd * 4)) * 100
         ))),
         '180', greatest(0, least(100, round(
           (1 - coalesce((p.precios_periodos ->> '180')::numeric, p.precio_usd * 6)
                / (p.precio_usd * 6)) * 100
         ))),
         '365', greatest(0, least(100, round(
           (1 - coalesce((p.precios_periodos ->> '365')::numeric, p.precio_usd * 12)
                / (p.precio_usd * 12)) * 100
         )))
       )
 where p.descuentos_periodos = '{}'::jsonb
   and p.precio_usd > 0;

-- La función pública suma los descuentos (los totales siguen mandando).
drop function if exists public.planes_publicos();

create or replace function public.planes_publicos()
returns table (
  nombre text,
  precio_ars numeric,
  limite_empleados integer,
  limite_revendedores integer,
  dias_duracion integer,
  precios_periodos jsonb,
  descuentos_periodos jsonb
)
language sql
volatile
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
    coalesce(p.descuentos_periodos, '{}'::jsonb) as descuentos_periodos
  from public.planes p
  where coalesce(p.activo, true) = true
    and p.precio_usd > 0
  order by p.precio_usd asc, p.nombre asc;
$$;

revoke all on function public.planes_publicos() from public;
grant execute on function public.planes_publicos() to anon, authenticated;

-- Lectura para el editor: base + totales + porcentajes.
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
          'descuentos', coalesce(p.descuentos_periodos, '{}'::jsonb)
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

-- Escritura atómica: valida los cinco plazos y guarda base, % y totales.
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
    if v_clave not in ('30', '90', '120', '180', '365') then
      raise exception 'plazo_invalido' using errcode = '22023';
    end if;
    if coalesce((p_descuentos ->> v_clave)::numeric, -1) < 0
       or coalesce((p_descuentos ->> v_clave)::numeric, 101) > 100
    then
      raise exception 'descuento_invalido' using errcode = '22023';
    end if;
  end loop;

  if not (p_descuentos ? '30' and p_descuentos ? '90' and p_descuentos ? '120'
          and p_descuentos ? '180' and p_descuentos ? '365')
     or not (p_precios ? '30' and p_precios ? '90' and p_precios ? '120'
          and p_precios ? '180' and p_precios ? '365')
  then
    raise exception 'faltan_plazos' using errcode = '22023';
  end if;

  for v_clave in select jsonb_object_keys(p_precios)
  loop
    if v_clave not in ('30', '90', '120', '180', '365') then
      raise exception 'plazo_invalido' using errcode = '22023';
    end if;
    if coalesce((p_precios ->> v_clave)::numeric, 0) <= 0 then
      raise exception 'precio_invalido' using errcode = '22023';
    end if;
  end loop;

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

comment on column public.planes.descuentos_periodos is
  'Porcentaje de descuento por plazo: {"30":0,"90":5,"120":8,"180":9,"365":15}.';
comment on function public.planes_periodos_admin_v2() is
  'Base, totales y descuentos por plazo; solo superadmin.';
comment on function public.guardar_plan_periodos_v2(uuid, numeric, jsonb, jsonb) is
  'Guarda base, descuentos y totales por plazo; solo superadmin.';

notify pgrst, 'reload schema';
