-- ============================================================================
-- FASE 21 — ACTIVIDAD RECIENTE PARA EL SUPERADMIN
-- ============================================================================
-- Devuelve los últimos movimientos de negocios, billetera y ventas.
-- Solo superadmin. No expone datos personales de clientas: los eventos de venta
-- muestran negocio + monto, no nombre de la clienta.
-- ============================================================================

begin;

create or replace function public.admin_actividad_reciente(p_limit int default 6)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_limit int := greatest(1, least(coalesce(p_limit, 6), 20));
    v_eventos jsonb;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin', 'eventos', '[]'::jsonb);
    end if;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', e.id,
                'tipo', e.tipo,
                'titulo', e.titulo,
                'detalle', e.detalle,
                'monto', e.monto,
                'fecha', e.fecha
            )
            order by e.fecha desc
        ),
        '[]'::jsonb
    )
      into v_eventos
      from (
          select n.id, 'negocio'::text as tipo,
                 n.nombre_negocio as titulo,
                 'Nuevo negocio registrado'::text as detalle,
                 null::numeric as monto,
                 n.creado_en as fecha
            from public.negocios n
          union all
          select b.id,
                 'billetera'::text as tipo,
                 coalesce(n.nombre_negocio, 'Negocio') as titulo,
                 case b.tipo
                     when 'recarga' then 'Recarga de billetera'
                     else 'Movimiento de billetera'
                 end as detalle,
                 b.monto,
                 b.creado_en as fecha
            from public.billetera_movimientos b
            left join public.negocios n on n.id = b.negocio_id
          union all
          select v.id,
                 'venta'::text as tipo,
                 coalesce(n.nombre_negocio, 'Negocio') as titulo,
                 'Venta procesada'::text as detalle,
                 v.total,
                 v.created_at as fecha
            from public.ventas v
            left join public.negocios n on n.id = v.negocio_id
         order by fecha desc
         limit v_limit
      ) e;

    return jsonb_build_object('ok', true, 'eventos', v_eventos);
end;
$fn$;

comment on function public.admin_actividad_reciente(int) is
    'Fase 21: últimos eventos agregados (negocios, billetera y ventas) para el feed del superadmin. Sin datos personales de clientas.';

revoke all on function public.admin_actividad_reciente(int) from public;
revoke all on function public.admin_actividad_reciente(int) from anon;
grant execute on function public.admin_actividad_reciente(int) to authenticated;

notify pgrst, 'reload schema';

commit;
