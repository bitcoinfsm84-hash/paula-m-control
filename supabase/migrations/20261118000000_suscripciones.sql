-- ============================================================================
-- PAULA M CONTROL — FASE 4: SUSCRIPCIONES Y BILLETERA PREPAGA
-- ============================================================================
-- Archivo: supabase/sql/fase4-suscripciones.sql
-- Copia formal (idéntica): supabase/migrations/20261118000000_suscripciones.sql
--
-- QUÉ HACE (aditivo puro, sobre una base con Fases 1, 2.1 y 3):
--   1. Tabla `planes` + 3 planes base (Emprendedor / Equipo / Mayorista).
--   2. Tabla `suscripciones` (1 por negocio) y `billetera_movimientos`.
--   3. Trial de 45 días automático para todo negocio (backfill de los
--      existentes + trigger para los nuevos).
--   4. Límites de equipo por plan dentro de `invitar_miembro` (empleados y
--      revendedores activos).
--   5. RPC `mi_suscripcion()` (cualquier miembro activo del negocio).
--   6. RPC `cargar_saldo_negocio(...)` (solo superadmin): recarga prepaga,
--      activa la suscripción y extiende el vencimiento por los días del plan.
--   7. RPC `admin_negocios()` (solo superadmin): panel de todos los negocios
--      con dueño, plan, saldo, uso y estado.
--
-- REGLA DE NEGOCIO IMPORTANTE (bloqueo):
--   * Una suscripción `activo` con saldo 0 SÍ está bloqueada (motivo
--     'sin_saldo') hasta que el superadmin cargue saldo.
--   * El TRIAL con saldo 0 NO se bloquea: es gratuito durante sus 45 días
--     (estado_efectivo = 'trial', bloqueada = false, motivo = 'ok').
--   * Cualquier suscripción con fecha_vencimiento pasada está 'vencida' y
--     bloqueada (motivo 'vencida'), sea trial o activo.
--
-- CONTRATO JSON
--   mi_suscripcion() → { ok, negocio_id, nombre_negocio,
--     plan:{id,nombre,precio_usd,limite_empleados,limite_revendedores,dias_duracion},
--     suscripcion:{estado,fecha_inicio,fecha_vencimiento,saldo_disponible},
--     estado_efectivo:'trial'|'activo'|'vencido', dias_restantes, vencida,
--     bloqueada, motivo:'ok'|'vencida'|'sin_saldo'|'sin_suscripcion',
--     uso:{administradores,empleados,revendedores},
--     limites:{empleados,revendedores}, sin_suscripcion }
--   cargar_saldo_negocio(p_negocio_id, p_monto, p_comprobante_url?) →
--     { ok, negocio_id, monto, saldo_disponible, fecha_vencimiento,
--       estado:'activo', plan:{id,nombre,precio_usd,dias_duracion} }
--   admin_negocios() → { ok, negocios:[ {id,nombre_negocio,slug,creado_en,
--       dueno:{user_id,email,nombre,telefono}, plan|null,
--       suscripcion:{estado,estado_efectivo,fecha_inicio,fecha_vencimiento,
--                    saldo_disponible,dias_restantes,bloqueada,motivo},
--       uso:{administradores,empleados,revendedores} } ] }
--   invitar_miembro(...) → igual que Fase 3 + nuevos motivos
--       'limite_empleados' | 'limite_revendedores' con `detalle`.
--
-- SEGURIDAD
--   * Las 3 RPC nuevas: SECURITY DEFINER, search_path fijo, SOLO authenticated
--     (nada para anon). Helpers internos revocados de PUBLIC.
--   * `planes`: lectura para authenticated; escritura solo superadmin (RLS).
--   * `suscripciones`: lectura para miembros activos del negocio + superadmin;
--     sin escritura para clientes (la manejan trigger/RPC definer).
--   * `billetera_movimientos`: lectura solo admin del negocio + superadmin;
--     sin escritura para clientes.
--
-- IDEMPOTENTE: tablas IF NOT EXISTS, planes ON CONFLICT, funciones CREATE OR
-- REPLACE, trigger DROP/CREATE, backfill solo suscripciones faltantes.
-- No hay DROP TABLE / TRUNCATE / DELETE.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. TABLAS
-- ----------------------------------------------------------------------------
create table if not exists public.planes (
    id                  uuid primary key default gen_random_uuid(),
    nombre              text not null unique,
    precio_usd          numeric(10, 2) not null check (precio_usd >= 0),
    limite_empleados    integer not null default 0 check (limite_empleados >= 0),
    limite_revendedores integer not null default 0 check (limite_revendedores >= 0),
    dias_duracion       integer not null default 30 check (dias_duracion > 0),
    activo              boolean not null default true,
    creado_en           timestamptz not null default timezone('utc'::text, now()),
    actualizado_en      timestamptz not null default timezone('utc'::text, now())
);

