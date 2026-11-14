-- ============================================================================
-- PAULA M CONTROL — FASE 3: EQUIPO E INVITACIONES
-- ============================================================================
-- Archivo: supabase/sql/fase3-equipo-invitaciones.sql
-- Copia formal (idéntica): supabase/migrations/20261117000000_equipo_invitaciones.sql
--
-- QUÉ HACE (aditivo puro, sobre una base que YA tiene Fase 1 + Fase 2.1):
--   Expone 3 RPC SECURITY DEFINER para que el panel privado pueda gestionar el
--   equipo de un negocio SIN que el cliente pueda leer auth.users (el email de
--   otra cuenta solo se puede resolver del lado servidor).
--
--   RPC 1: public.invitar_miembro(p_email text, p_rol text default 'empleado')
--     Invita a una cuenta EXISTENTE (que ya entró con Google alguna vez) al
--     negocio del admin que llama. No permite invitar como 'admin', ni invitar
--     al dueño, ni degradar a un admin existente. Reactiva invitaciones viejas.
--
--   RPC 2: public.equipo_negocio()
--     Lista el equipo del negocio que gestiona el caller (dueño o admin
--     activo): email, nombre, rol, activo, creado_en y es_dueno. Incluye
--     inactivos (la UI muestra el estado).
--
--   RPC 3: public.cambiar_estado_miembro(p_usuario_id uuid, p_activo boolean)
--     Activa/desactiva (soft delete: NO borra la fila) a un miembro del
--     negocio. No permite desactivar al dueño ni a uno mismo.
--
-- QUIÉN PUEDE LLAMARLAS
--   Solo `authenticated` (NO anon). Revocadas de PUBLIC.
--   El negocio se resuelve así: where dueno_id = auth.uid() (el más antiguo) o,
--   si no, donde es miembro ACTIVO con rol 'admin' (el más antiguo).
--   Una empleada/revendedora recibe {ok:false, motivo:'no_admin'}; una cuenta
--   sin negocio recibe {ok:false, motivo:'sin_negocio'}.
--
-- CONTRATO JSON (exacto; la UI está programada contra esto)
--   invitar_miembro →
--     { "ok": true, "motivo": "invitado"|"actualizado",
--       "negocio_id": "...", "usuario_id": "...", "email": "...", "rol": "..." }
--     { "ok": false, "motivo": "sin_sesion"|"email_invalido"|"rol_invalido"|
--       "sin_negocio"|"no_admin"|"no_existe"|"es_dueno"|"es_admin"|
--       "error", "detalle": "..." }   (detalle solo si motivo = error)
--
--   equipo_negocio →
--     { "ok": true, "negocio_id": "...", "nombre_negocio": "...",
--       "dueno_id": "...",
--       "miembros": [ { "usuario_id": "...", "email": "...", "nombre": "...",
--                       "rol": "admin"|"empleado"|"revendedor",
--                       "activo": true, "creado_en": "...",
--                       "es_dueno": true } ] }
--     { "ok": false, "motivo": "sin_sesion"|"sin_negocio"|"no_admin"|"error",
--       "detalle": "..." }
--     Orden: dueño primero, después por creado_en ascendente.
--
--   cambiar_estado_miembro →
--     { "ok": true, "motivo": "actualizado", "negocio_id": "...",
--       "usuario_id": "...", "activo": true }
--     { "ok": false, "motivo": "sin_sesion"|"sin_negocio"|"no_admin"|
--       "no_miembro"|"es_dueno"|"es_yo"|"error", "detalle": "..." }
--
-- SEGURIDAD
--   * No expone `pin_contabilidad`, clientes, ventas ni datos de otras cuentas.
--   * Emails SOLO de miembros del negocio que el admin gestiona.
--
-- IDEMPOTENTE: CREATE OR REPLACE + GRANT/REVOKE. No borra ni modifica datos.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. HELPER INTERNO: resolver el negocio "gestionable" por el caller
-- ----------------------------------------------------------------------------
-- Devuelve:
--   { ok:true, negocio_id, dueno_id, nombre_negocio }
--   { ok:false, motivo:'sin_sesion' | 'sin_negocio' | 'no_admin' }
-- Es el dueño (el negocio más antiguo con dueno_id = auth.uid()) o, si no, el
-- negocio más antiguo donde es miembro ACTIVO con rol 'admin'. Si tiene
-- membresías activas pero ninguna admin → no_admin. Si no tiene nada → sin_negocio.
create or replace function public.f3_negocio_gestionable()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid        uuid := auth.uid();
    v_negocio_id uuid;
    v_dueno_id   uuid;
    v_nombre     text;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    -- 1.1 ¿Es dueño de algún negocio? (el más antiguo)
    select n.id, n.dueno_id, n.nombre_negocio
      into v_negocio_id, v_dueno_id, v_nombre
      from public.negocios n
     where n.dueno_id = v_uid
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_id is not null then
        return jsonb_build_object(
            'ok', true,
            'negocio_id', v_negocio_id,
            'dueno_id', v_dueno_id,
            'nombre_negocio', v_nombre
        );
    end if;

    -- 1.2 ¿Es miembro ACTIVO con rol admin? (el más antiguo)
    select n.id, n.dueno_id, n.nombre_negocio
      into v_negocio_id, v_dueno_id, v_nombre
      from public.miembros_negocio m
      join public.negocios n on n.id = m.negocio_id
     where m.usuario_id = v_uid
       and m.activo
       and m.rol = 'admin'
     order by m.creado_en, n.id
     limit 1;

    if v_negocio_id is not null then
        return jsonb_build_object(
            'ok', true,
            'negocio_id', v_negocio_id,
            'dueno_id', v_dueno_id,
            'nombre_negocio', v_nombre
        );
    end if;

    -- 1.3 Tiene alguna membresía activa pero no es admin → no_admin.
    if exists (
        select 1
          from public.miembros_negocio m
         where m.usuario_id = v_uid
           and m.activo
    ) then
        return jsonb_build_object('ok', false, 'motivo', 'no_admin');
    end if;

    -- 1.4 Cuenta sin negocio (nueva o con membresía inactiva) → sin_negocio.
    return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
