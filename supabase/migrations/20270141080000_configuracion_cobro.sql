-- ============================================================================
-- Fase 101 · Configuración de cobro de la plataforma
--
-- Datos editables desde Superadmin → Configuración:
--   alias de transferencia, CBU/CVU, WhatsApp de cobro y mensaje base.
--
-- La tabla es singleton y no tiene acceso directo para clientes. La lectura
-- autenticada y la escritura superadmin pasan por RPCs SECURITY DEFINER.
-- Idempotente. No toca datos de negocios.
-- ============================================================================

begin;

create table if not exists public.configuracion_plataforma (
    id                 boolean primary key default true check (id = true),
    alias_pago         text,
    cbu                text,
    whatsapp_cobro     text,
    mensaje_activacion text,
    actualizado_en     timestamptz not null default timezone('utc'::text, now())
);

comment on table public.configuracion_plataforma is
    'Configuración global de cobro y activación. Singleton; acceso solo por RPCs.';

alter table public.configuracion_plataforma enable row level security;
revoke all on public.configuracion_plataforma from public, anon, authenticated;

insert into public.configuracion_plataforma (id)
values (true)
on conflict (id) do nothing;

create or replace function public.datos_cobro_plataforma()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_alias    text;
    v_cbu      text;
    v_whatsapp text;
    v_mensaje  text;
begin
    if auth.uid() is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select alias_pago, cbu, whatsapp_cobro, mensaje_activacion
      into v_alias, v_cbu, v_whatsapp, v_mensaje
      from public.configuracion_plataforma
     where id = true;

    return jsonb_build_object(
        'ok', true,
        'alias', coalesce(v_alias, ''),
        'cbu', coalesce(v_cbu, ''),
        'whatsapp', coalesce(v_whatsapp, ''),
        'mensaje', coalesce(v_mensaje, '')
    );
end;
$fn$;

revoke all on function public.datos_cobro_plataforma() from public;
revoke all on function public.datos_cobro_plataforma() from anon;
grant execute on function public.datos_cobro_plataforma() to authenticated;

create or replace function public.admin_guardar_configuracion_cobro(
    p_alias text,
    p_cbu text,
    p_whatsapp text,
    p_mensaje text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    insert into public.configuracion_plataforma (
        id, alias_pago, cbu, whatsapp_cobro, mensaje_activacion, actualizado_en
    ) values (
        true,
        nullif(left(btrim(coalesce(p_alias, '')), 120), ''),
        nullif(left(btrim(coalesce(p_cbu, '')), 40), ''),
        nullif(left(btrim(coalesce(p_whatsapp, '')), 40), ''),
        nullif(left(btrim(coalesce(p_mensaje, '')), 500), ''),
        timezone('utc'::text, now())
    )
    on conflict (id) do update
       set alias_pago = excluded.alias_pago,
           cbu = excluded.cbu,
           whatsapp_cobro = excluded.whatsapp_cobro,
           mensaje_activacion = excluded.mensaje_activacion,
           actualizado_en = excluded.actualizado_en;

    return jsonb_build_object('ok', true);
end;
$fn$;

revoke all on function public.admin_guardar_configuracion_cobro(text, text, text, text) from public;
revoke all on function public.admin_guardar_configuracion_cobro(text, text, text, text) from anon;
grant execute on function public.admin_guardar_configuracion_cobro(text, text, text, text) to authenticated;

commit;

notify pgrst, 'reload schema';
