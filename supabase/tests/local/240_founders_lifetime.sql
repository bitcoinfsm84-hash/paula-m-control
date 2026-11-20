-- ============================================================================
-- 240_founders_lifetime.sql — VERIFICACIÓN REAL DE LA FASE A (FOUNDERS)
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
--   7. supabase/sql/fase4-suscripciones.sql
--   8. supabase/sql/fase6-invitaciones-link.sql
--   9. supabase/sql/fase12-metricas-saas.sql
--  10. supabase/sql/fase24-tools-saas.sql
--  11. supabase/sql/fase40-founders-lifetime.sql   (dos veces: idempotencia)
--
-- Qué verifica (Fase A — Founders/Lifetime):
--   * Columnas de trazabilidad y firma nueva de `admin_marcar_lifetime`.
--   * Marcar/revocar Founder: motivo, quién, cuándo, auditoría en `audit_log`,
--     idempotencia real (no duplica auditoría) y que NO toca estado, saldo,
--     vencimiento ni plan.
--   * Un Founder nunca se bloquea: aunque la suscripción esté vencida y sin
--     saldo, `mi_suscripcion` devuelve bloqueada=false, motivo='ok',
--     estado_efectivo='activo' y días restantes 9999.
--   * Sin tope de equipo: se pueden sumar más empleadas/revendedoras que el
--     límite del plan (por RPC de invitación y por link de invitación) y
--     `f6_cupo` devuelve "sin tope". Contraste de no-regresión: un negocio que
--     NO es Founder sí queda limitado por su plan.
--   * Resguardo de saldo: `cargar_saldo_negocio` sobre un Founder devuelve
--     motivo 'es_founder' y no modifica nada (ni saldo, ni estado, ni
--     vencimiento, ni movimientos de billetera).
--   * Métricas: MRR y desglose por plan excluyen Founders; `founders_total` /
--     `founders_activos`; invariante
--     total = activos + trial + vencidos + founders.
--   * Permisos: anon no ejecuta las RPC, la dueña tampoco marca Founder.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

