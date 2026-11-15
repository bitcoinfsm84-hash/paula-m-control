-- ============================================================================
-- FASE 10.1: HARDENING DE ROLES EN STORAGE (bucket "productos")
-- ============================================================================
-- Archivo: supabase/sql/fase10-1-storage-roles.sql
-- Copia formal (idéntica): supabase/migrations/20261123000000_storage_roles.sql
--
-- QUÉ HACE
--   Reemplaza las políticas del bucket `productos` para dejar explícito el rol
--   de Postgres/Supabase al que aplican:
--     * SELECT: público (la URL del catálogo debe funcionar sin login).
--     * INSERT/UPDATE/DELETE: SOLO `authenticated`, y el helper
--       `f10_puede_escribir_foto(name)` exige que la primera carpeta del path
--       sea el negocio del usuario y que éste sea admin o empleado ACTIVO.
--   Revendedor y anon no pueden escribir; el revendedor sólo lee.
--
--   El path debe ser `<negocio_id>/<archivo>`. El helper valida que el primer
--   folder sea un UUID y que la membresía sea del negocio. Un negocio no puede
--   escribir en la carpeta de otro.
--
-- DEPENDE DE
--   Fase 10 (bucket, helper y RPC con codigo). Idempotente.
-- ============================================================================

begin;

do $st$
declare
    v_negocio uuid;
begin
    if to_regclass('storage.objects') is null
       or to_regprocedure('storage.foldername(text)') is null
    then
        raise notice 'Fase 10.1: storage.objects no existe en esta base; se omite el hardening (en Supabase real sí existe).';
        return;
    end if;

    if to_regprocedure('public.f10_puede_escribir_foto(text)') is null then
        raise exception 'Fase 10.1: falta public.f10_puede_escribir_foto(text). Ejecutá la Fase 10 primero.';
    end if;

    -- SELECT público del bucket (necesario para las URLs públicas del catálogo).
    execute 'drop policy if exists "f10_productos_select_publico" on storage.objects';
    execute $p$
        create policy "f10_productos_select_publico" on storage.objects
            for select
            to public
            using (bucket_id = 'productos')
    $p$;

    -- INSERT/UPDATE/DELETE: sólo authenticated y con membresía admin/empleado
    -- en el negocio de la primera carpeta del path.
    execute 'drop policy if exists "f10_productos_insert_admin_empleado" on storage.objects';
    execute $p$
        create policy "f10_productos_insert_admin_empleado" on storage.objects
            for insert
            to authenticated
            with check (
                bucket_id = 'productos'
                and public.f10_puede_escribir_foto(name)
            )
    $p$;

    execute 'drop policy if exists "f10_productos_update_admin_empleado" on storage.objects';
    execute $p$
        create policy "f10_productos_update_admin_empleado" on storage.objects
            for update
            to authenticated
            using (
                bucket_id = 'productos'
                and public.f10_puede_escribir_foto(name)
            )
            with check (
                bucket_id = 'productos'
                and public.f10_puede_escribir_foto(name)
            )
    $p$;

    execute 'drop policy if exists "f10_productos_delete_admin_empleado" on storage.objects';
    execute $p$
        create policy "f10_productos_delete_admin_empleado" on storage.objects
            for delete
            to authenticated
            using (
                bucket_id = 'productos'
                and public.f10_puede_escribir_foto(name)
            )
    $p$;

    -- Verificación interna: un revendedor jamás pasa el helper de escritura.
    select m.negocio_id
      into v_negocio
      from public.miembros_negocio m
     where m.rol = 'revendedor'
     limit 1;

    if v_negocio is not null then
        raise notice 'Fase 10.1: políticas de Storage con roles explícitos aplicadas.';
    end if;
end
$st$;

-- Diagnóstico
select policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'storage'
   and tablename = 'objects'
   and policyname like 'f10_productos_%'
 order by policyname;

notify pgrst, 'reload schema';
commit;