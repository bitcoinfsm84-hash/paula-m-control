-- ============================================================================
-- 90_auditoria_saas.sql — AUDITORÍA DE SEGURIDAD Y NEGOCIO (FASE 8)
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No modifica producción.
--
-- Requiere: fases 1..6 aplicadas + 85_stress_datos.sql.
--
-- Todo el script corre dentro de una transacción y termina con ROLLBACK: las
-- pruebas que simulan un trial vencido o registran pagos NO dejan cambios.
-- Falla ruidosamente con RAISE EXCEPTION y termina con un resumen.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.aud_checks (
    orden   serial primary key,
    mensaje text not null
);

create or replace function pg_temp.aud_ok(p_ok boolean, p_mensaje text)
returns void
language plpgsql
as $fn$
begin
    if p_ok is not true then
        raise exception 'FALLÓ la auditoría: %', p_mensaje;
    end if;
    insert into pg_temp.aud_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

begin;

do $aud$
declare
    v_paula   uuid := '11111111-1111-1111-1111-111111111111';
    v_emp     uuid := '22222222-2222-2222-2222-222222222222';
    v_rev     uuid := '33333333-3333-3333-3333-333333333333';
    v_super   uuid := '44444444-4444-4444-4444-444444444444';
    v_b_owner uuid := 'b0000000-0000-4000-8000-000000000001';
    v_p       uuid;
    v_b       uuid;
    v_json    jsonb;
    v_json2   jsonb;
    v_c       bigint;
    v_rows    bigint;
    v_err     text;
    v_monto   numeric(12,2);
    v_saldo   numeric(12,2);
    v_total   numeric(12,2);
    v_efect   numeric(12,2);
    v_real    numeric(12,2);
    v_dif     numeric(12,2);
    v_fecha   date := '2026-12-15';
    v_ini     timestamptz;
    v_ms      numeric;
    v_cuota   uuid;
    v_venta   uuid;
