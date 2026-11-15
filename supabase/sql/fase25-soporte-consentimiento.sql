-- ============================================================================
-- FASE 25 — SOPORTE CON CONSENTIMIENTO
-- ============================================================================
-- El superadmin NO puede impersonar sin que la dueña genere un código de 6
-- dígitos. Todo el flujo queda auditado.
-- ============================================================================

begin;

create table if not exists public.solicitudes_soporte (
    id uuid primary key default gen_random_uuid(),
    negocio_id uuid not null references public.negocios(id) on delete cascade,
    superadmin_id uuid not null,
    motivo text not null,
    codigo_6_digitos text,
    tipo_acceso text check (tipo_acceso in ('lectura', 'escritura')),
    estado text not null default 'pendiente'
        check (estado in ('pendiente', 'aprobado', 'rechazado')),
    creado_en timestamptz not null default timezone('utc'::text, now()),
    expira_en timestamptz,
    usado_en timestamptz
);

create index if not exists idx_solicitudes_soporte_negocio
    on public.solicitudes_soporte (negocio_id, creado_en desc);

create index if not exists idx_solicitudes_soporte_superadmin
    on public.solicitudes_soporte (superadmin_id, creado_en desc);

-- La tabla no se escribe directo: sólo por RPCs SECURITY DEFINER.
alter table public.solicitudes_soporte enable row level security;

drop policy if exists ss_select_dueno_o_super on public.solicitudes_soporte;
create policy ss_select_dueno_o_super on public.solicitudes_soporte
    for select using (
        public.es_superadmin()
        or exists (
            select 1
            from public.miembros_negocio m
            where m.negocio_id = solicitudes_soporte.negocio_id
              and m.usuario_id = auth.uid()
              and m.rol = 'admin'
              and m.activo
        )
    );

-- Impersonaciones: guardar el tipo de acceso y la solicitud que lo autorizó.
alter table public.impersonaciones
    add column if not exists solicitud_id uuid,
    add column if not exists tipo_acceso text;

-- ----------------------------------------------------------------------------
-- Crear solicitud (superadmin).
-- ----------------------------------------------------------------------------
create or replace function public.crear_solicitud_soporte(
    p_negocio_id uuid,
    p_motivo text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_id uuid;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id) then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    if length(btrim(coalesce(p_motivo, ''))) < 3 then
        return jsonb_build_object('ok', false, 'motivo', 'motivo_corto');
    end if;

    -- Una solicitud pendiente por negocio, para no inundar a la dueña.
    select s.id into v_id
      from public.solicitudes_soporte s
     where s.negocio_id = p_negocio_id
       and s.estado = 'pendiente'
       and s.creado_en > timezone('utc'::text, now()) - interval '30 minutes'
     order by s.creado_en desc
     limit 1;

    if v_id is null then
        insert into public.solicitudes_soporte
            (negocio_id, superadmin_id, motivo)
        values
            (p_negocio_id, v_self, btrim(p_motivo))
        returning id into v_id;
    end if;

    return jsonb_build_object(
        'ok', true,
        'solicitud_id', v_id,
        'estado', 'pendiente'
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Crear solicitud desde una cuenta (compatibilidad con el selector de Soporte).
-- Resuelve el negocio del dueño o de la membresía admin.
-- ----------------------------------------------------------------------------
create or replace function public.crear_solicitud_soporte_por_usuario(
    p_target_user_id uuid,
    p_motivo text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio uuid;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    select n.id into v_negocio
      from public.negocios n
     where n.dueno_id = p_target_user_id
     order by n.creado_en
     limit 1;

    if v_negocio is null then
        select m.negocio_id into v_negocio
          from public.miembros_negocio m
         where m.usuario_id = p_target_user_id
           and m.rol = 'admin'
           and m.activo
         order by m.creado_en
         limit 1;
    end if;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    return public.crear_solicitud_soporte(v_negocio, p_motivo);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- Solicitudes visibles para la dueña.
-- ----------------------------------------------------------------------------
create or replace function public.mis_solicitudes_soporte()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_negocio uuid;
    v_eventos jsonb;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion', 'solicitudes', '[]'::jsonb);
    end if;

    select m.negocio_id into v_negocio
      from public.miembros_negocio m
     where m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo
     order by m.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', true, 'solicitudes', '[]'::jsonb);
    end if;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', s.id,
                'motivo', s.motivo,
                'estado', s.estado,
                'tipo_acceso', s.tipo_acceso,
                'creado_en', s.creado_en,
                'expira_en', s.expira_en
            )
            order by s.creado_en desc
        ),
        '[]'::jsonb
    )
      into v_eventos
      from public.solicitudes_soporte s
     where s.negocio_id = v_negocio
       and s.estado = 'pendiente'
       and s.creado_en > timezone('utc'::text, now()) - interval '30 minutes';

    return jsonb_build_object('ok', true, 'solicitudes', v_eventos);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- La dueña aprueba y genera el código de 6 dígitos.
-- ----------------------------------------------------------------------------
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
    v_self uuid := auth.uid();
    v_solicitud public.solicitudes_soporte%rowtype;
    v_codigo text;
    v_expira timestamptz := timezone('utc'::text, now()) + interval '15 minutes';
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

    -- Código de 6 dígitos, incluyendo ceros a la izquierda.
    v_codigo := lpad((floor(random() * 1000000))::int::text, 6, '0');

    update public.solicitudes_soporte s
       set codigo_6_digitos = v_codigo,
           tipo_acceso = p_tipo_acceso,
           estado = 'aprobado',
           expira_en = v_expira,
           usado_en = null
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

grant select on public.solicitudes_soporte to authenticated;

revoke all on function public.crear_solicitud_soporte(uuid, text) from public;
revoke all on function public.crear_solicitud_soporte_por_usuario(uuid, text) from public;
revoke all on function public.mis_solicitudes_soporte() from public;
revoke all on function public.generar_codigo_soporte(uuid, text) from public;

grant execute on function public.crear_solicitud_soporte(uuid, text) to authenticated;
grant execute on function public.crear_solicitud_soporte_por_usuario(uuid, text) to authenticated;
grant execute on function public.mis_solicitudes_soporte() to authenticated;
grant execute on function public.generar_codigo_soporte(uuid, text) to authenticated;

notify pgrst, 'reload schema';

commit;
