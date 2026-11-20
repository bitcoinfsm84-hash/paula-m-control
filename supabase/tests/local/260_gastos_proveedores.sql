-- ============================================================================
-- 260_gastos_proveedores.sql — VERIFICACIÓN REAL DE LA FASE 47
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: la misma cadena que 250_precio_cuotas.sql, más:
--   * supabase/sql/fase47-gastos-proveedores.sql   (dos veces: idempotencia)
--
-- Qué verifica (Fase 47 — egresos / pagos a proveedores):
--   * `public.gastos` existe con sus columnas, tipos y defaults.
--   * CHECKs: monto > 0, medio válido, proveedor/categoría no vacíos, notas ≤ 500.
--   * RLS habilitada con las 4 políticas (select/insert/update/delete).
--   * `anon` no tiene permisos sobre la tabla (contabilidad privada).
--   * La dueña puede insertar; la empleada recibe 42501 (RLS).
--   * Soft delete: `activo = false` conserva la fila.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

-- ----------------------------------------------------------------------------
-- 0. INFRAESTRUCTURA DE TEST
-- ----------------------------------------------------------------------------
create table if not exists pg_temp.f47_checks (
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
    insert into pg_temp.f47_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- Base limpia para poder correr el archivo varias veces.
delete from public.gastos;

-- ============================================================================
-- 1. ESTRUCTURA
-- ============================================================================
do $t$
declare
    v_negocio uuid;
    v_total   bigint;
    v_tipo    text;
    v_null    text;
    v_def     text;
begin
    raise notice '--- 1. Estructura de public.gastos ---';

    select count(*) into v_total
      from information_schema.tables
     where table_schema = 'public' and table_name = 'gastos';
    perform pg_temp.ok(v_total = 1, 'la tabla public.gastos existe');

    -- Columnas clave: tienen que existir todas.
    select count(*) into v_total
      from information_schema.columns
     where table_schema = 'public' and table_name = 'gastos'
       and column_name in (
           'id', 'negocio_id', 'user_id', 'proveedor', 'categoria', 'monto',
           'medio', 'fecha', 'notas', 'activo', 'created_at', 'updated_at'
       );
    perform pg_temp.ok(v_total = 12, 'están las 12 columnas esperadas');

    select data_type, is_nullable into v_tipo, v_null
      from information_schema.columns
     where table_schema = 'public' and table_name = 'gastos'
       and column_name = 'monto';
    perform pg_temp.ok(v_tipo = 'numeric', 'monto es numeric');
    perform pg_temp.ok(v_null = 'NO', 'monto es NOT NULL');

    select data_type, is_nullable into v_tipo, v_null
      from information_schema.columns
     where table_schema = 'public' and table_name = 'gastos'
       and column_name = 'fecha';
    perform pg_temp.ok(v_tipo = 'date', 'fecha es date (día del gasto)');

    select column_default into v_def
      from information_schema.columns
     where table_schema = 'public' and table_name = 'gastos'
       and column_name = 'activo';
    perform pg_temp.ok(v_def is not null and v_def like '%true%',
        'activo arranca en true (soft delete tiene que pedirse)');

    -- FK al negocio.
    select count(*) into v_total
      from pg_constraint
     where conrelid = 'public.gastos'::regclass
       and contype = 'f';
    perform pg_temp.ok(v_total >= 1, 'gastos referencia a negocios (FK)');
end;
$t$;

-- ============================================================================
-- 2. RLS Y PERMISOS
-- ============================================================================
do $t$
declare
    v_rls       boolean;
    v_politicas bigint;
    v_anon      boolean;
    v_auth      boolean;
begin
    raise notice '--- 2. RLS y permisos de public.gastos ---';

    select relrowsecurity into v_rls
      from pg_class where oid = 'public.gastos'::regclass;
    perform pg_temp.ok(v_rls is true, 'RLS está habilitada');

    select count(*) into v_politicas
      from pg_policies
     where schemaname = 'public' and tablename = 'gastos';
    perform pg_temp.ok(v_politicas = 4, 'hay 4 políticas (select/insert/update/delete)');

    select has_table_privilege('anon', 'public.gastos', 'SELECT') into v_anon;
    perform pg_temp.ok(v_anon is false, 'anon no puede leer gastos');

    select has_table_privilege('authenticated', 'public.gastos', 'SELECT') into v_auth;
    perform pg_temp.ok(v_auth is true, 'authenticated tiene SELECT (filtrado por RLS)');
end;
$t$;

-- ============================================================================
-- 3. CHECKS DE LA TABLA
-- ============================================================================
do $t$
declare
    v_negocio uuid;
    v_err     text;
begin
    raise notice '--- 3. CHECKs ---';

    select id into v_negocio from public.negocios where slug = 'paula-m-control';
    perform pg_temp.ok(v_negocio is not null, 'existe el negocio de prueba');

    -- Monto 0 → 23514.
    v_err := null;
    begin
        insert into public.gastos (negocio_id, user_id, proveedor, categoria,
                                   monto, medio, fecha)
        values (v_negocio, '11111111-1111-1111-1111-111111111111', 'Proveedor',
                'insumos', 0, 'efectivo', current_date);
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'monto 0 se rechaza (23514)');

    -- Medio inválido → 23514.
    v_err := null;
    begin
        insert into public.gastos (negocio_id, user_id, proveedor, categoria,
                                   monto, medio, fecha)
        values (v_negocio, '11111111-1111-1111-1111-111111111111', 'Proveedor',
                'insumos', 100, 'cheque', current_date);
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'medio inválido se rechaza (23514)');

    -- Proveedor vacío → 23514.
    v_err := null;
    begin
        insert into public.gastos (negocio_id, user_id, proveedor, categoria,
                                   monto, medio, fecha)
        values (v_negocio, '11111111-1111-1111-1111-111111111111', '   ',
                'insumos', 100, 'efectivo', current_date);
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'proveedor vacío se rechaza (23514)');

    -- Notas > 500 → 23514.
    v_err := null;
    begin
        insert into public.gastos (negocio_id, user_id, proveedor, categoria,
                                   monto, medio, fecha, notas)
        values (v_negocio, '11111111-1111-1111-1111-111111111111', 'Proveedor',
                'insumos', 100, 'efectivo', current_date, repeat('x', 501));
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'notas de 501 caracteres se rechazan (23514)');
end;
$t$;