comment on table public.planes is
    'Planes de suscripción de Paula M Control. Precio en USD y límites de equipo. Solo el superadmin los edita.';
comment on column public.planes.limite_empleados is
    'Máximo de miembros ACTIVOS con rol empleado (los admin no cuentan).';
comment on column public.planes.limite_revendedores is
    'Máximo de miembros ACTIVOS con rol revendedor (los inactivos no cuentan).';
comment on column public.planes.dias_duracion is
    'Días que extiende una recarga de billetera al vencimiento de la suscripción.';

insert into public.planes
    (nombre, precio_usd, limite_empleados, limite_revendedores, dias_duracion)
values
    ('Emprendedor', 7.00,  1,  2, 30),
    ('Equipo',      15.00, 3,  8, 30),
    ('Mayorista',   30.00, 10, 25, 30)
on conflict (nombre) do nothing;

create table if not exists public.suscripciones (
    id                uuid primary key default gen_random_uuid(),
    negocio_id        uuid not null unique references public.negocios(id) on delete cascade,
    plan_id           uuid not null references public.planes(id) on delete restrict,
    estado            text not null default 'trial'
                      check (estado in ('trial', 'activo', 'vencido')),
    fecha_inicio      timestamptz not null default timezone('utc'::text, now()),
    fecha_vencimiento timestamptz not null,
    saldo_disponible  numeric(12, 2) not null default 0 check (saldo_disponible >= 0),
    creado_en         timestamptz not null default timezone('utc'::text, now()),
    actualizado_en    timestamptz not null default timezone('utc'::text, now())
);

comment on table public.suscripciones is
    'Una suscripción por negocio. Trial de 45 días para negocios nuevos. El bloqueo por saldo aplica a estado activo (el trial con saldo 0 NO se bloquea).';
comment on column public.suscripciones.estado is
    'Estado guardado: trial | activo | vencido. El estado efectivo se calcula además con fecha_vencimiento.';
comment on column public.suscripciones.fecha_vencimiento is
    'Vencimiento del período. Si es anterior a now() la suscripción está vencida/bloqueada.';
comment on column public.suscripciones.saldo_disponible is
    'Saldo prepago. Si estado=activo y saldo <= 0, la suscripción queda bloqueada hasta que el superadmin cargue saldo.';

