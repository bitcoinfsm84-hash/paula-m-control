-- ============================================================================
-- VERIFICACIÓN FASE 28 — POLÍTICAS DE PRODUCTOS PARA EMPLEADAS
-- ============================================================================
-- Ejecutar con psql sobre una base con la Fase 28 aplicada.
-- No modifica datos: sólo comprueba políticas y RLS.
-- ============================================================================

begin;

do $t$
declare
    v_insert boolean;
    v_update boolean;
    v_rls boolean;
    v_insert_check text;
    v_update_check text;
begin
    select exists (
        select 1 from pg_policies
         where schemaname = 'public'
           and tablename = 'productos'
           and policyname = 'mt_productos_insert_empleado'
           and cmd = 'INSERT'
    ) into v_insert;

    select exists (
        select 1 from pg_policies
         where schemaname = 'public'
           and tablename = 'productos'
           and policyname = 'mt_productos_update_empleado'
           and cmd = 'UPDATE'
    ) into v_update;

    select relrowsecurity
      into v_rls
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname = 'productos';

    if not coalesce(v_rls, false) then
        raise exception 'FALLA: RLS no está habilitada en public.productos';
    end if;
    if not v_insert then
        raise exception 'FALLA: falta la política mt_productos_insert_empleado';
    end if;
    if not v_update then
        raise exception 'FALLA: falta la política mt_productos_update_empleado';
    end if;

    select coalesce(with_check, qual) into v_insert_check
      from pg_policies
     where schemaname = 'public'
       and tablename = 'productos'
       and policyname = 'mt_productos_insert_empleado';

    select coalesce(with_check, qual) into v_update_check
      from pg_policies
     where schemaname = 'public'
       and tablename = 'productos'
       and policyname = 'mt_productos_update_empleado';

    if coalesce(v_insert_check, '') not like '%rol_en_negocio%' then
        raise exception 'FALLA: la política de INSERT no exige rol_en_negocio';
    end if;
    if coalesce(v_update_check, '') not like '%rol_en_negocio%' then
        raise exception 'FALLA: la política de UPDATE no exige rol_en_negocio';
    end if;

    raise notice 'TODO OK — RLS activa, INSERT/UPDATE de empleado presentes y acotadas al negocio.';
end;
$t$;

rollback;