-- ----------------------------------------------------------------------------
-- 0. INFRAESTRUCTURA DE TEST
-- ----------------------------------------------------------------------------
create table if not exists pg_temp.f40_checks (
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
    insert into pg_temp.f40_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 1. ESTRUCTURA, FIRMA Y PERMISOS
-- ============================================================================
do $t$
declare
    v_c    bigint;
    v_tipo text;
begin
    raise notice '--- 1. Estructura, firma y permisos ---';

    perform pg_temp.ok(to_regclass('public.idx_suscripciones_founder') is not null,
        'existe el índice parcial de Founders');

    select count(*) into v_c
      from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'suscripciones'
       and column_name in ('lifetime_otorgado_en',
                           'lifetime_otorgado_por',
                           'lifetime_motivo');
    perform pg_temp.ok(v_c = 3,
        'existen las 3 columnas de trazabilidad del otorgamiento');

    select data_type into v_tipo
      from information_schema.columns
     where table_schema = 'public' and table_name = 'suscripciones'
       and column_name = 'lifetime_otorgado_en';
    perform pg_temp.ok(v_tipo = 'timestamp with time zone',
        'lifetime_otorgado_en es timestamptz');

    select data_type into v_tipo
      from information_schema.columns
     where table_schema = 'public' and table_name = 'suscripciones'
       and column_name = 'lifetime_otorgado_por';
    perform pg_temp.ok(v_tipo = 'uuid', 'lifetime_otorgado_por es uuid');

    select data_type into v_tipo
      from information_schema.columns
     where table_schema = 'public' and table_name = 'suscripciones'
       and column_name = 'lifetime_motivo';
    perform pg_temp.ok(v_tipo = 'text', 'lifetime_motivo es text');

    -- Firma nueva (uuid, boolean, text) y sin la vieja (uuid, boolean).
    perform pg_temp.ok(
        to_regprocedure('public.admin_marcar_lifetime(uuid,boolean)') is null,
        'la firma anterior (uuid, boolean) fue reemplazada');
    perform pg_temp.ok(
        to_regprocedure('public.admin_marcar_lifetime(uuid,boolean,text)') is not null,
        'existe la firma nueva (uuid, boolean, text) con motivo');

    -- Permisos de las RPC.
    perform pg_temp.ok(
        has_function_privilege('authenticated',
            'public.admin_marcar_lifetime(uuid,boolean,text)', 'execute'),
        'authenticated puede ejecutar admin_marcar_lifetime');
    perform pg_temp.ok(
        not has_function_privilege('anon',
            'public.admin_marcar_lifetime(uuid,boolean,text)', 'execute'),
        'anon NO puede ejecutar admin_marcar_lifetime');
    perform pg_temp.ok(
        not has_function_privilege('authenticated',
            'public.f6_cupo(uuid,text,uuid,text,boolean)', 'execute'),
        'f6_cupo sigue siendo interno (sin execute para authenticated)');
    perform pg_temp.ok(
        not has_function_privilege('anon', 'public.admin_metricas_saas()', 'execute'),
        'anon NO puede ejecutar admin_metricas_saas');

    -- RLS: `suscripciones` sigue sin ninguna política de escritura.
    select count(*) into v_c
      from pg_policies
     where schemaname = 'public'
       and tablename  = 'suscripciones'
       and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL');
    perform pg_temp.ok(v_c = 0,
        'suscripciones sigue sin políticas de escritura (RLS intacta)');
end;
$t$;

-- ============================================================================
-- 2. MARCAR FOUNDER: motivo, trazabilidad, auditoría e idempotencia
-- ============================================================================
do $t$
declare
    v_paula        uuid;
    v_otra         uuid;
    v_r1           jsonb;
    v_r2           jsonb;
    v_r_no_super   jsonb;
    v_r_inexistente jsonb;
    v_est_antes    text;
    v_venc_antes   timestamptz;
    v_saldo_antes  numeric;
    v_plan_antes   uuid;
    v_est          text;
    v_venc         timestamptz;
    v_saldo        numeric;
    v_plan         uuid;
    v_lifetime     boolean;
    v_otorgado     timestamptz;
    v_por          uuid;
    v_motivo       text;
    v_audit        bigint;
    v_actor        uuid;
    v_actor_email  text;
    v_detalle      jsonb;
begin
    raise notice '--- 2. Marcar Founder ---';

    select n.id into v_paula
      from public.negocios n where n.slug = 'paula-m-control'
     order by n.creado_en limit 1;
    select n.id into v_otra
      from public.negocios n where n.slug = 'otras-ventas'
     order by n.creado_en limit 1;

    perform pg_temp.ok(v_paula is not null and v_otra is not null,
        'el seed tiene los 2 negocios esperados');

    -- Estado previo (no debe cambiar por marcar Founder).
    select s.estado, s.fecha_vencimiento, s.saldo_disponible, s.plan_id
      into v_est_antes, v_venc_antes, v_saldo_antes, v_plan_antes
      from public.suscripciones s
     where s.negocio_id = v_paula;

    -- 2.1 La dueña del negocio NO puede marcar Founder.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute format('select public.admin_marcar_lifetime(%L, true, %L)',
        v_paula, 'intento de la dueña') into v_r_no_super;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_r_no_super->>'ok' = 'false'
                       and v_r_no_super->>'motivo' = 'no_superadmin',
        'la dueña NO puede marcar Founder (no_superadmin)');

    -- 2.2 El superadmin marca Founder con motivo.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute format('select public.admin_marcar_lifetime(%L, true, %L)',
        v_paula, 'Fundadora 2027 — acuerdo por escrito') into v_r1;

    -- 2.3 Idempotencia: repetir no cambia nada ni duplica auditoría.
    execute format('select public.admin_marcar_lifetime(%L, true)', v_paula)
        into v_r2;

    -- 2.4 Negocio inexistente.
    execute format('select public.admin_marcar_lifetime(%L, true)',
        '00000000-0000-4000-8000-000000000000') into v_r_inexistente;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_r1->>'ok' = 'true'
                       and v_r1->>'es_lifetime' = 'true'
                       and v_r1->>'sin_cambios' = 'false',
        'el superadmin marca Founder (ok, es_lifetime, con cambio)');
    perform pg_temp.ok(v_r2->>'ok' = 'true'
                       and v_r2->>'sin_cambios' = 'true',
        'marcar dos veces es idempotente (sin_cambios)');
    perform pg_temp.ok(v_r_inexistente->>'motivo' = 'no_existe',
        'negocio inexistente → no_existe');

    -- 2.5 Estado en la base: flag, trazabilidad y nada más tocado.
    select s.es_lifetime, s.lifetime_otorgado_en, s.lifetime_otorgado_por,
           s.lifetime_motivo, s.estado, s.fecha_vencimiento,
           s.saldo_disponible, s.plan_id
      into v_lifetime, v_otorgado, v_por, v_motivo,
           v_est, v_venc, v_saldo, v_plan
      from public.suscripciones s
     where s.negocio_id = v_paula;

    perform pg_temp.ok(v_lifetime is true, 'la suscripción quedó es_lifetime = true');
    perform pg_temp.ok(v_otorgado is not null, 'lifetime_otorgado_en quedó seteado');
    perform pg_temp.ok(v_por = '44444444-4444-4444-4444-444444444444'::uuid,
        'lifetime_otorgado_por = superadmin');
    perform pg_temp.ok(v_motivo = 'Fundadora 2027 — acuerdo por escrito',
        'lifetime_motivo guarda el motivo');
    perform pg_temp.ok(v_est = v_est_antes
                       and v_venc = v_venc_antes
                       and v_saldo = v_saldo_antes
                       and v_plan = v_plan_antes,
        'marcar Founder NO toca estado, vencimiento, saldo ni plan');

    -- 2.6 Auditoría: una sola fila por cambio, con actor y detalle.
    select count(*),
           (array_agg(a.actor_user_id))[1],
           (array_agg(a.actor_email))[1],
           (array_agg(a.detalle))[1]
      into v_audit, v_actor, v_actor_email, v_detalle
      from public.audit_log a
     where a.accion = 'founder_activado'
       and a.entidad = 'suscripcion'
       and a.entidad_id = v_paula::text;

    perform pg_temp.ok(v_audit = 1,
        'audit_log tiene exactamente 1 founder_activado (idempotencia no audita)');
    perform pg_temp.ok(v_actor = '44444444-4444-4444-4444-444444444444'::uuid
                       and v_actor_email = 'superadmin@test.local',
        'audit_log registra actor (id y email)');
    perform pg_temp.ok(v_detalle->>'motivo' = 'Fundadora 2027 — acuerdo por escrito'
                       and v_detalle ? 'otorgado_en'
                       and v_detalle ? 'plan_id',
        'audit_log guarda el detalle del otorgamiento');