create table if not exists public.billetera_movimientos (
    id              uuid primary key default gen_random_uuid(),
    negocio_id      uuid not null references public.negocios(id) on delete cascade,
    monto           numeric(12, 2) not null check (monto <> 0),
    tipo            text not null check (tipo in ('recarga', 'descuento_mensual')),
    comprobante_url text,
    creado_por      uuid references auth.users(id) on delete set null,
    notas           text,
    creado_en       timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_billetera_negocio_fecha
    on public.billetera_movimientos(negocio_id, creado_en desc);

comment on table public.billetera_movimientos is
    'Movimientos de la billetera prepaga del negocio (recargas del superadmin y, a futuro, descuentos mensuales). Solo lectura para el admin del negocio.';
comment on column public.billetera_movimientos.comprobante_url is
    'Comprobante de la transferencia/pago (URL o data URL), opcional.';

-- ----------------------------------------------------------------------------
-- 2. HELPERS INTERNOS
-- ----------------------------------------------------------------------------

-- 2.1 Plan base = plan activo más barato (desempate: nombre, id).
create or replace function public.f4_plan_base()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select p.id
      from public.planes p
     where p.activo
     order by p.precio_usd asc, p.nombre asc, p.id asc
     limit 1;
$fn$;

comment on function public.f4_plan_base() is
    'Helper interno Fase 4: id del plan activo más barato (desempate nombre/id).';

-- 2.2 Asegura la suscripción del negocio (trial 45 días, saldo 0 y plan base
--     si no existía). Idempotente: si ya existe, la devuelve sin tocarla.
create or replace function public.f4_asegurar_suscripcion(p_negocio_id uuid)
returns public.suscripciones
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_plan  uuid;
    v_susc  public.suscripciones%rowtype;
begin
    select * into v_susc
      from public.suscripciones s
     where s.negocio_id = p_negocio_id;

    if v_susc.id is not null then
        return v_susc;
    end if;

    v_plan := public.f4_plan_base();

    -- Si no hay planes activos, cae a cualquier plan existente (no bloquea el
    -- alta de negocios por una mala configuración de precios).
    if v_plan is null then
        select p.id into v_plan
          from public.planes p
         order by p.precio_usd asc, p.nombre asc, p.id asc
         limit 1;
    end if;

    if v_plan is null then
        raise exception 'No hay planes configurados en public.planes';
    end if;

    insert into public.suscripciones
        (negocio_id, plan_id, estado, fecha_inicio, fecha_vencimiento, saldo_disponible)
    values
        (p_negocio_id, v_plan, 'trial', timezone('utc'::text, now()),
         timezone('utc'::text, now()) + interval '45 days', 0)
    on conflict (negocio_id) do nothing
    returning * into v_susc;

    -- Si otra transacción la creó justo antes (conflicto), la leemos.
    if v_susc.id is null then
        select * into v_susc
          from public.suscripciones s
         where s.negocio_id = p_negocio_id;
    end if;

    return v_susc;
end;
$fn$;

comment on function public.f4_asegurar_suscripcion(uuid) is
    'Helper interno Fase 4: devuelve la suscripción del negocio; si no existe crea un trial de 45 días con el plan base y saldo 0.';

-- 2.3 Negocio "del usuario" para mi_suscripcion: el más antiguo donde es dueño
--     o miembro ACTIVO (cualquier rol).
create or replace function public.f4_negocio_del_usuario()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select s.id
      from (
            select n.id, n.creado_en
              from public.negocios n
             where n.dueno_id = auth.uid()
            union all
            select n.id, m.creado_en
              from public.miembros_negocio m
              join public.negocios n on n.id = m.negocio_id
             where m.usuario_id = auth.uid()
               and m.activo
      ) s
     order by s.creado_en, s.id
     limit 1;
$fn$;

comment on function public.f4_negocio_del_usuario() is
    'Helper interno Fase 4: negocio más antiguo del usuario (dueño o miembro activo) para mi_suscripcion.';

-- 2.4 Panel de suscripción (objeto reutilizado por mi_suscripcion y
--     admin_negocios): plan, suscripción, estado efectivo, bloqueo, uso y límites.
create or replace function public.f4_panel_suscripcion_json(p_negocio_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_susc      public.suscripciones%rowtype;
    v_plan      public.planes%rowtype;
    v_efectivo  text;
    v_dias      integer;
    v_vencida   boolean;
    v_bloqueada boolean;
    v_motivo    text;
    v_admin     bigint;
    v_emp       bigint;
    v_rev       bigint;
begin
    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);

    select * into v_plan from public.planes p where p.id = v_susc.plan_id;

    v_efectivo := case
        when v_susc.fecha_vencimiento < timezone('utc'::text, now()) then 'vencido'
        else v_susc.estado
    end;
    v_dias := greatest(0, (v_susc.fecha_vencimiento::date - current_date));
    v_vencida := (v_efectivo = 'vencido');

    -- REGLA: vencida → bloqueada. activo con saldo <= 0 → bloqueada.
    -- TRIAL con saldo 0 → NO bloqueada (45 días gratis).
    if v_vencida then
        v_bloqueada := true;
        v_motivo := 'vencida';
    elsif v_efectivo = 'activo' and v_susc.saldo_disponible <= 0 then
        v_bloqueada := true;
        v_motivo := 'sin_saldo';
    else
        v_bloqueada := false;
        v_motivo := 'ok';
    end if;

    select count(*) filter (where m.rol = 'admin'),
           count(*) filter (where m.rol = 'empleado'),
           count(*) filter (where m.rol = 'revendedor')
      into v_admin, v_emp, v_rev
      from public.miembros_negocio m
     where m.negocio_id = p_negocio_id
       and m.activo;

    return jsonb_build_object(
        'plan', jsonb_build_object(
            'id', v_plan.id,
            'nombre', v_plan.nombre,
            'precio_usd', v_plan.precio_usd,
            'limite_empleados', v_plan.limite_empleados,
            'limite_revendedores', v_plan.limite_revendedores,
            'dias_duracion', v_plan.dias_duracion
        ),
        'suscripcion', jsonb_build_object(
            'estado', v_susc.estado,
            'fecha_inicio', v_susc.fecha_inicio,
            'fecha_vencimiento', v_susc.fecha_vencimiento,
            'saldo_disponible', v_susc.saldo_disponible
        ),
        'estado_efectivo', v_efectivo,
        'dias_restantes', v_dias,
        'vencida', v_vencida,
        'bloqueada', v_bloqueada,
        'motivo', v_motivo,
        'uso', jsonb_build_object(
            'administradores', v_admin,
            'empleados', v_emp,
            'revendedores', v_rev
        ),
        'limites', jsonb_build_object(
            'empleados', v_plan.limite_empleados,
            'revendedores', v_plan.limite_revendedores
        ),
        'sin_suscripcion', false
    );
end;
$fn$;

comment on function public.f4_panel_suscripcion_json(uuid) is
    'Helper interno Fase 4: arma el panel JSON de suscripción (plan, estado efectivo, bloqueo, uso y límites) de un negocio.';

-- ----------------------------------------------------------------------------
-- 3. TRIGGER DE TRIAL + BACKFILL
-- ----------------------------------------------------------------------------
create or replace function public.f4_trial_negocio()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    perform public.f4_asegurar_suscripcion(new.id);
    return new;
end;
$fn$;

drop trigger if exists trg_f4_trial_negocio on public.negocios;
create trigger trg_f4_trial_negocio
    after insert on public.negocios
    for each row execute function public.f4_trial_negocio();

-- Backfill: los negocios que ya existían antes de esta migración reciben su
-- trial de 45 días desde ahora (así la producción no queda bloqueada).
do $f4$
declare
    v_negocio record;
    v_cuantos  int := 0;
    v_sin      bigint;
begin
    for v_negocio in
        select n.id
          from public.negocios n
         where not exists (
             select 1 from public.suscripciones s where s.negocio_id = n.id
         )
         order by n.creado_en, n.id
    loop
        perform public.f4_asegurar_suscripcion(v_negocio.id);
        v_cuantos := v_cuantos + 1;
    end loop;

    select count(*) into v_sin
      from public.negocios n
     where not exists (
         select 1 from public.suscripciones s where s.negocio_id = n.id
     );

    if v_sin > 0 then
        raise exception 'Backfill de suscripciones incompleto: % negocio(s) sin suscripción', v_sin;
    end if;

    raise notice 'Backfill de suscripciones: % suscripción(es) trial creadas. 0 negocios sin suscripción.', v_cuantos;
end
$f4$;

-- ----------------------------------------------------------------------------
-- 4. invitar_miembro (Fase 3 + límites del plan)
-- ----------------------------------------------------------------------------
-- Se reemplaza la función de Fase 3 manteniendo TODA su lógica y motivos, y se
-- agrega el chequeo de límites del plan ANTES de insertar/actualizar:
--   * Cuentan solo miembros ACTIVOS (admins no cuentan; inactivos tampoco).
--   * Si la persona ya es miembro ACTIVO con el MISMO rol → no se aplica límite.
--   * Si es nueva, cambia de rol o se reactiva → se aplica el límite del rol
--     destino, excluyendo a la propia persona del conteo.
--   * Si se supera: {ok:false, motivo:'limite_empleados'|'limite_revendedores',
--     detalle:'El plan permite N ... (ya tenés M).'} y NO se crea/actualiza nada.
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
    v_target_id      uuid;
    v_target_email   text;
    v_rol_actual     public.rol_negocio;
    v_activo_actual  boolean;
    v_susc           public.suscripciones%rowtype;
    v_limite_emp     integer;
    v_limite_rev     integer;
    v_limite         integer;
    v_usados         bigint;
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

    select u.id, u.email
      into v_target_id, v_target_email
      from auth.users u
     where lower(btrim(u.email)) = v_email
     order by u.created_at, u.id
     limit 1;

    if v_target_id is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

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

    -- Límites del plan (Fase 4). No aplica si ya es miembro activo con el
    -- mismo rol (re-invitar/consultar no consume cupo).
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
            else
                return jsonb_build_object(
                    'ok', false,
                    'motivo', 'limite_revendedores',
                    'detalle', format('El plan permite %s revendedor(es) activo(s) (ya tenés %s).',
                                      v_limite, v_usados)
                );
            end if;
        end if;
    end if;

    if v_rol_actual is not null then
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
    'Fase 3+4: invita/actualiza/reactiva un miembro y valida los límites de empleados/revendedores activos del plan de la suscripción.';

-- ----------------------------------------------------------------------------
-- 5. RPC NUEVAS
-- ----------------------------------------------------------------------------

-- 5.1 mi_suscripcion: cualquier miembro activo del negocio.
create or replace function public.mi_suscripcion()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid     uuid := auth.uid();
    v_negocio uuid;
    v_nombre  text;
    v_panel   jsonb;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_negocio := public.f4_negocio_del_usuario();
    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    select n.nombre_negocio into v_nombre
      from public.negocios n
     where n.id = v_negocio;

    v_panel := public.f4_panel_suscripcion_json(v_negocio);

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_negocio,
        'nombre_negocio', v_nombre,
        'plan', v_panel->'plan',
        'suscripcion', v_panel->'suscripcion',
        'estado_efectivo', v_panel->'estado_efectivo',
        'dias_restantes', v_panel->'dias_restantes',
        'vencida', v_panel->'vencida',
        'bloqueada', v_panel->'bloqueada',
        'motivo', v_panel->'motivo',
        'uso', v_panel->'uso',
        'limites', v_panel->'limites',
        'sin_suscripcion', v_panel->'sin_suscripcion'
    );
