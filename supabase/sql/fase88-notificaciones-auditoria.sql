-- ============================================================================
-- Fase 88 · Notificaciones, leads y auditoría
--
-- Qué agrega:
--   1. Triggers de auditoría para las altas/cambios que importan al panel:
--      usuario (auth.users, con fallback si el rol no puede), negocio,
--      miembros del equipo y solicitudes de acceso (leads).
--   2. RPC `admin_novedades()` para el badge/card del Superadmin (una sola
--      consulta cacheada 5 min en el navegador).
--   3. RPC `admin_auditoria()` con cursor por id y filtro por acción/texto.
--   4. `resumen_cuenta` v2: ya no depende de la tabla legacy `public.usuarios`.
--   5. `purgar_auditoria()` manual/cron con retención de 365 días.
--
-- No toca datos de negocio, gastos, caja, balance ni sync. Aditiva e
-- idempotente: si el trigger de auth.users no se puede crear (permisos del
-- entorno), la migración continúa y `negocio_alta` queda como proxy.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Índices de apoyo para novedades y auditoría.
-- ----------------------------------------------------------------------------
create index if not exists idx_negocios_creado
    on public.negocios (creado_en desc);
create index if not exists idx_miembros_negocio_creado
    on public.miembros_negocio (creado_en desc);
create index if not exists idx_audit_accion_creado
    on public.audit_log (accion, creado_en desc);

-- ----------------------------------------------------------------------------
-- 1. Alta de usuario (auth.users). Best-effort: si no hay permisos, sigue.
-- ----------------------------------------------------------------------------
create or replace function public.audit_auth_usuario()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
    ) values (
        new.id,
        new.email,
        'usuario_alta',
        'auth_usuarios',
        new.id::text,
        new.email,
        jsonb_build_object(
            'proveedor', coalesce(new.raw_app_meta_data->>'provider', '')
        )
    );

    return new;
end;
$fn$;

do $do$
begin
    if to_regclass('auth.users') is null then
        raise notice 'Fase 88: no existe auth.users; queda negocios como proxy.';
        return;
    end if;

    if exists (
        select 1
          from pg_trigger
         where tgname = 'trg_audit_auth_usuario'
           and tgrelid = 'auth.users'::regclass
    ) then
        return;
    end if;

    execute 'create trigger trg_audit_auth_usuario
             after insert on auth.users
             for each row execute function public.audit_auth_usuario()';
exception
    when others then
        raise notice 'Fase 88: no se pudo crear el trigger en auth.users (%). Se usa negocio_alta como proxy.', sqlerrm;
end;
$do$;

-- ----------------------------------------------------------------------------
-- 2. Negocios: alta y cambios de moneda / nombre.
-- ----------------------------------------------------------------------------
create or replace function public.audit_negocios()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_actor_email text;
    v_dueno_email text;
begin
    select email into v_actor_email from auth.users where id = auth.uid();
    select email into v_dueno_email from auth.users where id = new.dueno_id;

    if tg_op = 'INSERT' then
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'negocio_alta', 'negocios', new.id::text, v_dueno_email,
            jsonb_build_object(
                'slug', new.slug,
                'moneda', new.moneda,
                'moneda_confirmada', new.moneda_confirmada_en is not null
            )
        );
        return new;
    end if;

    if new.moneda is distinct from old.moneda then
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'negocio_moneda', 'negocios', new.id::text, v_dueno_email,
            jsonb_build_object(
                'moneda_anterior', old.moneda,
                'moneda_nueva', new.moneda
            )
        );
    end if;

    if new.nombre_negocio is distinct from old.nombre_negocio then
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'negocio_renombrado', 'negocios', new.id::text, v_dueno_email,
            jsonb_build_object(
                'nombre_anterior', old.nombre_negocio,
                'nombre_nuevo', new.nombre_negocio
            )
        );
    end if;

    return new;
end;
$fn$;

drop trigger if exists trg_audit_negocios on public.negocios;
create trigger trg_audit_negocios
    after insert or update on public.negocios
    for each row execute function public.audit_negocios();

