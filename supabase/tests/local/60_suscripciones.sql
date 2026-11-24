-- ============================================================================
-- 60_suscripciones.sql — VERIFICACIÓN REAL DE LA FASE 4
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: haber corrido, en este orden, sobre la base de prueba:
--   1. supabase/tests/local/00_bootstrap.sql
--   2. schema.sql
--   3. supabase/tests/local/01_seed_datos.sql
--   4. supabase/sql/multi-tenant-fase1.sql
--   5. supabase/sql/fase2-1-catalogo-publico.sql
--   6. supabase/sql/fase3-equipo-invitaciones.sql
--   7. supabase/sql/fase4-suscripciones.sql   (dos veces: idempotencia)
--   8. supabase/sql/fase74-prueba-15-dias.sql (trial de 15 días)
--
-- Qué verifica: planes base y RLS, trial de 15 días (backfill + trigger de
-- onboarding), mi_suscripcion (incluida la regla "el trial con saldo 0 NO se
-- bloquea"), límites de invitar_miembro por plan, cargar_saldo_negocio (solo
-- superadmin, extensión de vencimiento y movimiento), admin_negocios, reglas de
-- bloqueo por vencimiento/saldo, RLS por rol y no-regresión de funciones.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

-- ----------------------------------------------------------------------------
-- 0. INFRAESTRUCTURA DE TEST
-- ----------------------------------------------------------------------------
create table if not exists pg_temp.mt_checks (
    orden    serial primary key,
    mensaje  text not null
);

create or replace function pg_temp.ok(p_ok boolean, p_mensaje text)
returns void
language plpgsql
as $fn$
begin
    if p_ok is not true then
        raise exception 'FALLÓ la verificación: %', p_mensaje;
    end if;
    insert into pg_temp.mt_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 1. ESTRUCTURA, PLANES BASE, BACKFILL Y PERMISOS
-- ============================================================================
do $t$
declare
    v_plan_emprendedor uuid;
    v_plan_equipo      uuid;
    v_plan_mayorista   uuid;
    v_base             uuid;
    v_c                bigint;
    v_susc_id          uuid;
    v_susc_id2         uuid;
    v_dias             int;
    v_estado           text;
    v_saldo            numeric;
    v_nego_paula       uuid;
