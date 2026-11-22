-- ============================================================================
-- FASE 68 — RLS DE INVERSIONES + ANTI-ABUSO EN SOPORTE Y SONDEOS
-- ============================================================================
-- 1. Presupuestos y pagos de inversión: sólo la dueña (admin del negocio) los
--    puede leer. Una empleada ya no recibe estas filas por API.
-- 2. Código de soporte: generación con UUID criptográfico + contador de
--    intentos (máximo 5). Al agotarse, la solicitud queda rechazada.
-- 3. Sondeos: registro de voto por clave de dispositivo/IP para evitar votos
--    repetidos, más validación de opción y clave.
--
-- No toca gastos, caja, balance ni sync. IDEMPOTENTE.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. RLS: presupuestos y pagos sólo para la dueña
-- ----------------------------------------------------------------------------
drop policy if exists presupuestos_select_staff on public.presupuestos_inversion;
drop policy if exists presupuestos_select_admin on public.presupuestos_inversion;
create policy presupuestos_select_admin on public.presupuestos_inversion
    for select using (public.es_admin_negocio(negocio_id));

drop policy if exists pagos_select_staff on public.presupuesto_pagos;
drop policy if exists pagos_select_admin on public.presupuesto_pagos;
create policy pagos_select_admin on public.presupuesto_pagos
    for select using (public.es_admin_negocio(negocio_id));

-- ----------------------------------------------------------------------------
-- 2. Código de soporte: intentos + generación segura
-- ----------------------------------------------------------------------------
alter table public.solicitudes_soporte
    add column if not exists intentos_soporte integer not null default 0;

alter table public.solicitudes_soporte
    drop constraint if exists solicitudes_soporte_intentos_validos;
alter table public.solicitudes_soporte
    add constraint solicitudes_soporte_intentos_validos
    check (intentos_soporte >= 0 and intentos_soporte <= 100);

/**
 * Incrementa el contador de intentos fallidos. Sólo lo llama la Edge Function
 * con service_role. A los `p_max` (5 por defecto) la solicitud se rechaza.
 */