end;
$fn$;

comment on function public.f3_negocio_gestionable() is
    'Helper interno de Fase 3: negocio que el usuario actual puede gestionar (dueño o admin activo) con su motivo si no hay.';

-- ----------------------------------------------------------------------------
-- 2. RPC: invitar_miembro
-- ----------------------------------------------------------------------------
create or replace function public.invitar_miembro(
    p_email text,
    p_rol   text default 'empleado'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid          uuid := auth.uid();
    v_email        text;
    v_rol          text;
    v_gestion      jsonb;
    v_negocio_id   uuid;
    v_dueno_id     uuid;
    v_target_id    uuid;
    v_target_email text;
    v_rol_actual   public.rol_negocio;
begin
    -- 2.1 Sesión.
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    -- 2.2 Email: trim + lower + forma mínima (algo@algo.algo).
    v_email := lower(btrim(coalesce(p_email, '')));
    if v_email = ''
       or position('@' in v_email) = 0
       or position('.' in substring(v_email from position('@' in v_email) + 1)) = 0
    then
        return jsonb_build_object('ok', false, 'motivo', 'email_invalido');
    end if;

    -- 2.3 Rol permitido por invitación (admin NO se invita por acá).
    v_rol := lower(btrim(coalesce(p_rol, 'empleado')));
    if v_rol not in ('empleado', 'revendedor') then
        return jsonb_build_object('ok', false, 'motivo', 'rol_invalido');
    end if;

    -- 2.4 Negocio gestionable por el caller.
    v_gestion := public.f3_negocio_gestionable();
    if (v_gestion->>'ok')::boolean is not true then
        return v_gestion;
    end if;
    v_negocio_id := (v_gestion->>'negocio_id')::uuid;
    v_dueno_id   := (v_gestion->>'dueno_id')::uuid;

    -- 2.5 Resolver la cuenta destino en auth.users (solo server-side).
    select u.id, u.email
      into v_target_id, v_target_email
      from auth.users u
     where lower(btrim(u.email)) = v_email
     order by u.created_at, u.id
     limit 1;

    if v_target_id is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    -- 2.6 No se invita al dueño del negocio.
    if v_target_id = v_dueno_id then
        return jsonb_build_object('ok', false, 'motivo', 'es_dueno');
    end if;

    -- 2.7 ¿Ya es miembro?
    select m.rol
      into v_rol_actual
      from public.miembros_negocio m
     where m.negocio_id = v_negocio_id
       and m.usuario_id = v_target_id;

    if v_rol_actual is not null then
        -- No degradar a un admin que no es el dueño.
        if v_rol_actual = 'admin' then
            return jsonb_build_object('ok', false, 'motivo', 'es_admin');
        end if;

        update public.miembros_negocio m
           set rol = v_rol::public.rol_negocio,
               activo = true,
               actualizado_en = timezone('utc'::text, now())
         where m.negocio_id = v_negocio_id
           and m.usuario_id = v_target_id;

        return jsonb_build_object(
            'ok', true,
            'motivo', 'actualizado',
            'negocio_id', v_negocio_id,
            'usuario_id', v_target_id,
            'email', v_target_email,
            'rol', v_rol
        );
    end if;

    -- 2.8 Alta nueva.
    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    values (v_negocio_id, v_target_id, v_rol::public.rol_negocio, true);

    return jsonb_build_object(
        'ok', true,
        'motivo', 'invitado',
        'negocio_id', v_negocio_id,
        'usuario_id', v_target_id,
        'email', v_target_email,
        'rol', v_rol
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.invitar_miembro(text, text) is
    'Fase 3: invita (o actualiza/reactiva) a una cuenta existente como empleado o revendedor del negocio del admin que llama. No permite admin, dueño ni degradar admins.';

-- ----------------------------------------------------------------------------
-- 3. RPC: equipo_negocio
-- ----------------------------------------------------------------------------
create or replace function public.equipo_negocio()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_gestion    jsonb;
    v_negocio_id uuid;
    v_dueno_id   uuid;
    v_nombre     text;
    v_miembros   jsonb;
begin
    if auth.uid() is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_gestion := public.f3_negocio_gestionable();
    if (v_gestion->>'ok')::boolean is not true then
        return v_gestion;
    end if;

    v_negocio_id := (v_gestion->>'negocio_id')::uuid;
    v_dueno_id   := (v_gestion->>'dueno_id')::uuid;
    v_nombre     := v_gestion->>'nombre_negocio';

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'usuario_id', m.usuario_id,
                       'email',      u.email,
                       'nombre',     coalesce(
                                         nullif(btrim(p.nombre), ''),
                                         nullif(split_part(coalesce(u.email, ''), '@', 1), '')
                                     ),
                       'rol',        m.rol,
                       'activo',     m.activo,
                       'creado_en',  m.creado_en,
                       'es_dueno',   (m.usuario_id = v_dueno_id)
                   )
                   order by (m.usuario_id = v_dueno_id) desc, m.creado_en, m.usuario_id
               ),
               '[]'::jsonb
           )
      into v_miembros
      from public.miembros_negocio m
      join auth.users u on u.id = m.usuario_id
      left join public.profiles p on p.id = m.usuario_id
     where m.negocio_id = v_negocio_id;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_negocio_id,
        'nombre_negocio', v_nombre,
        'dueno_id', v_dueno_id,
        'miembros', v_miembros
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.equipo_negocio() is
    'Fase 3: lista el equipo del negocio que gestiona el usuario (dueño o admin): email, nombre, rol, activo, creado_en y es_dueno. Incluye inactivos; no expone datos privados.';

