-- ============================================================================
-- Tanda 2 · A1 — RLS real para eventos promocionales
--
-- Las políticas anteriores usaban auth.role() como si devolviera el rol de
-- negocio (admin/empleado). En Supabase devuelve el rol PostgreSQL/JWT
-- (authenticated/anon), por lo que nunca autorizaban al personal real.
--
-- Se reemplazan por:
--   - admin: CRUD completo;
--   - empleado: lectura, alta de borradores y edición de borradores;
--   - sin DELETE para empleados.
-- ============================================================================

begin;

alter table public.eventos_promocionales enable row level security;
alter table public.evento_productos enable row level security;

revoke all on public.eventos_promocionales from public, anon;
revoke all on public.evento_productos from public, anon;
grant select, insert, update, delete on public.eventos_promocionales to authenticated;
grant select, insert, update, delete on public.evento_productos to authenticated;

do $eventos_policies$
declare
    v_policy record;
begin
    for v_policy in
        select tablename, policyname
          from pg_policies
         where schemaname = 'public'
           and tablename in ('eventos_promocionales', 'evento_productos')
    loop
        execute format(
            'drop policy %I on public.%I',
            v_policy.policyname,
            v_policy.tablename
        );
    end loop;
end
$eventos_policies$;

create policy eventos_admin_all
    on public.eventos_promocionales
    for all
    to authenticated
    using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));

create policy eventos_empleado_select
    on public.eventos_promocionales
    for select
    to authenticated
    using (public.rol_en_negocio(negocio_id) = 'empleado');

create policy eventos_empleado_insert
    on public.eventos_promocionales
    for insert
    to authenticated
    with check (
        public.rol_en_negocio(negocio_id) = 'empleado'
        and activo = false
        and aprobado = false
    );

create policy eventos_empleado_update
    on public.eventos_promocionales
    for update
    to authenticated
    using (
        public.rol_en_negocio(negocio_id) = 'empleado'
        and activo = false
        and aprobado = false
    )
    with check (
        public.rol_en_negocio(negocio_id) = 'empleado'
        and activo = false
        and aprobado = false
    );

create policy evento_productos_admin_all
    on public.evento_productos
    for all
    to authenticated
    using (
        exists (
            select 1
              from public.eventos_promocionales e
             where e.id = evento_productos.evento_id
               and public.es_admin_negocio(e.negocio_id)
        )
    )
    with check (
        exists (
            select 1
              from public.eventos_promocionales e
             where e.id = evento_productos.evento_id
               and public.es_admin_negocio(e.negocio_id)
        )
    );

create policy evento_productos_empleado_select
    on public.evento_productos
    for select
    to authenticated
    using (
        exists (
            select 1
              from public.eventos_promocionales e
             where e.id = evento_productos.evento_id
               and public.rol_en_negocio(e.negocio_id) = 'empleado'
        )
    );

create policy evento_productos_empleado_insert
    on public.evento_productos
    for insert
    to authenticated
    with check (
        exists (
            select 1
              from public.eventos_promocionales e
             where e.id = evento_productos.evento_id
               and public.rol_en_negocio(e.negocio_id) = 'empleado'
               and e.activo = false
               and e.aprobado = false
        )
    );

create policy evento_productos_empleado_update
    on public.evento_productos
    for update
    to authenticated
    using (
        exists (
            select 1
              from public.eventos_promocionales e
             where e.id = evento_productos.evento_id
               and public.rol_en_negocio(e.negocio_id) = 'empleado'
               and e.activo = false
               and e.aprobado = false
        )
    )
    with check (
        exists (
            select 1
              from public.eventos_promocionales e
             where e.id = evento_productos.evento_id
               and public.rol_en_negocio(e.negocio_id) = 'empleado'
               and e.activo = false
               and e.aprobado = false
        )
    );

commit;

notify pgrst, 'reload schema';