begin
    raise notice '--- 1. Estructura, planes y backfill ---';

    perform pg_temp.ok(to_regclass('public.planes') is not null,
        'existe la tabla public.planes');
    perform pg_temp.ok(to_regclass('public.suscripciones') is not null,
        'existe la tabla public.suscripciones');
    perform pg_temp.ok(to_regclass('public.billetera_movimientos') is not null,
        'existe la tabla public.billetera_movimientos');

    -- 1.1 3 planes base con los valores de la especificación.
    select id into v_plan_emprendedor from public.planes where nombre = 'Emprendedor';
    select id into v_plan_equipo      from public.planes where nombre = 'Equipo';
    select id into v_plan_mayorista   from public.planes where nombre = 'Mayorista';

    perform pg_temp.ok(v_plan_emprendedor is not null
                       and v_plan_equipo is not null
                       and v_plan_mayorista is not null,
        'existen los 3 planes base');
    perform pg_temp.ok(
        (select count(*) from public.planes) = 3,
        'la 2ª corrida del script no duplicó planes (siguen 3)');

    perform pg_temp.ok(
        (select precio_usd in (7.00, 7000.00) and limite_empleados = 1
                and limite_revendedores = 2 and dias_duracion = 30 and activo
           from public.planes where nombre = 'Emprendedor'),
        'plan Emprendedor: 7.000 ARS (o 7 USD antes de Fase 65), 1 empleado, 2 revendedores, 30 días, activo');
    perform pg_temp.ok(
        (select precio_usd in (15.00, 15000.00) and limite_empleados = 3
                and limite_revendedores = 8 and dias_duracion = 30 and activo
           from public.planes where nombre = 'Equipo'),
        'plan Equipo: 15.000 ARS (o 15 USD antes de Fase 65), 3 empleados, 8 revendedores, 30 días, activo');
    perform pg_temp.ok(
        (select precio_usd in (30.00, 30000.00) and limite_empleados = 10
                and limite_revendedores = 25 and dias_duracion = 30 and activo
           from public.planes where nombre = 'Mayorista'),
        'plan Mayorista: 30.000 ARS (o 30 USD antes de Fase 65), 10 empleados, 25 revendedores, 30 días, activo');

    select public.f4_plan_base() into v_base;
    perform pg_temp.ok(v_base = v_plan_emprendedor,
        'f4_plan_base devuelve el plan activo más barato (Emprendedor)');

    -- 1.2 Backfill: cada negocio del seed tiene su trial de 15 días.
    select count(*) into v_c from public.suscripciones;
    perform pg_temp.ok(v_c = 2,
        'backfill: los 2 negocios existentes tienen suscripción');
    perform pg_temp.ok(
        not exists (
            select 1 from public.negocios n
             where not exists (select 1 from public.suscripciones s where s.negocio_id = n.id)
        ),
        'backfill: 0 negocios sin suscripción');

    select n.id into v_nego_paula
      from public.negocios n where n.slug = 'paula-m-control' order by n.creado_en limit 1;

    select s.id, s.estado, s.saldo_disponible,
           (s.fecha_vencimiento::date - current_date)
      into v_susc_id, v_estado, v_saldo, v_dias
      from public.suscripciones s
     where s.negocio_id = v_nego_paula;

    perform pg_temp.ok(v_susc_id is not null, 'el negocio de Paula tiene suscripción del backfill');
    perform pg_temp.ok(v_estado = 'trial', 'el backfill crea estado trial');
    perform pg_temp.ok(v_saldo = 0, 'el backfill crea saldo 0');
    perform pg_temp.ok(v_dias between 14 and 16,
        'el backfill crea un trial de 15 días (±1)');
    perform pg_temp.ok(
        (select plan_id from public.suscripciones where id = v_susc_id) = v_plan_emprendedor,
        'el backfill usa el plan base (Emprendedor)');

    select (public.f4_asegurar_suscripcion(v_nego_paula)).id into v_susc_id2;
    perform pg_temp.ok(v_susc_id2 = v_susc_id,
        'f4_asegurar_suscripcion es idempotente (misma fila)');

    -- 1.3 Trigger y RLS.
    select count(*) into v_c
      from pg_trigger t
      join pg_class r on r.oid = t.tgrelid
     where r.relname = 'negocios' and t.tgname = 'trg_f4_trial_negocio' and t.tgenabled = 'O';
    perform pg_temp.ok(v_c = 1, 'existe el trigger trg_f4_trial_negocio');

    select count(*) into v_c
      from pg_tables
     where schemaname = 'public'
       and tablename in ('planes', 'suscripciones', 'billetera_movimientos')
       and rowsecurity;
    perform pg_temp.ok(v_c = 3, 'RLS habilitada en planes/suscripciones/billetera');

    perform pg_temp.ok(
        (select count(*) from pg_policies where schemaname = 'public' and tablename = 'planes') = 4,
        'planes tiene 4 políticas (select + escritura superadmin)');
    perform pg_temp.ok(
        (select count(*) from pg_policies
          where schemaname = 'public' and tablename = 'suscripciones') = 2,
        'suscripciones tiene 2 políticas de SELECT (miembro + superadmin)');
    perform pg_temp.ok(
        (select count(*) from pg_policies
          where schemaname = 'public' and tablename = 'billetera_movimientos') = 2,
        'billetera tiene 2 políticas de SELECT (admin + superadmin)');
    perform pg_temp.ok(
        (select count(*) from pg_policies
          where schemaname = 'public'
            and tablename in ('suscripciones', 'billetera_movimientos')
            and cmd in ('INSERT', 'UPDATE', 'DELETE')) = 0,
        'suscripciones/billetera no tienen políticas de escritura para clientes');

    -- 1.4 Funciones y privilegios.
    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('mi_suscripcion', 'cargar_saldo_negocio', 'admin_negocios')
       and p.prosecdef;
    perform pg_temp.ok(v_c = 3, 'las 3 RPC de Fase 4 son SECURITY DEFINER');

    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('mi_suscripcion', 'cargar_saldo_negocio', 'admin_negocios')
       and array_to_string(p.proconfig, '|') like '%search_path=public, pg_temp%';
    perform pg_temp.ok(v_c = 3, 'las 3 RPC de Fase 4 tienen search_path fijo');

    perform pg_temp.ok(
        not has_function_privilege('anon', 'public.mi_suscripcion()', 'execute')
        and not has_function_privilege('anon', 'public.admin_negocios()', 'execute')
        and not has_function_privilege('anon',
              'public.cargar_saldo_negocio(uuid, numeric, text)', 'execute'),
        'anon NO puede ejecutar ninguna RPC de Fase 4');
    perform pg_temp.ok(
        has_function_privilege('authenticated', 'public.mi_suscripcion()', 'execute')
        and has_function_privilege('authenticated', 'public.admin_negocios()', 'execute')
        and has_function_privilege('authenticated',
              'public.cargar_saldo_negocio(uuid, numeric, text)', 'execute'),
        'authenticated puede ejecutar las 3 RPC de Fase 4');
    perform pg_temp.ok(
        not has_function_privilege('authenticated', 'public.f4_asegurar_suscripcion(uuid)', 'execute')
        and not has_function_privilege('authenticated', 'public.f4_panel_suscripcion_json(uuid)', 'execute'),
        'los helpers internos de Fase 4 están revocados de authenticated');

    perform pg_temp.ok(
        not has_table_privilege('anon', 'public.planes', 'select')
        and not has_table_privilege('anon', 'public.suscripciones', 'select')
        and not has_table_privilege('anon', 'public.billetera_movimientos', 'select'),
        'anon no tiene SELECT en las tablas de Fase 4');
    perform pg_temp.ok(
        has_table_privilege('authenticated', 'public.planes', 'select')
        and has_table_privilege('authenticated', 'public.suscripciones', 'select')
        and has_table_privilege('authenticated', 'public.billetera_movimientos', 'select'),
        'authenticated puede leer las 3 tablas de Fase 4');
    perform pg_temp.ok(
        has_table_privilege('authenticated', 'public.planes', 'insert')
        and has_table_privilege('authenticated', 'public.planes', 'update')
        and has_table_privilege('authenticated', 'public.planes', 'delete'),
        'authenticated tiene privilegios de escritura en planes (RLS limita)');
end;
$t$;

-- ============================================================================
-- 2. PLANES: SUPERADMIN EDITA, EMPLEADA NO, ANON NO LEE
-- ============================================================================
do $t$
declare
    v_su_count    bigint;
    v_su_rows     bigint;
    v_emp_count   bigint;
    v_emp_rows    bigint;
    v_restore     bigint;
    v_err         text;
    v_err_anon    text;
    v_valor       numeric;
    v_limite      int;
    v_original    numeric;
begin
    raise notice '--- 2. Planes y RLS ---';

    -- 2.1 Superadmin edita precio/límites (y luego los restaura).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);

    execute 'select count(*) from public.planes' into v_su_count;

    select precio_usd into v_original
      from public.planes where nombre = 'Equipo';

    update public.planes
       set precio_usd = v_original + 1, limite_empleados = 4
     where nombre = 'Equipo';
    get diagnostics v_su_rows = row_count;

    select precio_usd, limite_empleados into v_valor, v_limite
      from public.planes where nombre = 'Equipo';

    update public.planes set precio_usd = v_original, limite_empleados = 3
     where nombre = 'Equipo';
    get diagnostics v_restore = row_count;

    -- 2.2 Empleada: puede leer, no editar ni insertar.
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

    execute 'select count(*) from public.planes' into v_emp_count;

    update public.planes set precio_usd = 1.00 where nombre = 'Equipo';
    get diagnostics v_emp_rows = row_count;

    v_err := null;
    begin
        insert into public.planes (nombre, precio_usd) values ('Plan pirata', 0);
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;

    execute 'reset role';

    -- 2.3 anon no puede leer planes.
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    v_err_anon := null;
    begin
        execute 'select count(*) from public.planes';
    exception when others then
        get stacked diagnostics v_err_anon = returned_sqlstate;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    -- 2.4 Aserciones (ya como postgres).
    perform pg_temp.ok(v_su_count = 3, 'el superadmin ve los 3 planes');
    perform pg_temp.ok(v_su_rows = 1,
        'el superadmin SÍ puede editar precio y límites de un plan');
    perform pg_temp.ok(v_valor = v_original + 1 and v_limite = 4,
        'la edición del superadmin aplicó precio/límites nuevos');
    perform pg_temp.ok(v_restore = 1,
        'el superadmin puede restaurar los valores del plan');
    select precio_usd, limite_empleados into v_valor, v_limite
      from public.planes where nombre = 'Equipo';
    perform pg_temp.ok(v_valor = v_original and v_limite = 3,
        'los valores del plan Equipo quedaron restaurados');

    perform pg_temp.ok(v_emp_count = 3,
        'una empleada puede leer los 3 planes (precios)');
    perform pg_temp.ok(v_emp_rows = 0,
        'una empleada NO puede editar planes (0 filas afectadas por RLS)');
    perform pg_temp.ok(v_err = '42501',
        'una empleada NO puede insertar planes (42501 de RLS)');
    perform pg_temp.ok(v_err_anon = '42501',
        'anon no puede leer planes (42501, sin grant)');
