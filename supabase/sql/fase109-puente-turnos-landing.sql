-- ============================================================================
-- FASE 109 — PUENTE GADU TURNOS: LINK DE RESERVAS EN LA LANDING
-- ============================================================================
-- Agrega `negocios.landing_url_turnos` y lo expone en las tres RPC de la
-- landing. No cambia firmas (siguen devolviendo jsonb), así que no rompe
-- ningún cliente que ya esté desplegado.
--
--   * mi_landing_propia()       -> devuelve `landing.url_turnos`
--   * guardar_mi_landing(jsonb) -> valida (sólo https público) y persiste
--   * landing_publica(slug)     -> lo devuelve en la página pública, que
--                                  sigue exigiendo Plan Pro/Founder publicado
--
-- Idempotente y aditiva: se puede correr más de una vez. NO borra datos.
-- Este script y su copia espejo son idénticos (se comparan en los tests):
--   supabase/migrations/20270141150000_puente_turnos_landing.sql
--   supabase/sql/fase109-puente-turnos-landing.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Columna + validación de URL segura
-- ----------------------------------------------------------------------------
alter table public.negocios
    add column if not exists landing_url_turnos text;

do $bloque$
begin
    if not exists (
        select 1
          from pg_constraint
         where conname = 'negocios_landing_url_turnos_check'
           and conrelid = 'public.negocios'::regclass
    ) then
        alter table public.negocios
            add constraint negocios_landing_url_turnos_check
            check (
                landing_url_turnos is null
                or (
                    char_length(landing_url_turnos) between 12 and 500
                    and landing_url_turnos ~* '^https://[^[:space:]<>"]+$'
                )
            );
    end if;
end
$bloque$;

comment on column public.negocios.landing_url_turnos is
    'Link público de reservas de GADU Turnos (sólo https). Se muestra como botón "Reservar turno" en /<slug> cuando la landing está publicada con Plan Pro o Founder.';

