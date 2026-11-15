-- Test local: el superadmin no puede leer datos financieros crudos.
-- Ejecutar con el harness sobre una base con Fases 1..22 aplicadas.
begin;

do $t$
declare
    v_pagos bigint;
    v_ventas bigint;
    v_cierres bigint;
    v_claves bigint;
begin
    execute 'set local role authenticated';
    perform set_config(
        'request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}',
        true
    );

    execute 'select count(*) from public.pagos' into v_pagos;
    execute 'select count(*) from public.ventas' into v_ventas;
    execute 'select count(*) from public.cash_closures' into v_cierres;
    execute 'select count(*) from jsonb_object_keys(public.admin_metricas_saas())' into v_claves;

    if v_pagos <> 0 or v_ventas <> 0 or v_cierres <> 0 then
        raise exception 'FUGA: superadmin ve pagos=%, ventas=%, cierres=%',
            v_pagos, v_ventas, v_cierres;
    end if;

    if v_claves <> 9 then
        raise exception 'admin_metricas_saas devolvió % claves; se esperaban 9 agregadas', v_claves;
    end if;

    raise notice 'TODO OK — superadmin: 0 pagos, 0 ventas, 0 cierres; métricas solo agregadas.';
end;
$t$;

rollback;