end;
$fn$;

comment on function public.mi_suscripcion() is
    'Fase 4: estado de la suscripción del negocio del usuario (trial/activo/vencido, saldo, bloqueo, uso y límites del plan). El trial con saldo 0 NO se bloquea.';

-- 5.2 cargar_saldo_negocio: SOLO superadmin.
create or replace function public.cargar_saldo_negocio(
    p_negocio_id      uuid,
    p_monto           numeric,
    p_comprobante_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid  uuid := auth.uid();
    v_susc public.suscripciones%rowtype;
    v_plan public.planes%rowtype;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_monto is null or p_monto <= 0 then
        return jsonb_build_object('ok', false, 'motivo', 'monto_invalido');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id)
    then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    v_susc := public.f4_asegurar_suscripcion(p_negocio_id);

    select * into v_plan from public.planes p where p.id = v_susc.plan_id;

    insert into public.billetera_movimientos
        (negocio_id, monto, tipo, comprobante_url, creado_por)
    values
        (p_negocio_id, p_monto, 'recarga', p_comprobante_url, v_uid);

    update public.suscripciones s
       set saldo_disponible = s.saldo_disponible + p_monto,
           estado = 'activo',
           fecha_inicio = coalesce(s.fecha_inicio, timezone('utc'::text, now())),
           fecha_vencimiento = greatest(
                                   coalesce(s.fecha_vencimiento, timezone('utc'::text, now())),
                                   timezone('utc'::text, now())
                               ) + (v_plan.dias_duracion || ' days')::interval,
           actualizado_en = timezone('utc'::text, now())
     where s.id = v_susc.id
     returning * into v_susc;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', p_negocio_id,
        'monto', p_monto,
        'saldo_disponible', v_susc.saldo_disponible,
        'fecha_vencimiento', v_susc.fecha_vencimiento,
        'estado', 'activo',
        'plan', jsonb_build_object(
            'id', v_plan.id,
            'nombre', v_plan.nombre,
            'precio_usd', v_plan.precio_usd,
            'dias_duracion', v_plan.dias_duracion
        )
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.cargar_saldo_negocio(uuid, numeric, text) is
    'Fase 4: recarga prepaga (solo superadmin). Suma saldo, activa la suscripción y extiende el vencimiento por dias_duracion del plan.';