-- ============================================================================
-- 4. PERMISOS POR ROL
-- ============================================================================
do $t$
declare
    v_negocio  uuid;
    v_admin    uuid := '11111111-1111-1111-1111-111111111111';
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_fila     uuid;
    v_activo   boolean;
    v_total_filas bigint;
    v_visibles bigint;
    v_err      text;
begin
    raise notice '--- 4. Permisos por rol ---';

    select id into v_negocio from public.negocios where slug = 'paula-m-control';

    -- La empleada existe como miembro (rol laboral) si el seed lo creó; si no,
    -- se agrega para poder probar el rechazo de la RLS.
    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    select v_negocio, v_empleada, 'empleado', true
     where not exists (
        select 1 from public.miembros_negocio
         where negocio_id = v_negocio and usuario_id = v_empleada
     );

    -- 4.1 La dueña puede insertar.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

    v_fila := gen_random_uuid();
    insert into public.gastos (id, negocio_id, user_id, proveedor, categoria,
                               monto, medio, fecha)
    values (v_fila, v_negocio, v_admin, 'Textiles Sur', 'insumos',
            1500, 'efectivo', current_date);

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_fila is not null, 'la dueña puede registrar un gasto');

    -- 4.2 La empleada NO puede insertar (RLS: 42501).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_empleada, 'role', 'authenticated')::text, true);

    v_err := null;
    begin
        insert into public.gastos (negocio_id, user_id, proveedor, categoria,
                                   monto, medio, fecha)
        values (v_negocio, v_empleada, 'Proveedor', 'insumos',
                200, 'efectivo', current_date);
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_err = '42501', 'la empleada no puede registrar gastos (42501)');

    -- 4.3 La empleada tampoco puede leerlos.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_empleada, 'role', 'authenticated')::text, true);

    select count(*) into v_visibles from public.gastos;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_visibles = 0, 'la empleada no ve ningún gasto');

    -- 4.4 Soft delete: la fila queda.
    update public.gastos set activo = false where id = v_fila;
    select activo into v_activo from public.gastos where id = v_fila;
    perform pg_temp.ok(v_activo is false, 'soft delete deja la fila con activo=false');

    select count(*) into v_total_filas from public.gastos where id = v_fila;
    perform pg_temp.ok(v_total_filas = 1, 'el gasto anulado sigue en la tabla');
end;
$t$;

-- ============================================================================
-- CIERRE
-- ============================================================================
do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f47_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'GASTOS / PROVEEDORES (FASE 47): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
