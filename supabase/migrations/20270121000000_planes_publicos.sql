-- ============================================================================
-- Fase 76 · Planes públicos para la landing
--
-- La landing `/inicio` necesita los precios vigentes de `public.planes` sin
-- pedir sesión. La tabla tiene RLS y solo se lee autenticado; en vez de abrir
-- la tabla a `anon`, se expone una función SECURITY DEFINER que devuelve
-- únicamente nombre, precio y límites de los planes activos.
--
-- No expone ids, timestamps, datos de negocio ni información interna.
-- Idempotente: se puede correr varias veces.
-- ============================================================================

create or replace function public.planes_publicos()
returns table (
  nombre text,
  precio_ars numeric,
  limite_empleados integer,
  limite_revendedores integer,
  dias_duracion integer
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
    greatest(1, coalesce(p.dias_duracion, 30))::integer as dias_duracion
  from public.planes p
  where coalesce(p.activo, true) = true
    and p.precio_usd > 0
  order by p.precio_usd asc, p.nombre asc;
$$;

revoke all on function public.planes_publicos() from public;
grant execute on function public.planes_publicos() to anon, authenticated;

comment on function public.planes_publicos() is
  'Precios y límites de los planes activos para la landing pública (sin ids).';

notify pgrst, 'reload schema';
