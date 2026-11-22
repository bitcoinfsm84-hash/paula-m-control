-- ============================================================================
-- 410_reprogramacion_cuotas.sql — VERIFICACIÓN REAL DE LA FASE 71
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL (.pgtest). Corre en una transacción con ROLLBACK.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f71_checks (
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
    insert into pg_temp.f71_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

begin;

do $t$
declare
    v_admin uuid := '11111111-1111-1111-1111-111111111111';
    v_cuota uuid;
    v_fecha date;
    v_count bigint;
    v_historial jsonb;
    v_error boolean;
begin
    select count(*) into v_count
      from information_schema.columns
     where table_schema = 'public' and table_name = 'cuotas'
       and column_name in ('nota_promesa', 'reprogramada_en', 'historial_reprogramaciones');
    perform pg_temp.ok(v_count = 3, 'existen las tres columnas de reprogramación');

    select c.id into v_cuota
      from public.cuotas c
      join public.ventas v on v.id = c.venta_id
     where v.negocio_id = (select id from public.negocios where slug = 'paula-m-control')
       and c.estado <> 'pagada'
     order by c.fecha_vencimiento
     limit 1;
    perform pg_temp.ok(v_cuota is not null, 'hay una cuota impaga para probar');

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    update public.cuotas
       set fecha_vencimiento = current_date + 7,
           estado = 'pendiente',
           nota_promesa = 'Paga el jueves',
           reprogramada_en = now(),
           historial_reprogramaciones = jsonb_build_array(jsonb_build_object(
               'id', gen_random_uuid(),
               'fecha_original', current_date,
               'fecha_nueva', current_date + 7,
               'nota', 'Paga el jueves',
               'reprogramada_en', now()
           ))
     where id = v_cuota
    returning fecha_vencimiento, historial_reprogramaciones
      into v_fecha, v_historial;
    execute 'reset role';

    perform pg_temp.ok(v_fecha = current_date + 7, 'la reprogramación mueve la fecha');
    perform pg_temp.ok(jsonb_array_length(v_historial) = 1, 'el evento queda en el historial');

    v_error := false;
    begin
        update public.cuotas
           set nota_promesa = repeat('x', 121)
         where id = v_cuota;
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'una nota de 121 caracteres se rechaza');

    v_error := false;
    begin
        update public.cuotas
           set historial_reprogramaciones = '{"no":"array"}'::jsonb
         where id = v_cuota;
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'el historial debe ser un array JSON');
end;
$t$;

select count(*) as verificaciones from pg_temp.f71_checks;
do $t$
begin
    raise notice 'REPROGRAMACIÓN DE CUOTAS (FASE 71): % verificaciones, TODO OK',
        (select count(*) from pg_temp.f71_checks);
end;
$t$;

rollback;
