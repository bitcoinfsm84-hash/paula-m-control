-- ============================================================================
-- 70_identidad_negocio.sql — VERIFICACIÓN REAL DE LA FASE 5
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos (en orden, sobre la base de prueba):
--   1. supabase/tests/local/00_bootstrap.sql
--   2. schema.sql
--   3. supabase/tests/local/01_seed_datos.sql
--   4. supabase/sql/multi-tenant-fase1.sql
--   5. supabase/sql/fase2-1-catalogo-publico.sql
--   6. supabase/sql/fase3-equipo-invitaciones.sql
--   7. supabase/sql/fase4-suscripciones.sql
--   8. supabase/sql/fase5-identidad-negocio.sql   (dos veces: idempotencia)
--
-- Qué verifica:
--   * Columna negocios.logo_url y función interna f5_backfill_logos.
--   * Backfill: copia la foto del DUEÑO (no la de la empleada) y es idempotente.
--   * catalogo_negocio_json / catalogo_publico: prioridad logo del negocio,
--     fallback al perfil del dueño, sin pin_contabilidad ni user_id.
--   * RLS: solo admin/dueño puede UPDATE (nombre, teléfono, logo y dueno_id);
--     empleada y revendedora obtienen 0 filas y nada cambia.
--   * Empleada puede SELECT el negocio para la cabecera (ve logo_url).
--   * anon no lee negocios y el catálogo público sí funciona.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