-- ----------------------------------------------------------------------------
-- 3. Miembros del equipo: alta, rol, baja y reactivación.
-- ----------------------------------------------------------------------------
create or replace function public.audit_miembros_negocio()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_actor_email text;
    v_entidad_email text;
begin
    select email into v_actor_email from auth.users where id = auth.uid();

    if tg_op = 'DELETE' then
        select email into v_entidad_email from auth.users where id = old.usuario_id;
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'miembro_baja', 'miembros_negocio',
            old.negocio_id::text || ':' || old.usuario_id::text, v_entidad_email,
            jsonb_build_object(
                'rol', old.rol,
                'negocio_id', old.negocio_id,
                'activo', false
            )
        );
        return old;
    end if;

    select email into v_entidad_email from auth.users where id = new.usuario_id;

    if tg_op = 'INSERT' then
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'miembro_alta', 'miembros_negocio',
            new.negocio_id::text || ':' || new.usuario_id::text, v_entidad_email,
            jsonb_build_object(
                'rol', new.rol,
                'activo', new.activo,
                'negocio_id', new.negocio_id
            )
        );
        return new;
    end if;

    if new.rol is distinct from old.rol then
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'miembro_rol', 'miembros_negocio',
            new.negocio_id::text || ':' || new.usuario_id::text, v_entidad_email,
            jsonb_build_object(
                'rol_anterior', old.rol,
                'rol_nuevo', new.rol,
                'negocio_id', new.negocio_id
            )
        );
    end if;

    if new.activo is distinct from old.activo then
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email,
            case when new.activo then 'miembro_reactivado' else 'miembro_baja' end,
            'miembros_negocio',
            new.negocio_id::text || ':' || new.usuario_id::text, v_entidad_email,
            jsonb_build_object(
                'rol', new.rol,
                'negocio_id', new.negocio_id,
                'activo', new.activo
            )
        );
    end if;

    return new;
end;
$fn$;

drop trigger if exists trg_audit_miembros_negocio on public.miembros_negocio;
create trigger trg_audit_miembros_negocio
    after insert or update or delete on public.miembros_negocio
    for each row execute function public.audit_miembros_negocio();

-- ----------------------------------------------------------------------------
-- 4. Solicitudes de acceso (leads): alta, estado y conversión.
-- ----------------------------------------------------------------------------
create or replace function public.audit_solicitudes_acceso()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_actor_email text;
    v_entidad_email text;
begin
    select email into v_actor_email from auth.users where id = auth.uid();

    if tg_op = 'INSERT' then
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'lead_alta', 'solicitudes_acceso', new.id::text, null,
            jsonb_build_object(
                'rubro', new.rubro,
                'equipo', new.equipo,
                'origen', new.origen,
                'estado', new.estado
            )
        );
        return new;
    end if;

    if new.user_id is not null and old.user_id is null then
        select email into v_entidad_email from auth.users where id = new.user_id;
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'lead_convertido', 'solicitudes_acceso',
            new.id::text, v_entidad_email,
            jsonb_build_object('estado', new.estado)
        );
    end if;

    if new.estado is distinct from old.estado then
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'lead_estado', 'solicitudes_acceso',
            new.id::text, null,
            jsonb_build_object(
                'estado_anterior', old.estado,
                'estado_nuevo', new.estado
            )
        );
    end if;

    return new;
end;
$fn$;

drop trigger if exists trg_audit_solicitudes_acceso on public.solicitudes_acceso;
create trigger trg_audit_solicitudes_acceso
    after insert or update on public.solicitudes_acceso
    for each row execute function public.audit_solicitudes_acceso();