-- ----------------------------------------------------------------------------
-- 4. RPC: cambiar_estado_miembro
-- ----------------------------------------------------------------------------
create or replace function public.cambiar_estado_miembro(
    p_usuario_id uuid,
    p_activo     boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid        uuid := auth.uid();
    v_gestion    jsonb;
    v_negocio_id uuid;
    v_dueno_id   uuid;
    v_rol_actual public.rol_negocio;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    if p_activo is null then
        return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', 'p_activo es obligatorio');
    end if;

    v_gestion := public.f3_negocio_gestionable();
    if (v_gestion->>'ok')::boolean is not true then
        return v_gestion;
    end if;

    v_negocio_id := (v_gestion->>'negocio_id')::uuid;
    v_dueno_id   := (v_gestion->>'dueno_id')::uuid;

    -- 4.1 El dueño no se puede desactivar (sí se puede "re-activar" por si acaso).
    if p_usuario_id = v_dueno_id and p_activo = false then
        return jsonb_build_object('ok', false, 'motivo', 'es_dueno');
    end if;

    -- 4.2 Nadie se desactiva a sí mismo.
    if p_usuario_id = v_uid and p_activo = false then
        return jsonb_build_object('ok', false, 'motivo', 'es_yo');
    end if;

    -- 4.3 El target tiene que ser miembro (activo o inactivo) del negocio.
    select m.rol
      into v_rol_actual
      from public.miembros_negocio m
     where m.negocio_id = v_negocio_id
       and m.usuario_id = p_usuario_id;

    if v_rol_actual is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_miembro');
    end if;

    update public.miembros_negocio m
       set activo = p_activo,
           actualizado_en = timezone('utc'::text, now())
     where m.negocio_id = v_negocio_id
       and m.usuario_id = p_usuario_id;

    return jsonb_build_object(
        'ok', true,
        'motivo', 'actualizado',
        'negocio_id', v_negocio_id,
        'usuario_id', p_usuario_id,
        'activo', p_activo
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.cambiar_estado_miembro(uuid, boolean) is
    'Fase 3: activa/desactiva (soft delete) a un miembro del negocio. No permite desactivar al dueño ni a uno mismo. No borra filas.';

-- ----------------------------------------------------------------------------
-- 5. PERMISOS: solo `authenticated` (anon NO puede llamar estas RPC)
-- ----------------------------------------------------------------------------
revoke all on function public.f3_negocio_gestionable() from public;
revoke all on function public.invitar_miembro(text, text) from public;
revoke all on function public.equipo_negocio() from public;
revoke all on function public.cambiar_estado_miembro(uuid, boolean) from public;

grant execute on function public.invitar_miembro(text, text) to authenticated;
grant execute on function public.equipo_negocio() to authenticated;
grant execute on function public.cambiar_estado_miembro(uuid, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- 6. CIERRE
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- DIAGNÓSTICO (solo lectura)
-- ============================================================================
select 'FASE 3 — EQUIPO E INVITACIONES COMPLETA' as resultado;

-- Las 3 RPC (y el helper interno) existen con la firma esperada.
select p.proname,
       pg_get_function_identity_arguments(p.oid) as argumentos,
       p.prosecdef as security_definer,
       array_to_string(p.proconfig, ', ') as config
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in (
        'invitar_miembro',
        'equipo_negocio',
        'cambiar_estado_miembro',
        'f3_negocio_gestionable'
   )
 order by p.proname;

-- Quién puede ejecutar cada RPC (debe ser solo authenticated).
select p.proname,
       has_function_privilege('anon', p.oid, 'execute')          as anon_puede,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_puede
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('invitar_miembro', 'equipo_negocio', 'cambiar_estado_miembro')
 order by p.proname;

-- Miembros por negocio con email/rol/activo (diagnóstico del panel de equipo).
select n.nombre_negocio,
       u.email,
       m.rol,
       m.activo,
       (m.usuario_id = n.dueno_id) as es_dueno,
       m.creado_en
  from public.miembros_negocio m
  join public.negocios n on n.id = m.negocio_id
  join auth.users u on u.id = m.usuario_id
 order by n.creado_en, (m.usuario_id = n.dueno_id) desc, m.creado_en;
