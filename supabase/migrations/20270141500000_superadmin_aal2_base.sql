-- ============================================================================
-- FASE 118A — SUPERADMIN AAL2: HELPER Y POLÍTICAS RLS
-- ============================================================================
-- Objetivo: que las lecturas/escrituras directas de superadmin exijan una
-- sesión Supabase en `aal2` (segundo factor verificado).
--
-- NO se modifica:
--   * public.es_superadmin()
--   * public.reclamar_superadmin()
--   * usuarios_select_propio
--   * flujos de arranque/resolución de rol
--
-- EXCEPCIÓN DOCUMENTADA:
--   * gastos_select_admin NO se toca (zona protegida). Un superadmin en aal1
--     todavía podría leer gastos por esa política. Ver 622_superadmin_aal2.sql.
--
-- Las políticas se alteran sólo si existen: así la migración también aplica en
-- instalaciones locales parciales sin todas las tablas.
-- ============================================================================

begin;

create or replace function public.es_superadmin_aal2()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select public.es_superadmin()
       and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$fn$;

comment on function public.es_superadmin_aal2() is
    'FASE 118A: true solo si la cuenta es superadmin y la sesión está en aal2. No reemplaza a es_superadmin() para bootstrap/rol.';

revoke all on function public.es_superadmin_aal2() from public, anon;
grant execute on function public.es_superadmin_aal2() to authenticated;

do $aal2_policies$
declare
    v record;
begin
    for v in
        select *
          from (values
            -- Negocios y miembros
            ('mt_negocios_select_superadmin', 'negocios',
             'public.es_superadmin_aal2()', null),
            ('mt_miembros_select_superadmin', 'miembros_negocio',
             'public.es_superadmin_aal2()', null),
            ('mt_miembros_insert_superadmin', 'miembros_negocio',
             null, 'public.es_superadmin_aal2() and usuario_id <> auth.uid()'),
            ('mt_miembros_update_superadmin', 'miembros_negocio',
             'public.es_superadmin_aal2()',
             'public.es_superadmin_aal2() and usuario_id <> auth.uid()'),
            ('mt_miembros_delete_superadmin', 'miembros_negocio',
             'public.es_superadmin_aal2()', null),

            -- Planes, suscripciones y billetera
            ('f4_planes_insert_superadmin', 'planes',
             null, 'public.es_superadmin_aal2()'),
            ('f4_planes_update_superadmin', 'planes',
             'public.es_superadmin_aal2()', 'public.es_superadmin_aal2()'),
            ('f4_planes_delete_superadmin', 'planes',
             'public.es_superadmin_aal2()', null),
            ('f4_suscripciones_select_superadmin', 'suscripciones',
             'public.es_superadmin_aal2()', null),
            ('f4_billetera_select_superadmin', 'billetera_movimientos',
             'public.es_superadmin_aal2()', null),

            -- Cupones y demo
            ('cp_select_superadmin', 'cupones_prepago',
             'public.es_superadmin_aal2()', null),
            ('cp_insert_superadmin', 'cupones_prepago',
             null, 'public.es_superadmin_aal2()'),
            ('cp_update_superadmin', 'cupones_prepago',
             'public.es_superadmin_aal2()', 'public.es_superadmin_aal2()'),
            ('demo_catalogo_superadmin_write', 'demo_catalogo',
             'public.es_superadmin_aal2()', 'public.es_superadmin_aal2()'),

            -- Soporte y liquidaciones: conservan dueña/admin/revendedora
            ('ss_select_dueno_o_super', 'solicitudes_soporte',
             $expr$public.es_superadmin_aal2()
                or exists (
                    select 1
                      from public.miembros_negocio m
                     where m.negocio_id = solicitudes_soporte.negocio_id
                       and m.usuario_id = auth.uid()
                       and m.rol = 'admin'
                       and m.activo
                )$expr$, null),
            ('lr_select_admin_o_rev', 'liquidaciones_revendedoras',
             $expr$public.es_superadmin_aal2()
                or public.es_admin_negocio(negocio_id)
                or revendedora_id = auth.uid()$expr$, null),

            -- Testeos: conservan admin del negocio
            ('testeos_admin', 'testeos',
             'public.es_admin_negocio(negocio_id) or public.es_superadmin_aal2()',
             'public.es_admin_negocio(negocio_id) or public.es_superadmin_aal2()'),
            ('testeo_items_admin', 'testeo_items',
             'public.es_admin_negocio(negocio_id) or public.es_superadmin_aal2()',
             'public.es_admin_negocio(negocio_id) or public.es_superadmin_aal2()'),
            ('testeo_reacciones_admin', 'testeo_reacciones',
             'public.es_admin_negocio(negocio_id) or public.es_superadmin_aal2()',
             'public.es_admin_negocio(negocio_id) or public.es_superadmin_aal2()'),
            ('testeo_mensajes_admin', 'testeo_mensajes',
             'public.es_admin_negocio(negocio_id) or public.es_superadmin_aal2()',
             'public.es_admin_negocio(negocio_id) or public.es_superadmin_aal2()'),

            -- Apps y registro de impersonaciones
            ('apps_insert_super', 'apps',
             null, 'public.es_superadmin_aal2()'),
            ('apps_update_super', 'apps',
             'public.es_superadmin_aal2()', 'public.es_superadmin_aal2()'),
            ('apps_delete_super', 'apps',
             'public.es_superadmin_aal2()', null),
            ('impersonaciones_select_super', 'impersonaciones',
             'public.es_superadmin_aal2()', null),

            -- Usuarios: lectura/alta propia NO cambian
            ('usuarios_select_super', 'usuarios',
             'public.es_superadmin_aal2()', null),
            ('usuarios_update_super', 'usuarios',
             'public.es_superadmin_aal2()', 'public.es_superadmin_aal2()')
          ) as p(policy_name, table_name, using_expr, check_expr)
    loop
        if not exists (
            select 1
              from pg_policies
             where schemaname = 'public'
               and tablename = v.table_name
               and policyname = v.policy_name
        ) then
            continue;
        end if;

        if v.using_expr is not null and v.check_expr is not null then
            execute format(
                'alter policy %I on public.%I using (%s) with check (%s)',
                v.policy_name, v.table_name, v.using_expr, v.check_expr
            );
        elsif v.using_expr is not null then
            execute format(
                'alter policy %I on public.%I using (%s)',
                v.policy_name, v.table_name, v.using_expr
            );
        elsif v.check_expr is not null then
            execute format(
                'alter policy %I on public.%I with check (%s)',
                v.policy_name, v.table_name, v.check_expr
            );
        end if;
    end loop;
end
$aal2_policies$;

-- EXCEPCIÓN: gastos_select_admin no se toca (zona protegida).

notify pgrst, 'reload schema';

commit;
