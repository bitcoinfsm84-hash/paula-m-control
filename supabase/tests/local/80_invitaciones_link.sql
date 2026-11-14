-- ============================================================================
-- 80_invitaciones_link.sql — VERIFICACIÓN REAL DE LA FASE 6
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos (en orden, sobre la base de prueba):
--   1. 00_bootstrap.sql
--   2. schema.sql
--   3. 01_seed_datos.sql
--   4. multi-tenant-fase1.sql
--   5. fase2-1-catalogo-publico.sql
--   6. fase3-equipo-invitaciones.sql
--   7. fase4-suscripciones.sql
--   8. fase5-identidad-negocio.sql
--   9. fase6-invitaciones-link.sql   (dos veces: idempotencia)
--
-- Qué verifica:
--   * Tabla, RLS, índices y privilegios.
--   * invitar_miembro con correo inexistente → token y link; reinvitar rota el
--     token sin duplicar; contrato intacto para correos existentes.
--   * Límites del plan contando invitaciones pendientes.
--   * aceptar_invitacion con token y sin token, correo incorrecto, token usado,
--     límites al aceptar y anon.
--   * invitaciones_negocio() y RLS por rol.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.inv_checks (
    orden   serial primary key,
    mensaje text not null
);

create or replace function pg_temp.ok(p_ok boolean, p_mensaje text)
returns void
language plpgsql
as $fn$
begin
    if p_ok is not true then
        raise exception 'FALLÓ la verificación: %', p_mensaje;
    end if;
    insert into pg_temp.inv_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

do $t$
declare
    v_negocio    uuid;
    v_slug       text;
    v_otra       uuid;
    v_paula      uuid := '11111111-1111-1111-1111-111111111111';
    v_emp        uuid := '22222222-2222-2222-2222-222222222222';
    v_rev        uuid := '33333333-3333-3333-3333-333333333333';
    v_otra_duena uuid := '55555555-5555-5555-5555-555555555555';
    v_nueva1     uuid := '77777777-7777-4777-8777-777777777777';
    v_nueva4     uuid := '88888888-8888-4888-8888-888888888888';
    v_nueva6     uuid := '99999999-9999-4999-8999-999999999999';
    v_json       jsonb;
    v_json2      jsonb;
    v_txt        text;
    v_token      uuid;
    v_token2     uuid;
    v_bytea_ok   boolean;
    v_c          bigint;
    v_rows       bigint;
    v_err        text;
