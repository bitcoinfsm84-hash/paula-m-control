-- ============================================================================
-- FASE 23 — REGISTRO DE ACCESOS PARA LA DUEÑA
-- ============================================================================
-- La dueña puede ver SOLO los accesos de soporte/impersonación dirigidos a su
-- propia cuenta. No puede leer el audit_log global ni datos de otros negocios.
-- ============================================================================

begin;

create or replace function public.mi_registro_accesos(p_limit int default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid    uuid := auth.uid();
    v_email  text;
    v_limit  int := greatest(1, least(coalesce(p_limit, 50), 100));
    v_eventos jsonb;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion', 'eventos', '[]'::jsonb);
    end if;

    select lower(btrim(u.email))
      into v_email
      from auth.users u
     where u.id = v_uid;

    if v_email is null then
        return jsonb_build_object('ok', true, 'eventos', '[]'::jsonb);
    end if;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', e.id,
                'creado_en', e.creado_en,
                'accion', e.accion,
                'actor_email', e.actor_email
            )
            order by e.creado_en desc
        ),
        '[]'::jsonb
    )
      into v_eventos
      from (
          select a.id, a.creado_en, a.accion, a.actor_email
            from public.audit_log a
           where a.accion in (
                     'impersonacion_inicio',
                     'impersonacion_fin',
                     'soporte_ver_cuenta'
                 )
             and a.entidad_email is not null
             and lower(btrim(a.entidad_email)) = v_email
           order by a.creado_en desc
           limit v_limit
      ) e;

    return jsonb_build_object('ok', true, 'eventos', v_eventos);
end;
$fn$;

comment on function public.mi_registro_accesos(int) is
    'Fase 23: eventos de soporte/impersonación dirigidos a la cuenta logueada. Sólo su propio email; no expone el audit_log global.';

revoke all on function public.mi_registro_accesos(int) from public;
revoke all on function public.mi_registro_accesos(int) from anon;
grant execute on function public.mi_registro_accesos(int) to authenticated;

notify pgrst, 'reload schema';

commit;