-- ----------------------------------------------------------------------------
-- 2. Backoffice: mi_landing_propia() devuelve url_turnos
-- ----------------------------------------------------------------------------
create or replace function public.mi_landing_propia()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid uuid := auth.uid();
    v_negocio uuid;
    v_fila public.negocios%rowtype;
    v_plan public.planes%rowtype;
    v_es_lifetime boolean;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_negocio := public.f4_negocio_del_usuario();
    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    select * into v_fila from public.negocios n where n.id = v_negocio;
    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    perform public.f4_asegurar_suscripcion(v_negocio);

    select coalesce(s.es_lifetime, false)
      into v_es_lifetime
      from public.suscripciones s
     where s.negocio_id = v_negocio
     limit 1;

    select p.* into v_plan
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.negocio_id = v_negocio
     limit 1;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_fila.id,
        'nombre_negocio', v_fila.nombre_negocio,
        'slug', v_fila.slug,
        'telefono', v_fila.telefono,
        'logo_url', v_fila.logo_url,
        'plan_codigo', case when v_es_lifetime then 'premium' else coalesce(v_plan.codigo, v_fila.plan_codigo, 'freemium') end,
        'plan_nombre', case when v_es_lifetime then 'Founder' else coalesce(v_plan.nombre, 'Freemium') end,
        'plan_pro', (v_es_lifetime or coalesce(v_plan.libera_landing, false)),
        'libera_landing', (v_es_lifetime or coalesce(v_plan.libera_landing, false)),
        'temas_landing', case
                             when v_es_lifetime then
                                 '["libreta","noir","tinta","rose","bosque","pizarra","cobalto","lavanda","violeta","durazno","fucsia","turquesa"]'::jsonb
                             else coalesce(v_plan.temas_landing, '["libreta"]'::jsonb)
                         end,
        'disenos_landing', case
                               when v_es_lifetime then
                                   '["clasico","editorial","vidriera","tienda","web","profesionales","turnos","inmobiliaria"]'::jsonb
                               else coalesce(v_plan.disenos_landing, '["clasico"]'::jsonb)
                           end,
        'es_lifetime', v_es_lifetime,
        'landing_publicada', (v_es_lifetime or coalesce(v_fila.landing_publicada, false)),
        'landing', jsonb_build_object(
            'tema', coalesce(v_fila.landing_tema, 'libreta'),
            'tema_variante', coalesce(v_fila.landing_tema_variante, 0),
            'modo', coalesce(v_fila.landing_modo, v_fila.modo_catalogo, 'dia'),
            'diseno', coalesce(v_fila.landing_diseno, 'clasico'),
            'portada_url', v_fila.landing_portada_url,
            'portada_movil_url', v_fila.landing_portada_movil_url,
            'descripcion', v_fila.landing_descripcion,
            'horarios', v_fila.landing_horarios,
            'url_turnos', v_fila.landing_url_turnos,
            'direccion', v_fila.landing_direccion,
            'mapa_url', v_fila.landing_mapa_url,
            'formas_pago', v_fila.landing_formas_pago,
            'envios', v_fila.landing_envios,
            'whatsapp', v_fila.landing_whatsapp,
            'instagram', v_fila.landing_instagram,
            'facebook', v_fila.landing_facebook,
            'tiktok', v_fila.landing_tiktok,
            'video_url', v_fila.landing_video_url,
            'destacados', (
                select coalesce(jsonb_agg(value), '[]'::jsonb)
                  from (
                      select value
                        from jsonb_array_elements(
                            coalesce(v_fila.landing_destacados, '[]'::jsonb)
                        )
                       limit 6
                  ) destacados
            ),
            'mostrar_resenas', coalesce(v_fila.landing_mostrar_resenas, false),
            'google_resenas_url', v_fila.landing_google_resenas_url,
            'comentarios', coalesce(v_fila.landing_comentarios, '[]'::jsonb),
            'mostrar_galeria', coalesce(v_fila.landing_mostrar_galeria, false),
            'galeria', coalesce(v_fila.landing_galeria, '[]'::jsonb),
            'mostrar_consulta', coalesce(v_fila.landing_mostrar_consulta, false),
            'tipos_consulta', coalesce(v_fila.landing_tipos_consulta, '[]'::jsonb),
            'preguntas_frecuentes', coalesce(v_fila.landing_preguntas_frecuentes, '[]'::jsonb)
        )
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 3. Backoffice: guardar_mi_landing() valida y persiste url_turnos
-- ----------------------------------------------------------------------------
create or replace function public.guardar_mi_landing(p_config jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid uuid := auth.uid();
    v_negocio uuid;
    v_plan public.planes%rowtype;
    v_publicar boolean;
    v_tema text;
    v_tema_variante integer;
    v_diseno text;
    v_url_turnos text;
    v_destacados jsonb;
    v_comentarios jsonb;
    v_galeria jsonb;
    v_tipos jsonb;
    v_faqs jsonb;
    v_publicada boolean;
    v_es_lifetime boolean;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_negocio := public.f4_negocio_del_usuario();
    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    if not public.es_admin_negocio(v_negocio) then
        return jsonb_build_object('ok', false, 'motivo', 'no_admin');
    end if;

    if p_config is null or jsonb_typeof(p_config) <> 'object' then
        return jsonb_build_object('ok', false, 'motivo', 'config_invalida');
    end if;

    perform public.f4_asegurar_suscripcion(v_negocio);

    select coalesce(s.es_lifetime, false)
      into v_es_lifetime
      from public.suscripciones s
     where s.negocio_id = v_negocio
     limit 1;

    select p.* into v_plan
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.negocio_id = v_negocio
     limit 1;

    v_publicar := coalesce((p_config->>'publicar')::boolean, false);
    if v_publicar and not (v_es_lifetime or coalesce(v_plan.libera_landing, false)) then
        return jsonb_build_object('ok', false, 'motivo', 'plan_requerido');
    end if;

    v_tema := coalesce(nullif(btrim(p_config->>'tema'), ''), 'libreta');
    v_tema_variante := greatest(
        0,
        least(
            2,
            coalesce(nullif(btrim(p_config->>'tema_variante'), '')::integer, 0)
        )
    );
    v_diseno := coalesce(nullif(btrim(p_config->>'diseno'), ''), 'clasico');

    -- Fase 109: link de reservas de GADU Turnos (sólo https).
    v_url_turnos := nullif(
        left(btrim(coalesce(p_config->>'url_turnos', '')), 500),
        ''
    );
    if v_url_turnos is not null
       and v_url_turnos !~* '^https://[^[:space:]<>"]+$' then
        return jsonb_build_object('ok', false, 'motivo', 'url_invalida');
    end if;

    if not v_es_lifetime
       and v_publicar
       and jsonb_typeof(v_plan.temas_landing) = 'array'
       and not (v_plan.temas_landing ? v_tema) then
        return jsonb_build_object('ok', false, 'motivo', 'tema_no_permitido');
    end if;

    if not v_es_lifetime
       and v_publicar
       and jsonb_typeof(v_plan.disenos_landing) = 'array'
       and not (v_plan.disenos_landing ? v_diseno) then
        return jsonb_build_object('ok', false, 'motivo', 'diseno_no_permitido');
    end if;

    v_destacados := coalesce(p_config->'destacados', '[]'::jsonb);
    if jsonb_typeof(v_destacados) <> 'array' then
        v_destacados := '[]'::jsonb;
    end if;
    v_destacados := (
        select coalesce(jsonb_agg(id), '[]'::jsonb)
          from (
              select distinct value #>> '{}' as id
                from jsonb_array_elements(v_destacados)
               where value #>> '{}' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
               limit 6
          ) seleccion
    );

    v_comentarios := case
        when jsonb_typeof(p_config->'comentarios') = 'array' then (
            select coalesce(jsonb_agg(value), '[]'::jsonb)
              from (
                  select value
                    from jsonb_array_elements(p_config->'comentarios')
                   limit 3
              ) comentarios
        )
        else '[]'::jsonb
    end;

    v_galeria := case
        when jsonb_typeof(p_config->'galeria') = 'array' then (
            select coalesce(jsonb_agg(value), '[]'::jsonb)
              from (
                  select value
                    from jsonb_array_elements(p_config->'galeria')
                   limit 6
              ) galeria
        )
        else '[]'::jsonb
    end;

    v_tipos := case
        when jsonb_typeof(p_config->'tipos_consulta') = 'array' then (
            select coalesce(jsonb_agg(value), '[]'::jsonb)
              from (
                  select value
                    from jsonb_array_elements(p_config->'tipos_consulta')
                   limit 8
              ) tipos
        )
        else '[]'::jsonb
    end;

    v_faqs := case
        when jsonb_typeof(p_config->'preguntas_frecuentes') = 'array' then (
            select coalesce(
                       jsonb_agg(
                           jsonb_build_object(
                               'pregunta', left(btrim(coalesce(value->>'pregunta', '')), 160),
                               'respuesta', left(btrim(coalesce(value->>'respuesta', '')), 600)
                           )
                       ),
                       '[]'::jsonb
                   )
              from (
                  select value
                    from jsonb_array_elements(p_config->'preguntas_frecuentes')
                   where btrim(coalesce(value->>'pregunta', '')) <> ''
                     and btrim(coalesce(value->>'respuesta', '')) <> ''
                   limit 6
              ) preguntas
        )
        else '[]'::jsonb
    end;

    update public.negocios n
       set landing_tema = v_tema,
           landing_tema_variante = v_tema_variante,
           landing_modo = case
                              when p_config->>'modo' in ('dia', 'noche') then p_config->>'modo'
                              else n.landing_modo
                          end,
           landing_diseno = v_diseno,
           landing_url_turnos = v_url_turnos,
           landing_portada_url = nullif(left(btrim(coalesce(p_config->>'portada_url', '')), 1200000), ''),
           landing_portada_movil_url = nullif(left(btrim(coalesce(p_config->>'portada_movil_url', '')), 1200000), ''),
           landing_descripcion = nullif(left(btrim(coalesce(p_config->>'descripcion', '')), 600), ''),
           landing_horarios = nullif(left(btrim(coalesce(p_config->>'horarios', '')), 300), ''),
           landing_direccion = nullif(left(btrim(coalesce(p_config->>'direccion', '')), 300), ''),
           landing_mapa_url = nullif(left(btrim(coalesce(p_config->>'mapa_url', '')), 1000), ''),
           landing_formas_pago = nullif(left(btrim(coalesce(p_config->>'formas_pago', '')), 200), ''),
           landing_envios = nullif(left(btrim(coalesce(p_config->>'envios', '')), 200), ''),
           landing_whatsapp = nullif(left(btrim(coalesce(p_config->>'whatsapp', '')), 40), ''),
           landing_instagram = nullif(left(btrim(coalesce(p_config->>'instagram', '')), 200), ''),
           landing_facebook = nullif(left(btrim(coalesce(p_config->>'facebook', '')), 200), ''),
           landing_tiktok = nullif(left(btrim(coalesce(p_config->>'tiktok', '')), 200), ''),
           landing_video_url = nullif(left(btrim(coalesce(p_config->>'video_url', '')), 1000), ''),
           landing_destacados = v_destacados,
           landing_mostrar_resenas = coalesce((p_config->>'mostrar_resenas')::boolean, false),
           landing_google_resenas_url = nullif(left(btrim(coalesce(p_config->>'google_resenas_url', '')), 1000), ''),
           landing_comentarios = v_comentarios,
           landing_mostrar_galeria = coalesce((p_config->>'mostrar_galeria')::boolean, false),
           landing_galeria = v_galeria,
           landing_mostrar_consulta = coalesce((p_config->>'mostrar_consulta')::boolean, false),
           landing_tipos_consulta = v_tipos,
           landing_preguntas_frecuentes = v_faqs,
           landing_publicada = case
                                   when v_es_lifetime and v_publicar then true
                                   when v_publicar and coalesce(v_plan.libera_landing, false) then true
                                   when not (v_es_lifetime or coalesce(v_plan.libera_landing, false)) then false
                                   else n.landing_publicada
                               end,
           actualizado_en = timezone('utc'::text, now())
     where n.id = v_negocio
     returning n.landing_publicada into v_publicada;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_negocio,
        'plan_pro', (v_es_lifetime or coalesce(v_plan.libera_landing, false)),
        'es_lifetime', v_es_lifetime,
        'landing_publicada', coalesce(v_publicada, false)
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 4. Público: landing_publica() devuelve url_turnos (mismo gate Pro/Founder)
-- ----------------------------------------------------------------------------
create or replace function public.landing_publica(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_fila public.negocios%rowtype;
    v_libera boolean;
    v_es_lifetime boolean;
    v_productos jsonb;
begin
    if p_slug is null or length(btrim(p_slug)) = 0 then
        return jsonb_build_object('ok', false, 'motivo', 'slug_invalido');
    end if;

    select * into v_fila
      from public.negocios n
     where n.slug = lower(btrim(p_slug))
     limit 1;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    select coalesce(s.es_lifetime, false), coalesce(p.libera_landing, false)
      into v_es_lifetime, v_libera
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.negocio_id = v_fila.id
     limit 1;

    if not coalesce(v_es_lifetime, false)
       and (not coalesce(v_libera, false)
            or not coalesce(v_fila.landing_publicada, false)) then
        return jsonb_build_object('ok', false, 'motivo', 'no_publicada');
    end if;

    select coalesce(jsonb_agg(to_jsonb(prod) order by prod.orden), '[]'::jsonb)
      into v_productos
      from (
          select p.id,
                 p.nombre,
                 p.slug,
                 p.categoria,
                 p.descripcion,
                 p.precio_venta,
                 p.precio_oferta,
                 p.precio_cuotas,
                 p.cantidad_cuotas,
                 p.imagen_url,
                 (pos.ord) as orden
            from jsonb_array_elements_text(coalesce(v_fila.landing_destacados, '[]'::jsonb)) with ordinality as pos(id, ord)
            join public.productos p on p.id = pos.id::uuid
           where p.negocio_id = v_fila.id
             and p.stock_actual > 0
             and coalesce(p.oculto, false) = false
           order by pos.ord
           limit 6
      ) prod;

    return jsonb_build_object(
        'ok', true,
        'landing', jsonb_build_object(
            'negocio_id', v_fila.id,
            'nombre_negocio', v_fila.nombre_negocio,
            'slug', v_fila.slug,
            'telefono', v_fila.telefono,
            'logo_url', v_fila.logo_url,
            'instagram_url', v_fila.instagram_url,
            'tema', coalesce(v_fila.landing_tema, 'libreta'),
            'tema_variante', coalesce(v_fila.landing_tema_variante, 0),
            'diseno', coalesce(v_fila.landing_diseno, 'clasico'),
            'descripcion', v_fila.landing_descripcion,
            'horarios', v_fila.landing_horarios,
            'url_turnos', v_fila.landing_url_turnos,
            'direccion', v_fila.landing_direccion,
            'mapa_url', v_fila.landing_mapa_url,
            'formas_pago', v_fila.landing_formas_pago,
            'envios', v_fila.landing_envios,
            'whatsapp', v_fila.landing_whatsapp,
            'instagram', v_fila.landing_instagram,
            'facebook', v_fila.landing_facebook,
            'tiktok', v_fila.landing_tiktok,
            'video_url', v_fila.landing_video_url,
            'portada_url', v_fila.landing_portada_url,
            'portada_movil_url', v_fila.landing_portada_movil_url,
            'catalogo_url', '/catalogo/' || v_fila.slug,
            'modo', coalesce(v_fila.landing_modo, v_fila.modo_catalogo, 'dia'),
            'mostrar_resenas', coalesce(v_fila.landing_mostrar_resenas, false),
            'google_resenas_url', v_fila.landing_google_resenas_url,
            'comentarios', coalesce(v_fila.landing_comentarios, '[]'::jsonb),
            'mostrar_galeria', coalesce(v_fila.landing_mostrar_galeria, false),
            'galeria', coalesce(v_fila.landing_galeria, '[]'::jsonb),
            'mostrar_consulta', coalesce(v_fila.landing_mostrar_consulta, false),
            'tipos_consulta', coalesce(v_fila.landing_tipos_consulta, '[]'::jsonb),
            'preguntas_frecuentes', coalesce(v_fila.landing_preguntas_frecuentes, '[]'::jsonb),
            'productos', v_productos
        )
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 5. Permisos (se mantienen iguales; se reafirman por claridad)
-- ----------------------------------------------------------------------------
revoke all on function public.mi_landing_propia() from public;
revoke all on function public.mi_landing_propia() from anon;
grant execute on function public.mi_landing_propia() to authenticated;

revoke all on function public.guardar_mi_landing(jsonb) from public;
revoke all on function public.guardar_mi_landing(jsonb) from anon;
grant execute on function public.guardar_mi_landing(jsonb) to authenticated;

revoke all on function public.landing_publica(text) from public;
grant execute on function public.landing_publica(text) to anon, authenticated;

notify pgrst, 'reload schema';