-- 5.3 admin_negocios: SOLO superadmin.
create or replace function public.admin_negocios()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocios jsonb;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'id', n.id,
                       'nombre_negocio', n.nombre_negocio,
                       'slug', n.slug,
                       'creado_en', n.creado_en,
                       'dueno', jsonb_build_object(
                           'user_id', n.dueno_id,
                           'email', u.email,
                           'nombre', coalesce(
                                         nullif(btrim(p.nombre), ''),
                                         nullif(split_part(coalesce(u.email, ''), '@', 1), '')
                                     ),
                           'telefono', coalesce(n.telefono, p.telefono)
                       ),
                       'plan', pan.panel->'plan',
                       'suscripcion', (pan.panel->'suscripcion') || jsonb_build_object(
                           'estado_efectivo', pan.panel->'estado_efectivo',
                           'dias_restantes', pan.panel->'dias_restantes',
                           'bloqueada', pan.panel->'bloqueada',
                           'motivo', pan.panel->'motivo'
                       ),
                       'uso', pan.panel->'uso'
                   )
                   order by n.creado_en, n.id
               ),
               '[]'::jsonb
           )
      into v_negocios
      from public.negocios n
      join auth.users u on u.id = n.dueno_id
      left join public.profiles p on p.id = n.dueno_id
      cross join lateral (
          select public.f4_panel_suscripcion_json(n.id) as panel
      ) pan;

    return jsonb_build_object('ok', true, 'negocios', v_negocios);
