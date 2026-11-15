-- ============================================================================
-- VERIFICACIÓN FASE 31 — FOTOS DEL NEGOCIO EN STORAGE
-- ============================================================================
-- Comprueba que el helper de Storage sólo autoriza la carpeta del negocio del
-- admin y que el admin no puede escribir en la carpeta de otro negocio.
-- ============================================================================

begin;

do $t$
declare
    v_propio uuid;
    v_ajeno uuid;
    v_policy boolean;
begin
    select n.id into v_propio
      from public.negocios n
     where n.dueno_id = '11111111-1111-1111-1111-111111111111'
     order by n.creado_en
     limit 1;

    select n.id into v_ajeno
      from public.negocios n
     where n.id <> v_propio
     order by n.creado_en
     limit 1;

    select exists (
        select 1 from pg_policies
         where schemaname = 'storage'
           and tablename = 'objects'
           and policyname = 'f10_productos_insert_admin_empleado'
    ) into v_policy;

    if v_propio is null or v_ajeno is null then
        raise exception 'FALLA: faltan negocios de prueba';
    end if;
    if not v_policy then
        raise exception 'FALLA: falta la política de escritura de fotos';
    end if;

    execute 'set local role authenticated';
    perform set_config(
        'request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
        true
    );

    if not public.f10_puede_escribir_foto(v_propio::text || '/foto.jpg') then
        raise exception 'FALLA: el admin no puede escribir en su propia carpeta';
    end if;

    if public.f10_puede_escribir_foto(v_ajeno::text || '/foto.jpg') then
        raise exception 'FALLA: el admin puede escribir en la carpeta de otro negocio';
    end if;

    execute 'reset role';
    raise notice 'TODO OK — el admin sólo escribe fotos en su carpeta; la carpeta ajena queda bloqueada.';
end;
$t$;

rollback;