end;
$t$;

-- ============================================================================
-- 3. UN FOUNDER NUNCA SE BLOQUEA (ni vencido, ni sin saldo)
-- ============================================================================
do $t$
declare
    v_paula    uuid;
    v_otra     uuid;
    v_mi_f     jsonb;
    v_mi_o     jsonb;
    v_panel    jsonb;
    v_neg      jsonb;
begin
    raise notice '--- 3. Founder no se bloquea ---';

    select n.id into v_paula
      from public.negocios n where n.slug = 'paula-m-control'
     order by n.creado_en limit 1;
    select n.id into v_otra
      from public.negocios n where n.slug = 'otras-ventas'
     order by n.creado_en limit 1;

    -- Estado hostil: vencido hace 10 días y sin saldo, en los dos negocios.
    update public.suscripciones s
       set estado = 'vencido',
           saldo_disponible = 0,
           fecha_vencimiento = timezone('utc'::text, now()) - interval '10 days'
     where s.negocio_id in (v_paula, v_otra);

    -- 3.1 Founder (Paula).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_mi_f;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    -- 3.2 No Founder con el mismo estado (Otra Dueña).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_mi_o;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_mi_f->>'ok' = 'true', 'mi_suscripcion responde para el Founder');
    perform pg_temp.ok(v_mi_f->'suscripcion'->>'es_lifetime' = 'true',
        'el panel del Founder marca es_lifetime = true');
    perform pg_temp.ok(v_mi_f->'suscripcion'->>'estado' = 'vencido',
        'la fila cruda sigue vencida (el flag no reescribe el estado)');
    perform pg_temp.ok(v_mi_f->>'estado_efectivo' = 'activo',
        'estado_efectivo del Founder = activo pese al vencimiento');
    perform pg_temp.ok((v_mi_f->>'vencida')::boolean is false
                       and (v_mi_f->>'bloqueada')::boolean is false
                       and v_mi_f->>'motivo' = 'ok',
        'Founder vencido y sin saldo → NO bloqueado (motivo ok)');
    perform pg_temp.ok((v_mi_f->>'dias_restantes')::int = 9999,
        'Founder: dias_restantes = 9999 (sin vencimiento)');

    -- 3.3 Límites ilimitados (decisión D2: sentinela para la UI + flag).
    perform pg_temp.ok((v_mi_f->'limites'->>'empleados')::int = 2147483647
                       and (v_mi_f->'limites'->>'revendedores')::int = 2147483647,
        'Founder: limites del panel sin tope (2147483647)');
    perform pg_temp.ok((v_mi_f->'suscripcion'->>'limites_ilimitados')::boolean is true,
        'Founder: limites_ilimitados = true');

    -- 3.4 Contraste: el mismo estado en un negocio normal SÍ bloquea.
    perform pg_temp.ok(v_mi_o->>'ok' = 'true'
                       and v_mi_o->>'estado_efectivo' = 'vencido'
                       and (v_mi_o->>'bloqueada')::boolean is true
                       and v_mi_o->>'motivo' = 'vencida',
        'negocio sin Founder con la misma fecha → bloqueado por vencida');
    perform pg_temp.ok((v_mi_o->'limites'->>'empleados')::int = 1,
        'negocio sin Founder: límite real del plan (Emprendedor = 1 empleada)');

    -- 3.5 admin_negocios propaga los campos nuevos sin cambios en su cuerpo.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute 'select public.admin_negocios()' into v_panel;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    select x into v_neg
      from jsonb_array_elements(v_panel->'negocios') x
     where (x->>'id')::uuid = v_paula;

    perform pg_temp.ok(v_neg is not null, 'admin_negocios incluye el negocio Founder');
    perform pg_temp.ok(v_neg->'suscripcion'->>'es_lifetime' = 'true'
                       and (v_neg->'suscripcion'->>'limites_ilimitados')::boolean is true,
        'admin_negocios expone es_lifetime y limites_ilimitados');
    perform pg_temp.ok(v_neg->'suscripcion'->>'lifetime_otorgado_en' is not null
                       and v_neg->'suscripcion'->>'lifetime_motivo'
                           = 'Fundadora 2027 — acuerdo por escrito',
        'admin_negocios expone la trazabilidad del otorgamiento');
    perform pg_temp.ok((v_neg->'suscripcion'->>'bloqueada')::boolean is false,
        'admin_negocios: el Founder no aparece bloqueado');
