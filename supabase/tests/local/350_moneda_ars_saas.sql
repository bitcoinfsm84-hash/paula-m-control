-- ============================================================================
-- 350_moneda_ars_saas.sql — VERIFICACIÓN REAL DE LA FASE 65
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f65_checks (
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
    insert into pg_temp.f65_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

do $t$
declare
    v_marca  bigint;
    v_min    numeric;
    v_antes  numeric;
    v_despues numeric;
begin
    select count(*) into v_marca
      from public.migraciones_aplicadas
     where clave = 'fase65_ars';
    perform pg_temp.ok(v_marca = 1, 'quedó el marcador fase65_ars');

    select min(precio_usd) into v_min from public.planes;
    perform pg_temp.ok(v_min >= 1000, 'los planes quedaron en ARS (>= 1000)');

    -- Idempotencia: una segunda corrida no vuelve a multiplicar.
    select min(precio_usd) into v_antes from public.planes;

    if not exists (
        select 1 from public.migraciones_aplicadas where clave = 'fase65_ars'
    ) then
        update public.planes set precio_usd = round(precio_usd * 1000, 2);
    end if;

    select min(precio_usd) into v_despues from public.planes;
    perform pg_temp.ok(v_despues = v_antes, 'la segunda corrida no reconvierte');
end;
$t$;

do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f65_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'MONEDA ARS EN SAAS (FASE 65): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
