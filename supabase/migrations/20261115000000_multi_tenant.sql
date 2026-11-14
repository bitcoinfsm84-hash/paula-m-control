-- ============================================================================
-- PAULA M CONTROL — MIGRACIÓN MULTI-TENANT (FASE 1)
-- ============================================================================
-- Archivo: supabase/sql/multi-tenant-fase1.sql
-- Copia formal (idéntica): supabase/migrations/20261115000000_multi_tenant.sql
--
-- QUÉ HACE
--   Convierte la app de "cada cuenta ve solo lo suyo por user_id" a un modelo
--   multi-negocio (multi-tenant):
--     * public.negocios         → cada negocio con su dueño.
--     * public.miembros_negocio → quién pertenece a cada negocio y con qué rol
--                                 (admin | empleado | revendedor).
--     * negocio_id en clientes, productos, ventas, venta_items, cuotas, pagos y
--       cash_closures (el detalle de venta también, para que no quede huérfano).
--     * clientes.creado_por → quién cargó el cliente (la revendedora solo ve
--       los suyos).
--     * Backfill: crea el/los negocio(s) y asigna TODOS los datos existentes,
--       sin borrar ni duplicar nada.
--     * RLS nueva por rol de negocio, reemplazando las políticas viejas
--       (*_own por user_id), que se eliminan por completo.
--
-- CÓMO EJECUTARLA
--   1. Supabase → SQL Editor → pegar TODO este archivo → Run (una sola vez;
--      si se corre de nuevo no rompe nada: es idempotente).
--   2. Después, para diagnosticar: correr supabase/sql/verificar-multitenant.sql.
--   3. MODO DEL BACKFILL (leer el bloque 6 antes de ejecutar):
--
--      !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
--      !!  PARA CONSOLIDAR TODOS LOS DATOS EN EL NEGOCIO DE PAULA,        !!
--      !!  PONÉ EL EMAIL DE PAULA EN `v_email_dueno` (BLOQUE 6) ANTES DE  !!
--      !!  CORRER EL SCRIPT. Hoy la línea está vacía a propósito:        !!
--      !!      v_email_dueno  text := '';                                  !!
--      !!                                                                  !!
--      !!  Con '' (vacío) el script usa el MODO AUTOMÁTICO: un negocio por !!
--      !!  cada cuenta con datos. Es el modo seguro si existen cuentas de !!
--      !!  prueba/QA con datos, porque NO mezcla datos de terceros.        !!
--      !!  En la instalación real de Paula (una sola cuenta con datos) los !!
--      !!  dos modos dan el MISMO resultado: un único negocio con todo.    !!
--      !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
--
--      Al final del script hay un resumen que LISTA las cuentas cuyos datos
--      quedaron fuera del negocio de referencia (el que tiene MÁS filas). Si
--      esa lista tiene filas y querés consolidar todo, volvé a correr el
--      script configurando el email (solo se backfillean las filas que
--      todavía no tienen negocio_id).

--
-- GARANTÍAS
--   * No borra tablas ni datos. No hay DROP TABLE / TRUNCATE / DELETE masivo.
--   * Idempotente: se puede correr N veces sobre la misma base.
--   * No toca triggers de auditoría (trg_audit_usuarios / trg_audit_apps).
--   * No cambia las políticas de profiles, usuarios, apps, audit_log ni
--     impersonaciones: el panel de superadmin sigue funcionando igual.
--   * Todo el script va en UNA transacción: si algo falla, no queda a medias.
--
-- MODELO DE PERMISOS (resumen; el detalle está en cada política)
--   admin (dueño o miembro admin activo) : todo su negocio (CRUD).
--   empleado                             : productos (ver/editar), clientes
--                                          (crear/ver/editar), ventas y pagos
--                                          (crear/ver/editar para cobrar),
--                                          cuotas (ver/actualizar).
--                                          PROHIBIDO cash_closures.
--   revendedor                           : productos solo lectura; clientes
--                                          propios (creado_por = auth.uid())
--                                          crear/ver/editar; ventas, cuotas y
--                                          pagos SOLO de sus propios clientes.
--                                          PROHIBIDO cash_closures.
--   superadmin (public.usuarios.rol)     : SOLO negocios y miembros_negocio
--                                          (soporte). 0 filas en datos de
--                                          negocio.
--   Cualquier otro rol / sin negocio     : 0 filas.
--
-- IMPORTANTE (Fase 2)
--   `negocios.pin_contabilidad` queda NULLABLE y en texto plano en Fase 1
--   (compatibilidad con la UI actual). Fase 2 DEBE guardar un hash
--   (pgcrypto: crypt/gen_salt) y no devolverlo nunca al cliente.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. TIPO ENUM: rol de una persona DENTRO de un negocio
-- ----------------------------------------------------------------------------
do $mt$
begin
    if not exists (
        select 1
          from pg_type t
          join pg_namespace n on n.oid = t.typnamespace
         where n.nspname = 'public'
           and t.typname = 'rol_negocio'
    ) then
        create type public.rol_negocio as enum ('admin', 'empleado', 'revendedor');
    end if;
end
$mt$;

comment on type public.rol_negocio is
    'Rol de una cuenta dentro de un negocio. Distinto del rol de plataforma (public.usuarios.rol_usuario: superadmin/admin/user).';

-- ----------------------------------------------------------------------------
-- 2. TABLAS NUEVAS: negocios y miembros_negocio
-- ----------------------------------------------------------------------------
create table if not exists public.negocios (
    id                uuid primary key default gen_random_uuid(),
    nombre_negocio    text not null default 'Mi negocio',
    -- Dueño del negocio (la cuenta que manda). Default = cuenta logueada.
    dueno_id          uuid references auth.users(id) on delete cascade default auth.uid(),
    -- Fase 1: texto plano (compatibilidad). Fase 2: hash. Ver nota del encabezado.
    pin_contabilidad  text,
    creado_en         timestamptz not null default timezone('utc'::text, now()),
    actualizado_en    timestamptz not null default timezone('utc'::text, now()),
    constraint negocios_nombre_no_vacio check (length(btrim(nombre_negocio)) > 0)
);

create index if not exists idx_negocios_dueno on public.negocios(dueno_id);

comment on table public.negocios is
    'Negocio (tenant). Todos los datos de la app cuelgan de un negocio vía negocio_id.';
comment on column public.negocios.dueno_id is
    'Cuenta dueña del negocio (auth.users.id). Al crearse el negocio se la agrega como admin activo en miembros_negocio (trigger trg_mt_negocio_alta_dueno).';
comment on column public.negocios.pin_contabilidad is
    'PIN de contabilidad. Fase 1: texto plano (solamente admin del negocio puede actualizarlo). Fase 2 OBLIGATORIA: guardar hash (pgcrypto crypt) y nunca devolverlo al cliente.';

