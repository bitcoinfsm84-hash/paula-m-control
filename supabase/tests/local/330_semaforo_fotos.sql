-- ============================================================================
-- 330_semaforo_fotos.sql — VERIFICACIÓN REAL DE LA FASE 63
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f63_checks (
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
    insert into pg_temp.f63_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

do $t$
declare
    v_cols   bigint;
    v_negocio uuid;
    v_p      record;
    v_lista  jsonb;
    v_json   jsonb;
begin
    select count(*) into v_cols
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'productos'
       and column_name in ('foto_estado', 'foto_actualizada_en');
    perform pg_temp.ok(v_cols = 2, 'existen foto_estado y foto_actualizada_en');

    select id into v_negocio from public.negocios where slug = 'paula-m-control';
    select id, foto_estado, foto_actualizada_en
      into v_p
      from public.productos
     where negocio_id = v_negocio
     order by created_at, id
     limit 1;

    update public.productos
       set foto_estado = 'amarillo',
           foto_actualizada_en = now()
     where id = v_p.id;
    perform pg_temp.ok(true, 'acepta estados válidos y fecha');

    begin
        update public.productos set foto_estado = 'azul' where id = v_p.id;
        perform pg_temp.ok(false, 'debería rechazar un estado inválido');
    exception when check_violation then
        perform pg_temp.ok(true, 'rechaza estados fuera de rojo/amarillo/verde');
    end;

    -- La RPC pública no debe filtrar el semáforo interno.
    select public.catalogo_publico('paula-m-control') into v_lista;
    select pr into v_json
      from jsonb_array_elements(v_lista->'productos') pr
     where pr->>'id' = v_p.id::text;

    perform pg_temp.ok(
        v_json is not null
        and not (v_json ? 'foto_estado')
        and not (v_json ? 'foto_actualizada_en'),
        'el catálogo público no expone el semáforo'
    );

    update public.productos
       set foto_estado = v_p.foto_estado,
           foto_actualizada_en = v_p.foto_actualizada_en
     where id = v_p.id;
end;
$t$;

do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f63_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'SEMÁFORO DE FOTOS (FASE 63): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