end;
$t$;

-- ============================================================================
-- 4. SIN TOPE DE EQUIPO PARA FOUNDERS (y la no-regresión para el resto)
-- ============================================================================
do $t$
declare
    v_paula       uuid;
    v_otra        uuid;
    v_inv1        jsonb;
    v_inv2        jsonb;
    v_inv3        jsonb;
    v_inv4        jsonb;
    v_inv5        jsonb;
    v_acepta      jsonb;
    v_cupo_f_emp  integer;
    v_cupo_f_rev  integer;
    v_cupo_o_emp  integer;
    v_v_otra_1    jsonb;
    v_v_otra_2    jsonb;
    v_token       uuid;
    v_c           bigint;
    v_emp         bigint;
    v_rev         bigint;
begin
    raise notice '--- 4. Sin tope de equipo para Founders ---';

    select n.id into v_paula
      from public.negocios n where n.slug = 'paula-m-control'
     order by n.creado_en limit 1;
    select n.id into v_otra
      from public.negocios n where n.slug = 'otras-ventas'
     order by n.creado_en limit 1;

    -- 4.1 La dueña (Founder) invita 3 empleadas: el plan Emprendedor permite 1.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''empleada@test.local'', ''empleado'')'
        into v_inv1;
    execute 'select public.invitar_miembro(''revendedora@test.local'', ''empleado'')'
        into v_inv2;
    execute 'select public.invitar_miembro(''otra@test.local'', ''empleado'')'
        into v_inv3;

    -- 4.2 Cambio de rol y 3 revendedoras (el plan permite 2).
    execute 'select public.invitar_miembro(''empleada@test.local'', ''revendedor'')'
        into v_inv4;
    execute 'select public.invitar_miembro(''revendedora@test.local'', ''revendedor'')'
        into v_inv5;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_inv1->>'ok' = 'true' and v_inv1->>'motivo' = 'invitado',
        'Founder: 1ª empleada invitada (sin tope)');
    perform pg_temp.ok(v_inv2->>'ok' = 'true' and v_inv2->>'motivo' = 'invitado',
        'Founder: 2ª empleada invitada aunque el plan permite 1');
    perform pg_temp.ok(v_inv3->>'ok' = 'true' and v_inv3->>'motivo' = 'invitado',
        'Founder: 3ª empleada invitada');
    perform pg_temp.ok(v_inv4->>'ok' = 'true' and v_inv4->>'motivo' = 'actualizado',
        'Founder: cambio de rol a revendedora permitido');
    perform pg_temp.ok(v_inv5->>'ok' = 'true' and v_inv5->>'motivo' = 'actualizado',
        'Founder: 2ª revendedora (el plan permite 2, ya no bloquea)');

    select count(*) filter (where m.rol = 'empleado'),
           count(*) filter (where m.rol = 'revendedor')
      into v_emp, v_rev
      from public.miembros_negocio m
     where m.negocio_id = v_paula
       and m.activo;
    perform pg_temp.ok(v_emp = 1 and v_rev = 2,
        'miembros activos del Founder: 1 empleada + 2 revendedoras');

    -- 4.3 f6_cupo devuelve "sin tope" para el Founder.
    v_cupo_f_emp := public.f6_cupo(v_paula, 'empleado', null, null, false);
    v_cupo_f_rev := public.f6_cupo(v_paula, 'revendedor', null, null, false);
    perform pg_temp.ok(v_cupo_f_emp = 2147483647,
        'f6_cupo empleado: sin tope para el Founder');
    perform pg_temp.ok(v_cupo_f_rev = 2147483647,
        'f6_cupo revendedor: sin tope para el Founder');

    -- 4.4 Link de invitación: aceptar cuando el plan ya está lleno.
    --     Se prepara la invitación pendiente directo en la tabla (setup de test).
    insert into public.invitaciones_pendientes (negocio_id, email, rol, creado_por)
    values (v_paula, 'intrusa@test.local', 'empleado',
            '11111111-1111-1111-1111-111111111111')
    returning token into v_token;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', true);
    execute format('select public.aceptar_invitacion(%L)', v_token) into v_acepta;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_acepta->>'ok' = 'true',
        'Founder: aceptar un link de invitación no se bloquea por cupo');
    select count(*) into v_c
      from public.miembros_negocio m
     where m.negocio_id = v_paula
       and m.usuario_id = '66666666-6666-6666-6666-666666666666'::uuid
       and m.rol = 'empleado'
       and m.activo;
    perform pg_temp.ok(v_c = 1, 'el link sumó a la empleada (fundador sin tope)');

    -- 4.5 Contraste de no-regresión: un negocio SIN Founder sí respeta el plan.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''revendedora@test.local'', ''empleado'')'
        into v_v_otra_1;
    execute 'select public.invitar_miembro(''empleada@test.local'', ''empleado'')'
        into v_v_otra_2;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_v_otra_1->>'ok' = 'true'
                       and v_v_otra_1->>'motivo' = 'invitado',
        'negocio normal: entra la 1ª empleada (límite 1)');
    perform pg_temp.ok(v_v_otra_2->>'ok' = 'false'
                       and v_v_otra_2->>'motivo' = 'limite_empleados',
        'negocio normal: la 2ª empleada sigue bloqueada por el plan');

    v_cupo_o_emp := public.f6_cupo(v_otra, 'empleado', null, null, false);
    perform pg_temp.ok(v_cupo_o_emp = 0,
        'f6_cupo del negocio normal: 0 lugares (no cambió la regla)');