end;
$t$;

-- ============================================================================
-- 3. TRIAL, ONBOARDING Y mi_suscripcion
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_v          jsonb;
    v_mi_paula   jsonb;
    v_mi_emp     jsonb;
    v_mi_rev     jsonb;
    v_mi_intrusa jsonb;
    v_mi_super   jsonb;
    v_sin_claims jsonb;
    v_err        text;
    v_c          bigint;
    v_id_nuevo   uuid;
    v_dias       int;
begin
    raise notice '--- 3. Trial, onboarding y mi_suscripcion ---';

    select n.id into v_nego_paula
      from public.negocios n where n.slug = 'paula-m-control' order by n.creado_en limit 1;

    -- 3.1 mi_suscripcion de Paula (trial).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_mi_paula;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_mi_paula->>'ok' = 'true', 'mi_suscripcion de Paula responde ok');
    perform pg_temp.ok((v_mi_paula->>'negocio_id')::uuid = v_nego_paula,
        'mi_suscripcion devuelve el negocio de Paula');
    perform pg_temp.ok(v_mi_paula->>'nombre_negocio' = 'Paula M Control',
        'mi_suscripcion devuelve el nombre del negocio');
    perform pg_temp.ok(v_mi_paula->'plan'->>'nombre' = 'Emprendedor',
        'mi_suscripcion devuelve el plan Emprendedor');
    perform pg_temp.ok((v_mi_paula->'plan'->>'precio_usd')::numeric in (7.00, 7000.00),
        'mi_suscripcion devuelve el precio del plan (ARS tras Fase 65)');
    perform pg_temp.ok(v_mi_paula->'suscripcion'->>'estado' = 'trial',
        'mi_suscripcion: estado guardado trial');
    perform pg_temp.ok((v_mi_paula->'suscripcion'->>'saldo_disponible')::numeric = 0,
        'mi_suscripcion: saldo 0 en el trial');
    perform pg_temp.ok(v_mi_paula->>'estado_efectivo' = 'trial',
        'mi_suscripcion: estado efectivo trial');
    perform pg_temp.ok((v_mi_paula->>'dias_restantes')::int between 44 and 46,
        'mi_suscripcion: días restantes del trial (±45)');
    perform pg_temp.ok((v_mi_paula->>'vencida')::boolean is false,
        'mi_suscripcion: el trial no está vencido');
    perform pg_temp.ok((v_mi_paula->>'bloqueada')::boolean is false,
        'mi_suscripcion: el trial con saldo 0 NO está bloqueado (decisión documentada)');
    perform pg_temp.ok(v_mi_paula->>'motivo' = 'ok',
        'mi_suscripcion: motivo ok para el trial');
    perform pg_temp.ok((v_mi_paula->'uso'->>'administradores')::int = 1,
        'mi_suscripcion: uso administradores = 1 (Paula)');
    perform pg_temp.ok((v_mi_paula->'uso'->>'empleados')::int = 0
                       and (v_mi_paula->'uso'->>'revendedores')::int = 0,
        'mi_suscripcion: sin empleados ni revendedores al inicio');
    perform pg_temp.ok(v_mi_paula->'limites'->>'empleados' = '1'
                       and v_mi_paula->'limites'->>'revendedores' = '2',
        'mi_suscripcion: límites del plan base (1/2)');
    perform pg_temp.ok((v_mi_paula->>'sin_suscripcion')::boolean is false,
        'mi_suscripcion: sin_suscripcion=false');

    select count(*) into v_c from jsonb_object_keys(v_mi_paula);
    perform pg_temp.ok(v_c = 13, 'mi_suscripcion: 13 claves en el nivel raíz');
    select count(*) into v_c from jsonb_object_keys(v_mi_paula->'plan');
    perform pg_temp.ok(v_c = 6, 'mi_suscripcion: plan con 6 claves');
    select count(*) into v_c from jsonb_object_keys(v_mi_paula->'suscripcion');
    perform pg_temp.ok(v_c = 4, 'mi_suscripcion: suscripcion con 4 claves');
    perform pg_temp.ok(position('pin_contabilidad' in v_mi_paula::text) = 0,
        'mi_suscripcion no expone pin_contabilidad');

    -- 3.2 Sesiones sin permiso / sin negocio.
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    v_err := null;
    begin
        execute 'select public.mi_suscripcion()';
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    execute 'reset role';

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', '{}', true);
    execute 'select public.mi_suscripcion()' into v_sin_claims;
    perform set_config('request.jwt.claims',
        '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_mi_intrusa;
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_mi_super;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_err = '42501', 'anon no puede ejecutar mi_suscripcion (42501)');
    perform pg_temp.ok(v_sin_claims->>'motivo' = 'sin_sesion',
        'authenticated sin claims → mi_suscripcion sin_sesion');
    perform pg_temp.ok(v_mi_intrusa->>'motivo' = 'sin_negocio',
        'cuenta sin negocio → mi_suscripcion sin_negocio');
    perform pg_temp.ok(v_mi_super->>'motivo' = 'sin_negocio',
        'superadmin sin membresía → mi_suscripcion sin_negocio (usa admin_negocios)');

    -- 3.3 Onboarding: INSERT directo en negocios → trigger crea trial.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', true);
    execute format(
        'insert into public.negocios (nombre_negocio, dueno_id)
         values (%L, auth.uid()) returning id',
        'Suscripción Nueva'
    ) into v_id_nuevo;
    execute 'select public.mi_suscripcion()' into v_v;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    select count(*) into v_c from public.suscripciones where negocio_id = v_id_nuevo;
    perform pg_temp.ok(v_id_nuevo is not null and v_c = 1,
        'onboarding: el trigger creó exactamente 1 suscripción para el negocio nuevo');
    perform pg_temp.ok(v_v->>'ok' = 'true'
                       and (v_v->>'negocio_id')::uuid = v_id_nuevo,
        'onboarding: mi_suscripcion devuelve el negocio nuevo');
    perform pg_temp.ok(v_v->'suscripcion'->>'estado' = 'trial'
                       and (v_v->'suscripcion'->>'saldo_disponible')::numeric = 0,
        'onboarding: trial con saldo 0');
    perform pg_temp.ok(v_v->>'estado_efectivo' = 'trial'
                       and (v_v->>'bloqueada')::boolean is false,
        'onboarding: el trial del negocio nuevo NO está bloqueado');
    select (s.fecha_vencimiento::date - current_date) into v_dias
      from public.suscripciones s where s.negocio_id = v_id_nuevo;
    perform pg_temp.ok(v_dias between 14 and 16,
        'onboarding: trial de 15 días (±1)');

    -- 3.4 Invitar 1 empleada + 1 revendedora (dentro del plan Emprendedor).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute format('select public.invitar_miembro(%L, %L)',
        'empleada@test.local', 'empleado') into v_v;
    execute format('select public.invitar_miembro(%L, %L)',
        'revendedora@test.local', 'revendedor') into v_v;
    execute 'select public.mi_suscripcion()' into v_mi_paula;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok((v_mi_paula->'uso'->>'administradores')::int = 1
                       and (v_mi_paula->'uso'->>'empleados')::int = 1
                       and (v_mi_paula->'uso'->>'revendedores')::int = 1,
        'uso correcto tras invitar: 1 admin / 1 empleado / 1 revendedor');

    -- 3.5 Empleada y revendedora ven la MISMA suscripción/plan/límites.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_mi_emp;
    perform set_config('request.jwt.claims',
        '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_mi_rev;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_mi_emp->>'ok' = 'true'
                       and (v_mi_emp->>'negocio_id')::uuid = v_nego_paula,
        'la empleada ve la suscripción de su negocio');
    perform pg_temp.ok(v_mi_rev->>'ok' = 'true'
                       and (v_mi_rev->>'negocio_id')::uuid = v_nego_paula,
        'la revendedora ve la suscripción de su negocio');
    perform pg_temp.ok(v_mi_emp->'plan' = v_mi_paula->'plan'
                       and v_mi_rev->'limites' = v_mi_paula->'limites',
        'empleada/revendedora ven el mismo plan y límites');
    perform pg_temp.ok(v_mi_emp->'uso' = v_mi_paula->'uso'
                       and v_mi_rev->'uso' = v_mi_paula->'uso',
        'empleada/revendedora ven el mismo uso del equipo');