end;
$fn$;

comment on function public.admin_negocios() is
    'Fase 4: panel del superadmin con todos los negocios, su dueño, plan, saldo, estado de suscripción y uso del equipo. No expone pin_contabilidad.';

-- ----------------------------------------------------------------------------
-- 6. RLS Y PERMISOS
-- ----------------------------------------------------------------------------
alter table public.planes                enable row level security;
alter table public.suscripciones         enable row level security;
alter table public.billetera_movimientos enable row level security;

-- 6.1 planes: lectura para authenticated; escritura solo superadmin.
drop policy if exists "f4_planes_select_authenticated" on public.planes;
create policy "f4_planes_select_authenticated" on public.planes
    for select using (auth.uid() is not null);

drop policy if exists "f4_planes_insert_superadmin" on public.planes;
create policy "f4_planes_insert_superadmin" on public.planes
    for insert with check (public.es_superadmin());

drop policy if exists "f4_planes_update_superadmin" on public.planes;
create policy "f4_planes_update_superadmin" on public.planes
    for update using (public.es_superadmin())
    with check (public.es_superadmin());

drop policy if exists "f4_planes_delete_superadmin" on public.planes;
create policy "f4_planes_delete_superadmin" on public.planes
    for delete using (public.es_superadmin());

-- 6.2 suscripciones: lectura para miembros activos + superadmin; sin escritura.
drop policy if exists "f4_suscripciones_select_miembro" on public.suscripciones;
create policy "f4_suscripciones_select_miembro" on public.suscripciones
    for select using (public.es_miembro_negocio(negocio_id));