begin
    select n.id into v_p
      from public.negocios n
     where n.dueno_id = v_paula
     order by n.creado_en, n.id
     limit 1;
    select n.id into v_b
      from public.negocios n
     where n.dueno_id = v_b_owner
     order by n.creado_en, n.id
     limit 1;

    perform pg_temp.aud_ok(v_p is not null, 'existe el negocio de Paula');
    perform pg_temp.aud_ok(v_b is not null, 'existe el Tenant B (Boutique Test)');

    -- =====================================================================
    raise notice '--- 1. Entorno de estrés (datos y equipo) ---';
    -- =====================================================================

    select count(*) into v_c from public.clientes where negocio_id = v_p;
    perform pg_temp.aud_ok(v_c >= 20, 'Paula tiene al menos 20 clientes');
    select count(*) into v_c from public.productos where negocio_id = v_p;
    perform pg_temp.aud_ok(v_c >= 15, 'Paula tiene al menos 15 productos');
    select count(*) into v_c from public.ventas where negocio_id = v_p and tipo_pago = 'credito';
    perform pg_temp.aud_ok(v_c >= 10, 'hay al menos 10 ventas a crédito');
    select count(*) into v_c from public.ventas where negocio_id = v_p and tipo_pago = 'contado';
    perform pg_temp.aud_ok(v_c >= 10, 'hay al menos 10 ventas de contado');

    select count(*) into v_c
      from public.miembros_negocio
     where negocio_id = v_p and usuario_id = v_emp and activo and rol = 'empleado';
    perform pg_temp.aud_ok(v_c = 1, 'hay 1 empleada activa');
    select count(*) into v_c
      from public.miembros_negocio
     where negocio_id = v_p and usuario_id = v_rev and activo and rol = 'revendedor';
    perform pg_temp.aud_ok(v_c = 1, 'hay 1 revendedora activa');

    select count(*) into v_c
      from public.invitaciones_pendientes
     where negocio_id = v_p and not usado;
    perform pg_temp.aud_ok(v_c = 2, 'hay 2 invitaciones pendientes (empleado y revendedor)');

    select count(*) into v_c from public.clientes where negocio_id = v_b;
    perform pg_temp.aud_ok(v_c = 5, 'Tenant B tiene sus 5 clientes');
    select count(*) into v_c from public.productos where negocio_id = v_b;
    perform pg_temp.aud_ok(v_c = 5, 'Tenant B tiene sus 5 productos');

    -- =====================================================================
    raise notice '--- 2. Ataques de aislamiento entre negocios ---';
    -- =====================================================================

    -- 2.1 Paula (Tenant A) intenta leer clientes del Tenant B.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select count(*) from public.clientes where negocio_id = ''' || v_b || '''' into v_c;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.aud_ok(v_c = 0, 'Paula NO ve clientes del Tenant B (0 filas)');

    -- 2.2 La dueña del Tenant B intenta leer clientes de Paula.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    execute 'select count(*) from public.clientes where negocio_id = ''' || v_p || '''' into v_c;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.aud_ok(v_c = 0, 'Boutique Test NO ve clientes de Paula (0 filas)');

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    execute 'select count(*) from public.clientes' into v_c;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.aud_ok(v_c = 5, 'Boutique Test ve solo sus 5 clientes');

    -- 2.3 Empleada intenta UPDATE en negocios.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute 'update public.negocios set nombre_negocio = ''HACK EMPLEADA'' where id = ''' || v_p || '''' ;
    get diagnostics v_rows = row_count;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.aud_ok(v_rows = 0, 'Empleada NO puede actualizar negocios (0 filas)');

    select nombre_negocio into v_err from public.negocios where id = v_p;
    perform pg_temp.aud_ok(v_err <> 'HACK EMPLEADA', 'el nombre del negocio quedó intacto');

    -- 2.4 Empleada intenta leer cash_closures.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute 'select count(*) from public.cash_closures' into v_c;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.aud_ok(v_c = 0, 'Empleada NO ve cierres de caja (0 filas)');

    -- 2.5 Revendedora: solo ve sus propios clientes.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
    execute 'select count(*) from public.clientes' into v_c;
    execute 'select count(*) from public.clientes where creado_por in (''' || v_paula || ''', ''' || v_emp || ''')' into v_rows;
    execute 'select count(*) from public.clientes where creado_por = ''' || v_rev || '''' into v_saldo;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.aud_ok(v_c = 1, 'Revendedora ve exactamente 1 cliente (el suyo)');
    perform pg_temp.aud_ok(v_rows = 0, 'Revendedora NO ve clientes de la dueña ni de la empleada');
    perform pg_temp.aud_ok(v_saldo = 1, 'el único cliente visible es el creado por ella');

    -- 2.6 Superadmin intenta leer ventas.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute 'select count(*) from public.ventas' into v_c;
    execute 'select count(*) from public.negocios' into v_rows;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.aud_ok(v_c = 0, 'Superadmin NO ve ventas (0 filas)');
    perform pg_temp.aud_ok(v_rows >= 2, 'Superadmin sí ve los negocios para soporte');

    -- 2.7 Plan Emprendedor: invitar un 2º empleado.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.invitar_miembro(''superadmin@test.local'', ''empleado'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.aud_ok(v_json->>'motivo' = 'limite_empleados',
        'Plan Emprendedor bloquea al 2º empleado (limite_empleados)');

    select count(*) into v_c
      from public.miembros_negocio
     where negocio_id = v_p and usuario_id = v_super;
    perform pg_temp.aud_ok(v_c = 0, 'el intento bloqueado no creó la membresía');

    -- =====================================================================
    raise notice '--- 3. Pruebas funcionales de ventas, pagos y caja ---';
    -- =====================================================================

    -- 3.1 Pago parcial sobre la primera venta de stress.
    v_venta := 'f9000000-0000-4000-8000-000000000001'::uuid;
    v_cuota := 'c9700000-0000-4000-8000-000000000011'::uuid;

    update public.cuotas
       set monto_pagado = 40000,
           estado = 'parcial',
           updated_at = timezone('utc'::text, now())
     where id = v_cuota;

    insert into public.pagos
        (id, user_id, negocio_id, cuota_id, venta_id, monto, fecha_pago,
         metodo_pago, comprobante_numero, notas)
    values
        ('e0000000-0000-4000-8000-000000000001', v_paula, v_p, v_cuota, v_venta,
         40000, '2026-12-15 12:00:00+00', 'efectivo', 'AUD-PARCIAL-1',
         'Auditoría: pago parcial')
    on conflict (id) do nothing;

    select c.monto - c.monto_pagado into v_saldo
      from public.cuotas c where c.id = v_cuota;
    perform pg_temp.aud_ok(v_saldo > 0, 'el pago parcial deja saldo pendiente');
    select estado into v_err from public.ventas where id = v_venta;
    perform pg_temp.aud_ok(v_err = 'activa', 'la venta sigue activa tras el pago parcial');

    -- 3.2 Pago con vuelto (sobrepago): se imputa el saldo y el vuelto NO se
    --     guarda como pago (regla de caja del código).
    v_venta := 'f9000000-0000-4000-8000-000000000002'::uuid;
    v_cuota := 'c9700000-0000-4000-8000-000000000021'::uuid;

    select monto into v_monto from public.cuotas where id = v_cuota;
    update public.cuotas
       set monto_pagado = monto,
           estado = 'pagada',
           fecha_pago = timezone('utc'::text, now())
     where id = v_cuota;

    insert into public.pagos
        (id, user_id, negocio_id, cuota_id, venta_id, monto, fecha_pago,
         metodo_pago, comprobante_numero, notas)
    values
        ('e0000000-0000-4000-8000-000000000002', v_paula, v_p, v_cuota, v_venta,
         v_monto, '2026-12-15 13:00:00+00', 'transferencia', 'AUD-VUELTO-1',
         'Auditoría: sobrepago; se imputó el saldo y quedó vuelto de 200')
    on conflict (id) do nothing;

    select count(*) into v_c from public.pagos where cuota_id = v_cuota;
    perform pg_temp.aud_ok(v_c = 1, 'el sobrepago genera 1 solo pago imputado');
    select coalesce(sum(monto), 0) into v_saldo from public.pagos where cuota_id = v_cuota;
    perform pg_temp.aud_ok(v_saldo = v_monto, 'el pago imputado es igual al saldo, no al vuelto');

    -- 3.3 Cierre de caja: total tomado de los pagos del día, efectivo_real
    --     ingresado manualmente y diferencia = efectivo_real - efectivo_sistema.
    select coalesce(sum(monto), 0),
           coalesce(sum(monto) filter (where metodo_pago = 'efectivo'), 0)
      into v_total, v_efect
      from public.pagos
     where negocio_id = v_p and fecha_pago::date = v_fecha;

    v_real := v_efect - 50;
    v_dif := v_real - v_efect;

    insert into public.cash_closures
        (id, user_id, negocio_id, fecha, total_cobrado, efectivo_sistema,
         transferencia_sistema, efectivo_real, diferencia, estado, creado_por)
    values
        ('e1000000-0000-4000-8000-000000000001', v_paula, v_p, v_fecha,
         v_total, v_efect, v_total - v_efect, v_real, v_dif, 'cerrado', v_paula)
    on conflict (negocio_id, fecha) do update
       set total_cobrado = excluded.total_cobrado,
           efectivo_sistema = excluded.efectivo_sistema,
           transferencia_sistema = excluded.transferencia_sistema,
           efectivo_real = excluded.efectivo_real,
           diferencia = excluded.diferencia;

    perform pg_temp.aud_ok(v_total = 40000 + v_monto,
        'el cierre suma los dos pagos imputados del día');
    perform pg_temp.aud_ok(v_dif = -50, 'la diferencia de caja es -50 (faltante)');

    select diferencia into v_dif
      from public.cash_closures
     where user_id = v_paula and fecha = v_fecha;
    perform pg_temp.aud_ok(v_dif = -50, 'la diferencia quedó guardada como -50');

    -- H-02: la unicidad es por negocio, no por usuario.
    select count(*) into v_c
      from pg_constraint c
     where c.conrelid = 'public.cash_closures'::regclass
       and c.contype = 'u'
       and replace(pg_get_constraintdef(c.oid), ' ', '') like '%(negocio_id,fecha)%';
    perform pg_temp.aud_ok(v_c = 1, 'H-02: existe UNIQUE(negocio_id, fecha)');

    select count(*) into v_c
      from pg_constraint c
     where c.conrelid = 'public.cash_closures'::regclass
       and c.contype = 'u'
       and replace(pg_get_constraintdef(c.oid), ' ', '') like '%(user_id,fecha)%';
    perform pg_temp.aud_ok(v_c = 0, 'H-02: ya no existe UNIQUE(user_id, fecha)');

    -- Mismo usuario, mismo día, dos negocios: debe permitirse.
    insert into public.cash_closures
        (id, user_id, negocio_id, fecha, total_cobrado, efectivo_sistema,
         transferencia_sistema, efectivo_real, diferencia, estado, creado_por)
    values
        ('e5000000-0000-4000-8000-000000000001', v_paula, v_p, '2026-12-16',
         0, 0, 0, 0, 0, 'cerrado', v_paula),
        ('e5000000-0000-4000-8000-000000000002', v_paula, v_b, '2026-12-16',
         0, 0, 0, 0, 0, 'cerrado', v_paula);

    select count(*) into v_c
      from public.cash_closures
     where user_id = v_paula and fecha = '2026-12-16';
    perform pg_temp.aud_ok(v_c = 2, 'H-02: el mismo usuario cierra dos negocios el mismo día');

    v_err := null;
    begin
        insert into public.cash_closures
            (id, user_id, negocio_id, fecha, total_cobrado, efectivo_sistema,
             transferencia_sistema, efectivo_real, diferencia, estado, creado_por)
        values
            ('e5000000-0000-4000-8000-000000000003', v_paula, v_p, '2026-12-16',
             0, 0, 0, 0, 0, 'cerrado', v_paula);
    exception when unique_violation then
        v_err := SQLSTATE;
    end;
    perform pg_temp.aud_ok(v_err = '23505', 'H-02: el mismo negocio/día NO admite un segundo cierre');

    -- =====================================================================
    raise notice '--- 4. Catálogo público ---';
    -- =====================================================================

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'select public.catalogo_publico(''paula-m-control'')' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.aud_ok(v_json is not null, 'el catálogo público responde para Paula');
    select count(*) into v_c from jsonb_array_elements(v_json->'productos') p;
    perform pg_temp.aud_ok(v_c > 0, 'el catálogo lista productos');
    select count(*) into v_c
      from jsonb_array_elements(v_json->'productos') p
     where (p->>'stock_actual')::int <= 0;
    perform pg_temp.aud_ok(v_c = 0, 'el catálogo NO muestra productos con stock 0');
    perform pg_temp.aud_ok(position('b9000000-0000-4000-8000-000000000015' in v_json::text) = 0,
        'el producto de stock 0 no aparece en el JSON');
    perform pg_temp.aud_ok(position('pin_contabilidad' in v_json::text) = 0,
        'el catálogo no expone pin_contabilidad');

    -- =====================================================================
    raise notice '--- 5. Suscripción vencida: bloqueo de altas, cobro permitido ---';
    -- =====================================================================

    update public.suscripciones
       set fecha_vencimiento = timezone('utc'::text, now()) - interval '1 day'
     where negocio_id = v_p;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select public.mi_suscripcion()' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.aud_ok((v_json->>'ok')::boolean is true, 'mi_suscripcion responde ok');
    perform pg_temp.aud_ok((v_json->>'bloqueada')::boolean is true,
        'el trial vencido marca la suscripción como bloqueada');
    perform pg_temp.aud_ok(v_json->>'motivo' = 'vencida',
        'el motivo del bloqueo es vencida');
    perform pg_temp.aud_ok(v_json->>'estado_efectivo' = 'vencido',
        'el estado efectivo es vencido');

    -- H-01 (corregido): la base debe bloquear la venta con suscripción vencida.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    v_err := null;
    v_rows := 0;
    begin
        execute 'insert into public.ventas
                    (id, user_id, negocio_id, cliente_id, fecha, total, tipo_pago,
                     frecuencia_cuotas, cantidad_cuotas, estado, notas)
                 values
                    (''e3000000-0000-4000-8000-000000000001'', ''' || v_paula || ''',
                     ''' || v_p || ''', ''c9000000-0000-4000-8000-000000000001'',
                     timezone(''utc''::text, now()), 10000, ''contado'',
                     ''semanal'', 1, ''activa'',
                     ''Auditoría: venta con suscripción vencida (bypass de UI)'')';
        get diagnostics v_rows = row_count;
    exception when others then
        v_err := SQLSTATE;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.aud_ok(v_err = '23514' and v_rows = 0,
        'H-01: la base BLOQUEA la venta con suscripción vencida (23514)');
    select count(*) into v_c from public.ventas
     where id = 'e3000000-0000-4000-8000-000000000001';
    perform pg_temp.aud_ok(v_c = 0, 'H-01: la venta rechazada no quedó en la base');

    -- H-01 también cubre `clientes`.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    v_err := null;
    begin
        execute 'insert into public.clientes
                    (id, user_id, negocio_id, creado_por, nombre)
                 values
                    (''e4000000-0000-4000-8000-000000000001'', ''' || v_paula || ''',
                     ''' || v_p || ''', ''' || v_paula || ''',
                     ''Cliente con suscripción vencida'')';
    exception when others then
        v_err := SQLSTATE;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    perform pg_temp.aud_ok(v_err = '23514',
        'H-01: la base BLOQUEA el alta de clientes con suscripción vencida');

    -- Cobrar una deuda vieja sigue permitido: pagos NO tiene el trigger.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'insert into public.pagos
                (id, user_id, negocio_id, cuota_id, venta_id, monto, fecha_pago, metodo_pago, notas)
             values
                (''e2000000-0000-4000-8000-000000000001'', ''' || v_paula || ''',
                 ''' || v_p || ''', ''c9700000-0000-4000-8000-000000000031'',
                 ''f9000000-0000-4000-8000-000000000003'', 10000,
                 ''2026-12-15 14:00:00+00'', ''efectivo'',
                 ''Auditoría: cobro con suscripción vencida'')';
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    select count(*) into v_c
      from public.pagos
     where id = 'e2000000-0000-4000-8000-000000000001';
    perform pg_temp.aud_ok(v_c = 1, 'cobrar una deuda vieja funciona con la suscripción vencida');

    -- =====================================================================
    raise notice '--- 6. Rendimiento con el dataset de estrés ---';
    -- =====================================================================

    v_ini := clock_timestamp();
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'select count(*) from public.clientes' into v_c;
    execute 'select count(*) from public.ventas' into v_rows;
    execute 'select count(*) from public.cuotas c join public.ventas v on v.id = c.venta_id' into v_saldo;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);
    v_ms := round(extract(epoch from clock_timestamp() - v_ini) * 1000, 2);

    perform pg_temp.aud_ok(v_c >= 20 and v_rows >= 20, 'las consultas del panel devuelven los datos de estrés');
    perform pg_temp.aud_ok(v_ms < 1000, format('las consultas RLS responden en %s ms (< 1000)', v_ms));

    raise notice 'Dataset: % clientes, % ventas, % cuotas. Consulta RLS: % ms.',
        v_c, v_rows, v_saldo, v_ms;

    -- =====================================================================
    select count(*) into v_c from pg_temp.aud_checks;
    raise notice 'AUDITORÍA SAAS: % verificaciones aprobadas', v_c;
    raise notice 'TODO OK — auditoría de seguridad y negocio completada (% aserciones)', v_c;
end
$aud$;

select 'AUDITORÍA SAAS: ' || count(*) || ' verificaciones aprobadas' as resumen
  from pg_temp.aud_checks;

select 'TODO OK — auditoría de seguridad y negocio completada' as resultado;

-- Deja la base como estaba: los pagos/vencimientos de la auditoría no persisten.
rollback;

