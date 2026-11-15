-- ============================================================================
-- FASE 22 — ÚLTIMA ACTIVIDAD POR NEGOCIO (HEALTH SCORE)
-- ============================================================================
-- Devuelve negocio_id + última actividad (venta, recarga o alta del negocio).
-- Sólo superadmin. No expone clientes ni datos personales.
-- ============================================================================

begin;

create or replace function public.admin_negocios_salud()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocios jsonb;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin', 'negocios', '[]'::jsonb);
    end if;

    select jsonb_agg(
               jsonb_build_object(
                   'negocio_id', n.id,
                   'ultima_actividad',
                   greatest(
                       n.creado_en,
                       coalesce(
                           (select max(v.created_at::timestamptz)
                              from public.ventas v
                             where v.negocio_id = n.id),
                           n.creado_en
                       ),
                       coalesce(
                           (select max(b.creado_en)
                              from public.billetera_movimientos b
                             where b.negocio_id = n.id),
                           n.creado_en
                       )
                   )
               )
               order by n.creado_en, n.id
           )
      into v_negocios
      from public.negocios n;

    return jsonb_build_object('ok', true, 'negocios', coalesce(v_negocios, '[]'::jsonb));
end;
$fn$;

comment on function public.admin_negocios_salud() is
    'Fase 22: última actividad agregada por negocio para el semáforo de salud. Sólo superadmin.';

revoke all on function public.admin_negocios_salud() from public;
revoke all on function public.admin_negocios_salud() from anon;
grant execute on function public.admin_negocios_salud() to authenticated;

notify pgrst, 'reload schema';

commit;
