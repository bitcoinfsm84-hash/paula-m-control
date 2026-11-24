-- ============================================================================
-- FASE 75 — SOLICITUDES DE ACCESO (LEADS PREVIOS AL REGISTRO)
-- ============================================================================
-- Guarda los datos que se piden en `/registro` antes de continuar con Google:
-- nombre, WhatsApp, negocio, rubro, equipo y forma de trabajo actual.
--
--   * La tabla NO es legible ni escribible desde el cliente: RLS sin políticas
--     y permisos revocados. Todo pasa por RPC `security definer`.
--   * `registrar_solicitud_acceso(...)` valida y deduplica (mismo WhatsApp en
--     los últimos 10 minutos devuelve el id existente).
--   * `vincular_solicitud_acceso(id)` ata el lead a la cuenta recién creada y
--     lo marca como `convertido`.
--   * `admin_solicitudes_acceso(limit)` es sólo para superadmin (lectura).
--
-- NO toca suscripciones, saldos, gastos, caja, balance ni el motor de sync.
-- Copia formal (idéntica): supabase/migrations/20270120000000_solicitudes_acceso.sql
-- ============================================================================

begin;

create table if not exists public.solicitudes_acceso (
    id             uuid primary key default gen_random_uuid(),
    creado_en      timestamptz not null default timezone('utc'::text, now()),
    actualizado_en timestamptz not null default timezone('utc'::text, now()),
    nombre         text not null
                   check (char_length(btrim(nombre)) between 2 and 80),
    whatsapp       text not null
                   check (whatsapp ~ '^[0-9]{8,15}$'),
    negocio_nombre text not null
                   check (char_length(btrim(negocio_nombre)) between 2 and 80),
    rubro          text not null
                   check (rubro in ('ropa', 'calzado', 'accesorios', 'cosmetica', 'bazar', 'otro')),
    equipo         text not null
                   check (equipo in ('sola', '2-5', '6-10', 'mas-10')),
    trabajo_actual text[] not null
                   check (
                       array_length(trabajo_actual, 1) between 1 and 4
                       and trabajo_actual <@ array['cuaderno', 'planilla', 'whatsapp', 'sistema']::text[]
                   ),
    acepta_prueba  boolean not null default true check (acepta_prueba),
    origen         text not null default 'landing',
    user_id        uuid references auth.users(id) on delete set null,
    estado         text not null default 'nuevo'
                   check (estado in ('nuevo', 'contactado', 'convertido', 'descartado')),
    notas          text
);

comment on table public.solicitudes_acceso is
    'Solicitudes de acceso (leads) previas al registro con Google. Se escriben sólo por RPC; el cliente no puede leerlas.';

create index if not exists idx_solicitudes_acceso_creado
    on public.solicitudes_acceso (creado_en desc);
create index if not exists idx_solicitudes_acceso_whatsapp
    on public.solicitudes_acceso (whatsapp, creado_en desc);
create index if not exists idx_solicitudes_acceso_estado
    on public.solicitudes_acceso (estado, creado_en desc);

