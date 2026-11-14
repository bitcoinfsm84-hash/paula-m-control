-- ============================================================================
-- FASE 6: INVITACIONES POR LINK Y WHATSAPP
-- ============================================================================
-- Archivo: supabase/sql/fase6-invitaciones-link.sql
-- Copia formal (idéntica): supabase/migrations/20261120000000_invitaciones_link.sql
--
-- QUÉ HACE
--   1. Crea `invitaciones_pendientes` (token único por negocio/email) para
--      invitar a personas que TODAVÍA NO tienen cuenta de Google.
--   2. Reemplaza `invitar_miembro`:
--        - correo existente  → mismo comportamiento de siempre (Fases 3/4);
--        - correo inexistente → crea/refresca la invitación y devuelve
--          `token` + `link_invitacion` para mandar por WhatsApp.
--   3. Crea `aceptar_invitacion(p_token)` (con token o por email logueado) para
--      vincular la cuenta al negocio y marcar la invitación como usada.
--   4. Crea `invitaciones_negocio()` para que la dueña vea los links sin usar.
--
-- CONFIGURACIÓN DEL LINK
--   Por defecto: https://paula-m-control-app.vercel.app/invitacion/<token>
--   Para cambiarlo:
--     alter database postgres set app.public_url = 'https://tu-app.vercel.app';
--   (o `alter role authenticator set app.public_url = ...`). El frontend igual
--   prioriza window.location.origin, así funciona en localhost sin tocar la DB.
--
-- DEPENDE DE
--   Fase 1 (multi-tenant), Fase 3 (equipo), Fase 4 (planes/trial).
-- ============================================================================

begin;

-- ============================================================================
-- 1. TABLA invitaciones_pendientes
-- ============================================================================
create table if not exists public.invitaciones_pendientes (
    id          uuid primary key default gen_random_uuid(),
    negocio_id  uuid not null references public.negocios(id) on delete cascade,
    email       text not null,
    rol         public.rol_negocio not null default 'empleado',
    token       uuid not null default gen_random_uuid(),
    creado_por  uuid not null default auth.uid() references auth.users(id) on delete cascade,
    creado_en   timestamptz not null default timezone('utc'::text, now()),
    usado       boolean not null default false,
    usado_en    timestamptz,
    usado_por   uuid references auth.users(id) on delete set null,
    constraint invitaciones_pendientes_rol_check check (rol in ('empleado', 'revendedor')),
    constraint invitaciones_pendientes_token_key unique (token)
);

-- Defensivo: si alguien creó la tabla a mano sin alguna columna.
alter table public.invitaciones_pendientes
    add column if not exists usado_en timestamptz,
    add column if not exists usado_por uuid references auth.users(id) on delete set null;

comment on table public.invitaciones_pendientes is
    'Invitaciones por link para personas sin cuenta. El token es el link público; se marca usado al aceptar.';
comment on column public.invitaciones_pendientes.token is
    'UUID único del link /invitacion/<token>. Reinvitar rota el token.';
comment on column public.invitaciones_pendientes.usado is
    'false hasta que la persona acepta la invitación.';

-- Una sola invitación activa por negocio+email; permite re-invitar rotando token.
create unique index if not exists idx_f6_inv_pend_activa
    on public.invitaciones_pendientes (negocio_id, lower(email))
    where not usado;

create index if not exists idx_f6_inv_pend_email
    on public.invitaciones_pendientes (lower(email))
    where not usado;

-- ============================================================================
-- 2. RLS: solo el admin del negocio (o superadmin) lee
-- ============================================================================
alter table public.invitaciones_pendientes enable row level security;

drop policy if exists f6_inv_pend_select on public.invitaciones_pendientes;
create policy f6_inv_pend_select
    on public.invitaciones_pendientes
    for select
    to authenticated
    using (
        public.es_admin_negocio(negocio_id)
        or public.es_superadmin()
    );

revoke all on table public.invitaciones_pendientes from anon;
revoke insert, update, delete on table public.invitaciones_pendientes from authenticated;
grant select on table public.invitaciones_pendientes to authenticated;