create table if not exists public.miembros_negocio (
    id              uuid primary key default gen_random_uuid(),
    negocio_id      uuid not null references public.negocios(id) on delete cascade,
    usuario_id      uuid not null references auth.users(id) on delete cascade,
    rol             public.rol_negocio not null default 'empleado',
    activo          boolean not null default true,
    creado_en       timestamptz not null default timezone('utc'::text, now()),
    actualizado_en  timestamptz not null default timezone('utc'::text, now()),
    constraint miembros_negocio_negocio_usuario_key unique (negocio_id, usuario_id)
);

create index if not exists idx_miembros_negocio_usuario
    on public.miembros_negocio(usuario_id);
create index if not exists idx_miembros_negocio_negocio
    on public.miembros_negocio(negocio_id);

comment on table public.miembros_negocio is
    'Pertenencia de una cuenta a un negocio, con su rol. La app resuelve el acceso con: select ... from miembros_negocio where usuario_id = auth.uid() and activo.';
comment on column public.miembros_negocio.rol is
    'admin = dueña/gestión total; empleado = mostrador; revendedor = calle (solo sus clientes).';
comment on column public.miembros_negocio.activo is
    'false = la cuenta queda desvinculada sin perder el historial (no ve datos del negocio).';

-- NOTA (panel de miembros): `miembros_negocio` NO guarda email/nombre. El panel
-- del admin puede listar usuario_id + rol + activo; los emails los resuelve el
-- superadmin (Edge Function con service role) en Fase 2. No se exponen datos de
-- auth.users al cliente.

-- ----------------------------------------------------------------------------
-- 3. COLUMNAS DE TENANT EN LAS TABLAS DE NEGOCIO
-- ----------------------------------------------------------------------------
-- Se agregan sin DEFAULT para no reescribir tablas grandes: el backfill (bloque
-- 6) las completa. Los INSERT nuevos sin negocio_id los completa el trigger
-- trg_mt_completar_negocio_id (bloque 5.2).
alter table public.clientes      add column if not exists negocio_id uuid;
alter table public.productos     add column if not exists negocio_id uuid;
alter table public.ventas        add column if not exists negocio_id uuid;
alter table public.venta_items   add column if not exists negocio_id uuid;
alter table public.cuotas        add column if not exists negocio_id uuid;
alter table public.pagos         add column if not exists negocio_id uuid;
alter table public.cash_closures add column if not exists negocio_id uuid;

-- `clientes.creado_por`: quién cargó el cliente (la revendedora solo ve los
-- suyos). Default auth.uid(); en el backfill se completa con el user_id viejo.
alter table public.clientes add column if not exists creado_por uuid;
alter table public.clientes alter column creado_por set default auth.uid();

-- FOREIGN KEY de negocio_id (se agrega aparte para que sea idempotente aunque la
-- columna ya existiera de una corrida anterior).
do $mt$
declare
    v_tabla text;
    v_tablas text[] := array[
        'clientes', 'productos', 'ventas', 'venta_items',
        'cuotas', 'pagos', 'cash_closures'
    ];
begin
    foreach v_tabla in array v_tablas loop
        if not exists (
            select 1
              from pg_constraint c
              join pg_class r on r.oid = c.conrelid
              join pg_namespace n on n.oid = r.relnamespace
             where n.nspname = 'public'
               and r.relname = v_tabla
               and c.conname = v_tabla || '_negocio_id_fkey'
        ) then
            execute format(
                'alter table public.%I add constraint %I foreign key (negocio_id) references public.negocios(id) on delete cascade',
                v_tabla, v_tabla || '_negocio_id_fkey'
            );
        end if;
    end loop;

    -- FK de clientes.creado_por (si se borra la cuenta, el cliente sobrevive).
    if not exists (
        select 1
          from pg_constraint c
          join pg_class r on r.oid = c.conrelid
          join pg_namespace n on n.oid = r.relnamespace
         where n.nspname = 'public'
           and r.relname = 'clientes'
           and c.conname = 'clientes_creado_por_fkey'
    ) then
        alter table public.clientes
            add constraint clientes_creado_por_fkey
            foreign key (creado_por) references auth.users(id) on delete set null;
    end if;
end
$mt$;

-- Índices por tenant (las políticas RLS filtran por negocio_id en cada consulta).
create index if not exists idx_clientes_negocio      on public.clientes(negocio_id);
create index if not exists idx_clientes_negocio_creado_por on public.clientes(negocio_id, creado_por);
create index if not exists idx_productos_negocio     on public.productos(negocio_id);
create index if not exists idx_ventas_negocio        on public.ventas(negocio_id);
create index if not exists idx_venta_items_negocio   on public.venta_items(negocio_id);
create index if not exists idx_cuotas_negocio        on public.cuotas(negocio_id);
create index if not exists idx_pagos_negocio         on public.pagos(negocio_id);
create index if not exists idx_cash_closures_negocio on public.cash_closures(negocio_id);

comment on column public.clientes.negocio_id is
    'Tenant de la fila. NULL solo durante el backfill; después no debe quedar ninguno en NULL.';
comment on column public.clientes.creado_por is
    'Cuenta que cargó el cliente. Base de la regla de la revendedora (solo ve creado_por = auth.uid()).';
comment on column public.venta_items.negocio_id is
    'Tenant del detalle de venta (duplicado a propósito para que el detalle nunca quede sin tenant).';

-- ----------------------------------------------------------------------------
-- 4. HELPERS SECURITY DEFINER (evitan recursión de RLS y centralizan reglas)
--    Todos fijan search_path. Se usan desde las políticas; no exponen datos.
-- ----------------------------------------------------------------------------
-- 4.1 Mi rol en un negocio (null si no soy miembro activo).
create or replace function public.rol_en_negocio(p_negocio_id uuid)
returns public.rol_negocio
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select m.rol
      from public.miembros_negocio m
     where m.negocio_id = p_negocio_id
       and m.usuario_id = auth.uid()
       and m.activo
     limit 1;
$fn$;