alter table public.solicitudes_acceso enable row level security;
revoke all on table public.solicitudes_acceso from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. Alta pública (anon + authenticated): valida, deduplica y guarda.
-- ----------------------------------------------------------------------------
create or replace function public.registrar_solicitud_acceso(
    p_nombre         text,
    p_whatsapp       text,
    p_negocio_nombre text,
    p_rubro          text,
    p_equipo         text,
    p_trabajo_actual text[],
    p_origen         text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_nombre  text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
    v_wa      text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
    v_negocio text := btrim(regexp_replace(coalesce(p_negocio_nombre, ''), '\s+', ' ', 'g'));
    v_trabajo text[];
    v_id      uuid;
begin
    if char_length(v_nombre) < 2 or char_length(v_nombre) > 80 then
        return jsonb_build_object('ok', false, 'motivo', 'nombre');
    end if;

    if v_wa !~ '^[0-9]{8,15}$' then
        return jsonb_build_object('ok', false, 'motivo', 'whatsapp');
    end if;

    if char_length(v_negocio) < 2 or char_length(v_negocio) > 80 then
        return jsonb_build_object('ok', false, 'motivo', 'negocio');
    end if;

    if coalesce(p_rubro, '') not in
        ('ropa', 'calzado', 'accesorios', 'cosmetica', 'bazar', 'otro') then
        return jsonb_build_object('ok', false, 'motivo', 'rubro');
    end if;

    if coalesce(p_equipo, '') not in
        ('sola', '2-5', '6-10', 'mas-10') then
        return jsonb_build_object('ok', false, 'motivo', 'equipo');
    end if;

    select array_agg(distinct item)
      into v_trabajo
      from unnest(coalesce(p_trabajo_actual, array[]::text[])) as item
     where item in ('cuaderno', 'planilla', 'whatsapp', 'sistema');

    if v_trabajo is null
       or array_length(v_trabajo, 1) < 1
       or array_length(v_trabajo, 1) > 4 then
        return jsonb_build_object('ok', false, 'motivo', 'trabajo');
    end if;

    -- Anti-duplicado simple: mismo WhatsApp en los últimos 10 minutos.
    select s.id
      into v_id
      from public.solicitudes_acceso s
     where s.whatsapp = v_wa
       and s.creado_en > timezone('utc'::text, now()) - interval '10 minutes'
     order by s.creado_en desc
     limit 1;

    if v_id is not null then
        return jsonb_build_object('ok', true, 'id', v_id, 'duplicado', true);
    end if;

    insert into public.solicitudes_acceso
        (nombre, whatsapp, negocio_nombre, rubro, equipo,
         trabajo_actual, acepta_prueba, origen)
    values
        (v_nombre, v_wa, v_negocio, p_rubro, p_equipo,
         v_trabajo, true, coalesce(nullif(btrim(p_origen), ''), 'landing'))
    returning id into v_id;

    return jsonb_build_object('ok', true, 'id', v_id, 'duplicado', false);
end;
$fn$;

comment on function public.registrar_solicitud_acceso(text, text, text, text, text, text[], text) is
    'Fase 75: registra una solicitud de acceso validada y deduplicada. No devuelve datos personales de otras solicitudes.';

revoke all on function public.registrar_solicitud_acceso(text, text, text, text, text, text[], text) from public;
grant execute on function public.registrar_solicitud_acceso(text, text, text, text, text, text[], text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Vínculo con la cuenta creada (authenticated).
-- ----------------------------------------------------------------------------
create or replace function public.vincular_solicitud_acceso(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid uuid := auth.uid();
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    update public.solicitudes_acceso s
       set user_id        = v_uid,
           estado         = case when s.estado = 'nuevo' then 'convertido' else s.estado end,
           actualizado_en = timezone('utc'::text, now())
     where s.id = p_id
       and (s.user_id is null or s.user_id = v_uid);

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    return jsonb_build_object('ok', true);
end;
$fn$;

revoke all on function public.vincular_solicitud_acceso(uuid) from public;
grant execute on function public.vincular_solicitud_acceso(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Lectura para superadmin (sin UI todavía).
-- ----------------------------------------------------------------------------
create or replace function public.admin_solicitudes_acceso(p_limit integer default 100)
returns setof public.solicitudes_acceso
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    if not public.es_superadmin() then
        raise exception 'Solo superadmin' using errcode = '42501';
    end if;

    return query
        select s.*
          from public.solicitudes_acceso s
         order by s.creado_en desc
         limit greatest(1, least(coalesce(p_limit, 100), 500));
end;
$fn$;

revoke all on function public.admin_solicitudes_acceso(integer) from public;
grant execute on function public.admin_solicitudes_acceso(integer) to authenticated;

notify pgrst, 'reload schema';

commit;

-- ----------------------------------------------------------------------------
-- Verificación (no modifica nada).
-- ----------------------------------------------------------------------------
select count(*) as solicitudes,
       count(*) filter (where estado = 'nuevo') as nuevas,
       count(*) filter (where user_id is not null) as vinculadas
  from public.solicitudes_acceso;
