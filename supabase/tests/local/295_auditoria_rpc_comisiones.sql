-- ============================================================================
-- 295_auditoria_rpc_comisiones.sql — VERIFICACIÓN REAL DE LA FASE 59
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: cadena hasta la Fase 58, más:
--   * supabase/sql/fase59-auditoria-rpc-comisiones.sql   (dos veces)
--
-- Qué verifica (Fase 59 — cierre de auditoría):
--   * A1: `catalogo_vendedor_json` y las RPC históricas NO exponen el teléfono
--     de una empleada; sólo la revendedora tiene teléfono/nombre públicos.
--   * A4: la comisión de la revendedora suma ventas cargadas por ella **o**
--     llegadas por su `origen_ref`, incluso si las cargó la dueña.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f59_checks (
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
    insert into pg_temp.f59_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 0. FIXTURES
-- ============================================================================
do $t$
declare
    v_negocio  uuid;
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_revended uuid := '33333333-3333-3333-3333-333333333333';
begin
    select id into v_negocio from public.negocios where slug = 'paula-m-control';

    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    select v_negocio, v_empleada, 'empleado', true
     where not exists (
        select 1 from public.miembros_negocio
         where negocio_id = v_negocio and usuario_id = v_empleada
     );

    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo, porcentaje_comision)
    select v_negocio, v_revended, 'revendedor', true, 10
     where not exists (
        select 1 from public.miembros_negocio
         where negocio_id = v_negocio and usuario_id = v_revended
     );

    update public.miembros_negocio
       set porcentaje_comision = 10
     where negocio_id = v_negocio and usuario_id = v_revended;

    insert into public.profiles (id, nombre, telefono, telefono_personal)
    values (v_empleada, 'Lucía Gómez', '351 555-4444', '351 555-4444')
    on conflict (id) do update
       set nombre = excluded.nombre,
           telefono = excluded.telefono,
           telefono_personal = excluded.telefono_personal;

    insert into public.profiles (id, nombre, telefono, telefono_personal)
    values (v_revended, 'Sofía Ríos', '351 555-6666', '351 555-6666')
    on conflict (id) do update
       set nombre = excluded.nombre,
           telefono = excluded.telefono,
           telefono_personal = excluded.telefono_personal;

    perform pg_temp.ok(v_negocio is not null, 'existe el negocio de prueba');
end;
$t$;

-- ============================================================================
-- 1. A1 — PRIVACIDAD DE LAS RPC PÚBLICAS
-- ============================================================================
do $t$
declare
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_revended uuid := '33333333-3333-3333-3333-333333333333';
    v_fila     jsonb;
begin
    raise notice '--- 1. A1 privacidad ---';

    -- Empleada: nombre para la referencia interna, teléfono NO.
    select public.catalogo_vendedor_json('paula-m-control', v_empleada) into v_fila;
    perform pg_temp.ok(
        (v_fila->>'telefono') is null,
        'catalogo_vendedor_json no expone el teléfono de la empleada'
    );
    perform pg_temp.ok(
        v_fila->>'nombre' = 'Lucía Gómez',
        'catalogo_vendedor_json conserva el nombre para la referencia interna'
    );

    -- Revendedora: teléfono público.
    select public.catalogo_vendedor_json('paula-m-control', v_revended) into v_fila;
    perform pg_temp.ok(
        v_fila->>'telefono' = '351 555-6666',
        'catalogo_vendedor_json devuelve el teléfono de la revendedora'
    );

    -- RPC históricas.
    perform pg_temp.ok(
        public.obtener_telefono_vendedor('paula-m-control', v_empleada) is null,
        'obtener_telefono_vendedor no expone el teléfono de la empleada'
    );
    perform pg_temp.ok(
        public.obtener_telefono_vendedor('paula-m-control', v_revended) = '351 555-6666',
        'obtener_telefono_vendedor devuelve el de la revendedora'
    );
    perform pg_temp.ok(
        public.obtener_nombre_vendedor('paula-m-control', v_empleada) is null,
        'obtener_nombre_vendedor no expone el nombre de la empleada'
    );
    perform pg_temp.ok(
        public.obtener_nombre_vendedor('paula-m-control', v_revended) = 'Sofía Ríos',
        'obtener_nombre_vendedor devuelve el de la revendedora'
    );
end;
$t$;

-- ============================================================================
-- 2. A4 — COMISIÓN POR creado_por O origen_ref
-- ============================================================================
do $t$
declare
    v_negocio  uuid;
    v_admin    uuid := '11111111-1111-1111-1111-111111111111';
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_revended uuid := '33333333-3333-3333-3333-333333333333';
    v_cliente  uuid;
    v_fila     jsonb;
begin
    raise notice '--- 2. A4 comisión por link ---';

    select id into v_negocio from public.negocios where slug = 'paula-m-control';
    select id into v_cliente from public.clientes
     where negocio_id = v_negocio order by created_at, id limit 1;

    -- V1: la cargó la dueña, pero llegó por el link de la revendedora.
    insert into public.ventas (user_id, negocio_id, cliente_id, total, creado_por, origen_ref)
    values (v_admin, v_negocio, v_cliente, 1000, v_admin, v_revended);

    -- V2: la cargó la revendedora.
    insert into public.ventas (user_id, negocio_id, cliente_id, total, creado_por, origen_ref)
    values (v_revended, v_negocio, v_cliente, 500, v_revended, null);

    -- V3: link de la empleada: NO suma a la revendedora.
    insert into public.ventas (user_id, negocio_id, cliente_id, total, creado_por, origen_ref)
    values (v_admin, v_negocio, v_cliente, 700, v_admin, v_empleada);

    perform set_config(
        'request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text,
        true
    );

    select public.calcular_rendimiento_revendedora(v_revended) into v_fila;
    perform pg_temp.ok((v_fila->>'ok')::boolean, 'la dueña puede ver el rendimiento');
    perform pg_temp.ok(
        (v_fila->>'ventas_totales')::numeric = 1500,
        'suma la venta cargada por la dueña desde el link (1000 + 500)'
    );
    perform pg_temp.ok(
        (v_fila->>'comision')::numeric = 150,
        'la comisión del 10% se calcula sobre 1500'
    );

    perform set_config('request.jwt.claims', '{}', true);

    -- Limpieza.
    delete from public.ventas
     where negocio_id = v_negocio
       and total in (1000, 500, 700)
       and creado_por in (v_admin, v_revended);
end;
$t$;

-- ============================================================================
-- CIERRE
-- ============================================================================
do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f59_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'AUDITORÍA A–Z (FASE 59): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