-- ----------------------------------------------------------------------------
-- 0. INFRAESTRUCTURA DE TEST
-- ----------------------------------------------------------------------------
create table if not exists pg_temp.id_checks (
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
    insert into pg_temp.id_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

do $t$
declare
    v_nego      uuid;
    v_slug      text;
    v_logo      text;
    v_nombre    text;
    v_tel       text;
    v_dueno     uuid;
    v_json      jsonb;
    v_pub       jsonb;
    v_c         bigint;
    v_rows      bigint;
    v_copiados  int;
    v_err       text;
    v_txt       text;
begin
    raise notice '--- 1. Estructura y políticas ---';

    select n.id, n.slug into v_nego, v_slug
      from public.negocios n
     where n.slug = 'paula-m-control'
     order by n.creado_en, n.id
     limit 1;

    perform pg_temp.ok(v_nego is not null, 'existe el negocio de Paula');

    -- Fixture: empleada y revendedora activas del negocio (la Fase 5 se prueba
    -- sobre roles reales, no sobre cuentas sin membresía).
    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    values
        (v_nego, '22222222-2222-2222-2222-222222222222', 'empleado',   true),
        (v_nego, '33333333-3333-3333-3333-333333333333', 'revendedor', true)
    on conflict (negocio_id, usuario_id)
    do update set rol = excluded.rol, activo = true;

    select count(*) into v_c
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'negocios'
       and column_name = 'logo_url'
       and data_type = 'text';
    perform pg_temp.ok(v_c = 1, 'negocios.logo_url existe y es text');

    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'f5_backfill_logos'
       and p.prosecdef;
    perform pg_temp.ok(v_c = 1, 'f5_backfill_logos existe y es SECURITY DEFINER');

    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'catalogo_negocio_json'
       and p.prosrc like '%logo_url%';
    perform pg_temp.ok(v_c = 1, 'catalogo_negocio_json contempla logo_url');

    -- Una sola política de UPDATE y usa es_admin_negocio en USING y CHECK.
    select count(*) into v_c
      from pg_policies
     where schemaname = 'public'
       and tablename = 'negocios'
       and cmd = 'UPDATE';
    perform pg_temp.ok(v_c = 1, 'hay exactamente 1 política UPDATE en negocios');

    select count(*) into v_c
      from pg_policies
     where schemaname = 'public'
       and tablename = 'negocios'
       and cmd = 'UPDATE'
       and qual like '%es_admin_negocio%'
       and with_check like '%es_admin_negocio%';
    perform pg_temp.ok(v_c = 1, 'la política UPDATE usa es_admin_negocio en USING y WITH CHECK');

    -- ------------------------------------------------------------------
    raise notice '--- 2. Backfill con la foto del dueño (no la de la empleada) ---';

    update public.profiles
       set foto_url = 'data:image/png;base64,DUENO'
     where id = '11111111-1111-1111-1111-111111111111';
    update public.profiles
       set foto_url = 'data:image/png;base64,EMPLEADA'
     where id = '22222222-2222-2222-2222-222222222222';

    update public.negocios set logo_url = null where id = v_nego;

    v_copiados := public.f5_backfill_logos();
    perform pg_temp.ok(v_copiados = 1, 'el backfill copia exactamente 1 logo');

    select logo_url into v_logo from public.negocios where id = v_nego;
    perform pg_temp.ok(v_logo = 'data:image/png;base64,DUENO',
        'logo_url toma la foto del DUEÑO, no la de la empleada');

    v_copiados := public.f5_backfill_logos();
    perform pg_temp.ok(v_copiados = 0, 'el backfill es idempotente (segunda pasada = 0)');

    -- ------------------------------------------------------------------
    raise notice '--- 3. Catálogo público: prioridad y fallback ---';

    update public.negocios
       set logo_url = 'https://cdn.test/logo-paula.png'
     where id = v_nego;

    v_json := public.catalogo_negocio_json(v_nego);
    perform pg_temp.ok(v_json->>'logo_url' = 'https://cdn.test/logo-paula.png',
        'catalogo_negocio_json prioriza negocios.logo_url');

    v_pub := public.catalogo_publico(v_slug);
    perform pg_temp.ok(v_pub->'negocio'->>'logo_url' = 'https://cdn.test/logo-paula.png',
        'catalogo_publico expone el logo del negocio');
    perform pg_temp.ok(v_pub->'negocio'->>'nombre_negocio' is not null
                        and v_pub->'negocio'->>'slug' = v_slug,
        'el catálogo mantiene nombre y slug');

    v_txt := v_pub::text;
    perform pg_temp.ok(position('pin_contabilidad' in v_txt) = 0,
        'el catálogo no expone pin_contabilidad');
    perform pg_temp.ok(position('"user_id"' in v_txt) = 0,
        'el catálogo no expone user_id');

    -- Sin logo propio: fallback a la foto del dueño.
    update public.negocios set logo_url = null where id = v_nego;
    v_json := public.catalogo_negocio_json(v_nego);
    perform pg_temp.ok(v_json->>'logo_url' = 'data:image/png;base64,DUENO',
        'sin logo propio cae al perfil del dueño (fallback)');

    -- Sin logo propio ni foto del dueño: null (nunca la foto de la empleada).
    update public.profiles set foto_url = null
     where id = '11111111-1111-1111-1111-111111111111';
    v_json := public.catalogo_negocio_json(v_nego);
    perform pg_temp.ok(v_json->>'logo_url' is null,
        'sin logo propio ni foto del dueño el logo es null (no usa la empleada)');

    update public.profiles set foto_url = 'data:image/png;base64,DUENO'
     where id = '11111111-1111-1111-1111-111111111111';

    -- ------------------------------------------------------------------
    raise notice '--- 4. El admin (dueña) puede editar ---';

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

    execute 'update public.negocios
                set nombre_negocio = ''Paula M Control (admin)'',
                    telefono = ''11 5555-9999'',
                    logo_url = ''https://cdn.test/admin.png''
              where id = ''' || v_nego || '''' ;
    get diagnostics v_rows = row_count;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_rows = 1, 'la dueña actualiza nombre, teléfono y logo (1 fila)');

    select nombre_negocio, telefono, logo_url
      into v_nombre, v_tel, v_logo
      from public.negocios where id = v_nego;
    perform pg_temp.ok(v_nombre = 'Paula M Control (admin)', 'el nombre quedó guardado');
    perform pg_temp.ok(v_tel = '11 5555-9999', 'el teléfono quedó guardado');
    perform pg_temp.ok(v_logo = 'https://cdn.test/admin.png', 'el logo quedó guardado');

    -- ------------------------------------------------------------------
    raise notice '--- 5. Empleada: sin permiso de UPDATE ---';

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

    execute 'update public.negocios
                set nombre_negocio = ''HACK EMPLEADA'',
                    telefono = ''000'',
                    logo_url = ''https://evil.test/emp.png''
              where id = ''' || v_nego || '''' ;
    get diagnostics v_rows = row_count;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_rows = 0, 'la empleada NO actualiza negocios (0 filas)');

    select nombre_negocio, telefono, logo_url
      into v_nombre, v_tel, v_logo
      from public.negocios where id = v_nego;
    perform pg_temp.ok(v_nombre = 'Paula M Control (admin)'
                        and v_tel = '11 5555-9999'
                        and v_logo = 'https://cdn.test/admin.png',
        'los datos del negocio no cambiaron tras el intento de la empleada');

    -- dueno_id tampoco se puede tocar.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

    execute 'update public.negocios
                set dueno_id = ''22222222-2222-2222-2222-222222222222''
              where id = ''' || v_nego || '''' ;
    get diagnostics v_rows = row_count;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_rows = 0, 'la empleada no puede cambiar dueno_id (0 filas)');

    select dueno_id into v_dueno from public.negocios where id = v_nego;
    perform pg_temp.ok(v_dueno = '11111111-1111-1111-1111-111111111111'::uuid,
        'dueno_id sigue siendo la dueña');

    -- ------------------------------------------------------------------
    raise notice '--- 6. Revendedora: sin permiso de UPDATE ---';

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

    execute 'update public.negocios
                set nombre_negocio = ''HACK REVENDEDORA''
              where id = ''' || v_nego || '''' ;
    get diagnostics v_rows = row_count;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_rows = 0, 'la revendedora NO actualiza negocios (0 filas)');

    select nombre_negocio into v_nombre from public.negocios where id = v_nego;
    perform pg_temp.ok(v_nombre = 'Paula M Control (admin)',
        'el nombre no cambió tras el intento de la revendedora');

    -- ------------------------------------------------------------------
    raise notice '--- 7. Miembros activos: SELECT del negocio y su logo ---';

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

    execute 'select count(*) from public.negocios where id = ''' || v_nego || ''''
       into v_c;
    execute 'select logo_url from public.negocios where id = ''' || v_nego || ''''
       into v_logo;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_c = 1, 'la empleada VE su negocio (1 fila)');
    perform pg_temp.ok(v_logo = 'https://cdn.test/admin.png',
        'la empleada ve el logo del negocio para la cabecera');

    -- ------------------------------------------------------------------
    raise notice '--- 8. anon: sin lectura, catálogo sí ---';

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);

    execute 'select count(*) from public.negocios' into v_c;

    v_err := null;
    begin
        execute 'update public.negocios set nombre_negocio = ''HACK ANON''
                  where id = ''' || v_nego || '''' ;
        get diagnostics v_rows = row_count;
    exception when insufficient_privilege then
        v_err := '42501';
        v_rows := 0;
    end;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_c = 0, 'anon NO lee negocios (0 filas)');
    perform pg_temp.ok(v_err = '42501' or v_rows = 0,
        'anon no puede actualizar negocios (42501 o 0 filas)');

    -- El catálogo público (SECURITY DEFINER) sí funciona como anon.
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'select public.catalogo_publico(''' || v_slug || ''')' into v_pub;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_pub->'negocio'->>'logo_url' = 'https://cdn.test/admin.png',
        'anon ve el logo del negocio a través del catálogo público');

    -- ------------------------------------------------------------------
    raise notice '--- 9. Superadmin: lectura pero no edición de identidad ---';

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);

    execute 'select count(*) from public.negocios where id = ''' || v_nego || ''''
       into v_c;
    execute 'update public.negocios set nombre_negocio = ''HACK SUPERADMIN''
              where id = ''' || v_nego || '''' ;
    get diagnostics v_rows = row_count;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_c = 1, 'el superadmin puede leer el negocio para soporte');
    perform pg_temp.ok(v_rows = 0, 'el superadmin NO edita la identidad del negocio');

    select nombre_negocio into v_nombre from public.negocios where id = v_nego;
    perform pg_temp.ok(v_nombre = 'Paula M Control (admin)',
        'el nombre quedó intacto tras el intento del superadmin');

    -- ------------------------------------------------------------------
    raise notice '--- 10. Resumen ---';

    select count(*) into v_c from pg_temp.id_checks;
    raise notice 'IDENTIDAD DEL NEGOCIO (Fase 5): % verificaciones aprobadas', v_c;
    raise notice 'TODO OK — identidad del negocio verificada (% aserciones)', v_c;
end;
$t$;

-- ============================================================================
-- RESUMEN FINAL
-- ============================================================================
select 'IDENTIDAD DEL NEGOCIO (Fase 5): ' || count(*) || ' verificaciones aprobadas'
       as resumen
  from pg_temp.id_checks;

select 'TODO OK — identidad del negocio verificada' as resultado;