begin
    select n.id, n.slug into v_negocio, v_slug
      from public.negocios n
     where n.slug = 'paula-m-control'
     order by n.creado_en, n.id
     limit 1;

    select n.id into v_otra
      from public.negocios n
     where n.slug = 'otras-ventas'
     order by n.creado_en, n.id
     limit 1;

    perform pg_temp.ok(v_negocio is not null and v_otra is not null,
        'existen los dos negocios del seed');

    -- =====================================================================
    raise notice '--- 1. Estructura, índices, RLS y privilegios ---';
    -- =====================================================================

    select count(*) into v_c
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'invitaciones_pendientes'
       and column_name in ('id','negocio_id','email','rol','token',
                           'creado_por','creado_en','usado','usado_en','usado_por');
    perform pg_temp.ok(v_c = 10, 'la tabla tiene las 10 columnas del contrato');

    select count(*) into v_c
      from pg_indexes
     where schemaname = 'public'
       and tablename = 'invitaciones_pendientes'
       and indexname = 'idx_f6_inv_pend_activa';
    perform pg_temp.ok(v_c = 1, 'existe el índice único parcial (negocio_id, lower(email))');

    select c.relrowsecurity into v_bytea_ok
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'invitaciones_pendientes';
    perform pg_temp.ok(v_bytea_ok is true, 'RLS está habilitada en invitaciones_pendientes');

    select count(*) into v_c
      from pg_policies
     where schemaname = 'public'
       and tablename = 'invitaciones_pendientes'
       and cmd = 'SELECT'
       and qual like '%es_admin_negocio%';
    perform pg_temp.ok(v_c = 1, 'hay una política SELECT con es_admin_negocio');

    select count(*) into v_c
      from pg_policies
     where schemaname = 'public'
       and tablename = 'invitaciones_pendientes'
       and cmd in ('INSERT','UPDATE','DELETE');
    perform pg_temp.ok(v_c = 0, 'no hay políticas de escritura para clientes');

    perform pg_temp.ok(
        has_table_privilege('authenticated', 'public.invitaciones_pendientes', 'SELECT'),
        'authenticated puede SELECT en la tabla (RLS filtra)');
    perform pg_temp.ok(
        not has_table_privilege('authenticated', 'public.invitaciones_pendientes', 'INSERT'),
        'authenticated NO puede INSERT directo en la tabla');
    perform pg_temp.ok(
        not has_table_privilege('anon', 'public.invitaciones_pendientes', 'SELECT'),
        'anon no tiene SELECT en la tabla');

    perform pg_temp.ok(
        has_function_privilege('authenticated', 'public.aceptar_invitacion(uuid)', 'EXECUTE'),
        'authenticated puede ejecutar aceptar_invitacion');
    perform pg_temp.ok(
        has_function_privilege('authenticated', 'public.invitaciones_negocio()', 'EXECUTE'),
        'authenticated puede ejecutar invitaciones_negocio');
    perform pg_temp.ok(
        not has_function_privilege('anon', 'public.aceptar_invitacion(uuid)', 'EXECUTE'),
        'anon NO puede ejecutar aceptar_invitacion');

    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('aceptar_invitacion', 'invitaciones_negocio', 'f6_cupo', 'f6_link_invitacion')
       and p.prosecdef;
    perform pg_temp.ok(v_c = 4, 'las 4 funciones nuevas son SECURITY DEFINER');

    perform pg_temp.ok(
        public.f6_link_invitacion('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid)
        = 'https://paula-m-control-app.vercel.app/invitacion/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        'el link por defecto usa la URL pública configurada');

    -- =====================================================================
    raise notice '--- 2. Invitación a correo SIN cuenta ---';
    -- =====================================================================

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''nueva1@test.local'', ''empleado'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok((v_json->>'ok')::boolean is true, 'invitar correo nuevo → ok');
    perform pg_temp.ok((v_json->>'pendiente')::boolean is true, 'invitar correo nuevo → pendiente=true');
    perform pg_temp.ok(v_json->>'motivo' = 'invitacion_pendiente', 'motivo invitacion_pendiente');
    perform pg_temp.ok(v_json->>'email' = 'nueva1@test.local', 'devuelve el email normalizado');
    perform pg_temp.ok(v_json->>'rol' = 'empleado', 'devuelve el rol invitado');
    perform pg_temp.ok((v_json->>'negocio_id')::uuid = v_negocio, 'devuelve el negocio');
    perform pg_temp.ok(v_json->>'nombre_negocio' = 'Paula M Control', 'devuelve el nombre del negocio');
    perform pg_temp.ok(position('usuario_id' in v_json::text) = 0,
        'la rama pendiente no devuelve usuario_id');
    perform pg_temp.ok((v_json->>'token') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
        'el token es un UUID válido');
    perform pg_temp.ok(
        v_json->>'link_invitacion' = 'https://paula-m-control-app.vercel.app/invitacion/' || (v_json->>'token'),
        'el link_invitacion apunta a /invitacion/<token>');

    v_token := (v_json->>'token')::uuid;

    select count(*) into v_c
      from public.invitaciones_pendientes
     where negocio_id = v_negocio and email = 'nueva1@test.local' and not usado;
    perform pg_temp.ok(v_c = 1, 'queda 1 invitación pendiente usable');

    -- Reinvitar el mismo email como revendedor: rota el token, no duplica.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''nueva1@test.local'', ''revendedor'')' into v_json2;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok((v_json2->>'ok')::boolean is true, 'reinvitar el mismo correo → ok');
    perform pg_temp.ok((v_json2->>'token')::uuid <> v_token, 'reinvitar ROTA el token');
    perform pg_temp.ok(v_json2->>'rol' = 'revendedor', 'reinvitar actualiza el rol');

    select count(*) into v_c
      from public.invitaciones_pendientes
     where negocio_id = v_negocio and email = 'nueva1@test.local';
    perform pg_temp.ok(v_c = 1, 'reinvitar no duplica filas');

    v_token := (v_json2->>'token')::uuid;

    -- La dueña ve sus pendientes.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitaciones_negocio()' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok((v_json->>'ok')::boolean is true, 'invitaciones_negocio → ok para la dueña');
    perform pg_temp.ok(jsonb_array_length(v_json->'invitaciones') = 1, 'lista 1 invitación pendiente');
    perform pg_temp.ok(v_json->'invitaciones'->0->>'email' = 'nueva1@test.local',
        'la lista trae el email');
    perform pg_temp.ok(v_json->'invitaciones'->0->>'token' = v_token::text,
        'la lista trae el token vigente');
    perform pg_temp.ok(
        v_json->'invitaciones'->0->>'link_invitacion' like '%/invitacion/%',
        'la lista trae el link');

    -- =====================================================================
    raise notice '--- 3. Contrato intacto para correos EXISTENTES ---';
    -- =====================================================================

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''empleada@test.local'', ''empleado'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok((v_json->>'ok')::boolean is true, 'invitar correo existente → ok');
    perform pg_temp.ok(v_json->>'motivo' = 'invitado', 'motivo invitado (contrato Fase 3)');
    perform pg_temp.ok(v_json->>'usuario_id' = v_emp::text, 'devuelve usuario_id');
    perform pg_temp.ok(coalesce((v_json->>'pendiente')::boolean, false) is false,
        'no marca pendiente para un correo existente');

    select count(*) into v_c
      from public.miembros_negocio
     where negocio_id = v_negocio and usuario_id = v_emp and activo;
    perform pg_temp.ok(v_c = 1, 'la empleada quedó como miembro activa');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''empleada@test.local'', ''empleado'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_json->>'motivo' = 'actualizado', 'reinvitar a miembro existente → actualizado');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''paula@test.local'', ''empleado'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_json->>'motivo' = 'es_dueno', 'no se puede invitar a la dueña');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''revendedora@test.local'', ''empleado'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_json->>'motivo' = 'limite_empleados',
        'con 1 empleada activa, otra empleada → limite_empleados');
    perform pg_temp.ok(coalesce(v_json->>'detalle','') <> '', 'el límite trae detalle');

    -- =====================================================================
    raise notice '--- 4. Límites con invitaciones pendientes ---';
    -- =====================================================================

    -- revendedores: cupo 2. nueva1 ya es pendiente (1).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''nueva2@test.local'', ''revendedor'')' into v_json2;
    execute 'select public.invitar_miembro(''nueva3@test.local'', ''revendedor'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok((v_json2->>'ok')::boolean is true, '2ª revendedora pendiente → ok');
    perform pg_temp.ok(v_json->>'motivo' = 'limite_revendedores',
        '3ª revendedora pendiente → limite_revendedores');
    select count(*) into v_c
      from public.invitaciones_pendientes
     where negocio_id = v_negocio and email = 'nueva3@test.local';
    perform pg_temp.ok(v_c = 0, 'cuando falla el límite NO se crea la invitación');

    -- Empleado: cupo 1 y ya está empleada activa → pendiente bloqueada.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''nuevaemp@test.local'', ''empleado'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_json->>'motivo' = 'limite_empleados',
        'pendiente de empleado bloqueada con cupo lleno');

    -- La empleada se desactiva: se libera cupo para una nueva pendiente.
    update public.miembros_negocio
       set activo = false
     where negocio_id = v_negocio and usuario_id = v_emp;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''nuevaemp@test.local'', ''empleado'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok((v_json->>'ok')::boolean is true,
        'al desactivar a la empleada se libera el cupo y se crea la pendiente');

    update public.miembros_negocio
       set activo = true
     where negocio_id = v_negocio and usuario_id = v_emp;

    -- =====================================================================
    raise notice '--- 5. Aceptar con token y sin token ---';
    -- =====================================================================

    -- Deja libre el cupo de empleado para probar la invitación con token.
    -- La pendiente de "nuevaemp" (creada al liberar cupo) también ocupa lugar:
    -- se descarta para simular un link viejo que ya no se va a usar.
    update public.miembros_negocio
       set activo = false
     where negocio_id = v_negocio and usuario_id = v_emp;
    update public.invitaciones_pendientes
       set usado = true
     where negocio_id = v_negocio
       and email = 'nuevaemp@test.local'
       and not usado;

    -- Simula que la persona invitada se registra con Google.
    insert into auth.users (id, email) values (v_nueva1, 'nueva1@test.local')
    on conflict (id) do update set email = excluded.email;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"77777777-7777-4777-8777-777777777777","role":"authenticated"}', true);
    execute 'select public.aceptar_invitacion(null)' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok((v_json->>'ok')::boolean is true, 'aceptar sin token → ok');
    perform pg_temp.ok((v_json->>'ya_miembro')::boolean is false, 'aceptar sin token → ya_miembro=false');
    perform pg_temp.ok(v_json->>'negocio_id' = v_negocio::text, 'aceptar devuelve el negocio');
    perform pg_temp.ok(v_json->>'rol' = 'revendedor', 'aceptar devuelve el rol de la invitación');
    perform pg_temp.ok(v_json->>'nombre_negocio' = 'Paula M Control', 'aceptar devuelve el nombre');

    select count(*) into v_c
      from public.miembros_negocio
     where negocio_id = v_negocio and usuario_id = v_nueva1 and activo and rol = 'revendedor';
    perform pg_temp.ok(v_c = 1, 'la cuenta nueva quedó vinculada como revendedora activa');

    select usado into v_bytea_ok
      from public.invitaciones_pendientes
     where token = v_token;
    perform pg_temp.ok(v_bytea_ok is true, 'la invitación quedó marcada como usada');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"77777777-7777-4777-8777-777777777777","role":"authenticated"}', true);
    execute 'select public.aceptar_invitacion(null)' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_json->>'motivo' = 'sin_invitacion',
        'sin token y sin pendientes → sin_invitacion');

    -- Token usado explícitamente → ya_usada.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"77777777-7777-4777-8777-777777777777","role":"authenticated"}', true);
    execute 'select public.aceptar_invitacion(''' || v_token || '''::uuid)' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_json->>'motivo' = 'ya_usada', 'reusar el token → ya_usada');

    -- Token inexistente.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"77777777-7777-4777-8777-777777777777","role":"authenticated"}', true);
    execute 'select public.aceptar_invitacion(''aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa''::uuid)' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_json->>'motivo' = 'token_invalido', 'token inexistente → token_invalido');

    -- Correo distinto al invitado.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''nueva4@test.local'', ''empleado'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    v_token2 := (v_json->>'token')::uuid;
    insert into auth.users (id, email) values (v_nueva4, 'nueva4@test.local')
    on conflict (id) do update set email = excluded.email;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"77777777-7777-4777-8777-777777777777","role":"authenticated"}', true);
    execute 'select public.aceptar_invitacion(''' || v_token2 || '''::uuid)' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_json->>'motivo' = 'email_no_coincide',
        'token de otro correo → email_no_coincide');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"88888888-8888-4888-8888-888888888888","role":"authenticated"}', true);
    execute 'select public.aceptar_invitacion(''' || v_token2 || '''::uuid)' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok((v_json->>'ok')::boolean is true, 'el correo correcto acepta con token');
    perform pg_temp.ok(v_json->>'rol' = 'empleado', 'aceptar con token devuelve el rol');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"88888888-8888-4888-8888-888888888888","role":"authenticated"}', true);
    execute 'select public.aceptar_invitacion(''' || v_token2 || '''::uuid)' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_json->>'motivo' = 'ya_usada', 'segundo uso del token → ya_usada');

    -- Sin claims → sin_sesion (authenticated sin sub).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', '{}', true);
    execute 'select public.aceptar_invitacion(null)' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_json->>'motivo' = 'sin_sesion', 'authenticated sin claims → sin_sesion');

    -- anon → 42501.
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    v_err := null;
    begin
        execute 'select public.aceptar_invitacion(null)' into v_json;
    exception when insufficient_privilege then
        v_err := '42501';
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_err = '42501', 'anon no puede ejecutar aceptar_invitacion (42501)');

    -- =====================================================================
    raise notice '--- 6. Límite al aceptar y lista de pendientes ---';
    -- =====================================================================

    -- Libera cupo de empleado y crea una pendiente nueva.
    update public.miembros_negocio set activo = false
     where negocio_id = v_negocio and usuario_id = v_nueva4;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''nueva6@test.local'', ''empleado'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    v_token2 := (v_json->>'token')::uuid;

    insert into auth.users (id, email) values (v_nueva6, 'nueva6@test.local')
    on conflict (id) do update set email = excluded.email;

    -- Alguien más toma el cupo antes de que acepte (por SQL directo).
    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    values (v_negocio, v_emp, 'empleado', true)
    on conflict (negocio_id, usuario_id) do update set activo = true;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"99999999-9999-4999-8999-999999999999","role":"authenticated"}', true);
    execute 'select public.aceptar_invitacion(''' || v_token2 || '''::uuid)' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_json->>'motivo' = 'limite_empleados',
        'si el cupo se llenó, aceptar → limite_empleados');
    select usado into v_bytea_ok
      from public.invitaciones_pendientes where token = v_token2;
    perform pg_temp.ok(v_bytea_ok is false, 'la invitación NO se marca usada si no hay cupo');

    -- Lista de pendientes: la usada no aparece.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitaciones_negocio()' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(position(v_token::text in v_json::text) = 0,
        'la invitación usada no aparece en la lista');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute 'select public.invitaciones_negocio()' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_json->>'motivo' = 'no_admin',
        'una empleada no puede listar invitaciones (no_admin)');

    -- RLS: cada dueña ve solo lo suyo; empleada y anon no ven nada.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select count(*) from public.invitaciones_pendientes where negocio_id = ''' || v_negocio || '''' into v_c;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_c >= 1, 'la dueña ve las invitaciones de su negocio');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', true);
    execute 'select count(*) from public.invitaciones_pendientes' into v_c;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_c = 0, 'otra dueña no ve invitaciones ajenas (0 filas)');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute 'select count(*) from public.invitaciones_pendientes' into v_c;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_c = 0, 'una empleada no ve invitaciones (0 filas)');

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    v_err := null;
    begin
        execute 'select count(*) from public.invitaciones_pendientes' into v_c;
    exception when insufficient_privilege then
        v_err := '42501';
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_err = '42501', 'anon no puede leer invitaciones (42501)');

    -- INSERT directo como admin → RLS/permiso lo bloquea.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    v_err := null;
    begin
        execute 'insert into public.invitaciones_pendientes (negocio_id, email, rol, creado_por)
                 values (''' || v_negocio || ''', ''hack@test.local'', ''empleado'', ''' || v_paula || ''')';
    exception when others then
        v_err := 'bloqueado';
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.ok(v_err = 'bloqueado', 'un admin no puede INSERT directo en la tabla');

    -- =====================================================================
    raise notice '--- 7. Resumen ---';
    -- =====================================================================

    select count(*) into v_c from pg_temp.inv_checks;
    raise notice 'INVITACIONES POR LINK (Fase 6): % verificaciones aprobadas', v_c;
    raise notice 'TODO OK — invitaciones por link verificadas (% aserciones)', v_c;
end;
$t$;

select 'INVITACIONES POR LINK (Fase 6): ' || count(*) || ' verificaciones aprobadas' as resumen
  from pg_temp.inv_checks;

select 'TODO OK — invitaciones por link verificadas' as resultado;