drop policy if exists "f4_suscripciones_select_superadmin" on public.suscripciones;
create policy "f4_suscripciones_select_superadmin" on public.suscripciones
    for select using (public.es_superadmin());

-- 6.3 billetera: lectura solo admin del negocio + superadmin; sin escritura.
drop policy if exists "f4_billetera_select_admin" on public.billetera_movimientos;
create policy "f4_billetera_select_admin" on public.billetera_movimientos
    for select using (public.es_admin_negocio(negocio_id));

drop policy if exists "f4_billetera_select_superadmin" on public.billetera_movimientos;
create policy "f4_billetera_select_superadmin" on public.billetera_movimientos
    for select using (public.es_superadmin());

-- 6.4 Grants de tablas. anon NO ve nada (sin grant): las RPC son el único
--     camino, y las RPC nuevas son solo para authenticated.
revoke all on table public.planes, public.suscripciones, public.billetera_movimientos from public;
revoke all on table public.planes, public.suscripciones, public.billetera_movimientos from anon;
grant select on table public.planes, public.suscripciones, public.billetera_movimientos
    to authenticated;
grant insert, update, delete on table public.planes to authenticated;

-- 6.5 Grants de funciones.
revoke all on function public.f4_plan_base() from public;
revoke all on function public.f4_asegurar_suscripcion(uuid) from public;
revoke all on function public.f4_negocio_del_usuario() from public;
revoke all on function public.f4_panel_suscripcion_json(uuid) from public;
revoke all on function public.f4_trial_negocio() from public;

revoke all on function public.mi_suscripcion() from public;
revoke all on function public.cargar_saldo_negocio(uuid, numeric, text) from public;
revoke all on function public.admin_negocios() from public;
revoke all on function public.invitar_miembro(text, text) from public;

grant execute on function public.mi_suscripcion() to authenticated;
grant execute on function public.cargar_saldo_negocio(uuid, numeric, text) to authenticated;
grant execute on function public.admin_negocios() to authenticated;
grant execute on function public.invitar_miembro(text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 7. CIERRE
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- DIAGNÓSTICO (solo lectura)
-- ============================================================================
select 'FASE 4 — SUSCRIPCIONES Y BILLETERA COMPLETA' as resultado;

select p.nombre, p.precio_usd, p.limite_empleados, p.limite_revendedores,
       p.dias_duracion, p.activo
  from public.planes p
 order by p.precio_usd, p.nombre;

select n.nombre_negocio,
       pl.nombre as plan,
       s.estado,
       s.fecha_vencimiento,
       s.saldo_disponible,
       (s.fecha_vencimiento < now()) as vencida
  from public.negocios n
  left join public.suscripciones s on s.negocio_id = n.id
  left join public.planes pl on pl.id = s.plan_id
 order by n.creado_en, n.id;

select count(*) as negocios_sin_suscripcion
  from public.negocios n
 where not exists (select 1 from public.suscripciones s where s.negocio_id = n.id);

select b.negocio_id, b.monto, b.tipo, b.comprobante_url, b.creado_por, b.creado_en
  from public.billetera_movimientos b
 order by b.creado_en desc
 limit 10;

select p.proname,
       pg_get_function_identity_arguments(p.oid) as argumentos,
       p.prosecdef as security_definer
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('mi_suscripcion', 'cargar_saldo_negocio', 'admin_negocios')
 order by p.proname;
