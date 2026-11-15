-- ============================================================================
-- PAULA M CONTROL — FASE 12: RPC DE MÉTRICAS SAAS (PANEL SUPERADMIN)
-- ============================================================================
-- Archivo: supabase/sql/fase12-metricas-saas.sql
-- Copia formal (idéntica): supabase/migrations/20261125000000_metricas_saas.sql
--
-- QUÉ HACE (aditivo puro; no toca datos ni fases anteriores):
--   Crea `public.admin_metricas_saas()` → jsonb con AGREGADOS para el panel
--   del superadmin. Sólo `public.es_superadmin()` puede ejecutarla; cualquier
--   otro rol recibe un error 42501 (insufficient_privilege).
--
-- CONTRATO JSON EXACTO (snake_case; números, no strings):
--   {
--     "mrr_usd": 0,
--     "negocios_total": 0,
--     "negocios_activos": 0,
--     "negocios_trial": 0,
--     "negocios_vencidos": 0,
--     "ventas_total": 0,
--     "clientes_total": 0,
--     "productos_total": 0,
--     "planes": [
--       {"nombre": "Emprendedor", "precio_usd": 19, "negocios": 4, "mrr_usd": 76}
--     ]
--   }
--
-- DEFINICIONES (Fase 4: public.planes / public.suscripciones):
--   * MRR: suma de planes.precio_usd de las suscripciones con estado='activo'
--     y NO vencidas (fecha_vencimiento is null OR fecha_vencimiento >= current_date).
--     El trial NO suma.
--   * negocios_activos: suscripciones activas no vencidas.
--   * negocios_trial: suscripciones trial no vencidas.
--   * negocios_vencidos: el resto de los negocios (suscripción vencida,
--     cancelada/otro estado o negocio SIN suscripción).
--   * ventas_total / clientes_total / productos_total: counts globales.
--       (Se devuelven como agregados; el superadmin puede verlos.)
--   * planes: agrupado por plan de las suscripciones activas no vencidas, con
--     `negocios` y `mrr_usd`; orden por precio_usd desc y nombre. Siempre array.
--   * Todo con coalesce a 0. No expone datos personales (ni emails, ni dueños,
--     ni datos de clientes/ventas fila a fila).
--
-- SEGURIDAD
--   SECURITY DEFINER + search_path fijo. Revocada de PUBLIC y otorgada SOLO a
--   authenticated (anon no puede ni ejecutarla: 42501 de permisos).
--
-- IDEMPOTENTE: CREATE OR REPLACE; no borra ni modifica datos.
-- ============================================================================

begin;

create or replace function public.admin_metricas_saas()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_mrr       numeric;
    v_total     bigint;
    v_activos   bigint;
    v_trial     bigint;
    v_vencidos  bigint;
    v_ventas    bigint;
    v_clientes  bigint;
    v_productos bigint;
    v_planes    jsonb;
begin
    -- 1. Sólo superadmin.
    if not public.es_superadmin() then
        raise exception 'Solo el superadmin puede consultar las métricas SaaS'
            using errcode = '42501';
    end if;

    -- 2. Fase 4 aplicada (no inventar tablas).
    if to_regclass('public.planes') is null
       or to_regclass('public.suscripciones') is null
    then
        raise exception 'Faltan las tablas public.planes y/o public.suscripciones: aplicá primero supabase/sql/fase4-suscripciones.sql'
            using errcode = '42P01';
    end if;

    -- 3. MRR: sólo activas y no vencidas.
    select coalesce(sum(p.precio_usd), 0)
      into v_mrr
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.estado = 'activo'
       and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date);

    -- 4. Negocios por estado (una suscripción por negocio).
    select count(*) into v_total from public.negocios;

    select count(*)
      into v_activos
      from public.suscripciones s
     where s.estado = 'activo'
       and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date);

    select count(*)
      into v_trial
      from public.suscripciones s
     where s.estado = 'trial'
       and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date);

    -- El resto: vencidas, otros estados o negocios sin suscripción.
    v_vencidos := greatest(0, v_total - v_activos - v_trial);

    -- 5. Counts globales (agregados).
    select count(*) into v_ventas    from public.ventas;
    select count(*) into v_clientes  from public.clientes;
    select count(*) into v_productos from public.productos;

    -- 6. Desglose por plan (mismas condiciones que el MRR).
    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'nombre',     t.nombre,
                       'precio_usd', t.precio_usd,
                       'negocios',   t.negocios,
                       'mrr_usd',    t.mrr_usd
                   )
                   order by t.precio_usd desc, t.nombre
               ),
               '[]'::jsonb
           )
      into v_planes
      from (
          select p.nombre,
                 p.precio_usd,
                 count(*)                 as negocios,
                 coalesce(sum(p.precio_usd), 0) as mrr_usd
            from public.suscripciones s
            join public.planes p on p.id = s.plan_id
           where s.estado = 'activo'
             and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
           group by p.id, p.nombre, p.precio_usd
      ) t;

    return jsonb_build_object(
        'mrr_usd',          coalesce(v_mrr, 0),
        'negocios_total',   v_total,
        'negocios_activos', v_activos,
        'negocios_trial',   v_trial,
        'negocios_vencidos', v_vencidos,
        'ventas_total',     v_ventas,
        'clientes_total',   v_clientes,
        'productos_total',  v_productos,
        'planes',           v_planes
    );
end;
$fn$;

comment on function public.admin_metricas_saas() is
    'Fase 12: métricas SaaS agregadas para el superadmin (MRR, negocios por estado, totales y desglose por plan). Sólo superadmin (42501 para el resto); no expone datos personales.';

revoke all on function public.admin_metricas_saas() from public;
grant execute on function public.admin_metricas_saas() to authenticated;

notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- DIAGNÓSTICO (solo lectura)
-- ============================================================================
select 'FASE 12 — MÉTRICAS SAAS COMPLETA' as resultado;

select p.proname,
       pg_get_function_result(p.oid) as retorno,
       p.prosecdef as security_definer,
       p.provolatile as volatilidad,
       array_to_string(p.proconfig, ', ') as config
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname = 'admin_metricas_saas';

select has_function_privilege('anon', 'public.admin_metricas_saas()', 'execute') as anon_puede,
       has_function_privilege('authenticated', 'public.admin_metricas_saas()', 'execute') as authenticated_puede;

select to_regclass('public.planes')        as tabla_planes,
       to_regclass('public.suscripciones') as tabla_suscripciones,
       to_regclass('public.negocios')      as tabla_negocios,
       to_regclass('public.ventas')        as tabla_ventas,
       to_regclass('public.clientes')      as tabla_clientes,
       to_regclass('public.productos')     as tabla_productos;
