-- ============================================================================
-- FASE 28 — PRODUCTOS PARA EMPLEADAS
-- ============================================================================
-- La política de UPDATE ya existía. Faltaba INSERT para que la empleada pueda
-- crear productos desde la app (el sync usa `upsert`, que necesita INSERT).
-- ============================================================================

begin;

drop policy if exists mt_productos_insert_empleado on public.productos;
create policy mt_productos_insert_empleado on public.productos
    for insert
    with check (public.rol_en_negocio(negocio_id) = 'empleado');

drop policy if exists mt_productos_update_empleado on public.productos;
create policy mt_productos_update_empleado on public.productos
    for update
    using (public.rol_en_negocio(negocio_id) = 'empleado')
    with check (public.rol_en_negocio(negocio_id) = 'empleado');

notify pgrst, 'reload schema';

commit;