-- ----------------------------------------------------------------------------
-- 5. Novedades del Superadmin (una sola consulta, cacheada en el navegador).
-- ----------------------------------------------------------------------------
create or replace function public.admin_novedades(p_dias integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_dias  integer := greatest(1, least(coalesce(p_dias, 7), 365));
    v_desde timestamptz := timezone('utc', now()) - make_interval(days => v_dias);
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    return jsonb_build_object(
        'ok', true,
        'dias', v_dias,
        'negocios', (
            select count(*) from public.negocios n where n.creado_en >= v_desde
        ),
        'usuarios', (
            select count(*)
              from public.audit_log a
             where a.accion = 'usuario_alta'
               and a.creado_en >= v_desde
        ),
        'empleadas', (
            select count(*)
              from public.miembros_negocio m
             where m.rol = 'empleado'
               and m.activo
               and m.creado_en >= v_desde
        ),
        'revendedoras', (
            select count(*)
              from public.miembros_negocio m
             where m.rol = 'revendedor'
               and m.activo
               and m.creado_en >= v_desde
        ),
        'leads_nuevos', (
            select count(*)
              from public.solicitudes_acceso s
             where s.creado_en >= v_desde
        ),
        'leads_pendientes', (
            select count(*)
              from public.solicitudes_acceso s
             where s.estado = 'nuevo'
        ),
        'leads_convertidos', (
            select count(*)
              from public.solicitudes_acceso s
             where s.estado = 'convertido'
               and s.actualizado_en >= v_desde
        ),
        'ultimos', (
            select coalesce(
                       jsonb_agg(
                           jsonb_build_object(
                               'id', u.id,
                               'accion', u.accion,
                               'entidad_email', u.entidad_email,
                               'creado_en', u.creado_en
                           )
                           order by u.creado_en desc, u.id desc
                       ),
                       '[]'::jsonb
                   )
              from (
                  select a.id, a.accion, a.entidad_email, a.creado_en
                    from public.audit_log a
                   order by a.creado_en desc, a.id desc
                   limit 5
              ) u
        )
    );
end;
$fn$;

revoke all on function public.admin_novedades(integer) from public;
grant execute on function public.admin_novedades(integer) to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Auditoría paginada por cursor (id descendente).
-- ----------------------------------------------------------------------------
create or replace function public.admin_auditoria(
    p_accion   text default null,
    p_texto    text default null,
    p_limit    integer default 50,
    p_antes_de bigint default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_limit  integer := greatest(1, least(coalesce(p_limit, 50), 100));
    v_texto  text := nullif(
        regexp_replace(coalesce(p_texto, ''), '[%_(),*''";]', '', 'g'),
        ''
    );
    v_hay    boolean;
    v_filas  jsonb;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    select count(*) > v_limit
      into v_hay
      from (
          select a.id
            from public.audit_log a
           where (p_accion is null or p_accion = '' or a.accion = p_accion)
             and (p_antes_de is null or a.id < p_antes_de)
             and (
                 v_texto is null
                 or a.entidad_email ilike v_texto || '%'
                 or a.actor_email ilike v_texto || '%'
                 or a.accion ilike v_texto || '%'
                 or a.entidad ilike v_texto || '%'
             )
           order by a.id desc
           limit v_limit + 1
      ) x;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'id', t.id,
                       'creado_en', t.creado_en,
                       'actor_email', t.actor_email,
                       'accion', t.accion,
                       'entidad', t.entidad,
                       'entidad_email', t.entidad_email,
                       'app_id', t.app_id,
                       'detalle', t.detalle
                   )
                   order by t.id desc
               ),
               '[]'::jsonb
           )
      into v_filas
      from (
          select a.id, a.creado_en, a.actor_email, a.accion, a.entidad,
                 a.entidad_email, a.app_id, a.detalle
            from public.audit_log a
           where (p_accion is null or p_accion = '' or a.accion = p_accion)
             and (p_antes_de is null or a.id < p_antes_de)
             and (
                 v_texto is null
                 or a.entidad_email ilike v_texto || '%'
                 or a.actor_email ilike v_texto || '%'
                 or a.accion ilike v_texto || '%'
                 or a.entidad ilike v_texto || '%'
             )
           order by a.id desc
           limit v_limit
      ) t;

    return jsonb_build_object('ok', true, 'eventos', v_filas, 'hay_mas', v_hay);