end;
$t$;

-- ============================================================================
-- 5. RESGUARDO EN CARGA DE SALDO
-- ============================================================================
do $t$
declare
    v_paula     uuid;
    v_otra      uuid;
    v_r_founder jsonb;
    v_r_normal  jsonb;
    v_est_antes text;
    v_venc_antes timestamptz;
    v_saldo_antes numeric;
    v_est       text;
    v_venc      timestamptz;
    v_saldo     numeric;
    v_movs      bigint;
begin
    raise notice '--- 5. Resguardo en carga de saldo ---';

    select n.id into v_paula
      from public.negocios n where n.slug = 'paula-m-control'
     order by n.creado_en limit 1;
    select n.id into v_otra
      from public.negocios n where n.slug = 'otras-ventas'
     order by n.creado_en limit 1;

    select s.estado, s.fecha_vencimiento, s.saldo_disponible
      into v_est_antes, v_venc_antes, v_saldo_antes
      from public.suscripciones s where s.negocio_id = v_paula;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);

    -- 5.1 Carga sobre el Founder: se rechaza.
    execute format('select public.cargar_saldo_negocio(%L, %s, %L)',
        v_paula, 50, 'https://comprobantes/founder') into v_r_founder;

    -- 5.2 Carga sobre un negocio normal: sigue funcionando.
    execute format('select public.cargar_saldo_negocio(%L, %s)',
        v_otra, 10) into v_r_normal;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_r_founder->>'ok' = 'false'
                       and v_r_founder->>'motivo' = 'es_founder'
                       and (v_r_founder->>'es_lifetime')::boolean is true,
        'cargar saldo a un Founder → ok:false motivo es_founder');
    perform pg_temp.ok(v_r_founder->>'detalle' is not null,
        'el rechazo explica qué hacer (detalle)');

    select s.estado, s.fecha_vencimiento, s.saldo_disponible
      into v_est, v_venc, v_saldo
      from public.suscripciones s where s.negocio_id = v_paula;

    perform pg_temp.ok(v_est = v_est_antes
                       and v_venc = v_venc_antes
                       and v_saldo = v_saldo_antes,
        'el rechazo no modifica estado, vencimiento ni saldo del Founder');

    select count(*) into v_movs
      from public.billetera_movimientos b
     where b.negocio_id = v_paula;
    perform pg_temp.ok(v_movs = 0,
        'el rechazo no inserta movimientos de billetera');

    perform pg_temp.ok(v_r_normal->>'ok' = 'true'
                       and (v_r_normal->>'saldo_disponible')::numeric = 10,
        'un negocio normal sí puede cargar saldo (no-regresión)');
