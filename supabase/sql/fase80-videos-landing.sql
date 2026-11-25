-- ============================================================================
-- Fase 80 · Hasta 3 videos en la landing
--
-- Aditivo y compatible: agrega `videos jsonb`, copia el video legacy como
-- primero de la lista y espeja el video 1 en las columnas viejas
-- (`youtube_url` / `youtube_video_id`) para que `contenido_landing_publico()`
-- y la landing ya desplegada sigan funcionando sin cambios.
--
--   normalizar_videos_landing(jsonb)          -> helper puro (ids, orden, tope)
--   contenido_landing_videos_publico()        -> anon/authenticated, la lista
--   guardar_videos_landing(p_videos jsonb)    -> superadmin, valida y guarda
--
-- La tabla sigue sin acceso directo (RLS + permisos revocados): se entra sólo
-- por RPC. Idempotente: se puede correr varias veces.
-- ============================================================================

alter table public.contenido_landing
  add column if not exists videos jsonb not null default '[]'::jsonb;

-- Backfill: el video legacy (si existe) pasa a ser el primero de la lista.
update public.contenido_landing
   set videos = jsonb_build_array(
         jsonb_build_object(
           'video_id', youtube_video_id,
           'titulo', null,
           'descripcion', null
         )
       )
 where videos = '[]'::jsonb
   and youtube_video_id is not null;

-- Normaliza: ids válidos, sin repetidos (gana la primera aparición), máx. 3,
-- textos recortados y nulos cuando quedan vacíos.
--
-- Nota: el `limit 3` va en un subselect propio, ordenado por la posición
-- original. Si se aplicara al mismo nivel del `jsonb_agg`, PostgreSQL exige
-- `posicion` en el GROUP BY (error 42803) y además recortaría por orden
-- alfabético en vez de por orden de aparición.
create or replace function public.normalizar_videos_landing(p_videos jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_agg(elegidos.item order by elegidos.posicion)
      from (
        select unicos.item, unicos.posicion
        from (
          select distinct on (v ->> 'video_id')
            jsonb_build_object(
              'video_id',    v ->> 'video_id',
              'titulo',      nullif(left(btrim(coalesce(v ->> 'titulo', '')), 120), ''),
              'descripcion', nullif(left(btrim(coalesce(v ->> 'descripcion', '')), 300), '')
            ) as item,
            posicion
          from jsonb_array_elements(coalesce(p_videos, '[]'::jsonb))
               with ordinality as t(v, posicion)
          where v ->> 'video_id' ~ '^[A-Za-z0-9_-]{11}$'
          order by v ->> 'video_id', posicion
        ) unicos
        order by unicos.posicion
        limit 3
      ) elegidos
    ),
    '[]'::jsonb
  );
$$;

revoke all on function public.normalizar_videos_landing(jsonb) from public;

-- Lectura pública: la lista publicada (video, título y descripción son
-- contenido público; no expone autor ni timestamps).
--
-- `drop function` es necesario porque una versión anterior devolvía `text`
-- (un solo id) y `create or replace` no puede cambiar el tipo de retorno
-- (error 42P13). Es idempotente gracias al `if exists`.
drop function if exists public.contenido_landing_videos_publico();

create or replace function public.contenido_landing_videos_publico()
returns table (videos jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(c.videos, '[]'::jsonb)
  from public.contenido_landing c
  where c.id = 1
  limit 1;
$$;

revoke all on function public.contenido_landing_videos_publico() from public;
grant execute on function public.contenido_landing_videos_publico() to anon, authenticated;

-- Escritura (superadmin): exige array, tope 3 y deja el video 1 espejado en
-- las columnas legacy para no romper la RPC anterior ni la landing vieja.
create or replace function public.guardar_videos_landing(p_videos jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bruto   jsonb := coalesce(p_videos, '[]'::jsonb);
  v_lista   jsonb;
  v_primero jsonb;
  v_url     text := null;
  v_id      text := null;
begin
  if not public.es_superadmin() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  if jsonb_typeof(v_bruto) <> 'array' then
    raise exception 'lista_invalida' using errcode = '22023';
  end if;

  if jsonb_array_length(v_bruto) > 3 then
    raise exception 'demasiados_videos' using errcode = '22023';
  end if;

  v_lista   := public.normalizar_videos_landing(v_bruto);
  v_primero := v_lista -> 0;

  if v_primero is not null then
    v_id  := v_primero ->> 'video_id';
    v_url := 'https://www.youtube.com/watch?v=' || v_id;
  end if;

  update public.contenido_landing
     set videos           = v_lista,
         youtube_url      = v_url,
         youtube_video_id = v_id,
         actualizado_en   = now(),
         actualizado_por  = auth.uid()
   where id = 1;
end;
$$;

revoke all on function public.guardar_videos_landing(jsonb) from public;
grant execute on function public.guardar_videos_landing(jsonb) to authenticated;

comment on column public.contenido_landing.videos is
  'Lista ordenada de hasta 3 videos de la landing: [{video_id, titulo, descripcion}].';
comment on function public.contenido_landing_videos_publico() is
  'Lista de videos publicados en la landing (máximo 3).';
comment on function public.guardar_videos_landing(jsonb) is
  'Guarda la lista de videos de la landing; solo superadmin, tope 3.';

notify pgrst, 'reload schema';
