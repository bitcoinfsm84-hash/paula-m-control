-- ============================================================================
-- Fase 84 · Estado y notas de las solicitudes de acceso (superadmin)
--
-- La tabla ya tiene `estado`, `notas` y `actualizado_en` (Fase 75). Falta la
-- RPC de escritura: hasta hoy `/superadmin/solicitudes` es solo lectura.
--
--   actualizar_solicitud_acceso(id, estado, notas) -> superadmin
--
-- `p_notas is null` conserva las notas; `''` las borra. `p_estado null`
-- conserva el estado. Devuelve el estado/notas efectivos para confirmar la UI.
-- SIN datos personales nuevos, sin historial por fila. IDEMPOTENTE.
-- ============================================================================

create or replace function public.actualizar_solicitud_acceso(
    p_id     uuid,
    p_estado text default null,
    p_notas  text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_estado       text := nullif(lower(btrim(coalesce(p_estado, ''))), '');
    v_notas        text := nullif(btrim(coalesce(p_notas, '')), '');
    v_estado_final text;
    v_notas_final  text;
begin
    if not public.es_superadmin() then
        raise exception 'Solo superadmin' using errcode = '42501';
    end if;

    if p_id is null then
        return jsonb_build_object('ok', false, 'motivo', 'id');
    end if;

    if v_estado is not null
       and v_estado not in ('nuevo', 'contactado', 'convertido', 'descartado') then
        return jsonb_build_object('ok', false, 'motivo', 'estado');
    end if;

    if char_length(coalesce(v_notas, '')) > 500 then
        return jsonb_build_object('ok', false, 'motivo', 'notas');
    end if;

    update public.solicitudes_acceso s
       set estado         = coalesce(v_estado, s.estado),
           notas          = case when p_notas is null then s.notas else v_notas end,
           actualizado_en = timezone('utc'::text, now())
     where s.id = p_id
    returning s.estado, s.notas into v_estado_final, v_notas_final;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    return jsonb_build_object(
        'ok', true,
        'estado', v_estado_final,
        'notas', v_notas_final
    );
end;
$fn$;

revoke all on function public.actualizar_solicitud_acceso(uuid, text, text) from public;
grant execute on function public.actualizar_solicitud_acceso(uuid, text, text) to authenticated;

comment on function public.actualizar_solicitud_acceso(uuid, text, text) is
    'Fase 84: cambia estado y/o notas de una solicitud de acceso; sólo superadmin.';

notify pgrst, 'reload schema';