end;
$t$;

-- ============================================================================
-- 6. MÉTRICAS SAAS: Founders fuera del MRR
-- ============================================================================
do $t$
declare
    v_paula        uuid;
    v_otra         uuid;
    v_m            jsonb;
    v_exp_activos  bigint;
    v_exp_trial    bigint;
    v_exp_founders bigint;
    v_exp_total    bigint;
    v_exp_mrr      numeric;
    v_exp_f_act    bigint;
    v_planes_mrr   numeric;
begin
    raise notice '--- 6. Métricas SaaS ---';

    select n.id into v_paula
      from public.negocios n where n.slug = 'paula-m-control'
     order by n.creado_en limit 1;
    select n.id into v_otra
      from public.negocios n where n.slug = 'otras-ventas'
     order by n.creado_en limit 1;

    -- Estado determinista: Otra (paga) activa y al día; el resto vencido.
    update public.suscripciones s
       set estado = case when s.negocio_id = v_otra then 'activo' else 'vencido' end,
           saldo_disponible = case when s.negocio_id = v_otra then 10 else 0 end,
           fecha_vencimiento = case
               when s.negocio_id = v_otra
                   then timezone('utc'::text, now()) + interval '20 days'
               else timezone('utc'::text, now()) - interval '5 days'
           end;

    -- Expectativas calculadas aparte (misma semántica documentada).
    select count(*) into v_exp_activos
      from public.suscripciones s
     where s.estado = 'activo'
       and s.fecha_vencimiento >= current_date
       and not s.es_lifetime;

    select count(*) into v_exp_trial
      from public.suscripciones s
     where s.estado = 'trial'
       and s.fecha_vencimiento >= current_date
       and not s.es_lifetime;

    select count(*) into v_exp_founders
      from public.suscripciones s
     where s.es_lifetime;

    select count(*) into v_exp_total from public.negocios;

    select coalesce(sum(p.precio_usd), 0) into v_exp_mrr
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.estado = 'activo'
       and s.fecha_vencimiento >= current_date
       and not s.es_lifetime;

    select count(*) into v_exp_f_act
      from public.suscripciones s
     where s.es_lifetime
       and exists (
           select 1 from public.miembros_negocio m
            where m.negocio_id = s.negocio_id and m.activo
       );

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute 'select public.admin_metricas_saas()' into v_m;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok((v_m->>'founders_total')::bigint = 1,
        'founders_total = 1 (Paula marcada)');
    perform pg_temp.ok((v_m->>'founders_activos')::bigint = v_exp_f_act
                       and (v_m->>'founders_activos')::bigint = 1,
        'founders_activos cuenta los Founders con el negocio en uso');
    perform pg_temp.ok((v_m->>'mrr_usd')::numeric = v_exp_mrr,
        'mrr_usd coincide con la suma de planes de los NO Founder');
    perform pg_temp.ok((v_m->>'mrr_usd')::numeric = 7,
        'mrr_usd = 7 (sólo Otras Ventas; el Founder no factura)');
    perform pg_temp.ok((v_m->>'negocios_activos')::bigint = v_exp_activos
                       and (v_m->>'negocios_activos')::bigint = 1,
        'negocios_activos excluye a los Founders');
    perform pg_temp.ok((v_m->>'negocios_trial')::bigint = v_exp_trial,
        'negocios_trial excluye a los Founders');
    perform pg_temp.ok((v_m->>'negocios_total')::bigint = v_exp_total,
        'negocios_total sigue siendo el total de negocios');

    -- Invariante: total = activos + trial + vencidos + founders.
    perform pg_temp.ok(
        (v_m->>'negocios_total')::bigint
        = (v_m->>'negocios_activos')::bigint
        + (v_m->>'negocios_trial')::bigint
        + (v_m->>'negocios_vencidos')::bigint
        + (v_m->>'founders_total')::bigint,
        'invariante: total = activos + trial + vencidos + founders');

    -- El desglose por plan tampoco cuenta Founders.
    select coalesce(sum((p->>'mrr_usd')::numeric), 0) into v_planes_mrr
      from jsonb_array_elements(v_m->'planes') p;
    perform pg_temp.ok(v_planes_mrr = (v_m->>'mrr_usd')::numeric,
        'el desglose por plan suma el mismo MRR sin Founders');

    perform pg_temp.ok(
        not exists (
            select 1
              from jsonb_array_elements(v_m->'planes') p
             where (p->>'negocios')::int > 0
               and (p->>'nombre') is null
        ),
        'el desglose por plan sigue teniendo nombre');
