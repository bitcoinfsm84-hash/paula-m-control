-- ============================================================================
-- Tanda 2 · C4 — RLS reproducible para public.usuarios
--
-- La tabla es legacy y no estaba definida en las migraciones del repo. Esta
-- migración:
--   - completa columnas faltantes sin borrar datos;
--   - activa RLS;
--   - deja 4 políticas: leer lo propio, leer todo como superadmin,
--     autoalta como usuario común y actualización solo superadmin;
--   - niega DELETE a clientes.
--
-- Antes de aplicar en producción, correr C4.0 para confirmar columnas,
-- duplicados, huérfanos y nombres de políticas existentes.
-- ============================================================================

begin;

create table if not exists public.usuarios (
    user_id          uuid primary key references auth.users(id) on delete cascade,
    email            text,
    nombre           text,
    negocio_nombre   text,
    telefono         text,
    rol              text not null default 'user',
    app_id           uuid,
    creado_en        timestamptz not null default now(),
    actualizado_en   timestamptz not null default now()
);

alter table public.usuarios
    add column if not exists email text,
    add column if not exists nombre text,
    add column if not exists negocio_nombre text,
    add column if not exists telefono text,
    add column if not exists rol text default 'user',
    add column if not exists app_id uuid,
    add column if not exists creado_en timestamptz default now(),
    add column if not exists actualizado_en timestamptz default now();

-- Falla temprano y con un mensaje claro si la tabla legacy está inconsistente.
do $usuarios_check$
begin
    if exists (select 1 from public.usuarios where user_id is null) then
        raise exception 'public.usuarios tiene filas con user_id NULL; limpiar antes de aplicar RLS';
    end if;

    if exists (
        select 1
          from public.usuarios
         group by user_id
        having count(*) > 1
    ) then
        raise exception 'public.usuarios tiene user_id duplicados; limpiar antes de aplicar RLS';
    end if;
end
$usuarios_check$;

create unique index if not exists usuarios_user_id_key
    on public.usuarios (user_id);

alter table public.usuarios enable row level security;

revoke all on public.usuarios from anon, public;
revoke delete on public.usuarios from authenticated;
grant select, insert, update on public.usuarios to authenticated;

-- Se reemplazan todas las políticas conocidas para que no quede una permisiva
-- vieja sumando por OR.
do $usuarios_policies$
declare
    v_policy record;
begin
    for v_policy in
        select policyname
          from pg_policies
         where schemaname = 'public'
           and tablename = 'usuarios'
    loop
        execute format('drop policy %I on public.usuarios', v_policy.policyname);
    end loop;
end
$usuarios_policies$;

create policy usuarios_select_propio
    on public.usuarios
    for select
    to authenticated
    using (user_id = auth.uid());

create policy usuarios_select_super
    on public.usuarios
    for select
    to authenticated
    using (public.es_superadmin());

create policy usuarios_insert_propio
    on public.usuarios
    for insert
    to authenticated
    with check (
        user_id = auth.uid()
        and rol = 'user'
        and app_id is null
    );

create policy usuarios_update_super
    on public.usuarios
    for update
    to authenticated
    using (public.es_superadmin())
    with check (public.es_superadmin());

-- El rol se valida sin bloquear la migración si hay datos legacy inválidos.
-- Después de limpiar esos datos, ejecutar:
--   alter table public.usuarios validate constraint usuarios_rol_valido;
alter table public.usuarios
    drop constraint if exists usuarios_rol_valido;

alter table public.usuarios
    add constraint usuarios_rol_valido
    check (rol in ('superadmin', 'admin', 'user'))
    not valid;

commit;

notify pgrst, 'reload schema';
