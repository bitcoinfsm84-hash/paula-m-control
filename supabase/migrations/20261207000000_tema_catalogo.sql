-- ============================================================================
-- FASE 18 — TEMA DEL CATÁLOGO PÚBLICO POR NEGOCIO
-- ============================================================================
-- Aditivo e idempotente:
--   * `negocios.tema_catalogo` (texto, default 'libreta')
--   * CHECK de valores válidos
--   * catalogo_negocio_json devuelve `tema_catalogo`
--   * No toca productos, ventas ni ningún dato histórico.
-- ============================================================================

begin;

alter table public.negocios
    add column if not exists tema_catalogo text not null default 'libreta';

comment on column public.negocios.tema_catalogo is
    'Tema visual forzado del catálogo público: libreta, noir, tinta, rose o bosque. No depende de la preferencia del visitante.';

do $f18$
begin
    if not exists (
        select 1
          from pg_constraint
         where conrelid = 'public.negocios'::regclass
           and conname = 'negocios_tema_catalogo_valido'
    ) then
        alter table public.negocios
            add constraint negocios_tema_catalogo_valido
            check (tema_catalogo in ('libreta', 'noir', 'tinta', 'rose', 'bosque'))
            not valid;
    end if;
end;
$f18$;

-- ----------------------------------------------------------------------------
-- Catálogo público: incluir el tema en el objeto del negocio.
-- ----------------------------------------------------------------------------
create or replace function public.catalogo_negocio_json(p_negocio_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocio      public.negocios%rowtype;
    v_tel_perfil   text;
    v_logo_url     text;
    v_tel_usuarios text;
begin
    select * into v_negocio
      from public.negocios n
     where n.id = p_negocio_id;

    if not found then
        return null;
    end if;

    -- Datos públicos del dueño: teléfono de contacto y foto/logo.
    select p.telefono, p.foto_url
      into v_tel_perfil, v_logo_url
      from public.profiles p
     where p.id = v_negocio.dueno_id;

    select u.telefono
      into v_tel_usuarios
      from public.usuarios u
     where u.user_id = v_negocio.dueno_id
     order by u.creado_en, u.id
     limit 1;

    return jsonb_build_object(
        'id',             v_negocio.id,
        'nombre_negocio', v_negocio.nombre_negocio,
        'slug',           v_negocio.slug,
        'telefono',       coalesce(v_negocio.telefono, v_tel_perfil, v_tel_usuarios),
        'logo_url',       coalesce(v_negocio.logo_url, v_logo_url),
        'tema_catalogo',  coalesce(v_negocio.tema_catalogo, 'libreta')
    );
end;
$fn$;

comment on function public.catalogo_negocio_json(uuid) is
    'JSON público del negocio para el catálogo. Incluye logo con fallback a profiles.foto_url y tema_catalogo (Fase 18).';

commit;