-- ============================================================================
-- 3. LINK PÚBLICO
-- ============================================================================
create or replace function public.f6_link_invitacion(p_token uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select coalesce(
               nullif(btrim(current_setting('app.public_url', true)), ''),
               'https://paula-m-control-app.vercel.app'
           ) || '/invitacion/' || p_token::text;
$fn$;

comment on function public.f6_link_invitacion(uuid) is
    'Link público de una invitación. Base configurable con app.public_url.';

revoke all on function public.f6_link_invitacion(uuid) from public;
revoke all on function public.f6_link_invitacion(uuid) from anon, authenticated;

-- ============================================================================
-- 4. CUPO DEL PLAN (helper interno)
-- ============================================================================
-- Devuelve cuántos lugares quedan para el rol:
--   limite del plan - miembros activos (- invitaciones pendientes, si se pide).
-- `p_excluir_usuario` sirve para no contar a la persona que ya es miembro;
-- `p_excluir_email` para no contar la invitación que se está refrescando.
create or replace function public.f6_cupo(
    p_negocio_id uuid,
    p_rol text,
    p_excluir_usuario uuid default null,
    p_excluir_email text default null,
    p_contar_pendientes boolean default false
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_susc   public.suscripciones%rowtype;
    v_limite integer;
    v_usados integer;
    v_pend   integer := 0;
begin
    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);

    select case when p_rol = 'empleado'
                then coalesce(p.limite_empleados, 0)
                else coalesce(p.limite_revendedores, 0)
           end
      into v_limite
      from public.planes p
     where p.id = v_susc.plan_id;

    select count(*)
      into v_usados
      from public.miembros_negocio m
     where m.negocio_id = p_negocio_id
       and m.activo
       and m.rol = p_rol::public.rol_negocio
       and (p_excluir_usuario is null or m.usuario_id <> p_excluir_usuario);

    if p_contar_pendientes then
        select count(*)
          into v_pend
          from public.invitaciones_pendientes i
         where i.negocio_id = p_negocio_id
           and not i.usado
           and i.rol = p_rol::public.rol_negocio
           and (p_excluir_email is null
                or lower(i.email) <> lower(p_excluir_email));
    end if;

    return v_limite - v_usados - v_pend;
end;
$fn$;

comment on function public.f6_cupo(uuid, text, uuid, text, boolean) is
    'Lugares libres del plan para un rol (miembros activos + pendientes opcionales).';

revoke all on function public.f6_cupo(uuid, text, uuid, text, boolean) from public;
revoke all on function public.f6_cupo(uuid, text, uuid, text, boolean) from anon, authenticated;

-- ============================================================================
-- 5. invitar_miembro: mismo contrato + invitación por link
-- ============================================================================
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
    v_uid            uuid := auth.uid();
    v_email          text;
    v_rol            text;
    v_gestion        jsonb;
    v_negocio_id     uuid;
    v_dueno_id       uuid;
    v_negocio_nombre text;
    v_target_id      uuid;
    v_target_email   text;
    v_rol_actual     public.rol_negocio;
    v_activo_actual  boolean;
    v_susc           public.suscripciones%rowtype;
    v_limite_emp     integer;
    v_limite_rev     integer;
    v_limite         integer;
    v_usados         bigint;
    v_cupo           integer;
    v_pend_id        uuid;
    v_token          uuid;
    v_link           text;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_email := lower(btrim(coalesce(p_email, '')));
    if v_email = ''
       or position('@' in v_email) = 0
       or position('.' in substring(v_email from position('@' in v_email) + 1)) = 0
    then
        return jsonb_build_object('ok', false, 'motivo', 'email_invalido');
    end if;

    v_rol := lower(btrim(coalesce(p_rol, 'empleado')));
    if v_rol not in ('empleado', 'revendedor') then
        return jsonb_build_object('ok', false, 'motivo', 'rol_invalido');
    end if;

    v_gestion := public.f3_negocio_gestionable();
    if (v_gestion->>'ok')::boolean is not true then
        return v_gestion;
    end if;
    v_negocio_id := (v_gestion->>'negocio_id')::uuid;
    v_dueno_id   := (v_gestion->>'dueno_id')::uuid;

    select nb.nombre_negocio
      into v_negocio_nombre
      from public.negocios nb
     where nb.id = v_negocio_id;

    select u.id, u.email
      into v_target_id, v_target_email
      from auth.users u
     where lower(btrim(u.email)) = v_email
     order by u.created_at, u.id
     limit 1;

    -- ------------------------------------------------------------------
    -- 5.1 Correo SIN cuenta: invitación por link
    -- ------------------------------------------------------------------
    if v_target_id is null then
        v_cupo := public.f6_cupo(
            v_negocio_id, v_rol, null, v_email, true
        );

        if v_cupo <= 0 then
            if v_rol = 'empleado' then
                return jsonb_build_object(
                    'ok', false,
                    'motivo', 'limite_empleados',
                    'detalle', 'El plan no tiene más lugares para empleadas (contando invitaciones pendientes).'
                );
            end if;
            return jsonb_build_object(
                'ok', false,
                'motivo', 'limite_revendedores',
                'detalle', 'El plan no tiene más lugares para revendedoras (contando invitaciones pendientes).'
            );
        end if;

        select i.id
          into v_pend_id
          from public.invitaciones_pendientes i
         where i.negocio_id = v_negocio_id
           and lower(i.email) = v_email
           and not i.usado
         order by i.creado_en desc, i.id
         limit 1
         for update;

        if v_pend_id is not null then
            update public.invitaciones_pendientes i
               set rol = v_rol::public.rol_negocio,
                   token = gen_random_uuid(),
                   creado_por = v_uid,
                   creado_en = timezone('utc'::text, now()),
                   usado = false,
                   usado_en = null,
                   usado_por = null
             where i.id = v_pend_id
             returning i.token into v_token;
        else
            insert into public.invitaciones_pendientes
                (negocio_id, email, rol, creado_por)
            values
                (v_negocio_id, v_email, v_rol::public.rol_negocio, v_uid)
            returning token into v_token;
        end if;

        v_link := public.f6_link_invitacion(v_token);

        return jsonb_build_object(
            'ok', true,
            'pendiente', true,
            'motivo', 'invitacion_pendiente',
            'negocio_id', v_negocio_id,
            'nombre_negocio', v_negocio_nombre,
            'email', v_email,
            'rol', v_rol,
            'token', v_token,
            'link_invitacion', v_link
        );
    end if;

    -- ------------------------------------------------------------------
    -- 5.2 Correo CON cuenta: comportamiento de siempre
    -- ------------------------------------------------------------------
    if v_target_id = v_dueno_id then
        return jsonb_build_object('ok', false, 'motivo', 'es_dueno');
    end if;

    select m.rol, m.activo
      into v_rol_actual, v_activo_actual
      from public.miembros_negocio m
     where m.negocio_id = v_negocio_id
       and m.usuario_id = v_target_id;

    if v_rol_actual = 'admin' then
        return jsonb_build_object('ok', false, 'motivo', 'es_admin');
    end if;

    if not (v_rol_actual is not null
            and coalesce(v_activo_actual, false)
            and v_rol_actual::text = v_rol)
    then
        v_susc := public.f4_asegurar_suscripcion(v_negocio_id);

        select p.limite_empleados, p.limite_revendedores
          into v_limite_emp, v_limite_rev
          from public.planes p
         where p.id = v_susc.plan_id;

        if v_rol = 'empleado' then
            v_limite := coalesce(v_limite_emp, 0);
        else
            v_limite := coalesce(v_limite_rev, 0);
        end if;

        select count(*)
          into v_usados
          from public.miembros_negocio m
         where m.negocio_id = v_negocio_id
           and m.activo
           and m.rol = v_rol::public.rol_negocio
           and m.usuario_id <> v_target_id;

        if v_usados >= v_limite then
            if v_rol = 'empleado' then
                return jsonb_build_object(
                    'ok', false,
                    'motivo', 'limite_empleados',
                    'detalle', format('El plan permite %s empleado(s) activo(s) (ya tenés %s).',
                                      v_limite, v_usados)
                );
            end if;
            return jsonb_build_object(
                'ok', false,
                'motivo', 'limite_revendedores',
                'detalle', format('El plan permite %s revendedor(es) activo(s) (ya tenés %s).',
                                  v_limite, v_usados)
            );
        end if;
    end if;

    if v_rol_actual is not null then
        update public.miembros_negocio m
           set rol = v_rol::public.rol_negocio,
               activo = true,
               actualizado_en = timezone('utc'::text, now())
         where m.negocio_id = v_negocio_id
           and m.usuario_id = v_target_id;

        -- Si había un link pendiente para este correo, queda obsoleto.
        update public.invitaciones_pendientes i
           set usado = true,
               usado_en = timezone('utc'::text, now()),
               usado_por = v_target_id
         where i.negocio_id = v_negocio_id
           and lower(i.email) = v_email
           and not i.usado;

        return jsonb_build_object(
            'ok', true,
            'motivo', 'actualizado',
            'negocio_id', v_negocio_id,
            'usuario_id', v_target_id,
            'email', v_target_email,
            'rol', v_rol
        );
    end if;

    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    values (v_negocio_id, v_target_id, v_rol::public.rol_negocio, true);

    update public.invitaciones_pendientes i
       set usado = true,
           usado_en = timezone('utc'::text, now()),
           usado_por = v_target_id
     where i.negocio_id = v_negocio_id
       and lower(i.email) = v_email
       and not i.usado;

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
    'Fase 6: invita a un miembro existente o genera un link de invitación si el correo no tiene cuenta.';

-- ============================================================================
-- 6. aceptar_invitacion(token opcional)
-- ============================================================================
create or replace function public.aceptar_invitacion(p_token uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid            uuid := auth.uid();
    v_email          text;
    v_inv            public.invitaciones_pendientes%rowtype;
    v_negocio_nombre text;
    v_rol_actual     public.rol_negocio;
    v_activo_actual  boolean;
    v_cupo           integer;
    v_ya_miembro     boolean := false;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select lower(btrim(u.email))
      into v_email
      from auth.users u
     where u.id = v_uid;

    if v_email is null or v_email = '' then
        v_email := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
    end if;

    if v_email is null or v_email = '' then
        return jsonb_build_object('ok', false, 'motivo', 'sin_email');
    end if;

    if p_token is not null then
        select i.*
          into v_inv
          from public.invitaciones_pendientes i
         where i.token = p_token;

        if not found then
            return jsonb_build_object('ok', false, 'motivo', 'token_invalido');
        end if;
        if v_inv.usado then
            return jsonb_build_object('ok', false, 'motivo', 'ya_usada');
        end if;
        if lower(btrim(v_inv.email)) <> v_email then
            return jsonb_build_object(
                'ok', false,
                'motivo', 'email_no_coincide',
                'detalle', 'La invitación es para otro correo.'
            );
        end if;
    else
        select i.*
          into v_inv
          from public.invitaciones_pendientes i
         where lower(i.email) = v_email
           and not i.usado
         order by i.creado_en desc, i.id
         limit 1
         for update;

        if not found then
            return jsonb_build_object('ok', false, 'motivo', 'sin_invitacion');
        end if;
    end if;

    select nb.nombre_negocio
      into v_negocio_nombre
      from public.negocios nb
     where nb.id = v_inv.negocio_id;

    if v_negocio_nombre is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    select m.rol, m.activo
      into v_rol_actual, v_activo_actual
      from public.miembros_negocio m
     where m.negocio_id = v_inv.negocio_id
       and m.usuario_id = v_uid;

    -- Ya es miembro activo con el mismo rol: solo se consume la invitación.
    if v_rol_actual is not null
       and coalesce(v_activo_actual, false)
       and v_rol_actual::text = v_inv.rol::text
    then
        update public.invitaciones_pendientes i
           set usado = true,
               usado_en = timezone('utc'::text, now()),
               usado_por = v_uid
         where i.id = v_inv.id;

        return jsonb_build_object(
            'ok', true,
            'negocio_id', v_inv.negocio_id,
            'nombre_negocio', v_negocio_nombre,
            'rol', v_inv.rol,
            'email', v_email,
            'ya_miembro', true
        );
    end if;

    v_cupo := public.f6_cupo(v_inv.negocio_id, v_inv.rol::text, v_uid, null, false);

    if v_cupo <= 0 then
        if v_inv.rol = 'empleado' then
            return jsonb_build_object(
                'ok', false,
                'motivo', 'limite_empleados',
                'detalle', 'El plan del negocio ya no tiene lugar para empleadas.'
            );
        end if;
        return jsonb_build_object(
            'ok', false,
            'motivo', 'limite_revendedores',
            'detalle', 'El plan del negocio ya no tiene lugar para revendedoras.'
        );
    end if;

    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    values (v_inv.negocio_id, v_uid, v_inv.rol, true)
    on conflict (negocio_id, usuario_id) do update
       set rol = excluded.rol,
           activo = true,
           actualizado_en = timezone('utc'::text, now());

    update public.invitaciones_pendientes i
       set usado = true,
           usado_en = timezone('utc'::text, now()),
           usado_por = v_uid
     where i.id = v_inv.id;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_inv.negocio_id,
        'nombre_negocio', v_negocio_nombre,
        'rol', v_inv.rol,
        'email', v_email,
        'ya_miembro', v_ya_miembro
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.aceptar_invitacion(uuid) is
    'Fase 6: acepta una invitación por token o la pendiente del correo logueado. Vincula a miembros_negocio.';

-- ============================================================================
-- 7. invitaciones_negocio(): links sin usar para la dueña
-- ============================================================================
create or replace function public.invitaciones_negocio()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_gestion jsonb;
    v_lista   jsonb;
begin
    if auth.uid() is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_gestion := public.f3_negocio_gestionable();
    if (v_gestion->>'ok')::boolean is not true then
        return jsonb_build_object(
            'ok', false,
            'motivo', coalesce(v_gestion->>'motivo', 'no_admin')
        );
    end if;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'id', i.id,
                       'email', i.email,
                       'rol', i.rol,
                       'token', i.token,
                       'link_invitacion', public.f6_link_invitacion(i.token),
                       'creado_en', i.creado_en
                   )
                   order by i.creado_en desc, i.id
               ),
               '[]'::jsonb
           )
      into v_lista
      from public.invitaciones_pendientes i
     where i.negocio_id = (v_gestion->>'negocio_id')::uuid
       and not i.usado;

    return jsonb_build_object('ok', true, 'invitaciones', v_lista);
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.invitaciones_negocio() is
    'Fase 6: lista los links de invitación sin usar del negocio (solo admin).';

-- ============================================================================
-- 8. PERMISOS
-- ============================================================================
revoke all on function public.invitar_miembro(text, text) from public;
revoke all on function public.aceptar_invitacion(uuid) from public;
revoke all on function public.invitaciones_negocio() from public;

grant execute on function public.invitar_miembro(text, text) to authenticated;
grant execute on function public.aceptar_invitacion(uuid) to authenticated;
grant execute on function public.invitaciones_negocio() to authenticated;

-- ============================================================================
-- 9. DIAGNÓSTICO
-- ============================================================================
select 'FASE 6 — INVITACIONES POR LINK COMPLETA' as resultado;

select count(*) as invitaciones_pendientes_sin_usar
  from public.invitaciones_pendientes
 where not usado;

select policyname, cmd, qual
  from pg_policies
 where schemaname = 'public'
   and tablename = 'invitaciones_pendientes'
 order by policyname;

select proname, pg_get_function_identity_arguments(p.oid) as argumentos, prosecdef
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('invitar_miembro', 'aceptar_invitacion', 'invitaciones_negocio', 'f6_cupo', 'f6_link_invitacion')
 order by p.proname;

-- ============================================================================
-- 10. CIERRE
-- ============================================================================
notify pgrst, 'reload schema';
commit;