-- ============================================================================
-- 390_testeo_productos.sql — VERIFICACIÓN REAL DE LA FASE 69
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL (.pgtest). No ejecutar en Supabase.
-- Todo corre dentro de una transacción que termina en ROLLBACK.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f69_checks (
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
    insert into pg_temp.f69_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

begin;

do $t$
declare
    v_admin uuid := '11111111-1111-1111-1111-111111111111';
    v_otro  uuid := '55555555-5555-5555-5555-555555555555';
    v_super uuid := '44444444-4444-4444-4444-444444444444';
    v_neg   uuid;
    v_p1    uuid;
    v_p2    uuid;
    v_testeo uuid;
    v_publico jsonb;
    v_metricas jsonb;
    v_msg    text;
    v_count  bigint;
    v_error  boolean;
begin
    select id into v_neg from public.negocios where slug = 'paula-m-control';
    select id into v_p1 from public.productos
     where negocio_id = v_neg and activo order by nombre limit 1;
    select id into v_p2 from public.productos
     where negocio_id = v_neg and activo order by nombre offset 1 limit 1;

    perform pg_temp.ok(v_p1 is not null and v_p2 is not null,
        'hay al menos dos productos para el testeo');

    -- 1. Sólo la dueña configura.
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    select (public.guardar_testeo(
        null, v_neg, '¿Cuál te gustaría ver en el próximo ingreso?',
        array[v_p1, v_p2], true
    )->>'id')::uuid into v_testeo;
    perform pg_temp.ok(v_testeo is not null, 'la dueña publica un testeo con 2 productos');

    -- 2. Lectura pública sin precios ni mensajes.
    v_publico := public.catalogo_testeo_activo('paula-m-control');
    perform pg_temp.ok((v_publico->>'id')::uuid = v_testeo, 'el testeo activo se lee por slug');
    perform pg_temp.ok(jsonb_array_length(v_publico->'items') = 2,
        'el testeo público devuelve los 2 productos');
    perform pg_temp.ok(v_publico::text not like '%precio%',
        'la lectura pública no expone precios');

    -- 3. Reacciones: misma clave no infla; otra clave sí suma.
    perform public.reaccionar_testeo(v_testeo, v_p1, 'corazon', 'clave-a');
    perform public.reaccionar_testeo(v_testeo, v_p1, 'corazon', 'clave-a');
    select (public.reaccionar_testeo(v_testeo, v_p1, 'fuego', 'clave-a')->>'corazones')::int
      into v_count;
    perform pg_temp.ok(v_count = 1, 'el mismo dispositivo no infla los corazones');

    select (public.reaccionar_testeo(v_testeo, v_p1, 'corazon', 'clave-b')->>'corazones')::int
      into v_count;
    perform pg_temp.ok(v_count = 2, 'otro dispositivo suma un corazón');

    -- 4. Mensaje saneado y privado.
    perform public.enviar_mensaje_testeo(
        v_testeo, v_p1, '<b>Hola</b>   quiero este modelo', 'clave-a'
    );
    select mensaje into v_msg
      from public.testeo_mensajes
     where testeo_id = v_testeo and producto_id = v_p1
     order by creado_en desc limit 1;
    perform pg_temp.ok(v_msg = 'Hola quiero este modelo',
        'el mensaje se guarda como texto plano y sin etiquetas');

    v_publico := public.catalogo_testeo_activo('paula-m-control');
    perform pg_temp.ok(v_publico::text not like '%Hola quiero este modelo%',
        'la lectura pública no expone el texto del mensaje');

    v_metricas := public.testeo_metricas_admin();
    perform pg_temp.ok(v_metricas::text like '%Hola quiero este modelo%',
        'la dueña ve el mensaje privado en sus métricas');
    perform pg_temp.ok(
        not has_table_privilege('anon', 'public.testeo_mensajes', 'select'),
        'anon no puede leer mensajes directamente');

    perform set_config('request.jwt.claims',
        json_build_object('sub', v_super, 'role', 'authenticated')::text, true);
    v_metricas := public.testeo_metricas_admin();
    perform pg_temp.ok(jsonb_array_length(v_metricas) >= 1,
        'el superadmin puede auditar métricas de soporte');
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

    -- 5. Límite de mensajes por dispositivo.
    perform public.enviar_mensaje_testeo(v_testeo, v_p1, 'Segundo mensaje', 'clave-a');
    perform public.enviar_mensaje_testeo(v_testeo, v_p1, 'Tercer mensaje', 'clave-a');
    v_error := false;
    begin
        perform public.enviar_mensaje_testeo(v_testeo, v_p1, 'Cuarto mensaje', 'clave-a');
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'el cuarto mensaje en 10 minutos se bloquea');

    -- 6. Largo máximo y estado activo.
    v_error := false;
    begin
        perform public.enviar_mensaje_testeo(
            v_testeo, v_p1, repeat('x', 141), 'clave-c'
        );
    exception when others then
        v_error := true;
    end;
    perform pg_temp.ok(v_error, 'un mensaje de 141 caracteres se rechaza');

    perform public.cerrar_testeo(v_testeo, v_neg);
    perform pg_temp.ok(public.catalogo_testeo_activo('paula-m-control') is null,
        'al cerrar el testeo deja de ser público');

    -- 7. Otro negocio no ve métricas ni puede reaccionar.
    perform set_config('request.jwt.claims',
        json_build_object('sub', v_otro, 'role', 'authenticated')::text, true);
    v_metricas := public.testeo_metricas_admin();
    perform pg_temp.ok(jsonb_array_length(v_metricas) = 0,
        'otro negocio no ve métricas ajenas');

    perform pg_temp.ok(
        not has_table_privilege('anon', 'public.testeo_reacciones', 'insert'),
        'anon no puede insertar reacciones directamente');
end;
$t$;

select count(*) as verificaciones from pg_temp.f69_checks;
do $t$
begin
    raise notice 'TESTEO ORGÁNICO (FASE 69): % verificaciones, TODO OK',
        (select count(*) from pg_temp.f69_checks);
end;
$t$;

rollback;
