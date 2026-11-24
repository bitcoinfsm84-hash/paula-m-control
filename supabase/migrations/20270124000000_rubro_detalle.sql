-- ============================================================================
-- Fase 79 · Detalle libre del rubro "Otro" en la solicitud de acceso
--
-- El formulario de /registro agrega un campo cuando se elige "Otro" (kiosco,
-- bebidas, ferretería…). La tabla mantiene el rubro normalizado y guarda el
-- detalle aparte. La función nueva envuelve a la existente para no romper el
-- contrato anterior; si la Fase 79 no está, el cliente manda "otro" y sigue.
-- Idempotente.
-- ============================================================================

alter table public.solicitudes_acceso
  add column if not exists rubro_detalle text;

create or replace function public.registrar_solicitud_acceso_detalle(
  p_nombre text,
  p_whatsapp text,
  p_negocio_nombre text,
  p_rubro text,
  p_equipo text,
  p_trabajo_actual text[],
  p_origen text,
  p_rubro_detalle text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_respuesta jsonb;
  v_detalle text := nullif(btrim(coalesce(p_rubro_detalle, '')), '');
  v_id uuid;
begin
  if coalesce(p_rubro, '') <> 'otro' then
    return public.registrar_solicitud_acceso(
      p_nombre,
      p_whatsapp,
      p_negocio_nombre,
      p_rubro,
      p_equipo,
      p_trabajo_actual,
      p_origen
    );
  end if;

  if v_detalle is null or char_length(v_detalle) < 2 or char_length(v_detalle) > 60 then
    return jsonb_build_object('ok', false, 'motivo', 'rubro_detalle');
  end if;

  v_respuesta := public.registrar_solicitud_acceso(
    p_nombre,
    p_whatsapp,
    p_negocio_nombre,
    p_rubro,
    p_equipo,
    p_trabajo_actual,
    p_origen
  );

  if coalesce((v_respuesta ->> 'ok')::boolean, false) = true then
    v_id := nullif(v_respuesta ->> 'id', '')::uuid;
    if v_id is not null then
      update public.solicitudes_acceso
         set rubro_detalle = v_detalle
       where id = v_id;
    end if;
  end if;

  return v_respuesta;
end;
$$;

revoke all on function public.registrar_solicitud_acceso_detalle(
  text, text, text, text, text, text[], text, text
) from public;
grant execute on function public.registrar_solicitud_acceso_detalle(
  text, text, text, text, text, text[], text, text
) to anon, authenticated;

comment on column public.solicitudes_acceso.rubro_detalle is
  'Detalle libre cuando rubro = otro (kiosco, bebidas, ferretería…).';

notify pgrst, 'reload schema';
