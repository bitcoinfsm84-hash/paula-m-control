-- ============================================================================
-- Tanda 2 · C1/A7 — PIN de seguridad y límite de intentos
--
-- - Agrega `pin_intentos` (sin acceso directo para clientes).
-- - Bloquea 15 minutos después de 5 intentos fallidos.
-- - Reinicia el contador al acertar o al cambiar el PIN.
-- - Restringe la lectura directa de `negocios.pin_seguridad` y
--   `negocios.pin_contabilidad`; los RPC SECURITY DEFINER siguen funcionando.
--
-- No elimina `pin_contabilidad` en esta pasada: queda para una migración
-- posterior, después de backup y verificación.
-- ============================================================================

begin;

create table if not exists public.pin_intentos (
  negocio_id      uuid not null references public.negocios(id) on delete cascade,
  usuario_id      uuid not null references auth.users(id) on delete cascade,
  intentos        integer not null default 0,
  bloqueado_hasta timestamptz,
  actualizado_en  timestamptz not null default now(),
  primary key (negocio_id, usuario_id)
);

alter table public.pin_intentos enable row level security;
revoke all on public.pin_intentos from public, anon, authenticated;

comment on table public.pin_intentos is
  'Intentos fallidos de PIN por negocio y administradora; solo accesible por RPC SECURITY DEFINER.';

create or replace function public.verificar_pin_seguridad(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self            uuid := auth.uid();
    v_negocio         uuid;
    v_hash            text;
    v_pin             text := btrim(coalesce(p_pin, ''));
    v_intentos        integer := 0;
    v_bloqueado_hasta timestamptz;
    v_restantes       integer;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select n.id, n.pin_seguridad
      into v_negocio, v_hash
      from public.negocios n
      join public.miembros_negocio m
        on m.negocio_id = n.id
       and m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo
     order by n.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    if v_hash is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_pin');
    end if;

    if v_pin !~ '^[0-9]{4,6}$' then
        return jsonb_build_object('ok', false, 'motivo', 'pin_invalido');
    end if;

    -- Fila única por negocio/admin. El FOR UPDATE serializa intentos concurrentes.
    insert into public.pin_intentos (negocio_id, usuario_id, intentos, actualizado_en)
    values (v_negocio, v_self, 0, now())
    on conflict (negocio_id, usuario_id) do nothing;

    select intentos, bloqueado_hasta
      into v_intentos, v_bloqueado_hasta
      from public.pin_intentos
     where negocio_id = v_negocio
       and usuario_id = v_self
       for update;

    if v_bloqueado_hasta is not null and v_bloqueado_hasta > now() then
        return jsonb_build_object(
            'ok', false,
            'motivo', 'pin_bloqueado',
            'valido', false,
            'reintentar_en_segundos', greatest(
                1,
                ceil(extract(epoch from (v_bloqueado_hasta - now())))::integer
            )
        );
    end if;

    if v_bloqueado_hasta is not null and v_bloqueado_hasta <= now() then
        v_intentos := 0;
        update public.pin_intentos
           set intentos = 0,
               bloqueado_hasta = null,
               actualizado_en = now()
         where negocio_id = v_negocio
           and usuario_id = v_self;
    end if;

    if crypt(v_pin, v_hash) = v_hash then
        delete from public.pin_intentos
         where negocio_id = v_negocio
           and usuario_id = v_self;
        return jsonb_build_object('ok', true, 'valido', true);
    end if;

    v_intentos := coalesce(v_intentos, 0) + 1;

    if v_intentos >= 5 then
        v_bloqueado_hasta := now() + interval '15 minutes';
        update public.pin_intentos
           set intentos = v_intentos,
               bloqueado_hasta = v_bloqueado_hasta,
               actualizado_en = now()
         where negocio_id = v_negocio
           and usuario_id = v_self;

        return jsonb_build_object(
            'ok', false,
            'motivo', 'pin_bloqueado',
            'valido', false,
            'reintentar_en_segundos', 900
        );
    end if;

    update public.pin_intentos
       set intentos = v_intentos,
           bloqueado_hasta = null,
           actualizado_en = now()
     where negocio_id = v_negocio
       and usuario_id = v_self;

    v_restantes := greatest(0, 5 - v_intentos);
    return jsonb_build_object(
        'ok', false,
        'motivo', 'pin_incorrecto',
        'valido', false,
        'restantes', v_restantes
    );
end;
$fn$;

create or replace function public.actualizar_pin_seguridad(p_nuevo_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self   uuid := auth.uid();
    v_negocio uuid;
    v_pin    text := btrim(coalesce(p_nuevo_pin, ''));
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    if v_pin !~ '^[0-9]{4,6}$' then
        return jsonb_build_object('ok', false, 'motivo', 'pin_invalido');
    end if;

    select n.id into v_negocio
      from public.negocios n
      join public.miembros_negocio m
        on m.negocio_id = n.id
       and m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo
     order by n.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    update public.negocios
       set pin_seguridad = crypt(v_pin, gen_salt('bf')),
           actualizado_en = timezone('utc'::text, now())
     where id = v_negocio;

    delete from public.pin_intentos
     where negocio_id = v_negocio
       and usuario_id = v_self;

    return jsonb_build_object('ok', true);
end;
$fn$;

revoke all on function public.verificar_pin_seguridad(text) from public;
revoke all on function public.verificar_pin_seguridad(text) from anon;
grant execute on function public.verificar_pin_seguridad(text) to authenticated;

revoke all on function public.actualizar_pin_seguridad(text) from public;
revoke all on function public.actualizar_pin_seguridad(text) from anon;
grant execute on function public.actualizar_pin_seguridad(text) to authenticated;

-- El cliente ya no puede leer directamente las columnas del PIN. Se conceden
-- solo las columnas seguras de `negocios`; las RPC SECURITY DEFINER conservan
-- acceso completo como propietarias de la tabla.
revoke select on public.negocios from public, anon, authenticated;

do $grants$
declare
    v_columna record;
begin
    for v_columna in
        select column_name
          from information_schema.columns
         where table_schema = 'public'
           and table_name = 'negocios'
           and column_name not in ('pin_seguridad', 'pin_contabilidad')
    loop
        execute format(
            'grant select (%I) on public.negocios to authenticated',
            v_columna.column_name
        );
    end loop;
end
$grants$;

commit;

notify pgrst, 'reload schema';