end;
$t$;

-- ============================================================================
-- 7. REVOCAR FOUNDER Y NO-REGRESIÓN
-- ============================================================================
do $t$
declare
    v_paula     uuid;
    v_r_rev     jsonb;
    v_lifetime  boolean;
    v_otorgado  timestamptz;
    v_por       uuid;
    v_motivo    text;
    v_audit     bigint;
    v_detalle   jsonb;
    v_mi        jsonb;
    v_cupo      integer;
    v_exp_cupo  integer;
    v_carga     jsonb;
begin
    raise notice '--- 7. Revocar Founder ---';

    select n.id into v_paula
      from public.negocios n where n.slug = 'paula-m-control'
     order by n.creado_en limit 1;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute format('select public.admin_marcar_lifetime(%L, false, %L)',
        v_paula, 'Fin de la promoción') into v_r_rev;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_r_rev->>'ok' = 'true'
                       and v_r_rev->>'es_lifetime' = 'false'
                       and v_r_rev->>'sin_cambios' = 'false',
        'el superadmin revoca Founder');

    select s.es_lifetime, s.lifetime_otorgado_en, s.lifetime_otorgado_por,
           s.lifetime_motivo
      into v_lifetime, v_otorgado, v_por, v_motivo
      from public.suscripciones s where s.negocio_id = v_paula;

    perform pg_temp.ok(v_lifetime is false, 'es_lifetime volvió a false');
    perform pg_temp.ok(v_otorgado is null and v_por is null and v_motivo is null,
        'la revocación limpia las 3 columnas de trazabilidad');

    select count(*), (array_agg(a.detalle))[1]
      into v_audit, v_detalle
      from public.audit_log a
     where a.accion = 'founder_revocado'
       and a.entidad_id = v_paula::text;

    perform pg_temp.ok(v_audit = 1, 'audit_log registra 1 founder_revocado');
    perform pg_temp.ok(v_detalle ? 'otorgado_en_anterior'
                       and v_detalle->>'otorgado_en_anterior' is not null,
        'la auditoría conserva la trazabilidad del otorgamiento anterior');

    -- 7.1 El negocio vuelve a la regla normal (vencido del paso 6).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_mi;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok((v_mi->>'bloqueada')::boolean is true
                       and v_mi->>'motivo' = 'vencida',
        'sin Founder, el negocio vencido vuelve a bloquearse');
    perform pg_temp.ok((v_mi->'limites'->>'empleados')::int = 1,
        'sin Founder, los límites vuelven a los del plan');

    -- 7.2 f6_cupo vuelve a la fórmula real.
    v_exp_cupo := 1 - (
        select count(*) from public.miembros_negocio m
         where m.negocio_id = v_paula and m.activo and m.rol = 'empleado'
    );
    v_cupo := public.f6_cupo(v_paula, 'empleado', null, null, false);
    perform pg_temp.ok(v_cupo = v_exp_cupo,
        'f6_cupo vuelve al cupo real del plan (sin tope ya no aplica)');

    -- 7.3 El resguardo de saldo ya no aplica: la carga vuelve a funcionar.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute format('select public.cargar_saldo_negocio(%L, %s)', v_paula, 10)
        into v_carga;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_carga->>'ok' = 'true'
                       and (v_carga->>'saldo_disponible')::numeric = 10,
        'revocado el Founder, cargar saldo vuelve a funcionar');
end;
$t$;

-- ============================================================================
-- CIERRE
-- ============================================================================
do $t$
begin
    raise notice 'TODO OK — Fase A (Founders/Lifetime) verificada: % aserciones',
        (select count(*) from pg_temp.f40_checks);
end;
$t$;