end;
$fn$;

revoke all on function public.admin_auditoria(text, text, integer, bigint) from public;
grant execute on function public.admin_auditoria(text, text, integer, bigint) to authenticated;

-- ----------------------------------------------------------------------------
-- 7. Resumen de cuenta v2 (sin depender de public.usuarios).
-- ----------------------------------------------------------------------------
create or replace function public.resumen_cuenta(target uuid, motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_resultado      jsonb;
    v_email          text;
    v_creado         timestamptz;
    v_nombre         text;
    v_negocio_id     uuid;
    v_negocio_nombre text;
    v_rol            text;
begin
    if not public.es_superadmin() then
        raise exception 'Solo un superadmin puede ver el resumen de una cuenta'
            using errcode = '42501';
    end if;

    if motivo is null or length(btrim(motivo)) < 3 then
        raise exception 'Indicá un motivo (mínimo 3 caracteres) para ver esta cuenta'
            using errcode = '22023';
    end if;

    select u.email, u.created_at
      into v_email, v_creado
      from auth.users u
     where u.id = target;

    if v_email is null then
        raise exception 'No encontramos esa cuenta' using errcode = 'P0002';
    end if;

    select p.nombre into v_nombre
      from public.profiles p
     where p.id = target;

    select n.id, n.nombre_negocio
      into v_negocio_id, v_negocio_nombre
      from public.negocios n
     where n.dueno_id = target
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_id is not null then
        v_rol := 'admin';
    else
        select m.negocio_id, n.nombre_negocio, m.rol
          into v_negocio_id, v_negocio_nombre, v_rol
          from public.miembros_negocio m
          join public.negocios n on n.id = m.negocio_id
         where m.usuario_id = target
           and m.activo
         order by m.creado_en, m.id
         limit 1;
    end if;

    select jsonb_build_object(
        'user_id', target,
        'email', v_email,
        'nombre', coalesce(
            nullif(btrim(v_nombre), ''),
            nullif(split_part(v_email, '@', 1), '')
        ),
        'negocio_nombre', v_negocio_nombre,
        'rol', v_rol,
        'app_id', null,
        'creado_en', v_creado,
        'clientes', (
            select count(*) from public.clientes c where c.negocio_id = v_negocio_id
        ),
        'productos', (
            select count(*) from public.productos p where p.negocio_id = v_negocio_id
        ),
        'ventas', (
            select count(*) from public.ventas v where v.negocio_id = v_negocio_id
        ),
        'cuotas', (
            select count(*) from public.cuotas q where q.negocio_id = v_negocio_id
        ),
        'pagos', (
            select count(*) from public.pagos g where g.negocio_id = v_negocio_id
        ),
        'cierres', (
            select count(*) from public.cash_closures cc where cc.negocio_id = v_negocio_id
        )
    ) into v_resultado;

    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
    ) values (
        auth.uid(),
        (select email from auth.users where id = auth.uid()),
        'soporte_ver_cuenta',
        'usuarios',
        target::text,
        v_email,
        jsonb_build_object('motivo', btrim(motivo))
    );

    return v_resultado;
end;
$fn$;

revoke all on function public.resumen_cuenta(uuid, text) from public;
grant execute on function public.resumen_cuenta(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 8. Purga manual de auditoría (365 días por defecto; nunca automática).
-- ----------------------------------------------------------------------------
create or replace function public.purgar_auditoria(p_dias integer default 365)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_dias     integer := greatest(90, least(coalesce(p_dias, 365), 3650));
    v_borrados integer;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    delete from public.audit_log a
     where a.creado_en < timezone('utc', now()) - make_interval(days => v_dias);

    get diagnostics v_borrados = row_count;

    return jsonb_build_object(
        'ok', true,
        'dias', v_dias,
        'borrados', v_borrados
    );
end;
$fn$;

revoke all on function public.purgar_auditoria(integer) from public;
grant execute on function public.purgar_auditoria(integer) to authenticated;

notify pgrst, 'reload schema';
