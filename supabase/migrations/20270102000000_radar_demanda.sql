-- ============================================================================
-- FASE 61 — RADAR DE DEMANDA (BÚSQUEDAS SIN RESULTADO + STOCK QUIETO)
-- ============================================================================
-- Señales comerciales para la dueña, sin datos personales del visitante:
--
--   * `demanda_busquedas`: términos que el público buscó y **no** dieron
--     resultados (0). Se guardan el texto saneado, cuántas veces y la última
--     vez. Sin IP, cookies, user-agent ni user id.
--   * Freno anti-spam: un término suma como máximo 1 vez cada 10 minutos.
--   * `radar_busquedas(límite)` y `radar_stock_quieto(días)` son **sólo admin**.
--   * Stock quieto: productos activos, no ocultos, con stock > 0 y sin ventas
--     en los últimos N días (default 45). Solo lectura: no toca contabilidad
--     ni el motor de sync.
--
-- IDEMPOTENTE.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Tabla agregada
-- ----------------------------------------------------------------------------
create table if not exists public.demanda_busquedas (
    id          uuid primary key default gen_random_uuid(),
    negocio_id  uuid not null references public.negocios(id) on delete cascade,
    texto       text not null,
    texto_norm  text not null,
    resultados  integer not null default 0,
    veces       integer not null default 1,
    ultima_vez  timestamptz not null default now(),
    creado_en   timestamptz not null default now(),
    unique (negocio_id, texto_norm)
);

create index if not exists idx_demanda_busquedas_negocio
    on public.demanda_busquedas (negocio_id, veces desc, ultima_vez desc);

alter table public.demanda_busquedas enable row level security;

comment on table public.demanda_busquedas is
    'Fase 61: búsquedas sin resultado, agregadas y anónimas (sin datos del visitante).';

-- ----------------------------------------------------------------------------
-- 2. Registrar una búsqueda sin resultado (público, con freno de 10 min)
-- ----------------------------------------------------------------------------
create or replace function public.registrar_busqueda_publica(
    p_slug       text,
    p_texto      text,
    p_resultados integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio    uuid;
    v_texto      text;
    v_norm       text;
    v_veces      integer;
    v_insertado  boolean := false;
begin
    -- R1: sólo se registran búsquedas SIN resultados.
    if coalesce(p_resultados, 0) > 0 then
        return jsonb_build_object('ok', true, 'registrada', false, 'motivo', 'con_resultados');
    end if;

    -- Saneo: sin control ni HTML, espacios colapsados, tope 80.
    v_texto := btrim(
        regexp_replace(
            regexp_replace(coalesce(p_texto, ''), '[[:cntrl:]<>]', ' ', 'g'),
            '\s+', ' ', 'g'
        )
    );

    if v_texto = '' or char_length(v_texto) < 2 then
        return jsonb_build_object('ok', false, 'motivo', 'texto_invalido');
    end if;

    v_texto := left(v_texto, 80);
    v_norm := lower(
        translate(
            v_texto,
            'áéíóúüñÁÉÍÓÚÜÑ',
            'aeiouunAEIOUUN'
        )
    );

    select n.id
      into v_negocio
      from public.negocios n
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
     order by n.creado_en, n.id
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    insert into public.demanda_busquedas
        (negocio_id, texto, texto_norm, resultados, veces, ultima_vez)
    values
        (v_negocio, v_texto, v_norm, 0, 1, now())
    on conflict (negocio_id, texto_norm) do nothing;

    if found then
        v_insertado := true;
        v_veces := 1;
    else
        update public.demanda_busquedas d
           set veces      = d.veces + 1,
               texto      = v_texto,
               resultados = 0,
               ultima_vez = now()
         where d.negocio_id = v_negocio
           and d.texto_norm = v_norm
           and d.ultima_vez < now() - interval '10 minutes'
        returning d.veces into v_veces;

        if v_veces is not null then
            v_insertado := true;
        else
            select d.veces into v_veces
              from public.demanda_busquedas d
             where d.negocio_id = v_negocio
               and d.texto_norm = v_norm;
        end if;
    end if;

    return jsonb_build_object(
        'ok', true,
        'registrada', v_insertado,
        'veces', coalesce(v_veces, 0)
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 3. Radar de búsquedas (sólo dueña)
-- ----------------------------------------------------------------------------
create or replace function public.radar_busquedas(
    p_limite integer default 20
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self    uuid := auth.uid();
    v_negocio uuid;
    v_limite  integer := greatest(1, least(coalesce(p_limite, 20), 50));
    v_items   jsonb;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select m.negocio_id
      into v_negocio
      from public.miembros_negocio m
     where m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo = true
     order by m.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'texto',      d.texto,
                       'veces',      d.veces,
                       'ultima_vez', d.ultima_vez
                   )
                   order by d.veces desc, d.ultima_vez desc
               ),
               '[]'::jsonb
           )
      into v_items
      from (
          select d.texto, d.veces, d.ultima_vez
            from public.demanda_busquedas d
           where d.negocio_id = v_negocio
           order by d.veces desc, d.ultima_vez desc
           limit v_limite
      ) d;

    return jsonb_build_object('ok', true, 'busquedas', v_items);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 4. Stock quieto (sólo dueña): sin ventas en N días
-- ----------------------------------------------------------------------------
create or replace function public.radar_stock_quieto(
    p_dias   integer default 45,
    p_limite integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self    uuid := auth.uid();
    v_negocio uuid;
    v_dias    integer := greatest(1, least(coalesce(p_dias, 45), 365));
    v_limite  integer := greatest(1, least(coalesce(p_limite, 50), 200));
    v_items   jsonb;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select m.negocio_id
      into v_negocio
      from public.miembros_negocio m
     where m.usuario_id = v_self
       and m.rol = 'admin'
       and m.activo = true
     order by m.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'producto_id',   p.id,
                       'nombre',        p.nombre,
                       'categoria',     p.categoria,
                       'imagen_url',    p.imagen_url,
                       'precio_venta',  p.precio_venta,
                       'stock_actual',  p.stock_actual,
                       'creado_en',     p.created_at
                   )
                   order by p.stock_actual desc, p.nombre asc
               ),
               '[]'::jsonb
           )
      into v_items
      from (
          select p.id, p.nombre, p.categoria, p.imagen_url, p.precio_venta,
                 p.stock_actual, p.created_at
            from public.productos p
           where p.negocio_id = v_negocio
             and p.activo = true
             and p.stock_actual > 0
             and not (
                 p.oculto
                 and (p.oculto_hasta is null or p.oculto_hasta > current_date)
             )
             and not exists (
                 select 1
                   from public.venta_items vi
                   join public.ventas v on v.id = vi.venta_id
                  where vi.producto_id = p.id
                    and v.negocio_id = v_negocio
                    and coalesce(v.estado, 'activa') <> 'cancelada'
                    and v.fecha >= now() - make_interval(days => v_dias)
             )
           order by p.stock_actual desc, p.nombre asc
           limit v_limite
      ) p;

    return jsonb_build_object(
        'ok', true,
        'dias', v_dias,
        'productos', v_items
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 5. Permisos
-- ----------------------------------------------------------------------------
revoke all on function public.registrar_busqueda_publica(text, text, integer) from public;
revoke all on function public.radar_busquedas(integer) from public;
revoke all on function public.radar_stock_quieto(integer, integer) from public;

grant execute on function public.registrar_busqueda_publica(text, text, integer) to anon, authenticated;
grant execute on function public.radar_busquedas(integer) to authenticated;
grant execute on function public.radar_stock_quieto(integer, integer) to authenticated;

notify pgrst, 'reload schema';

commit;
