-- ============================================================================
-- GADU Control — Modelo freemium: Plan Gratis (30 productos) y Plan Pro
-- ============================================================================
-- Prepara la base para:
--   1. Marcar `plan_pro` por negocio desde SuperAdmin.
--   2. Guardar la configuración de la landing ("Mi Página Web").
--   3. Publicar la landing sólo con Plan Pro.
--   4. Frenar el producto número 31 en Plan Gratis (defensa en el servidor).
--
-- Idempotente: se puede correr más de una vez. NO borra datos.
-- No se ejecuta desde la app: es una migración local para aplicar a mano.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Columnas de plan y landing en negocios
-- ----------------------------------------------------------------------------
alter table public.negocios
    add column if not exists plan_pro boolean not null default false;

alter table public.negocios
    add column if not exists landing_publicada boolean not null default false;

alter table public.negocios
    add column if not exists landing_descripcion text;

alter table public.negocios
    add column if not exists landing_horarios text;

alter table public.negocios
    add column if not exists landing_direccion text;

alter table public.negocios
    add column if not exists landing_mapa_url text;

alter table public.negocios
    add column if not exists landing_whatsapp text;

alter table public.negocios
    add column if not exists landing_instagram text;

alter table public.negocios
    add column if not exists landing_facebook text;

alter table public.negocios
    add column if not exists landing_tiktok text;

alter table public.negocios
    add column if not exists landing_video_url text;

alter table public.negocios
    add column if not exists landing_portada_url text;

alter table public.negocios
    add column if not exists landing_destacados jsonb not null default '[]'::jsonb;

comment on column public.negocios.plan_pro is
    'Plan Pro activo: landing pública, catálogo sin tope y revendedoras ampliadas.';
comment on column public.negocios.landing_publicada is
    'La landing se publica en /<slug>. Sólo puede quedar en true con plan_pro.';

-- ----------------------------------------------------------------------------
-- 2. Defensa del servidor: tope de 30 productos en Plan Gratis
-- ----------------------------------------------------------------------------
create or replace function public.f97_limite_productos_plan()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_plan_pro boolean;
    v_total integer;
begin
    if new.negocio_id is null then
        return new;
    end if;

    select coalesce(n.plan_pro, false)
      into v_plan_pro
      from public.negocios n
     where n.id = new.negocio_id;

    if coalesce(v_plan_pro, false) then
        return new;
    end if;

    select count(*)
      into v_total
      from public.productos p
     where p.negocio_id = new.negocio_id;

    if v_total >= 30 then
        raise exception 'plan_gratis_limite_productos'
            using errcode = 'P0001',
                  hint = 'Activá el Plan Pro para cargar más de 30 productos.';
    end if;

    return new;
end;
$fn$;

drop trigger if exists trg_f97_limite_productos on public.productos;
create trigger trg_f97_limite_productos
    before insert on public.productos
    for each row
    execute function public.f97_limite_productos_plan();

