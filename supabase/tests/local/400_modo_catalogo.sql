-- ============================================================================
-- 400_modo_catalogo.sql — VERIFICACIÓN REAL DE LA FASE 70
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL (.pgtest). Corre en una transacción con ROLLBACK.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f70_checks (
    orden serial primary key,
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
    insert into pg_temp.f70_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

begin;

do $t$
declare
    v_admin uuid := '11111111-1111-1111-1111-111111111111';
    v_emp   uuid := '22222222-2222-2222-2222-222222222222';
    v_neg   uuid;
    v_modo  text;
    v_count bigint;
begin
    select id into v_neg from public.negocios where slug = 'paula-m-control';

    perform pg_temp.ok(v_neg is not null, 'existe el negocio de prueba');

    select modo_catalogo into v_modo
      from public.negocios where id = v_neg;
    perform pg_temp.ok(v_modo = 'dia', 'el modo por defecto es día');

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    update public.negocios set modo_catalogo = 'noche' where id = v_neg;
    execute 'reset role';
    perform pg_temp.ok(
        (public.catalogo_publico('paula-m-control')
            ->'negocio'->>'modo_catalogo') = 'noche',
        'el catálogo público abre en noche si la dueña lo eligió'
    );

    execute 'set local role authenticated';
    update public.negocios set modo_catalogo = 'dia' where id = v_neg;
    execute 'reset role';
    perform pg_temp.ok(
        (public.catalogo_publico('paula-m-control')
            ->'negocio'->>'modo_catalogo') = 'dia',
        'volver a día se refleja en el catálogo público'
    );

    -- Empleada: RLS no le permite cambiar la configuración del negocio.
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_emp, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    update public.negocios set modo_catalogo = 'noche' where id = v_neg;
    get diagnostics v_count = row_count;
    execute 'reset role';
    perform pg_temp.ok(v_count = 0, 'una empleada no cambia el modo del catálogo');
end;
$t$;

select count(*) as verificaciones from pg_temp.f70_checks;
do $t$
begin
    raise notice 'MODO DEL CATÁLOGO (FASE 70): % verificaciones, TODO OK',
        (select count(*) from pg_temp.f70_checks);
end;
$t$;

rollback;
