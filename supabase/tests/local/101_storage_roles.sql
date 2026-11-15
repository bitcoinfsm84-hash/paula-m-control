-- ============================================================================
-- 101_storage_roles.sql — FASE 10.1: ROLES EN STORAGE
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
-- Requiere Fase 10 y Fase 10.1 aplicadas.
--
-- Verifica que las políticas del bucket `productos`:
--   * SELECT público (catálogo anónimo).
--   * INSERT/UPDATE/DELETE sólo para `authenticated` con membresía activa
--     admin/empleado del negocio de la primera carpeta.
--   * Revendedor y anon no pueden escribir; un negocio no escribe en otro.
-- ============================================================================

set client_min_messages = notice;

-- Preparación del harness: Supabase ya trae RLS y grant de lectura para anon.
do $rls$
begin
    if to_regclass('storage.objects') is not null then
        execute 'alter table storage.objects enable row level security';
        execute 'grant select on storage.objects to anon';
    end if;
end
$rls$;

create table if not exists pg_temp.st_checks (
    orden   serial primary key,
    mensaje text not null
);

create or replace function pg_temp.st_ok(p_ok boolean, p_mensaje text)
returns void
language plpgsql
as $fn$
begin
    if p_ok is not true then
        raise exception 'FALLÓ la verificación: %', p_mensaje;
    end if;
    insert into pg_temp.st_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

do $t$
declare
    v_paula  uuid := '11111111-1111-1111-1111-111111111111';
    v_emp    uuid := '22222222-2222-2222-2222-222222222222';
    v_rev    uuid := '33333333-3333-3333-3333-333333333333';
    v_p      uuid;
    v_otro   uuid;
    v_path_a text;
    v_path_e text;
    v_path_r text;
    v_path_o text;
    v_path_i text;
    v_err    text;
    v_puede  boolean;
    v_c      bigint;
begin
    select n.id into v_p
      from public.negocios n
     where n.dueno_id = v_paula
     order by n.creado_en, n.id
     limit 1;

    select n.id into v_otro
      from public.negocios n
     where n.dueno_id = '55555555-5555-5555-5555-555555555555'
     order by n.creado_en, n.id
     limit 1;

    perform pg_temp.st_ok(v_p is not null and v_otro is not null,
        'existen los dos negocios del seed');

    -- Membresías activas para probar roles (idempotente).
    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    values
        (v_p, v_emp, 'empleado', true),
        (v_p, v_rev, 'revendedor', true)
    on conflict (negocio_id, usuario_id) do update
       set rol = excluded.rol, activo = true;

    -- 1. Roles explícitos en las políticas.
    select count(*) into v_c
      from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and policyname = 'f10_productos_select_publico'
       and 'public' = any(roles);
    perform pg_temp.st_ok(v_c = 1, 'SELECT del bucket productos es público');

    select count(*) into v_c
      from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and policyname in (
           'f10_productos_insert_admin_empleado',
           'f10_productos_update_admin_empleado',
           'f10_productos_delete_admin_empleado'
       )
       and 'authenticated' = any(roles);
    perform pg_temp.st_ok(v_c = 3, 'INSERT/UPDATE/DELETE aplican a authenticated');

    select count(*) into v_c
      from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and policyname like 'f10_productos_%'
       and 'anon' = any(roles);
    perform pg_temp.st_ok(v_c = 0, 'ninguna política de escritura aplica a anon');

    -- 2. Helper: revendedor false, admin/empleado true.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
    execute 'select public.f10_puede_escribir_foto(''' || v_p || '/x.jpg'')' into v_puede;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.st_ok(v_puede is false, 'la revendedora NO pasa el helper de escritura');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute 'select public.f10_puede_escribir_foto(''' || v_p || '/x.jpg'')' into v_puede;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.st_ok(v_puede is true, 'la empleada activa SÍ pasa el helper');

    -- 3. Escritura real según rol/path.
    v_path_a := v_p::text || '/foto-admin-101.jpg';
    v_path_e := v_p::text || '/foto-emp-101.jpg';
    v_path_r := v_p::text || '/foto-rev-101.jpg';
    v_path_o := v_otro::text || '/foto-otro-101.jpg';
    v_path_i := 'no-es-uuid/foto-101.jpg';

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute format('insert into storage.objects (bucket_id, name) values (%L, %L)',
        'productos', v_path_a);
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.st_ok(true, 'la dueña sube una foto en su carpeta');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute format('insert into storage.objects (bucket_id, name) values (%L, %L)',
        'productos', v_path_e);
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.st_ok(true, 'la empleada sube una foto en la carpeta del negocio');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
    v_err := null;
    begin
        execute format('insert into storage.objects (bucket_id, name) values (%L, %L)',
            'productos', v_path_r);
    exception when others then
        v_err := SQLSTATE;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.st_ok(v_err = '42501', 'la revendedora NO puede subir fotos (42501)');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    v_err := null;
    begin
        execute format('insert into storage.objects (bucket_id, name) values (%L, %L)',
            'productos', v_path_o);
    exception when others then
        v_err := SQLSTATE;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.st_ok(v_err = '42501', 'un negocio NO puede escribir en la carpeta de otro');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    v_err := null;
    begin
        execute format('insert into storage.objects (bucket_id, name) values (%L, %L)',
            'productos', v_path_i);
    exception when others then
        v_err := SQLSTATE;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.st_ok(v_err = '42501', 'un path con carpeta no UUID se rechaza (42501)');

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    v_err := null;
    begin
        execute format('insert into storage.objects (bucket_id, name) values (%L, %L)',
            'productos', v_path_a);
    exception when others then
        v_err := SQLSTATE;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.st_ok(v_err = '42501', 'anon NO puede subir fotos');

    -- 4. Revendedor y anon pueden LEER (bucket público).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
    execute 'select count(*) from storage.objects where bucket_id = ''productos''' into v_c;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.st_ok(v_c >= 2, 'la revendedora puede leer las fotos del catálogo');

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'select count(*) from storage.objects where bucket_id = ''productos''' into v_c;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.st_ok(v_c >= 2, 'anon puede leer las fotos del catálogo');

    -- Limpieza de las filas de prueba.
    delete from storage.objects
     where bucket_id = 'productos'
       and name in (v_path_a, v_path_e, v_path_r, v_path_o, v_path_i);

    select count(*) into v_c from pg_temp.st_checks;
    raise notice 'STORAGE ROLES (Fase 10.1): % verificaciones aprobadas', v_c;
    raise notice 'TODO OK — roles de Storage verificados (% aserciones)', v_c;
end;
$t$;

select 'STORAGE ROLES (Fase 10.1): ' || count(*) || ' verificaciones aprobadas' as resumen
  from pg_temp.st_checks;

select 'TODO OK — roles de Storage verificados' as resultado;