-- ----------------------------------------------------------------------------
-- 3. SuperAdmin: activar/desactivar Plan Pro por comercio
-- ----------------------------------------------------------------------------
create or replace function public.admin_marcar_plan_pro(
    p_negocio_id uuid,
    p_plan_pro boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_plan_pro boolean;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if p_negocio_id is null
       or not exists (select 1 from public.negocios n where n.id = p_negocio_id)
    then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    update public.negocios n
       set plan_pro = coalesce(p_plan_pro, false),
           -- Al activar el Pro, la landing queda publicada de inmediato; al
           -- apagarlo, se despublica (el gatekeeper deja de exponerla).
           landing_publicada = coalesce(p_plan_pro, false),
           actualizado_en = timezone('utc'::text, now())
     where n.id = p_negocio_id
     returning n.plan_pro into v_plan_pro;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', p_negocio_id,
        'plan_pro', coalesce(v_plan_pro, false)
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

comment on function public.admin_marcar_plan_pro(uuid, boolean) is
    'Activa/desactiva el Plan Pro de un comercio. Al apagarlo, despublica la landing. Sólo superadmin.';

-- ----------------------------------------------------------------------------
-- 4. SuperAdmin: admin_negocios incluye plan_pro y landing_publicada
-- ----------------------------------------------------------------------------
create or replace function public.admin_negocios()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocios jsonb;
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', n.id,
                'nombre_negocio', n.nombre_negocio,
                'slug', n.slug,
                'creado_en', n.creado_en,
                'modulos', n.modulos,
                'plan_pro', coalesce(n.plan_pro, false),
                'landing_publicada', coalesce(n.landing_publicada, false),
                'dueno', jsonb_build_object(
                    'user_id', n.dueno_id,
                    'email', u.email,
                    'nombre', coalesce(
                        nullif(btrim(p.nombre), ''),
                        nullif(split_part(coalesce(u.email, ''), '@', 1), '')
                    ),
                    'telefono', coalesce(n.telefono, p.telefono)
                ),
                'plan', pan.panel->'plan',
                'suscripcion', (pan.panel->'suscripcion') || jsonb_build_object(
                    'estado_efectivo', pan.panel->'estado_efectivo',
                    'dias_restantes', pan.panel->'dias_restantes',
                    'bloqueada', pan.panel->'bloqueada',
                    'motivo', pan.panel->'motivo'
                ),
                'uso', pan.panel->'uso'
            )
            order by n.creado_en, n.id
        ),
        '[]'::jsonb
    )
      into v_negocios
      from public.negocios n
      join auth.users u on u.id = n.dueno_id
      left join public.profiles p on p.id = n.dueno_id
      cross join lateral (
          select public.f4_panel_suscripcion_json(n.id) as panel
      ) pan;

    return jsonb_build_object('ok', true, 'negocios', v_negocios);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 5. Backoffice: leer la configuración de la landing propia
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

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_fila.id,
        'nombre_negocio', v_fila.nombre_negocio,
        'slug', v_fila.slug,
        'telefono', v_fila.telefono,
        'logo_url', v_fila.logo_url,
        'plan_pro', coalesce(v_fila.plan_pro, false),
        'landing_publicada', coalesce(v_fila.landing_publicada, false),
        'landing', jsonb_build_object(
            'portada_url', v_fila.landing_portada_url,
            'descripcion', v_fila.landing_descripcion,
            'horarios', v_fila.landing_horarios,
            'direccion', v_fila.landing_direccion,
            'mapa_url', v_fila.landing_mapa_url,
            'whatsapp', v_fila.landing_whatsapp,
            'instagram', v_fila.landing_instagram,
            'facebook', v_fila.landing_facebook,
            'destacados', coalesce(v_fila.landing_destacados, '[]'::jsonb)
        )
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 6. Backoffice: guardar la landing (sólo admin del negocio)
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
    v_plan_pro boolean;
    v_publicar boolean;
    v_destacados jsonb;
    v_publicada boolean;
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

    select coalesce(n.plan_pro, false)
      into v_plan_pro
      from public.negocios n
     where n.id = v_negocio;

    v_publicar := coalesce((p_config->>'publicar')::boolean, false);
    if v_publicar and not v_plan_pro then
        return jsonb_build_object('ok', false, 'motivo', 'plan_pro_requerido');
    end if;

    -- Destacados: sólo UUIDs, máximo 12, sin duplicados.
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
               limit 12
          ) seleccion
    );

    update public.negocios n
       set landing_portada_url = nullif(left(btrim(coalesce(p_config->>'portada_url', '')), 2000), ''),
           landing_descripcion = nullif(left(btrim(coalesce(p_config->>'descripcion', '')), 600), ''),
           landing_horarios = nullif(left(btrim(coalesce(p_config->>'horarios', '')), 300), ''),
           landing_direccion = nullif(left(btrim(coalesce(p_config->>'direccion', '')), 300), ''),
           landing_mapa_url = nullif(left(btrim(coalesce(p_config->>'mapa_url', '')), 1000), ''),
           landing_whatsapp = nullif(left(btrim(coalesce(p_config->>'whatsapp', '')), 40), ''),
           landing_instagram = nullif(left(btrim(coalesce(p_config->>'instagram', '')), 200), ''),
           landing_facebook = nullif(left(btrim(coalesce(p_config->>'facebook', '')), 200), ''),
           landing_destacados = v_destacados,
           logo_url = coalesce(
               nullif(left(btrim(coalesce(p_config->>'logo_url', '')), 2000), ''),
               n.logo_url
           ),
           -- Guardar cambios NO despublica: sólo publicar o bajar el Plan Pro
           -- cambian el estado de publicación.
           landing_publicada = case
                                   when v_publicar and coalesce(n.plan_pro, false) then true
                                   when not coalesce(n.plan_pro, false) then false
                                   else n.landing_publicada
                               end,
           actualizado_en = timezone('utc'::text, now())
     where n.id = v_negocio
     returning n.landing_publicada into v_publicada;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_negocio,
        'plan_pro', v_plan_pro,
        'landing_publicada', coalesce(v_publicada, false)
    );
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 7. Público: landing del comercio (gatekeeper Plan Pro)
-- ----------------------------------------------------------------------------
create or replace function public.landing_publica(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_fila public.negocios%rowtype;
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

    if not coalesce(v_fila.plan_pro, false) or not coalesce(v_fila.landing_publicada, false) then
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
            'descripcion', v_fila.landing_descripcion,
            'horarios', v_fila.landing_horarios,
            'direccion', v_fila.landing_direccion,
            'mapa_url', v_fila.landing_mapa_url,
            'whatsapp', v_fila.landing_whatsapp,
            'instagram', v_fila.landing_instagram,
            'facebook', v_fila.landing_facebook,
            'portada_url', v_fila.landing_portada_url,
            'catalogo_url', '/catalogo/' || v_fila.slug,
            'productos', v_productos
        )
    );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 8. Permisos
-- ----------------------------------------------------------------------------
revoke all on function public.admin_marcar_plan_pro(uuid, boolean) from public;
revoke all on function public.admin_marcar_plan_pro(uuid, boolean) from anon;
grant execute on function public.admin_marcar_plan_pro(uuid, boolean) to authenticated;

revoke all on function public.mi_landing_propia() from public;
revoke all on function public.mi_landing_propia() from anon;
grant execute on function public.mi_landing_propia() to authenticated;

revoke all on function public.guardar_mi_landing(jsonb) from public;
revoke all on function public.guardar_mi_landing(jsonb) from anon;
grant execute on function public.guardar_mi_landing(jsonb) to authenticated;

revoke all on function public.landing_publica(text) from public;
grant execute on function public.landing_publica(text) to anon, authenticated;

revoke all on function public.admin_negocios() from public;
revoke all on function public.admin_negocios() from anon;
grant execute on function public.admin_negocios() to authenticated;

notify pgrst, 'reload schema';
