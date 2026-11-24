-- ============================================================================
-- Fase 77 · Video de la landing (contenido público administrado)
--
-- Guarda el link de YouTube que se muestra en `/inicio`. La tabla queda sin
-- acceso directo (RLS + permisos revocados); se entra solo por RPC:
--
--   contenido_landing_publico()      -> anon/authenticated, solo video id
--   contenido_landing_admin()        -> superadmin, link y fecha
--   guardar_contenido_landing(...)   -> superadmin, valida y hace upsert
--
-- El video se muestra con carga bajo demanda en la landing; si no hay video,
-- el bloque no se renderiza. No expone datos de negocios ni de usuarios.
-- Idempotente: se puede correr varias veces.
-- ============================================================================

create table if not exists public.contenido_landing (
  id smallint primary key default 1,
  youtube_url text,
  youtube_video_id text,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users(id) on delete set null,
  constraint contenido_landing_singleton check (id = 1),
  constraint contenido_landing_video_id check (
    youtube_video_id is null
    or youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'
  )
);

insert into public.contenido_landing (id)
values (1)
on conflict (id) do nothing;

alter table public.contenido_landing enable row level security;

revoke all on table public.contenido_landing from public;
revoke all on table public.contenido_landing from anon, authenticated;

-- Lectura pública: solo el id del video (jamás la URL guardada ni el autor).
create or replace function public.contenido_landing_publico()
returns table (youtube_video_id text)
language sql
stable
security definer
set search_path = public
as $$
  select c.youtube_video_id
  from public.contenido_landing c
  where c.id = 1
    and c.youtube_video_id is not null
  limit 1;
$$;

revoke all on function public.contenido_landing_publico() from public;
grant execute on function public.contenido_landing_publico() to anon, authenticated;

-- Lectura del panel: link, id y última actualización. Solo superadmin.
create or replace function public.contenido_landing_admin()
returns table (
  youtube_url text,
  youtube_video_id text,
  actualizado_en timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_superadmin() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  return query
    select c.youtube_url, c.youtube_video_id, c.actualizado_en
    from public.contenido_landing c
    where c.id = 1;
end;
$$;

revoke all on function public.contenido_landing_admin() from public;
grant execute on function public.contenido_landing_admin() to authenticated;

-- Escritura: valida id de 11 caracteres y URL de YouTube, y hace upsert.
create or replace function public.guardar_contenido_landing(
  p_youtube_url text,
  p_video_id text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text := nullif(btrim(coalesce(p_youtube_url, '')), '');
  v_id text := nullif(btrim(coalesce(p_video_id, '')), '');
begin
  if not public.es_superadmin() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  if (v_url is null) <> (v_id is null) then
    raise exception 'link_incompleto' using errcode = '22023';
  end if;

  if v_id is not null and v_id !~ '^[A-Za-z0-9_-]{11}$' then
    raise exception 'video_invalido' using errcode = '22023';
  end if;

  if v_url is not null
     and (
       length(v_url) > 500
       or v_url !~* '^https://(www\.)?(m\.|music\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)/'
       or position(v_id in v_url) = 0
     )
  then
    raise exception 'url_invalida' using errcode = '22023';
  end if;

  insert into public.contenido_landing (
    id,
    youtube_url,
    youtube_video_id,
    actualizado_en,
    actualizado_por
  )
  values (1, v_url, v_id, now(), auth.uid())
  on conflict (id) do update
    set youtube_url = excluded.youtube_url,
        youtube_video_id = excluded.youtube_video_id,
        actualizado_en = excluded.actualizado_en,
        actualizado_por = excluded.actualizado_por;
end;
$$;

revoke all on function public.guardar_contenido_landing(text, text) from public;
grant execute on function public.guardar_contenido_landing(text, text) to authenticated;

comment on table public.contenido_landing is
  'Contenido público administrado desde Superadmin (video de la landing).';
comment on function public.contenido_landing_publico() is
  'Devuelve solo el id del video de YouTube publicado en la landing.';
comment on function public.contenido_landing_admin() is
  'Link y fecha del video de la landing; solo superadmin.';
comment on function public.guardar_contenido_landing(text, text) is
  'Guarda o quita el video de la landing; valida URL e id de YouTube.';

notify pgrst, 'reload schema';
