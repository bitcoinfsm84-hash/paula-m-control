-- ============================================================================
-- QA E2E FASE 90 + 92 — LIMPIEZA (SOLO .pgtest LOCAL)
-- ============================================================================
-- Borra exclusivamente el tenant y las cuentas del seed 430.
-- No usa TRUNCATE ni rangos amplios: sólo UUIDs fijos del QA.
-- ============================================================================

begin;
set client_min_messages = notice;

do $t$
declare
    v_tenant uuid := 'b0000000-0000-4000-8000-0000000000e2';
    v_usuarios uuid[] := array[
        'a0000000-0000-4000-8000-000000000001'::uuid,
        'a0000000-0000-4000-8000-000000000002'::uuid,
        'a0000000-0000-4000-8000-000000000003'::uuid,
        'a0000000-0000-4000-8000-000000000004'::uuid,
        'a0000000-0000-4000-8000-000000000005'::uuid
    ];
    v_count bigint;
begin
    -- 1. Auditoría de las cuentas QA (no hay negocio_id en audit_log).
    delete from public.audit_log
     where actor_user_id = any(v_usuarios)
        or entidad_id in (
            'd0000000-0000-4000-8000-000000000001',
            'd0000000-0000-4000-8000-000000000002',
            'd0000000-0000-4000-8000-000000000003',
            'd0000000-0000-4000-8000-000000000004',
            'e0000000-0000-4000-8000-000000000001',
            'e0000000-0000-4000-8000-000000000002',
            'e0000000-0000-4000-8000-000000000003',
            'e0000000-0000-4000-8000-000000000004',
            'e0000000-0000-4000-8000-000000000005',
            'e0000000-0000-4000-8000-000000000006'
        );

    -- 2. El tenant arrastra productos, clientes, ventas, cuotas, pagos,
    --    tenencia, items, etc. por ON DELETE CASCADE.
    delete from public.negocios where id = v_tenant;

    -- 3. Cuentas QA y sus profiles (cascade).
    delete from auth.users where id = any(v_usuarios);

    -- 4. Verificación de limpieza.
    select count(*) into v_count from public.negocios where id = v_tenant;
    if v_count <> 0 then
        raise exception 'Limpieza incompleta: quedan % negocios QA', v_count;
    end if;

    select count(*) into v_count from auth.users where id = any(v_usuarios);
    if v_count <> 0 then
        raise exception 'Limpieza incompleta: quedan % usuarios QA', v_count;
    end if;

    select count(*) into v_count
      from public.clientes
     where id in (
        'c0000000-0000-4000-8000-000000000001',
        'c0000000-0000-4000-8000-000000000002',
        'c0000000-0000-4000-8000-000000000003'
     );
    if v_count <> 0 then
        raise exception 'Limpieza incompleta: quedan % clientes QA', v_count;
    end if;

    raise notice 'TODO OK — QA Fase 90/92 limpiado (tenant y 5 cuentas).';
end;
$t$;

commit;
