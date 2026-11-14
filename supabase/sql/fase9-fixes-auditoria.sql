-- ============================================================================
-- FASE 9: FIXES DE AUDITORÍA (H-01 y H-02)
-- ============================================================================
-- Archivo: supabase/sql/fase9-fixes-auditoria.sql
-- Copia formal (idéntica): supabase/migrations/20261121000000_fixes_auditoria.sql
--
-- QUÉ HACE
--   H-01: segunda capa de seguridad para la suscripción. Un trigger BEFORE
--         INSERT en `clientes` y `ventas` lanza una excepción si el negocio
--         tiene la suscripción vencida (`fecha_vencimiento < now()`).
--         `pagos` NO tiene el trigger: un negocio vencido siempre puede cobrar
--         sus deudas viejas.
--   H-02: elimina la restricción UNIQUE (user_id, fecha) de `cash_closures` y
--         la reemplaza por UNIQUE (negocio_id, fecha). Un mismo usuario puede
--         cerrar caja en dos negocios el mismo día, pero no dos veces el mismo
--         negocio.
--
-- SEGURIDAD
--   El trigger sólo actúa para peticiones con `auth.uid()` (usuarios de la
--   app). Migraciones, backfills y tareas con service_role (auth.uid() = null)
--   siguen funcionando.
--
-- DEPENDE DE
--   Fases 1 (multi-tenant), 4 (suscripciones). Es aditivo e idempotente.
-- ============================================================================

begin;

-- ============================================================================
-- H-01. Helper: ¿la suscripción del negocio está vencida?
-- ============================================================================
create or replace function public.f9_suscripcion_vencida(p_negocio_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select coalesce(
        (
            select s.fecha_vencimiento < timezone('utc'::text, now())
              from public.suscripciones s
             where s.negocio_id = p_negocio_id
             limit 1
        ),
        false
    );
$fn$;

comment on function public.f9_suscripcion_vencida(uuid) is
    'Fase 9 (H-01): true si el negocio tiene una suscripción vencida. Sin suscripción devuelve false.';

revoke all on function public.f9_suscripcion_vencida(uuid) from public;
revoke all on function public.f9_suscripcion_vencida(uuid) from anon, authenticated;

-- ============================================================================
-- H-01. Trigger BEFORE INSERT: bloquea altas de clientes/ventas vencidas
-- ============================================================================
create or replace function public.f9_bloquear_suscripcion_vencida()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    -- Migraciones, seeds y service_role no tienen auth.uid(): no se bloquean.
    if auth.uid() is null then
        return new;
    end if;

    -- Si la app dejó negocio_id null, lo completa con el negocio del usuario.
    if new.negocio_id is null then
        new.negocio_id := public.negocio_actual();
    end if;

    if new.negocio_id is not null
       and public.f9_suscripcion_vencida(new.negocio_id)
    then
        raise exception
            'La suscripción del negocio está vencida. Cargá saldo para seguir operando.'
            using errcode = '23514';
    end if;

    return new;
end;
$fn$;

comment on function public.f9_bloquear_suscripcion_vencida() is
    'Fase 9 (H-01): impide insertar clientes/ventas si la suscripción está vencida.';

drop trigger if exists trg_f9_suscripcion_vencida on public.clientes;
create trigger trg_f9_suscripcion_vencida
    before insert on public.clientes
    for each row execute function public.f9_bloquear_suscripcion_vencida();

drop trigger if exists trg_f9_suscripcion_vencida on public.ventas;
create trigger trg_f9_suscripcion_vencida
    before insert on public.ventas
    for each row execute function public.f9_bloquear_suscripcion_vencida();

-- ============================================================================
-- H-02. cash_closures: de UNIQUE(user_id, fecha) a UNIQUE(negocio_id, fecha)
-- ============================================================================
do $fix$
declare
    v_constraint text;
    v_duplicados bigint;
begin
    -- Buscar dinámicamente la restricción vieja, sin depender del nombre que
    -- PostgreSQL le haya asignado en cada instalación.
    select c.conname
      into v_constraint
      from pg_constraint c
     where c.conrelid = 'public.cash_closures'::regclass
       and c.contype = 'u'
       and replace(pg_get_constraintdef(c.oid), ' ', '') like '%(user_id,fecha)%'
     limit 1;

    if v_constraint is not null then
        execute format(
            'alter table public.cash_closures drop constraint %I',
            v_constraint
        );
        raise notice 'H-02: restricción vieja % eliminada.', v_constraint;
    else
        raise notice 'H-02: no había restricción UNIQUE(user_id, fecha); se continúa.';
    end if;

    -- No agregar la nueva restricción si ya existen cierres duplicados del
    -- mismo negocio/día: pedimos resolverlos antes (sin borrar nada acá).
    select count(*)
      into v_duplicados
      from (
          select n.negocio_id, n.fecha
            from public.cash_closures n
           where n.negocio_id is not null
           group by n.negocio_id, n.fecha
          having count(*) > 1
      ) d;

    if v_duplicados > 0 then
        raise exception
            'H-02: hay % combinaciones negocio/fecha duplicadas en cash_closures. Resolvelas antes de aplicar la nueva UNIQUE.',
            v_duplicados;
    end if;

    if not exists (
        select 1
          from pg_constraint c
         where c.conrelid = 'public.cash_closures'::regclass
           and c.contype = 'u'
           and replace(pg_get_constraintdef(c.oid), ' ', '') like '%(negocio_id,fecha)%'
    ) then
        alter table public.cash_closures
            add constraint cash_closures_negocio_fecha_key
            unique (negocio_id, fecha);
        raise notice 'H-02: nueva restricción UNIQUE(negocio_id, fecha) creada.';
    else
        raise notice 'H-02: la restricción UNIQUE(negocio_id, fecha) ya existía.';
    end if;
end
$fix$;

-- ============================================================================
-- DIAGNÓSTICO
-- ============================================================================
select 'FASE 9 — FIXES DE AUDITORÍA COMPLETOS' as resultado;

select tgname, tgrelid::regclass as tabla
  from pg_trigger
 where tgname = 'trg_f9_suscripcion_vencida'
 order by tabla;

select conname, pg_get_constraintdef(oid) as definicion
  from pg_constraint
 where conrelid = 'public.cash_closures'::regclass
   and contype = 'u'
 order by conname;

notify pgrst, 'reload schema';
commit;