end;
$t$;

-- ============================================================================
-- 4a. LÍMITES: plan Emprendedor (1 empleado / 2 revendedores)
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_uso        jsonb;
    v_lim_emp    jsonb;
    v_inv5555    jsonb;
    v_lim_rev    jsonb;
    v_c          bigint;
    v_filas_5555 bigint;
begin
    raise notice '--- 4a. Límites de empleados/revendedores ---';

    select n.id into v_nego_paula
      from public.negocios n where n.slug = 'paula-m-control' order by n.creado_en limit 1;

    -- Fixture: segundo admin (4444) del negocio de Paula. No debe contar para
    -- los límites de empleados/revendedores.
    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    values (v_nego_paula, '44444444-4444-4444-4444-444444444444', 'admin', true)
    on conflict (negocio_id, usuario_id) do update
        set rol = 'admin', activo = true;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

    execute 'select public.mi_suscripcion()' into v_uso;

    -- Limite de empleados: ya hay 1 activo (la empleada) y el plan permite 1.
    execute format('select public.invitar_miembro(%L, %L)',
        'otra@test.local', 'empleado') into v_lim_emp;

    -- Se captura ANTES de volver a invitar a 5555 como revendedor.
    select count(*) into v_filas_5555
      from public.miembros_negocio
     where negocio_id = v_nego_paula
       and usuario_id = '55555555-5555-5555-5555-555555555555';

    -- Vuelve a intentar como revendedor (cupo 1/2 usado): debe entrar.
    execute format('select public.invitar_miembro(%L, %L)',
        'otra@test.local', 'revendedor') into v_inv5555;

    -- Tercer revendedor (3333 + 5555 ya ocupan los 2): debe fallar.
    execute format('select public.invitar_miembro(%L, %L)',
        'intrusa@test.local', 'revendedor') into v_lim_rev;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_uso->'uso'->>'administradores' = '2',
        'el segundo admin figura en uso.administradores (2)');
    perform pg_temp.ok(v_uso->'uso'->>'empleados' = '1',
        'los admins NO consumen el límite de empleados');

    perform pg_temp.ok(v_lim_emp->>'ok' = 'false'
                       and v_lim_emp->>'motivo' = 'limite_empleados',
        '2º empleado con plan 1/1 → limite_empleados');
    perform pg_temp.ok(v_lim_emp->>'detalle' is not null,
        'limite_empleados trae detalle para la UI');
    select count(*) into v_c from jsonb_object_keys(v_lim_emp);
    perform pg_temp.ok(v_c = 3, 'respuesta de límite: ok, motivo y detalle');

    perform pg_temp.ok(v_filas_5555 = 0,
        'cuando falla el límite de empleados NO se crea la membresía');

    perform pg_temp.ok(v_inv5555->>'ok' = 'true'
                       and v_inv5555->>'motivo' = 'invitado'
                       and v_inv5555->>'rol' = 'revendedor',
        '5555 entra como revendedor (cupo 1/2)');

    perform pg_temp.ok(v_lim_rev->>'ok' = 'false'
                       and v_lim_rev->>'motivo' = 'limite_revendedores',
        '3er revendedor con plan 2/2 → limite_revendedores');
    select count(*) into v_c
      from public.miembros_negocio
     where negocio_id = v_nego_paula
       and usuario_id = '66666666-6666-6666-6666-666666666666';
    perform pg_temp.ok(v_c = 0,
        'cuando falla el límite de revendedores NO se crea la membresía');

    select count(*) into v_c from public.miembros_negocio where negocio_id = v_nego_paula;
    perform pg_temp.ok(v_c = 5,
        'el negocio de Paula tiene 5 membresías (Paula, empleada, revendedora, admin y 5555)');
