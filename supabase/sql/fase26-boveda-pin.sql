-- ============================================================================
-- FASE 26 — BÓVEDA DE CONTABILIDAD (PIN + BIOMETRÍA)
-- ============================================================================
-- El PIN se guarda hasheado con bcrypt (pgcrypto). Nunca en texto plano.
-- ============================================================================

begin;

create extension if not exists pgcrypto;

alter table public.negocios
    add column if not exists pin_seguridad text;

comment on column public.negocios.pin_seguridad is
    'Hash bcrypt del PIN de la Bóveda de Contabilidad. NULL = todavía no configurado.';

-- ----------------------------------------------------------------------------
-- Estado del PIN (para saber si mostrar "crear" o "desbloquear").
-- ----------------------------------------------------------------------------
create or replace function public.estado_pin_seguridad()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_negocio uuid;
    v_pin text;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select n.id, n.pin_seguridad
      into v_negocio, v_pin
      from public.negocios n
      join public.miembros_negocio m
        on m.negocio_id = n.id
       and m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo
     order by n.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    return jsonb_build_object(
        'ok', true,
        'has_pin', v_pin is not null
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Crear/actualizar PIN (solo dueña/admin).
-- ----------------------------------------------------------------------------
create or replace function public.actualizar_pin_seguridad(p_nuevo_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_negocio uuid;
    v_pin text := btrim(coalesce(p_nuevo_pin, ''));
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    if v_pin !~ '^[0-9]{4,6}$' then
        return jsonb_build_object('ok', false, 'motivo', 'pin_invalido');
    end if;

    select n.id into v_negocio
      from public.negocios n
      join public.miembros_negocio m
        on m.negocio_id = n.id
       and m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo
     order by n.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    update public.negocios
       set pin_seguridad = crypt(v_pin, gen_salt('bf')),
           actualizado_en = timezone('utc'::text, now())
     where id = v_negocio;

    return jsonb_build_object('ok', true);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Verificar PIN.
-- ----------------------------------------------------------------------------
create or replace function public.verificar_pin_seguridad(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_negocio uuid;
    v_hash text;
    v_pin text := btrim(coalesce(p_pin, ''));
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select n.id, n.pin_seguridad
      into v_negocio, v_hash
      from public.negocios n
      join public.miembros_negocio m
        on m.negocio_id = n.id
       and m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo
     order by n.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    if v_hash is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_pin');
    end if;

    if v_pin !~ '^[0-9]{4,6}$' then
        return jsonb_build_object('ok', false, 'motivo', 'pin_invalido');
    end if;

    if crypt(v_pin, v_hash) = v_hash then
        return jsonb_build_object('ok', true, 'valido', true);
    end if;

    return jsonb_build_object('ok', false, 'motivo', 'pin_incorrecto', 'valido', false);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Datos mínimos para recuperación por email.
-- La dueña autenticada obtiene su propio email; el frontend dispara el envío
-- de Supabase Auth y luego permite definir un nuevo PIN.
-- ----------------------------------------------------------------------------
create or replace function public.email_recuperacion_pin()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_email text;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select u.email into v_email
      from auth.users u
     where u.id = v_self;

    if v_email is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_email');
    end if;

    return jsonb_build_object('ok', true, 'email', v_email);
end;
$fn$;

revoke all on function public.estado_pin_seguridad() from public;
revoke all on function public.actualizar_pin_seguridad(text) from public;
revoke all on function public.verificar_pin_seguridad(text) from public;
revoke all on function public.email_recuperacion_pin() from public;

grant execute on function public.estado_pin_seguridad() to authenticated;
grant execute on function public.actualizar_pin_seguridad(text) to authenticated;
grant execute on function public.verificar_pin_seguridad(text) to authenticated;
grant execute on function public.email_recuperacion_pin() to authenticated;

notify pgrst, 'reload schema';

commit;
