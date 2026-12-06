-- ============================================================================
-- Tanda 2 · C2 — Bootstrap seguro de superadmin
--
-- `reclamar_superadmin()` deja de ser un auto-reclamo abierto. Solo una cuenta
-- cuyo email coincida con la allowlist de `superadmin_bootstrap` puede
-- reclamar el primer superadmin, y solo mientras no exista uno.
--
-- Después de aplicar esta migración, insertar manualmente el email autorizado:
--   insert into public.superadmin_bootstrap (id, email)
--   values (true, 'duena@ejemplo.com')
--   on conflict (id) do update set email = excluded.email;
--
-- La tabla no tiene grants ni políticas para clientes.
-- ============================================================================

begin;

create table if not exists public.superadmin_bootstrap (
    id boolean primary key default true check (id = true),
    email text not null,
    actualizado_en timestamptz not null default now()
);

alter table public.superadmin_bootstrap enable row level security;
revoke all on public.superadmin_bootstrap from public, anon, authenticated;

comment on table public.superadmin_bootstrap is
  'Allowlist de bootstrap para reclamar el primer superadmin. Solo se modifica desde SQL Editor.';

create or replace function public.reclamar_superadmin()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid              uuid := auth.uid();
    v_email_actor      text;
    v_email_permitido  text;
    v_email_db         text;
    v_existe           boolean;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    -- Serializa dos reclamos simultáneos.
    perform pg_advisory_xact_lock(74219);

    select lower(btrim(email))
      into v_email_permitido
      from public.superadmin_bootstrap
     where id = true;

    if v_email_permitido is null then
        return jsonb_build_object('ok', false, 'motivo', 'bootstrap_no_configurado');
    end if;

    v_email_actor := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
    if v_email_actor = '' or v_email_actor <> v_email_permitido then
        return jsonb_build_object('ok', false, 'motivo', 'bootstrap_no_autorizado');
    end if;

    select exists (
        select 1
          from public.usuarios
         where rol = 'superadmin'
    ) into v_existe;

    if v_existe then
        return jsonb_build_object('ok', false, 'motivo', 'ya_existe_superadmin');
    end if;

    select email into v_email_db
      from auth.users
     where id = v_uid;

    insert into public.usuarios (user_id, email, nombre, rol)
    values (v_uid, coalesce(v_email_db, v_email_actor), null, 'superadmin')
    on conflict (user_id) do update
        set rol = 'superadmin',
            actualizado_en = now();

    return jsonb_build_object('ok', true, 'motivo', 'reclamado');
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

revoke all on function public.reclamar_superadmin() from public;
revoke all on function public.reclamar_superadmin() from anon;
grant execute on function public.reclamar_superadmin() to authenticated;

commit;

notify pgrst, 'reload schema';