end;
$t$;

-- ============================================================================
-- 4b. LÍMITES: mismo rol no consume; cambio de rol sí aplica
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_same       jsonb;
    v_change     jsonb;
    v_rol        public.rol_negocio;
    v_activo     boolean;
    v_c          bigint;
begin
    raise notice '--- 4b. Re-invitar / cambio de rol ---';

    select n.id into v_nego_paula
      from public.negocios n where n.slug = 'paula-m-control' order by n.creado_en limit 1;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

    -- Mismo miembro ACTIVO con el MISMO rol → no aplica límite.
    execute format('select public.invitar_miembro(%L, %L)',
        'empleada@test.local', 'empleado') into v_same;

    -- Cambio de rol a revendedor con 2 revendedores activos → límite.
    execute format('select public.invitar_miembro(%L, %L)',
        'empleada@test.local', 'revendedor') into v_change;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    select rol, activo into v_rol, v_activo
      from public.miembros_negocio
     where negocio_id = v_nego_paula
       and usuario_id = '22222222-2222-2222-2222-222222222222';

    perform pg_temp.ok(v_same->>'ok' = 'true' and v_same->>'motivo' = 'actualizado',
        're-invitar al mismo empleado con el mismo rol sigue OK');
    perform pg_temp.ok(v_change->>'ok' = 'false'
                       and v_change->>'motivo' = 'limite_revendedores',
        'cambiar el empleado a revendedor con 2/2 → limite_revendedores');
    perform pg_temp.ok(v_rol = 'empleado' and v_activo,
        'el empleado conserva su rol y estado tras el intento fallido');

    select count(*) into v_c
      from public.miembros_negocio
     where negocio_id = v_nego_paula
       and usuario_id = '22222222-2222-2222-2222-222222222222';
    perform pg_temp.ok(v_c = 1, 'el empleado sigue en un solo registro');
end;
$t$;

-- ============================================================================
-- 4c. LÍMITES: los inactivos NO cuentan
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_deact      jsonb;
    v_inv6666    jsonb;
    v_uso        jsonb;
    v_mi3333     jsonb;
    v_c          bigint;
begin
    raise notice '--- 4c. Reactivación de cupo al desactivar ---';

    select n.id into v_nego_paula
      from public.negocios n where n.slug = 'paula-m-control' order by n.creado_en limit 1;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

    -- Desactivar a la revendedora 3333: libera un cupo.
    execute format('select public.cambiar_estado_miembro(%L, false)',
        '33333333-3333-3333-3333-333333333333') into v_deact;

    -- Ahora sí entra 6666 como revendedor.
    execute format('select public.invitar_miembro(%L, %L)',
        'intrusa@test.local', 'revendedor') into v_inv6666;

    execute 'select public.mi_suscripcion()' into v_uso;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    -- 3333 inactiva ya no tiene negocio a efectos de RLS/mi_suscripcion.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_mi3333;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_deact->>'motivo' = 'actualizado'
                       and (v_deact->>'activo')::boolean is false,
        'desactivar a la revendedora → activo=false');
    perform pg_temp.ok(v_inv6666->>'ok' = 'true'
                       and v_inv6666->>'motivo' = 'invitado',
        'tras desactivar a una revendedora, 6666 entra como revendedor');
    perform pg_temp.ok(v_mi3333->>'motivo' = 'sin_negocio',
        'una miembro inactiva ya no resuelve negocio en mi_suscripcion');

    perform pg_temp.ok(v_uso->'uso'->>'administradores' = '2'
                       and v_uso->'uso'->>'empleados' = '1'
                       and v_uso->'uso'->>'revendedores' = '2',
        'uso final: 2 admins / 1 empleado / 2 revendedores activos');

    select count(*) into v_c
      from public.miembros_negocio
     where negocio_id = v_nego_paula
       and usuario_id = '33333333-3333-3333-3333-333333333333'
       and not activo;
    perform pg_temp.ok(v_c = 1, '3333 sigue como fila inactiva (no se borró)');

    select count(*) into v_c
      from public.miembros_negocio
     where negocio_id = v_nego_paula
       and usuario_id = '66666666-6666-6666-6666-666666666666'
       and rol = 'revendedor'
       and activo;
    perform pg_temp.ok(v_c = 1, '6666 quedó como revendedor activo');
end;
$t$;

-- ============================================================================
-- 5. cargar_saldo_negocio: solo superadmin, saldo y extensión
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_nego_otra  uuid;
    v_venc_antes date;
    v_venc_1     date;
    v_venc_2     date;
    v_no_super   jsonb;
    v_carga1     jsonb;
    v_carga2     jsonb;
    v_err_monto  jsonb;
    v_err_neg    jsonb;
    v_carga_o    jsonb;
    v_saldo      numeric;
    v_saldo_1    numeric;
    v_estado     text;
    v_c          bigint;
    v_err        text;
    v_monto_mov  numeric;
    v_creado_por uuid;
