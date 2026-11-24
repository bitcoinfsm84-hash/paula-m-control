-- ============================================================================
-- Fase 78 · Precios por plazo (30 / 90 / 180 / 365 días)
--
-- El precio mensual sigue en `planes.precio_usd`. Los precios por plazo se
-- guardan en `planes.precios_periodos` (JSONB) para no duplicar planes ni
-- límites. `planes_publicos()` los devuelve a la landing y Superadmin los edita
-- por RPC. Idempotente: no pisa precios ya cargados.
-- ============================================================================

alter table public.planes
  add column if not exists precios_periodos jsonb not null default '{}'::jsonb;

-- Backfill de los tres planes existentes con la referencia comercial:
-- 30 = mensual, 90 = 3 meses -5%, 180 = 6 meses -9%, 365 = 12 meses -15%.
update public.planes p
   set precios_periodos = jsonb_build_object(
         '30', p.precio_usd,
         '90', round(p.precio_usd * 3 * 0.95),
         '180', round(p.precio_usd * 6 * 0.91),
         '365', round(p.precio_usd * 12 * 0.85)
       )
 where p.precios_periodos = '{}'::jsonb
    or p.precios_periodos is null;

-- Si una base ya tenía el plazo viejo de 120 días, lo migra a 180.
update public.planes p
   set precios_periodos = (p.precios_periodos - '120')
     || jsonb_build_object('180', round(p.precio_usd * 6 * 0.91))
 where p.precios_periodos ? '120'
   and not (p.precios_periodos ? '180');

-- La función cambia de firma: se recrea para incluir los precios por plazo.
drop function if exists public.planes_publicos();

create or replace function public.planes_publicos()
returns table (
  nombre text,
  precio_ars numeric,
  limite_empleados integer,
  limite_revendedores integer,
  dias_duracion integer,
  precios_periodos jsonb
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
    coalesce(p.precios_periodos, '{}'::jsonb) as precios_periodos
  from public.planes p
  where coalesce(p.activo, true) = true
    and p.precio_usd > 0
  order by p.precio_usd asc, p.nombre asc;
$$;

revoke all on function public.planes_publicos() from public;
grant execute on function public.planes_publicos() to anon, authenticated;

-- Lectura del editor: solo superadmin.
create or replace function public.planes_periodos_admin()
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
          'precios', coalesce(p.precios_periodos, '{}'::jsonb)
        )
        order by p.precio_usd asc, p.nombre asc
      ),
      '[]'::jsonb
    )
    from public.planes p
  );
end;
$$;

revoke all on function public.planes_periodos_admin() from public;
grant execute on function public.planes_periodos_admin() to authenticated;

-- Escritura: valida las cuatro claves y que cada precio sea positivo.
create or replace function public.guardar_plan_periodos(
  p_plan_id uuid,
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

  if p_precios is null or jsonb_typeof(p_precios) <> 'object' then
    raise exception 'precios_invalidos' using errcode = '22023';
  end if;

  for v_clave in select jsonb_object_keys(p_precios)
  loop
    if v_clave not in ('30', '90', '180', '365') then
      raise exception 'plazo_invalido' using errcode = '22023';
    end if;
    if coalesce((p_precios ->> v_clave)::numeric, 0) <= 0 then
      raise exception 'precio_invalido' using errcode = '22023';
    end if;
  end loop;

  if coalesce((p_precios ->> '30')::numeric, 0) <= 0
     or coalesce((p_precios ->> '90')::numeric, 0) <= 0
     or coalesce((p_precios ->> '180')::numeric, 0) <= 0
     or coalesce((p_precios ->> '365')::numeric, 0) <= 0
  then
    raise exception 'faltan_plazos' using errcode = '22023';
  end if;

  update public.planes
     set precios_periodos = p_precios,
         actualizado_en = timezone('utc'::text, now())
   where id = p_plan_id;
end;
$$;

revoke all on function public.guardar_plan_periodos(uuid, jsonb) from public;
grant execute on function public.guardar_plan_periodos(uuid, jsonb) to authenticated;

comment on column public.planes.precios_periodos is
  'Precios por plazo en ARS: {"30":…,"90":…,"180":…,"365":…}.';
comment on function public.planes_periodos_admin() is
  'Precios por plazo de todos los planes; solo superadmin.';
comment on function public.guardar_plan_periodos(uuid, jsonb) is
  'Guarda los cuatro precios por plazo de un plan; solo superadmin.';

notify pgrst, 'reload schema';