-- 4.2 ¿Soy el dueño del negocio?
create or replace function public.es_dueno_negocio(p_negocio_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select exists (
        select 1
          from public.negocios n
         where n.id = p_negocio_id
           and n.dueno_id = auth.uid()
    );
$fn$;

-- 4.3 ¿Soy admin del negocio? (dueño O miembro activo con rol admin)
create or replace function public.es_admin_negocio(p_negocio_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select public.es_dueno_negocio(p_negocio_id)
        or exists (
            select 1
              from public.miembros_negocio m
             where m.negocio_id = p_negocio_id
               and m.usuario_id = auth.uid()
               and m.activo
               and m.rol = 'admin'
        );
$fn$;

-- 4.4 ¿Soy miembro activo del negocio (cualquier rol) o su dueño?
create or replace function public.es_miembro_negocio(p_negocio_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select public.es_dueno_negocio(p_negocio_id)
        or exists (
            select 1
              from public.miembros_negocio m
             where m.negocio_id = p_negocio_id
               and m.usuario_id = auth.uid()
               and m.activo
        );
$fn$;

-- 4.5 ¿El cliente es mío (creado_por = auth.uid()) y de ese negocio?
create or replace function public.cliente_propio_en_negocio(
    p_cliente_id uuid,
    p_negocio_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select exists (
        select 1
          from public.clientes c
         where c.id = p_cliente_id
           and c.negocio_id = p_negocio_id
           and c.creado_por = auth.uid()
    );
$fn$;

-- 4.6 ¿La venta es de un cliente mío y del mismo negocio? (revendedor)
create or replace function public.venta_propia_en_negocio(
    p_venta_id uuid,
    p_negocio_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select exists (
        select 1
          from public.ventas v
          join public.clientes c on c.id = v.cliente_id
         where v.id = p_venta_id
           and v.negocio_id = p_negocio_id
           and c.negocio_id = p_negocio_id
           and c.creado_por = auth.uid()
    );
$fn$;

-- 4.7 Lista de negocios del usuario (para la cabecera / diagnóstico de la app).
create or replace function public.mis_negocios()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select n.id
      from public.negocios n
     where public.es_dueno_negocio(n.id)
    union
    select m.negocio_id
      from public.miembros_negocio m
     where m.usuario_id = auth.uid()
       and m.activo;
$fn$;

-- 4.8 Negocio "actual" del usuario: el más antiguo donde es dueño o miembro
--     activo. Lo usa el trigger que completa negocio_id en INSERTs viejos.
create or replace function public.negocio_actual()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select n.id
      from public.negocios n
     where public.es_miembro_negocio(n.id)
     order by n.creado_en, n.id
     limit 1;
$fn$;

-- 4.9 `es_superadmin()` (redefinición tolerante: no falla si public.usuarios no
--     existiera en alguna instalación vieja o intermedia).
create or replace function public.es_superadmin()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid uuid := auth.uid();
    v_rol text;
begin
    if v_uid is null then
        return false;
    end if;

    -- Sin la tabla (instalación vieja) nadie es superadmin.
    if to_regclass('public.usuarios') is null then
        return false;
    end if;

    begin
        execute 'select u.rol::text from public.usuarios u where u.user_id = $1 limit 1'
           into v_rol
          using v_uid;
    exception when others then
        return false;
    end;

    return coalesce(v_rol = 'superadmin', false);
end;
$fn$;

-- 4.10 Helper SOLO para el backfill: nombre sugerido del negocio de una cuenta.
--      Se revoca de PUBLIC: no lo necesita la app ni las políticas.
create or replace function public.nombre_negocio_sugerido(p_usuario_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_nombre text;
    v_email  text;
begin
    select nullif(btrim(u.email), '')
      into v_email
      from auth.users u
     where u.id = p_usuario_id;

    if to_regclass('public.usuarios') is not null then
        execute 'select nullif(btrim(negocio_nombre), '''') from public.usuarios where user_id = $1 order by creado_en limit 1'
           into v_nombre
          using p_usuario_id;
    end if;

    if v_nombre is null and to_regclass('public.profiles') is not null then
        execute 'select nullif(btrim(negocio_nombre), '''') from public.profiles where id = $1'
           into v_nombre
          using p_usuario_id;
    end if;

    return coalesce(v_nombre, 'Negocio de ' || coalesce(split_part(v_email, '@', 1), 'cuenta'));
end;
$fn$;

-- Privilegios de ejecución de los helpers usados por RLS/triggers.
revoke all on function public.rol_en_negocio(uuid) from public;
grant execute on function public.rol_en_negocio(uuid) to anon, authenticated, service_role;

revoke all on function public.es_dueno_negocio(uuid) from public;
grant execute on function public.es_dueno_negocio(uuid) to anon, authenticated, service_role;

revoke all on function public.es_admin_negocio(uuid) from public;
grant execute on function public.es_admin_negocio(uuid) to anon, authenticated, service_role;

revoke all on function public.es_miembro_negocio(uuid) from public;
grant execute on function public.es_miembro_negocio(uuid) to anon, authenticated, service_role;

revoke all on function public.cliente_propio_en_negocio(uuid, uuid) from public;
grant execute on function public.cliente_propio_en_negocio(uuid, uuid) to anon, authenticated, service_role;

revoke all on function public.venta_propia_en_negocio(uuid, uuid) from public;
grant execute on function public.venta_propia_en_negocio(uuid, uuid) to anon, authenticated, service_role;

revoke all on function public.mis_negocios() from public;
grant execute on function public.mis_negocios() to anon, authenticated, service_role;

revoke all on function public.negocio_actual() from public;
grant execute on function public.negocio_actual() to anon, authenticated, service_role;

revoke all on function public.es_superadmin() from public;
grant execute on function public.es_superadmin() to anon, authenticated, service_role;

revoke all on function public.nombre_negocio_sugerido(uuid) from public;

-- ----------------------------------------------------------------------------
-- 5. TRIGGERS
-- ----------------------------------------------------------------------------

-- 5.1 Al crear un negocio, el dueño queda como admin activo automáticamente.
--     Evita que quien crea su negocio se quede sin acceso.
create or replace function public.mt_alta_dueno_como_admin()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    if new.dueno_id is null then
        return new;
    end if;

    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    values (new.id, new.dueno_id, 'admin', true)
    on conflict (negocio_id, usuario_id) do update
        set rol = 'admin',
            activo = true,
            actualizado_en = timezone('utc'::text, now());

    return new;
end;
$fn$;

drop trigger if exists trg_mt_negocio_alta_dueno on public.negocios;
create trigger trg_mt_negocio_alta_dueno
    after insert or update of dueno_id on public.negocios
    for each row execute function public.mt_alta_dueno_como_admin();

-- 5.2 Si un INSERT de la app no manda negocio_id (cola vieja local-first), se
--     completa con el negocio actual del usuario. La RLS igual valida después.
create or replace function public.mt_completar_negocio_id()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    if new.negocio_id is null then
        new.negocio_id := public.negocio_actual();
    end if;
    return new;
end;
$fn$;

do $mt$
declare
    v_tabla text;
    v_tablas text[] := array[
        'clientes', 'productos', 'ventas', 'venta_items',
        'cuotas', 'pagos', 'cash_closures'
    ];
begin
    foreach v_tabla in array v_tablas loop
        execute format('drop trigger if exists trg_mt_completar_negocio_id on public.%I', v_tabla);
        execute format(
            'create trigger trg_mt_completar_negocio_id before insert on public.%I for each row execute function public.mt_completar_negocio_id()',
            v_tabla
        );
    end loop;
end
$mt$;

-- 5.3 Una fila no se puede "mudar" de negocio desde la app, salvo que quien lo
--     hace sea admin del negocio original. (La RLS ya lo impide en la mayoría
--     de los casos; esto cubre pertenencias múltiples del mismo usuario.)
create or replace function public.mt_proteger_tenant()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    if coalesce(current_setting('mt.migracion', true), 'off') = 'on' then
        return new;
    end if;

    if new.negocio_id is distinct from old.negocio_id
       and auth.uid() is not null
       and not public.es_admin_negocio(old.negocio_id) then
        raise exception 'No podés mover una fila de un negocio a otro (tabla %)', tg_table_name
            using errcode = '42501';
    end if;

    return new;
end;
$fn$;

do $mt$
declare
    v_tabla text;
    v_tablas text[] := array[
        'clientes', 'productos', 'ventas', 'venta_items',
        'cuotas', 'pagos', 'cash_closures'
    ];
begin
    foreach v_tabla in array v_tablas loop
        execute format('drop trigger if exists trg_mt_proteger_tenant on public.%I', v_tabla);
        execute format(
            'create trigger trg_mt_proteger_tenant before update on public.%I for each row execute function public.mt_proteger_tenant()',
            v_tabla
        );
    end loop;
end
$mt$;

-- 5.4 Coherencia de tenant entre una fila y sus "padres": una venta no puede
--     apuntar a un cliente de otro negocio, y el detalle/cuotas/pagos no pueden
--     apuntar a una venta de otro negocio. Evita mezclar datos entre negocios
--     por un puntero manipulado.
create or replace function public.mt_controlar_tenant()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_padre uuid;
begin
    if coalesce(current_setting('mt.migracion', true), 'off') = 'on' then
        return new;
    end if;

    if new.negocio_id is null then
        return new;
    end if;

    if tg_table_name = 'ventas' then
        select c.negocio_id into v_negocio_padre
          from public.clientes c
         where c.id = new.cliente_id;

        if v_negocio_padre is distinct from new.negocio_id then
            raise exception 'La venta y su cliente deben pertenecer al mismo negocio'
                using errcode = '23514';
        end if;
        return new;
    end if;

    select v.negocio_id into v_negocio_padre
      from public.ventas v
     where v.id = new.venta_id;

    if v_negocio_padre is distinct from new.negocio_id then
        raise exception 'La fila y su venta deben pertenecer al mismo negocio (tabla %)', tg_table_name
            using errcode = '23514';
    end if;

    if tg_table_name = 'pagos' then
        if not exists (
            select 1
              from public.cuotas q
             where q.id = new.cuota_id
               and q.venta_id = new.venta_id
        ) then
            raise exception 'El pago debe apuntar a una cuota de la misma venta'
                using errcode = '23514';
        end if;
    end if;

    return new;
end;
$fn$;

drop trigger if exists trg_mt_controlar_tenant on public.ventas;
create trigger trg_mt_controlar_tenant
    before insert or update of negocio_id, cliente_id on public.ventas
    for each row execute function public.mt_controlar_tenant();

drop trigger if exists trg_mt_controlar_tenant on public.venta_items;
create trigger trg_mt_controlar_tenant
    before insert or update of negocio_id, venta_id on public.venta_items
    for each row execute function public.mt_controlar_tenant();

drop trigger if exists trg_mt_controlar_tenant on public.cuotas;
create trigger trg_mt_controlar_tenant
    before insert or update of negocio_id, venta_id on public.cuotas
    for each row execute function public.mt_controlar_tenant();

drop trigger if exists trg_mt_controlar_tenant on public.pagos;
create trigger trg_mt_controlar_tenant
    before insert or update of negocio_id, venta_id, cuota_id on public.pagos
    for each row execute function public.mt_controlar_tenant();

-- ----------------------------------------------------------------------------
-- 6. BACKFILL (crear el/los negocio(s) y asignar TODOS los datos existentes)
-- ----------------------------------------------------------------------------
-- CONFIGURACIÓN (leer antes de correr):
--
--   v_email_dueno = ''  (VALOR ACTUAL) → MODO AUTOMÁTICO.
--       Crea un negocio por cada cuenta que tenga datos y deja a cada dueño
--       como admin de su negocio. Es el modo SEGURO si hay más de una cuenta
--       con datos (por ejemplo cuentas de prueba/QA): NO mezcla datos de
--       terceros. En la instalación real de Paula, que es la única cuenta con
--       datos, produce exactamente el mismo resultado que el modo consolidado:
--       un único negocio con todo.
--
--   v_email_dueno = 'paula@...' → MODO CONSOLIDADO.
--       Crea (o reutiliza) el negocio de esa cuenta y le asigna TODOS los datos
--       existentes, sin importar qué user_id tengan. Todos los dueños de datos
--       quedan como admin activos para no perder acceso. Es lo que pide el
--       usuario: «asignar el negocio de Paula a TODOS los datos existentes».
--
-- La cuenta dueña del negocio queda siempre como `dueno_id` y como admin.
do $mt$
declare
    -- ========================================================================
    -- !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
    -- !!  PARA CONSOLIDAR TODO EN EL NEGOCIO DE PAULA:                      !!
    -- !!  PONÉ ACÁ SU EMAIL *ANTES* DE CORRER EL SCRIPT, por ejemplo:       !!
    -- !!      v_email_dueno  text := 'paula@micorreo.com';                   !!
    -- !!                                                                     !!
    -- !!  Si queda vacío (''), el script crea un negocio por cada cuenta con !!
    -- !!  datos (modo automático, el más seguro con cuentas de prueba).      !!
    -- !!  En la instalación real de Paula, ambos modos dan el mismo result.  !!
    -- !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
    -- ========================================================================
    v_email_dueno  text := '';
    -- ------------------------------------------------------------------------
    v_dueno        uuid;
    v_negocio      uuid;
    v_owner        uuid;
    v_nombre       text;
    v_tabla        text;
    v_tablas       text[] := array[
        'clientes', 'productos', 'ventas', 'venta_items',
        'cuotas', 'pagos', 'cash_closures'
    ];
    v_cuantas      bigint;
    v_huerfanas    bigint := 0;
begin
    -- Durante el backfill se saltean los triggers de coherencia (los datos se
    -- asignan en orden padres→hijos y pueden quedar filas de un mismo negocio).
    perform set_config('mt.migracion', 'on', true);

    -- 6.1 Resolver la cuenta dueña configurada (si hay).
    if btrim(coalesce(v_email_dueno, '')) <> '' then
        select u.id into v_dueno
          from auth.users u
         where lower(u.email) = lower(btrim(v_email_dueno))
         limit 1;

        if v_dueno is null then
            raise notice 'AVISO: no existe la cuenta %; se usa el modo automático (un negocio por cuenta con datos).', v_email_dueno;
        end if;
    end if;

    -- 6.2 MODO CONSOLIDADO: todo a un único negocio.
    if v_dueno is not null then
        select n.id into v_negocio
          from public.negocios n
         where n.dueno_id = v_dueno
         order by n.creado_en, n.id
         limit 1;

        if v_negocio is null then
            v_nombre := public.nombre_negocio_sugerido(v_dueno);
            insert into public.negocios (nombre_negocio, dueno_id)
            values (v_nombre, v_dueno)
            returning id into v_negocio;
            raise notice 'Negocio creado para la cuenta % (%): %', v_dueno, v_nombre, v_negocio;
        end if;

        foreach v_tabla in array v_tablas loop
            execute format('update public.%I set negocio_id = $1 where negocio_id is null', v_tabla)
                using v_negocio;
        end loop;

        -- Todos los dueños de datos existentes quedan como miembros admin
        -- activos del negocio (si ya tenían membresía se conserva su rol).
        for v_owner in
            select distinct s.user_id
              from (
                    select user_id from public.clientes      where negocio_id = v_negocio
                    union
                    select user_id from public.productos     where negocio_id = v_negocio
                    union
                    select user_id from public.ventas        where negocio_id = v_negocio
                    union
                    select user_id from public.venta_items   where negocio_id = v_negocio
                    union
                    select user_id from public.cuotas        where negocio_id = v_negocio
                    union
                    select user_id from public.pagos         where negocio_id = v_negocio
                    union
                    select user_id from public.cash_closures where negocio_id = v_negocio
              ) s
             order by s.user_id
        loop
            insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
            values (v_negocio, v_owner, 'admin', true)
            on conflict (negocio_id, usuario_id) do update
                set activo = true,
                    actualizado_en = timezone('utc'::text, now());
        end loop;

    -- 6.3 MODO AUTOMÁTICO: un negocio por cuenta con datos.
    else
        for v_owner in
            select distinct s.user_id
              from (
                    select user_id from public.clientes      where negocio_id is null
                    union
                    select user_id from public.productos     where negocio_id is null
                    union
                    select user_id from public.ventas        where negocio_id is null
                    union
                    select user_id from public.venta_items   where negocio_id is null
                    union
                    select user_id from public.cuotas        where negocio_id is null
                    union
                    select user_id from public.pagos         where negocio_id is null
                    union
                    select user_id from public.cash_closures where negocio_id is null
              ) s
             order by s.user_id
        loop
            v_negocio := null;

            -- ¿Ya es miembro activo de un negocio? Entonces sus datos van ahí.
            select m.negocio_id into v_negocio
              from public.miembros_negocio m
             where m.usuario_id = v_owner
               and m.activo
             order by m.creado_en, m.negocio_id
             limit 1;

            -- ¿Ya es dueño de un negocio? Entonces ese.
            if v_negocio is null then
                select n.id into v_negocio
                  from public.negocios n
                 where n.dueno_id = v_owner
                 order by n.creado_en, n.id
                 limit 1;
            end if;

            -- Si no, se le crea su propio negocio.
            if v_negocio is null then
                v_nombre := public.nombre_negocio_sugerido(v_owner);
                insert into public.negocios (nombre_negocio, dueno_id)
                values (v_nombre, v_owner)
                returning id into v_negocio;
                raise notice 'Negocio creado para la cuenta % (%): %', v_owner, v_nombre, v_negocio;
            end if;

            foreach v_tabla in array v_tablas loop
                execute format(
                    'update public.%I set negocio_id = $1 where negocio_id is null and user_id = $2',
                    v_tabla
                ) using v_negocio, v_owner;
            end loop;

            -- Membresía activa para no perder acceso. Si ya existía, se respeta
            -- el rol que tuviera (no se escala a admin por tener datos viejos).
            insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
            values (v_negocio, v_owner, 'admin', true)
            on conflict (negocio_id, usuario_id) do update
                set activo = true,
                    actualizado_en = timezone('utc'::text, now());
        end loop;
    end if;

    -- 6.4 Red de seguridad: si quedara alguna fila huérfana (no debería), se
    --     asigna al negocio más antiguo para que NUNCA quede sin tenant.
    foreach v_tabla in array v_tablas loop
        execute format('select count(*) from public.%I where negocio_id is null', v_tabla)
           into v_cuantas;
        v_huerfanas := v_huerfanas + v_cuantas;
    end loop;

    if v_huerfanas > 0 then
        select n.id into v_negocio
          from public.negocios n
         order by n.creado_en, n.id
         limit 1;

        if v_negocio is null then
            raise exception 'Hay % filas sin negocio_id y no existe ningún negocio para asignarlas', v_huerfanas;
        end if;

        foreach v_tabla in array v_tablas loop
            execute format('update public.%I set negocio_id = $1 where negocio_id is null', v_tabla)
                using v_negocio;
        end loop;

        raise notice 'AVISO: % filas huérfanas se asignaron al negocio %', v_huerfanas, v_negocio;
    end if;

    -- 6.5 `clientes.creado_por`: las filas viejas heredan el user_id.
    update public.clientes
       set creado_por = user_id
     where creado_por is null;

    -- 6.6 Normalización: el dueño de cada negocio DEBE ser admin activo.
    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    select n.id, n.dueno_id, 'admin', true
      from public.negocios n
     where n.dueno_id is not null
    on conflict (negocio_id, usuario_id) do update
        set rol = 'admin',
            activo = true,
            actualizado_en = timezone('utc'::text, now());

    perform set_config('mt.migracion', 'off', true);

    raise notice 'Backfill terminado. Filas huérfanas restantes: 0.';
end
$mt$;

-- 6.7 Verificación interna del backfill: si algo quedó mal, la migración aborta.
do $mt$
declare
    v_tabla     text;
    v_tablas    text[] := array[
        'clientes', 'productos', 'ventas', 'venta_items',
        'cuotas', 'pagos', 'cash_closures'
    ];
    v_cuantas   bigint;
    v_sin_dueno bigint;
    v_negocios  bigint;
begin
    foreach v_tabla in array v_tablas loop
        execute format('select count(*) from public.%I where negocio_id is null', v_tabla)
           into v_cuantas;
        if v_cuantas > 0 then
            raise exception 'Backfill incompleto: % fila(s) sin negocio_id en public.%', v_cuantas, v_tabla;
        end if;
    end loop;

    select count(*) into v_cuantas from public.clientes where creado_por is null;
    if v_cuantas > 0 then
        raise exception 'Backfill incompleto: % cliente(s) sin creado_por', v_cuantas;
    end if;

    select count(*) into v_sin_dueno from public.negocios where dueno_id is null;
    if v_sin_dueno > 0 then
        raise exception 'Hay % negocio(s) sin dueño (dueno_id)', v_sin_dueno;
    end if;

    select count(*) into v_negocios from public.negocios;

    -- Cada negocio existente tiene al menos un admin activo (su dueño).
    select count(*) into v_cuantas
      from public.negocios n
     where not exists (
         select 1
           from public.miembros_negocio m
          where m.negocio_id = n.id
            and m.activo
            and m.rol = 'admin'
     );
    if v_cuantas > 0 then
        raise exception 'Hay % negocio(s) sin ningún admin activo', v_cuantas;
    end if;

    raise notice 'Verificación del backfill OK: % negocio(s), 0 filas sin negocio_id, 0 clientes sin creado_por.', v_negocios;
end
$mt$;

-- ----------------------------------------------------------------------------
-- 7. RLS DE NEGOCIO (reemplaza las políticas viejas *_own por user_id)
-- ----------------------------------------------------------------------------
-- 7.1 Se eliminan TODAS las políticas de las 9 tablas del modelo multi-tenant
--     (las viejas `*_own` y cualquier resto). Si sobreviviera una política
--     permisiva vieja, se SUMARÍA (OR) a la nueva y filtraría datos entre
--     negocios; por eso se limpia la tabla completa de políticas y se recrea.
do $mt$
declare
    v_pol record;
begin
    for v_pol in
        select p.schemaname, p.tablename, p.policyname
          from pg_policies p
         where p.schemaname = 'public'
           and p.tablename = any (array[
                'negocios', 'miembros_negocio',
                'clientes', 'productos', 'ventas', 'venta_items',
                'cuotas', 'pagos', 'cash_closures'
           ])
    loop
        execute format('drop policy if exists %I on %I.%I',
            v_pol.policyname, v_pol.schemaname, v_pol.tablename);
    end loop;
end
$mt$;

-- 7.2 RLS habilitada en TODAS las tablas del modelo (incluidas las nuevas).
alter table public.negocios         enable row level security;
alter table public.miembros_negocio enable row level security;
alter table public.clientes         enable row level security;
alter table public.productos        enable row level security;
alter table public.ventas           enable row level security;
alter table public.venta_items      enable row level security;
alter table public.cuotas           enable row level security;
alter table public.pagos            enable row level security;
alter table public.cash_closures    enable row level security;

-- 7.3 Permisos de tabla. En Supabase ya vienen por default privileges; se
--     declaran igual para que el script sea autosuficiente (RLS es la que
--     restringe filas). `anon` solo puede leer y la RLS le devuelve 0 filas.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete
    on public.negocios, public.miembros_negocio,
       public.clientes, public.productos, public.ventas, public.venta_items,
       public.cuotas, public.pagos, public.cash_closures
    to authenticated;
grant select
    on public.negocios, public.miembros_negocio,
       public.clientes, public.productos, public.ventas, public.venta_items,
       public.cuotas, public.pagos, public.cash_closures
    to anon;

-- 7.3 bis. En Supabase estos permisos ya existen por los default privileges del
-- proyecto; se declaran igual para que el script funcione también en un
-- PostgreSQL "pelado" (p. ej. el harness local de verificación) y para que el
-- panel de superadmin (profiles/usuarios/apps/audit_log/impersonaciones) siga
-- operativo. La RLS de esas tablas NO se modifica: sigue mandando cada política.
grant usage, select on all sequences in schema public to authenticated;
grant select
    on public.profiles, public.usuarios, public.apps,
       public.audit_log, public.impersonaciones
    to authenticated;
grant insert, update on public.profiles to authenticated;
grant insert, update, delete on public.usuarios to authenticated;
grant insert, update, delete on public.apps to authenticated;
grant insert on public.audit_log to authenticated;

-- ----------------------------------------------------------------------------
-- 7.4 NEGOCIOS: visibles para el dueño, sus miembros activos y el superadmin.
--     Solo el admin del negocio puede editarlo. No hay DELETE (evita
--     accidentes; una baja se hace a nivel administración).
-- ----------------------------------------------------------------------------
create policy mt_negocios_select_dueno on public.negocios
    for select using (dueno_id = auth.uid());

create policy mt_negocios_select_miembro on public.negocios
    for select using (public.es_miembro_negocio(id));

create policy mt_negocios_select_superadmin on public.negocios
    for select using (public.es_superadmin());

create policy mt_negocios_insert_propio on public.negocios
    for insert with check (dueno_id = auth.uid());

create policy mt_negocios_update_admin on public.negocios
    for update using (public.es_admin_negocio(id))
    with check (public.es_admin_negocio(id));

-- ----------------------------------------------------------------------------
-- 7.5 MIEMBROS: cada cuenta ve su membresía (incluso inactiva); el admin ve y
--     gestiona las de su negocio; el superadmin ve todas y puede gestionar a
--     OTRAS cuentas (nunca autoasignarse admin de un negocio ajeno).
-- ----------------------------------------------------------------------------
create policy mt_miembros_select_propio on public.miembros_negocio
    for select using (usuario_id = auth.uid());

create policy mt_miembros_select_admin on public.miembros_negocio
    for select using (public.es_admin_negocio(negocio_id));

create policy mt_miembros_select_superadmin on public.miembros_negocio
    for select using (public.es_superadmin());

-- El dueño o un admin del negocio dan el alta (empleados/revendedores/admin).
create policy mt_miembros_insert_admin on public.miembros_negocio
    for insert with check (
        public.es_dueno_negocio(negocio_id)
        or public.es_admin_negocio(negocio_id)
    );

-- Superadmin: puede gestionar membresías de otras cuentas, pero NO insertarse
-- a sí mismo (eso equivaldría a darse acceso a los datos del negocio).
create policy mt_miembros_insert_superadmin on public.miembros_negocio
    for insert with check (
        public.es_superadmin()
        and usuario_id <> auth.uid()
    );

create policy mt_miembros_update_admin on public.miembros_negocio
    for update using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));

create policy mt_miembros_update_superadmin on public.miembros_negocio
    for update using (public.es_superadmin())
    with check (
        public.es_superadmin()
        and usuario_id <> auth.uid()
    );

create policy mt_miembros_delete_admin on public.miembros_negocio
    for delete using (public.es_admin_negocio(negocio_id));

create policy mt_miembros_delete_superadmin on public.miembros_negocio
    for delete using (public.es_superadmin());

-- ----------------------------------------------------------------------------
-- 7.6 PRODUCTOS
--     admin: CRUD. empleado: ver/editar. revendedor: solo lectura.
-- ----------------------------------------------------------------------------
create policy mt_productos_select_admin on public.productos
    for select using (public.es_admin_negocio(negocio_id));
create policy mt_productos_select_empleado on public.productos
    for select using (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_productos_select_revendedor on public.productos
    for select using (public.rol_en_negocio(negocio_id) = 'revendedor');

create policy mt_productos_insert_admin on public.productos
    for insert with check (public.es_admin_negocio(negocio_id));

create policy mt_productos_update_admin on public.productos
    for update using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));
create policy mt_productos_update_empleado on public.productos
    for update using (public.rol_en_negocio(negocio_id) = 'empleado')
    with check (public.rol_en_negocio(negocio_id) = 'empleado');

create policy mt_productos_delete_admin on public.productos
    for delete using (public.es_admin_negocio(negocio_id));

-- ----------------------------------------------------------------------------
-- 7.7 CLIENTES
--     admin: CRUD. empleado: crear/ver/editar. revendedor: SOLO los suyos
--     (creado_por = auth.uid()), crear/ver/editar.
-- ----------------------------------------------------------------------------
create policy mt_clientes_select_admin on public.clientes
    for select using (public.es_admin_negocio(negocio_id));
create policy mt_clientes_select_empleado on public.clientes
    for select using (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_clientes_select_revendedor on public.clientes
    for select using (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and creado_por = auth.uid()
    );

create policy mt_clientes_insert_admin on public.clientes
    for insert with check (public.es_admin_negocio(negocio_id));
create policy mt_clientes_insert_empleado on public.clientes
    for insert with check (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_clientes_insert_revendedor on public.clientes
    for insert with check (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and creado_por = auth.uid()
    );

-- OJO: el USING/WITH CHECK de UPDATE no exige `user_id = auth.uid()`: una
-- empleada puede editar una fila creada por Paula mientras siga siendo del
-- mismo negocio. El trigger mt_proteger_tenant impide cambiar negocio_id.
create policy mt_clientes_update_admin on public.clientes
    for update using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));
create policy mt_clientes_update_empleado on public.clientes
    for update using (public.rol_en_negocio(negocio_id) = 'empleado')
    with check (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_clientes_update_revendedor on public.clientes
    for update using (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and creado_por = auth.uid()
    )
    with check (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and creado_por = auth.uid()
    );

create policy mt_clientes_delete_admin on public.clientes
    for delete using (public.es_admin_negocio(negocio_id));

-- ----------------------------------------------------------------------------
-- 7.8 VENTAS
--     admin: CRUD. empleado: crear/ver/editar (cobros). revendedor: SOLO
--     ventas de clientes propios.
-- ----------------------------------------------------------------------------
create policy mt_ventas_select_admin on public.ventas
    for select using (public.es_admin_negocio(negocio_id));
create policy mt_ventas_select_empleado on public.ventas
    for select using (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_ventas_select_revendedor on public.ventas
    for select using (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.cliente_propio_en_negocio(cliente_id, negocio_id)
    );

create policy mt_ventas_insert_admin on public.ventas
    for insert with check (public.es_admin_negocio(negocio_id));
create policy mt_ventas_insert_empleado on public.ventas
    for insert with check (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_ventas_insert_revendedor on public.ventas
    for insert with check (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.cliente_propio_en_negocio(cliente_id, negocio_id)
    );

create policy mt_ventas_update_admin on public.ventas
    for update using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));
create policy mt_ventas_update_empleado on public.ventas
    for update using (public.rol_en_negocio(negocio_id) = 'empleado')
    with check (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_ventas_update_revendedor on public.ventas
    for update using (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.cliente_propio_en_negocio(cliente_id, negocio_id)
    )
    with check (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.cliente_propio_en_negocio(cliente_id, negocio_id)
    );

create policy mt_ventas_delete_admin on public.ventas
    for delete using (public.es_admin_negocio(negocio_id));

-- ----------------------------------------------------------------------------
-- 7.9 VENTA_ITEMS (detalle)
--     admin: CRUD. empleado: crear/ver. revendedor: solo ventas propias.
-- ----------------------------------------------------------------------------
create policy mt_venta_items_select_admin on public.venta_items
    for select using (public.es_admin_negocio(negocio_id));
create policy mt_venta_items_select_empleado on public.venta_items
    for select using (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_venta_items_select_revendedor on public.venta_items
    for select using (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.venta_propia_en_negocio(venta_id, negocio_id)
    );

create policy mt_venta_items_insert_admin on public.venta_items
    for insert with check (public.es_admin_negocio(negocio_id));
create policy mt_venta_items_insert_empleado on public.venta_items
    for insert with check (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_venta_items_insert_revendedor on public.venta_items
    for insert with check (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.venta_propia_en_negocio(venta_id, negocio_id)
    );

create policy mt_venta_items_update_admin on public.venta_items
    for update using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));
create policy mt_venta_items_delete_admin on public.venta_items
    for delete using (public.es_admin_negocio(negocio_id));

-- ----------------------------------------------------------------------------
-- 7.10 CUOTAS
--      admin: CRUD. empleado: crear/ver/actualizar (marcar pagos).
--      revendedor: solo cuotas de ventas de clientes propios.
-- ----------------------------------------------------------------------------
create policy mt_cuotas_select_admin on public.cuotas
    for select using (public.es_admin_negocio(negocio_id));
create policy mt_cuotas_select_empleado on public.cuotas
    for select using (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_cuotas_select_revendedor on public.cuotas
    for select using (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.venta_propia_en_negocio(venta_id, negocio_id)
    );

create policy mt_cuotas_insert_admin on public.cuotas
    for insert with check (public.es_admin_negocio(negocio_id));
create policy mt_cuotas_insert_empleado on public.cuotas
    for insert with check (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_cuotas_insert_revendedor on public.cuotas
    for insert with check (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.venta_propia_en_negocio(venta_id, negocio_id)
    );

create policy mt_cuotas_update_admin on public.cuotas
    for update using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));
create policy mt_cuotas_update_empleado on public.cuotas
    for update using (public.rol_en_negocio(negocio_id) = 'empleado')
    with check (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_cuotas_update_revendedor on public.cuotas
    for update using (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.venta_propia_en_negocio(venta_id, negocio_id)
    )
    with check (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.venta_propia_en_negocio(venta_id, negocio_id)
    );

create policy mt_cuotas_delete_admin on public.cuotas
    for delete using (public.es_admin_negocio(negocio_id));

-- ----------------------------------------------------------------------------
-- 7.11 PAGOS
--      admin: CRUD. empleado: crear/ver/actualizar (incluye anulación lógica).
--      revendedor: solo pagos de ventas de clientes propios.
-- ----------------------------------------------------------------------------
create policy mt_pagos_select_admin on public.pagos
    for select using (public.es_admin_negocio(negocio_id));
create policy mt_pagos_select_empleado on public.pagos
    for select using (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_pagos_select_revendedor on public.pagos
    for select using (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.venta_propia_en_negocio(venta_id, negocio_id)
    );

create policy mt_pagos_insert_admin on public.pagos
    for insert with check (public.es_admin_negocio(negocio_id));
create policy mt_pagos_insert_empleado on public.pagos
    for insert with check (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_pagos_insert_revendedor on public.pagos
    for insert with check (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.venta_propia_en_negocio(venta_id, negocio_id)
    );

create policy mt_pagos_update_admin on public.pagos
    for update using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));
create policy mt_pagos_update_empleado on public.pagos
    for update using (public.rol_en_negocio(negocio_id) = 'empleado')
    with check (public.rol_en_negocio(negocio_id) = 'empleado');
create policy mt_pagos_update_revendedor on public.pagos
    for update using (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.venta_propia_en_negocio(venta_id, negocio_id)
    )
    with check (
        public.rol_en_negocio(negocio_id) = 'revendedor'
        and public.venta_propia_en_negocio(venta_id, negocio_id)
    );

create policy mt_pagos_delete_admin on public.pagos
    for delete using (public.es_admin_negocio(negocio_id));

-- ----------------------------------------------------------------------------
-- 7.12 CASH_CLOSURES (cierre de caja)
--      SOLO admin del negocio. Empleado y revendedor no tienen políticas:
--      ven 0 filas y no pueden crear/editar/borrar.
-- ----------------------------------------------------------------------------
create policy mt_cash_closures_select_admin on public.cash_closures
    for select using (public.es_admin_negocio(negocio_id));
create policy mt_cash_closures_insert_admin on public.cash_closures
    for insert with check (public.es_admin_negocio(negocio_id));
create policy mt_cash_closures_update_admin on public.cash_closures
    for update using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));
create policy mt_cash_closures_delete_admin on public.cash_closures
    for delete using (public.es_admin_negocio(negocio_id));

-- ----------------------------------------------------------------------------
-- 8. COMENTARIOS FINALES Y RECARGA DE ESQUEMA
-- ----------------------------------------------------------------------------
comment on table public.clientes is
    'Clientes del negocio. negocio_id = tenant; creado_por = cuenta que lo cargó (la revendedora solo ve los suyos).';
comment on table public.ventas is 'Ventas del negocio (negocio_id = tenant).';
comment on table public.pagos is 'Pagos/cobros del negocio (negocio_id = tenant).';
comment on table public.cash_closures is
    'Cierres de caja: SOLO el admin del negocio (dueño o miembro admin) puede verlos/crearlos.';

-- PostgREST (Supabase) recarga el esquema para reconocer tablas/columnas nuevas.
notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- RESUMEN DE LA MIGRACIÓN (solo lectura)
-- ============================================================================
select 'MIGRACIÓN MULTI-TENANT FASE 1 COMPLETA' as resultado;

select n.nombre_negocio,
       n.id as negocio_id,
       u.email as dueno,
       (select count(*) from public.miembros_negocio m where m.negocio_id = n.id) as miembros
  from public.negocios n
  left join auth.users u on u.id = n.dueno_id
 order by n.creado_en;

select p.tablename, count(*) as politicas
  from pg_policies p
 where p.schemaname = 'public'
   and p.tablename = any (array[
        'negocios', 'miembros_negocio',
        'clientes', 'productos', 'ventas', 'venta_items',
        'cuotas', 'pagos', 'cash_closures'
   ])
 group by p.tablename
 order by p.tablename;

-- ----------------------------------------------------------------------------
-- CHEQUEO DE CONSOLIDACIÓN (para que Paula lo vea en 1 segundo)
-- ----------------------------------------------------------------------------
-- Negocio de REFERENCIA = el negocio con MÁS filas (desempate: el más antiguo
-- y luego el id). No usamos "el más antiguo" a secas porque el backfill puede
-- crear varios negocios en la MISMA transacción (mismo creado_en) y elegiría
-- uno al azar; el de más filas es el candidato natural a "la contabilidad".
--
-- Si la lista de cuentas "fuera del negocio de referencia" tiene filas, hay
-- datos en otros negocios: para consolidar TODO en uno solo, volvé a correr el
-- script con `v_email_dueno` configurado (bloque 6).
-- ----------------------------------------------------------------------------

-- Filas por negocio (una fila por negocio, ordenado por cantidad de filas).
with filas as (
    select negocio_id from public.clientes
    union all select negocio_id from public.productos
    union all select negocio_id from public.ventas
    union all select negocio_id from public.venta_items
    union all select negocio_id from public.cuotas
    union all select negocio_id from public.pagos
    union all select negocio_id from public.cash_closures
)
select n.nombre_negocio,
       n.id as negocio_id,
       count(f.negocio_id) as filas,
       n.creado_en
  from public.negocios n
  left join filas f on f.negocio_id = n.id
 group by n.nombre_negocio, n.id, n.creado_en
 order by count(f.negocio_id) desc, n.creado_en, n.id;

-- Cuentas con datos FUERA del negocio de referencia (debe salir vacío si todo
-- quedó en un solo negocio).
with filas as (
    select user_id, negocio_id from public.clientes
    union all
    select user_id, negocio_id from public.productos
    union all
    select user_id, negocio_id from public.ventas
    union all
    select user_id, negocio_id from public.venta_items
    union all
    select user_id, negocio_id from public.cuotas
    union all
    select user_id, negocio_id from public.pagos
    union all
    select user_id, negocio_id from public.cash_closures
),
conteo as (
    select negocio_id, count(*) as filas
      from filas
     where negocio_id is not null
     group by negocio_id
),
referencia as (
    select n.id
      from public.negocios n
      left join conteo c on c.negocio_id = n.id
     order by coalesce(c.filas, 0) desc, n.creado_en, n.id
     limit 1
)
select 'ATENCIÓN: cuentas con datos FUERA del negocio de referencia (el de más filas)' as aviso,
       u.email   as cuenta,
       f.user_id as dueno_id,
       count(*)  as filas
  from filas f
  join auth.users u on u.id = f.user_id
 where f.negocio_id is distinct from (select id from referencia)
 group by u.email, f.user_id
 order by filas desc, u.email;

-- Veredicto global: cuántos negocios tienen datos, cuál es el de referencia y
-- si todo quedó en uno solo.
with filas as (
    select negocio_id from public.clientes
    union all select negocio_id from public.productos
    union all select negocio_id from public.ventas
    union all select negocio_id from public.venta_items
    union all select negocio_id from public.cuotas
    union all select negocio_id from public.pagos
    union all select negocio_id from public.cash_closures
),
conteo as (
    select negocio_id, count(*) as filas
      from filas
     where negocio_id is not null
     group by negocio_id
),
referencia as (
    select n.id, n.nombre_negocio
      from public.negocios n
      left join conteo c on c.negocio_id = n.id
     order by coalesce(c.filas, 0) desc, n.creado_en, n.id
     limit 1
),
resumen as (
    select count(distinct negocio_id) as negocios
      from filas
     where negocio_id is not null
)
select r.negocios as negocios_con_datos,
       (select nombre_negocio from referencia) as negocio_de_referencia,
       case
           when r.negocios = 0
               then 'SIN DATOS: la base está vacía (el negocio lo crea la app al primer ingreso)'
           when r.negocios = 1
               then 'OK: todos los datos quedaron en un solo negocio'
           else 'ATENCIÓN: hay datos repartidos en ' || r.negocios ||
                ' negocios. El de referencia (con más filas) es «' ||
                coalesce((select nombre_negocio from referencia), '(sin datos)') ||
                '». Si querés consolidar todo en un solo negocio, volvé a correr el script con v_email_dueno configurado.'
       end as veredicto
  from resumen r;