begin
    raise notice '--- 5. cargar_saldo_negocio ---';

    select n.id into v_nego_paula
      from public.negocios n where n.slug = 'paula-m-control' order by n.creado_en limit 1;
    select n.id into v_nego_otra
      from public.negocios n where n.slug = 'otras-ventas' order by n.creado_en limit 1;

    select s.fecha_vencimiento::date into v_venc_antes
      from public.suscripciones s where s.negocio_id = v_nego_paula;

    -- 5.1 Permisos.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute format('select public.cargar_saldo_negocio(%L, %s)', v_nego_paula, 10) into v_no_super;

    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute format('select public.cargar_saldo_negocio(%L, %s)', v_nego_paula, 10) into v_no_super;

    -- 5.2 Primer carga de 50.
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute format('select public.cargar_saldo_negocio(%L, %s, %L)',
        v_nego_paula, 50, 'https://comprobantes/rec-1') into v_carga1;

    select s.fecha_vencimiento::date, s.saldo_disponible, s.estado
      into v_venc_1, v_saldo_1, v_estado
      from public.suscripciones s where s.negocio_id = v_nego_paula;

    -- 5.3 Segunda carga de 25.
    execute format('select public.cargar_saldo_negocio(%L, %s)',
        v_nego_paula, 25) into v_carga2;

    select s.fecha_vencimiento::date, s.saldo_disponible
      into v_venc_2, v_saldo
      from public.suscripciones s where s.negocio_id = v_nego_paula;

    -- 5.4 Errores.
    execute format('select public.cargar_saldo_negocio(%L, %s)', v_nego_paula, 0) into v_err_monto;
    execute format('select public.cargar_saldo_negocio(%L, %s)', v_nego_paula, -5) into v_err_monto;
    execute format('select public.cargar_saldo_negocio(%L, %s)',
        '00000000-0000-4000-8000-000000000000', 10) into v_err_neg;

    -- 5.5 Carga a otro negocio (para probar RLS/panel).
    execute format('select public.cargar_saldo_negocio(%L, %s)', v_nego_otra, 10) into v_carga_o;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    -- 5.6 anon no puede ejecutar la RPC.
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    v_err := null;
    begin
        execute format('select public.cargar_saldo_negocio(%L, %s)', v_nego_paula, 10);
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_no_super->>'motivo' = 'no_superadmin',
        'empleada/admin normal NO puede cargar saldo (no_superadmin)');
    perform pg_temp.ok(v_err = '42501', 'anon no puede ejecutar cargar_saldo_negocio (42501)');

    perform pg_temp.ok(v_carga1->>'ok' = 'true'
                       and (v_carga1->>'saldo_disponible')::numeric = 50
                       and v_carga1->>'estado' = 'activo',
        'primera carga de 50 → saldo 50 y estado activo');
    perform pg_temp.ok(v_carga1->'plan'->>'nombre' = 'Emprendedor',
        'la carga devuelve el plan de la suscripción');
    select count(*) into v_c from jsonb_object_keys(v_carga1);
    perform pg_temp.ok(v_c = 7, 'respuesta de carga: exactamente 7 claves');
    select count(*) into v_c from jsonb_object_keys(v_carga1->'plan');
    perform pg_temp.ok(v_c = 4, 'respuesta de carga: plan con 4 claves');

    perform pg_temp.ok(v_venc_1 - v_venc_antes = 30,
        'la primera carga extendió el vencimiento 30 días (dias_duracion)');
    perform pg_temp.ok(v_saldo_1 = 50 and v_estado = 'activo',
        'la suscripción quedó activa con saldo 50');

    perform pg_temp.ok(v_carga2->>'ok' = 'true'
                       and (v_carga2->>'saldo_disponible')::numeric = 75,
        'segunda carga de 25 → saldo 75');
    perform pg_temp.ok(v_venc_2 - v_venc_1 = 30,
        'la segunda carga extendió otros 30 días');

    perform pg_temp.ok(v_err_monto->>'motivo' = 'monto_invalido',
        'monto 0/negativo → monto_invalido');
    perform pg_temp.ok(v_err_neg->>'motivo' = 'no_existe',
        'negocio inexistente → no_existe');
    perform pg_temp.ok(v_carga_o->>'ok' = 'true'
                       and (v_carga_o->>'saldo_disponible')::numeric = 10,
        'se puede cargar saldo a otro negocio (Otras Ventas)');

    -- 5.7 Estado de la base: movimientos y saldos.
    select count(*) into v_c from public.billetera_movimientos
     where negocio_id = v_nego_paula;
    perform pg_temp.ok(v_c = 2, 'quedaron 2 movimientos de recarga en el negocio de Paula');

    select b.monto, b.creado_por into v_monto_mov, v_creado_por
      from public.billetera_movimientos b
     where b.negocio_id = v_nego_paula
       and b.monto = 50
     limit 1;
    perform pg_temp.ok(v_monto_mov = 50
                       and v_creado_por = '44444444-4444-4444-4444-444444444444'::uuid,
        'el movimiento de recarga guarda monto y creado_por (superadmin)');

    select count(*) into v_c from public.billetera_movimientos
     where negocio_id = v_nego_otra and tipo = 'recarga';
    perform pg_temp.ok(v_c = 1, 'el otro negocio tiene su movimiento de recarga');

    select s.saldo_disponible into v_saldo
      from public.suscripciones s where s.negocio_id = v_nego_paula;
    perform pg_temp.ok(v_saldo = 75, 'el saldo final de Paula es 75');
end;
$t$;

-- ============================================================================
-- 6. REGLAS DE BLOQUEO
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_v          jsonb;
begin
    raise notice '--- 6. Bloqueo por vencimiento/saldo ---';

    select n.id into v_nego_paula
      from public.negocios n where n.slug = 'paula-m-control' order by n.creado_en limit 1;

    -- 6.1 Vencida (fecha pasada) → bloqueada por vencimiento.
    update public.suscripciones
       set fecha_vencimiento = now() - interval '1 day',
           estado = 'activo',
           saldo_disponible = 75
     where negocio_id = v_nego_paula;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_v;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_v->>'estado_efectivo' = 'vencido'
                       and (v_v->>'vencida')::boolean is true
                       and (v_v->>'bloqueada')::boolean is true
                       and v_v->>'motivo' = 'vencida',
        'vencimiento pasado → vencida/bloqueada/motivo vencida');
    perform pg_temp.ok((v_v->>'dias_restantes')::int = 0,
        'vencida → dias_restantes = 0');

    -- 6.2 Activa, saldo 0, vencimiento futuro → sin_saldo.
    update public.suscripciones
       set fecha_vencimiento = now() + interval '45 days',
           estado = 'activo',
           saldo_disponible = 0
     where negocio_id = v_nego_paula;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_v;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_v->>'estado_efectivo' = 'activo'
                       and (v_v->>'vencida')::boolean is false
                       and (v_v->>'bloqueada')::boolean is true
                       and v_v->>'motivo' = 'sin_saldo',
        'activa con saldo 0 → bloqueada por sin_saldo');

    -- 6.3 Activa con saldo 20 → no bloqueada.
    update public.suscripciones set saldo_disponible = 20 where negocio_id = v_nego_paula;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_v;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok((v_v->>'bloqueada')::boolean is false
                       and v_v->>'motivo' = 'ok',
        'activa con saldo 20 → NO bloqueada');

    -- 6.4 Trial con saldo 0 → NO bloqueada (decisión documentada).
    update public.suscripciones
       set estado = 'trial',
           saldo_disponible = 0,
           fecha_vencimiento = now() + interval '45 days'
     where negocio_id = v_nego_paula;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_v;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_v->>'estado_efectivo' = 'trial'
                       and (v_v->>'bloqueada')::boolean is false
                       and v_v->>'motivo' = 'ok',
        'TRIAL con saldo 0 → NO bloqueado (decisión de negocio)');

    -- Dejar un estado final determinista para admin_negocios/RLS.
    update public.suscripciones
       set estado = 'activo',
           saldo_disponible = 20,
           fecha_vencimiento = now() + interval '30 days'
     where negocio_id = v_nego_paula;