create or replace function public.registrar_intento_soporte(
    p_solicitud_id uuid,
    p_max          integer default 5
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_max      integer := greatest(1, least(10, coalesce(p_max, 5)));
    v_intentos integer;
begin
    update public.solicitudes_soporte
       set intentos_soporte = intentos_soporte + 1
     where id = p_solicitud_id
       and estado = 'aprobado'
       and usado_en is null
    returning intentos_soporte into v_intentos;

    if v_intentos is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_disponible');
    end if;

    if v_intentos >= v_max then
        update public.solicitudes_soporte
           set estado = 'rechazado'
         where id = p_solicitud_id
           and estado = 'aprobado'
           and usado_en is null;
    end if;

    return jsonb_build_object(
        'ok', true,
        'intentos', v_intentos,
        'restantes', greatest(0, v_max - v_intentos),
        'bloqueado', v_intentos >= v_max
    );
end;
$fn$;

revoke all on function public.registrar_intento_soporte(uuid, integer) from public;
revoke execute on function public.registrar_intento_soporte(uuid, integer) from anon, authenticated;
grant execute on function public.registrar_intento_soporte(uuid, integer) to service_role;

-- Reemplaza la generación con random() por un UUID criptográfico.
create or replace function public.generar_codigo_soporte(
    p_solicitud_id uuid,
    p_tipo_acceso text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self     uuid := auth.uid();
    v_solicitud public.solicitudes_soporte%rowtype;
    v_codigo   text;
    v_expira   timestamptz := timezone('utc'::text, now()) + interval '15 minutes';
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    if p_tipo_acceso not in ('lectura', 'escritura') then
        return jsonb_build_object('ok', false, 'motivo', 'tipo_invalido');
    end if;

    select * into v_solicitud
      from public.solicitudes_soporte s
     where s.id = p_solicitud_id
     for update;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    if not exists (
        select 1
          from public.miembros_negocio m
         where m.negocio_id = v_solicitud.negocio_id
           and m.usuario_id = v_self
           and m.rol = 'admin'
           and m.activo
    ) then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    if v_solicitud.estado <> 'pendiente' then
        return jsonb_build_object('ok', false, 'motivo', 'ya_procesada');
    end if;

    -- 28 bits de un UUID v4 (criptográfico), normalizados a 6 dígitos.
    v_codigo := lpad(
        (
            abs(
                (
                    'x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 7)
                )::bit(28)::integer
            ) % 1000000
        )::text,
        6,
        '0'
    );

    update public.solicitudes_soporte s
       set codigo_6_digitos = v_codigo,
           tipo_acceso = p_tipo_acceso,
           estado = 'aprobado',
           expira_en = v_expira,
           usado_en = null,
           intentos_soporte = 0
     where s.id = p_solicitud_id;

    return jsonb_build_object(
        'ok', true,
        'solicitud_id', p_solicitud_id,
        'codigo_6_digitos', v_codigo,
        'tipo_acceso', p_tipo_acceso,
        'expira_en', v_expira
    );
end;
$fn$;

revoke all on function public.generar_codigo_soporte(uuid, text) from public;
revoke execute on function public.generar_codigo_soporte(uuid, text) from anon;
grant execute on function public.generar_codigo_soporte(uuid, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Sondeos: un voto por clave (dispositivo o IP) y por sondeo
-- ----------------------------------------------------------------------------
create table if not exists public.demanda_votos_registro (
    id           uuid primary key default gen_random_uuid(),
    sondeo_id    uuid not null references public.demanda_sondeos(id) on delete cascade,
    clave_hash   text not null,
    creado_en    timestamptz not null default now(),
    constraint demanda_votos_registro_unico unique (sondeo_id, clave_hash)
);

create index if not exists idx_demanda_votos_registro_sondeo
    on public.demanda_votos_registro (sondeo_id, creado_en desc);

alter table public.demanda_votos_registro enable row level security;
revoke all on public.demanda_votos_registro from anon, authenticated;

-- Lectura pública del sondeo activo. Se reemplaza también acá para corregir
-- el índice de votos en instalaciones que ya tenían la Fase 64 aplicada.
create or replace function public.catalogo_sondeo_activo(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio_id uuid;
    v_sondeo     record;
    v_opciones   jsonb;
begin
    select n.id
      into v_negocio_id
      from public.negocios n
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_id is null then
        return null;
    end if;

    select id, pregunta, opciones, votos
      into v_sondeo
      from public.demanda_sondeos
     where negocio_id = v_negocio_id
       and activo
     order by creado_en desc
     limit 1;

    if not found then
        return null;
    end if;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'texto', o.value,
                       'votos', coalesce((v_sondeo.votos->>((o.ord - 1)::int))::int, 0)
                   )
                   order by o.ord
               ),
               '[]'::jsonb
           )
      into v_opciones
      from jsonb_array_elements_text(v_sondeo.opciones) with ordinality as o(value, ord);

    return jsonb_build_object(
        'id', v_sondeo.id,
        'pregunta', v_sondeo.pregunta,
        'opciones', v_opciones,
        'total', coalesce(
            (select sum(x::int) from jsonb_array_elements_text(v_sondeo.votos) as t(x)),
            0
        )
    );
end;
$fn$;

revoke all on function public.catalogo_sondeo_activo(text) from public;
grant execute on function public.catalogo_sondeo_activo(text) to anon, authenticated;

-- La firma cambia: la versión de 2 argumentos se elimina para no dejar una
-- puerta vieja sin dedupe.
drop function if exists public.votar_sondeo(uuid, integer);

create or replace function public.votar_sondeo(
    p_sondeo_id uuid,
    p_opcion    integer,
    p_clave     text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_opciones jsonb;
    v_votos    jsonb;
    v_clave    text;
    v_cabeceras jsonb;
    v_filas    integer;
begin
    select opciones, votos
      into v_opciones, v_votos
      from public.demanda_sondeos
     where id = p_sondeo_id
       and activo
     for update;

    if not found then
        raise exception 'El sondeo no está disponible.' using errcode = 'P0002';
    end if;

    if p_opcion is null or p_opcion < 0 or p_opcion >= jsonb_array_length(v_opciones) then
        raise exception 'Opción inválida.' using errcode = '22023';
    end if;

    v_clave := nullif(btrim(coalesce(p_clave, '')), '');
    if v_clave is null then
        v_cabeceras := coalesce(
            nullif(current_setting('request.headers', true), '')::jsonb,
            '{}'::jsonb
        );
        v_clave := nullif(
            concat_ws(
                '|',
                nullif(v_cabeceras->>'x-forwarded-for', ''),
                nullif(v_cabeceras->>'x-real-ip', ''),
                nullif(v_cabeceras->>'user-agent', '')
            ),
            ''
        );
    end if;

    -- Sin clave ni cabeceras (por ejemplo, una prueba SQL): se permite un solo
    -- voto por sondeo, no se abre la puerta a votos ilimitados.
    if v_clave is null then
        v_clave := 'sin-identidad';
    end if;
    v_clave := left(v_clave, 256);

    insert into public.demanda_votos_registro (sondeo_id, clave_hash)
    values (p_sondeo_id, md5(v_clave))
    on conflict (sondeo_id, clave_hash) do nothing;

    get diagnostics v_filas = row_count;
    if v_filas = 0 then
        raise exception 'Ya votaste en este sondeo.' using errcode = '23505';
    end if;

    begin
        v_votos := jsonb_set(
            v_votos,
            array[p_opcion::text],
            to_jsonb(coalesce((v_votos->>p_opcion)::int, 0) + 1),
            false
        );

        update public.demanda_sondeos
           set votos = v_votos,
               actualizado_en = now()
         where id = p_sondeo_id;

        return jsonb_build_object('ok', true, 'votos', v_votos);
    exception when others then
        delete from public.demanda_votos_registro
         where sondeo_id = p_sondeo_id
           and clave_hash = md5(v_clave);
        raise;
    end;
end;
$fn$;

revoke all on function public.votar_sondeo(uuid, integer, text) from public;
revoke execute on function public.votar_sondeo(uuid, integer, text) from anon, authenticated;
grant execute on function public.votar_sondeo(uuid, integer, text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';

commit;