end;
$t$;

-- ============================================================================
-- 7. admin_negocios
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_v          jsonb;
    v_no_super   jsonb;
    v_p          jsonb;
    v_o          jsonb;
    v_nuevo      jsonb;
    v_c          bigint;
    v_err        text;
    v_sin_claims jsonb;
begin
    raise notice '--- 7. admin_negocios ---';

    select n.id into v_nego_paula
      from public.negocios n where n.slug = 'paula-m-control' order by n.creado_en limit 1;

    -- Datos de contacto para verificar el dueño en el panel.
    update public.negocios set telefono = '11-9999-0000' where id = v_nego_paula;
    update public.profiles set telefono = '11-1111-0000'
     where id = '11111111-1111-1111-1111-111111111111';

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute 'select public.admin_negocios()' into v_v;

    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.admin_negocios()' into v_no_super;

    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute 'select public.admin_negocios()' into v_no_super;

    perform set_config('request.jwt.claims', '{}', true);
    execute 'select public.admin_negocios()' into v_sin_claims;

    execute 'reset role';
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    v_err := null;
    begin
        execute 'select public.admin_negocios()';
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_v->>'ok' = 'true', 'el superadmin obtiene admin_negocios');
    select count(*) into v_c from jsonb_object_keys(v_v);
    perform pg_temp.ok(v_c = 2, 'admin_negocios: 2 claves raíz (ok, negocios)');
    perform pg_temp.ok(jsonb_array_length(v_v->'negocios') = 3,
        'admin_negocios lista los 3 negocios');
    perform pg_temp.ok(v_no_super->>'motivo' = 'no_superadmin',
        'admin normal/empleada → no_superadmin');
    perform pg_temp.ok(v_sin_claims->>'motivo' = 'no_superadmin',
        'authenticated sin claims → no_superadmin');
    perform pg_temp.ok(v_err = '42501', 'anon no puede ejecutar admin_negocios (42501)');

    -- 7.1 Entrada del negocio de Paula.
    select x into v_p
      from jsonb_array_elements(v_v->'negocios') x
     where (x->>'id')::uuid = v_nego_paula;

    perform pg_temp.ok(v_p is not null, 'admin_negocios incluye el negocio de Paula');
    select count(*) into v_c from jsonb_object_keys(v_p);
    perform pg_temp.ok(v_c = 8, 'negocio: 8 claves (id, nombre, slug, creado_en, dueno, plan, suscripcion, uso)');
    select count(*) into v_c from jsonb_object_keys(v_p->'dueno');
    perform pg_temp.ok(v_c = 4, 'dueno: 4 claves');
    select count(*) into v_c from jsonb_object_keys(v_p->'suscripcion');
    perform pg_temp.ok(v_c = 8,
        'suscripcion: 8 claves (estado, estado_efectivo, fechas, saldo, dias, bloqueada, motivo)');
    select count(*) into v_c from jsonb_object_keys(v_p->'uso');
    perform pg_temp.ok(v_c = 3, 'uso: 3 claves');

    perform pg_temp.ok(v_p->>'nombre_negocio' = 'Paula M Control'
                       and v_p->>'slug' = 'paula-m-control',
        'negocio: nombre y slug correctos');
    perform pg_temp.ok(v_p->'dueno'->>'email' = 'paula@test.local',
        'dueno: email');
    perform pg_temp.ok(v_p->'dueno'->>'nombre' = 'Paula',
        'dueno: nombre desde profiles');
    perform pg_temp.ok(v_p->'dueno'->>'telefono' = '11-9999-0000',
        'dueno: teléfono (prioridad negocios.telefono)');
    perform pg_temp.ok(v_p->'plan'->>'nombre' = 'Emprendedor',
        'plan del negocio en el panel');
    perform pg_temp.ok(v_p->'suscripcion'->>'estado' = 'activo'
                       and v_p->'suscripcion'->>'estado_efectivo' = 'activo',
        'suscripción: estado y estado efectivo activo');
    perform pg_temp.ok((v_p->'suscripcion'->>'saldo_disponible')::numeric = 20,
        'suscripción: saldo 20');
    perform pg_temp.ok((v_p->'suscripcion'->>'bloqueada')::boolean is false
                       and v_p->'suscripcion'->>'motivo' = 'ok',
        'suscripción: no bloqueada, motivo ok');
    perform pg_temp.ok(
        (v_p->'suscripcion'->>'dias_restantes')::int between 29 and 31,
        'suscripción: días restantes ~30');
    perform pg_temp.ok((v_p->'uso'->>'administradores')::int = 2
                       and (v_p->'uso'->>'empleados')::int = 1
                       and (v_p->'uso'->>'revendedores')::int = 2,
        'uso del negocio de Paula: 2 admins / 1 empleado / 2 revendedores');

    -- 7.2 Entrada de Otras Ventas.
    select x into v_o
      from jsonb_array_elements(v_v->'negocios') x
     where x->>'nombre_negocio' = 'Otras Ventas';
    perform pg_temp.ok(v_o is not null
                       and (v_o->'suscripcion'->>'saldo_disponible')::numeric = 10
                       and (v_o->'uso'->>'administradores')::int = 1,
        'admin_negocios: Otras Ventas con saldo 10 y 1 admin');

    -- 7.3 Entrada del negocio nuevo (onboarding).
    select x into v_nuevo
      from jsonb_array_elements(v_v->'negocios') x
     where x->>'nombre_negocio' = 'Suscripción Nueva';
    perform pg_temp.ok(v_nuevo is not null
                       and v_nuevo->'suscripcion'->>'estado' = 'trial'
                       and (v_nuevo->'suscripcion'->>'saldo_disponible')::numeric = 0
                       and (v_nuevo->'suscripcion'->>'bloqueada')::boolean is false,
        'admin_negocios: negocio nuevo en trial sin bloqueo');

    perform pg_temp.ok(position('pin_contabilidad' in v_v::text) = 0,
        'admin_negocios no expone pin_contabilidad');
end;
$t$;

-- ============================================================================
-- 8. RLS DE LAS TABLAS DE FASE 4
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_sus_emp    bigint;
    v_bil_emp    bigint;
    v_planes_emp bigint;
    v_bil_paula  bigint;
    v_sus_paula  bigint;
    v_sus_5555   bigint;
    v_bil_5555   bigint;
    v_sus_3333   bigint;
    v_sus_super  bigint;
    v_bil_super  bigint;
    v_err1       text;
    v_err2       text;
    v_err_anon   text;
begin
    raise notice '--- 8. RLS de planes/suscripciones/billetera ---';

    select n.id into v_nego_paula
      from public.negocios n where n.slug = 'paula-m-control' order by n.creado_en limit 1;

    execute 'set local role authenticated';

    -- 8.1 Empleada: ve su suscripción, NO la billetera (solo admin).
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute 'select count(*) from public.suscripciones' into v_sus_emp;
    execute 'select count(*) from public.billetera_movimientos' into v_bil_emp;
    execute 'select count(*) from public.planes' into v_planes_emp;

    -- 8.2 Paula (admin): ve su billetera y solo su suscripción.
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select count(*) from public.billetera_movimientos' into v_bil_paula;
    execute 'select count(*) from public.suscripciones' into v_sus_paula;

    -- 8.3 5555: dueña de Otras Ventas y revendedora de Paula.
    perform set_config('request.jwt.claims',
        '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', true);
    execute 'select count(*) from public.suscripciones' into v_sus_5555;
    execute 'select count(*) from public.billetera_movimientos' into v_bil_5555;

    -- 8.4 3333 inactiva: no ve suscripciones.
    perform set_config('request.jwt.claims',
        '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
    execute 'select count(*) from public.suscripciones' into v_sus_3333;

    -- 8.5 Superadmin ve todo.
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute 'select count(*) from public.suscripciones' into v_sus_super;
    execute 'select count(*) from public.billetera_movimientos' into v_bil_super;

    -- 8.6 Sin escritura para clientes (aunque sean admin del negocio).
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    v_err1 := null;
    begin
        update public.suscripciones
           set saldo_disponible = 999
         where negocio_id = v_nego_paula;
    exception when others then
        get stacked diagnostics v_err1 = returned_sqlstate;
    end;

    v_err2 := null;
    begin
        insert into public.billetera_movimientos (negocio_id, monto, tipo)
        values (v_nego_paula, 5, 'recarga');
    exception when others then
        get stacked diagnostics v_err2 = returned_sqlstate;
    end;

    execute 'reset role';

    -- 8.7 anon: sin acceso a las tablas.
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    v_err_anon := null;
    begin
        execute 'select count(*) from public.suscripciones';
    exception when others then
        get stacked diagnostics v_err_anon = returned_sqlstate;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    -- 8.8 Aserciones.
    perform pg_temp.ok(v_sus_emp = 1,
        'la empleada ve SOLO la suscripción de su negocio');
    perform pg_temp.ok(v_bil_emp = 0,
        'la empleada NO ve la billetera (solo el admin del negocio)');
    perform pg_temp.ok(v_planes_emp = 3,
        'la empleada ve el catálogo de planes');

    perform pg_temp.ok(v_bil_paula = 2,
        'Paula (admin) ve los 2 movimientos de su negocio');
    perform pg_temp.ok(v_sus_paula = 1,
        'Paula ve solo la suscripción de su negocio');

    perform pg_temp.ok(v_sus_5555 = 2,
        '5555 (dueña de O + revendedora de P) ve 2 suscripciones');
    perform pg_temp.ok(v_bil_5555 = 1,
        '5555 solo ve la billetera de SU negocio (admin), no la de Paula');

    perform pg_temp.ok(v_sus_3333 = 0,
        'una miembro inactiva no ve ninguna suscripción por RLS');

    perform pg_temp.ok(v_sus_super = 3,
        'el superadmin ve las 3 suscripciones');
    perform pg_temp.ok(v_bil_super = 3,
        'el superadmin ve los 3 movimientos de billetera');

    perform pg_temp.ok(v_err1 = '42501',
        'authenticated NO puede escribir suscripciones (42501)');
    perform pg_temp.ok(v_err2 = '42501',
        'authenticated NO puede insertar movimientos de billetera (42501)');
    perform pg_temp.ok(v_err_anon = '42501',
        'anon no puede leer suscripciones (42501)');
end;
$t$;

-- ============================================================================
-- 9. NO-REGRESIÓN Y RESUMEN
-- ============================================================================
do $t$
declare
    v_c     bigint;
    v_cat   jsonb;
    v_total bigint;
begin
    raise notice '--- 9. No-regresión Fase 1/2.1/3 ---';

    perform pg_temp.ok(to_regprocedure('public.catalogo_publico(text)') is not null,
        'sigue existiendo catalogo_publico (Fase 2.1)');
    perform pg_temp.ok(to_regprocedure('public.equipo_negocio()') is not null,
        'sigue existiendo equipo_negocio (Fase 3)');
    perform pg_temp.ok(to_regprocedure('public.invitar_miembro(text, text)') is not null,
        'sigue existiendo invitar_miembro (Fase 3+4)');
    perform pg_temp.ok(
        has_function_privilege('authenticated', 'public.invitar_miembro(text, text)', 'execute'),
        'authenticated conserva el permiso de invitar_miembro');
    perform pg_temp.ok(
        not has_function_privilege('anon', 'public.invitar_miembro(text, text)', 'execute'),
        'anon sigue sin poder ejecutar invitar_miembro');

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute format('select public.catalogo_publico(%L)', 'paula-m-control') into v_cat;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_cat is not null
                       and jsonb_array_length(v_cat->'productos') = 2,
        'anon sigue viendo el catálogo público (2 productos visibles)');

    select count(*) into v_total from pg_temp.mt_checks;
    if v_total < 110 then
        raise exception 'Se ejecutaron solo % verificaciones; se esperaban al menos 110', v_total;
    end if;
    raise notice '============================================================';
    raise notice 'SUSCRIPCIONES Y BILLETERA (Fase 4): % verificaciones aprobadas', v_total;
    raise notice 'TODO OK';
    raise notice '============================================================';
end;
$t$;

select 'TODO OK — suscripciones y billetera verificado (' ||
       (select count(*) from pg_temp.mt_checks) || ' aserciones)' as resultado;
