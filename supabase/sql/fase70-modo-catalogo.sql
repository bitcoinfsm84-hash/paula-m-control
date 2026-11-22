-- ============================================================================
-- FASE 70 — MODO DÍA/NOCHE DEL CATÁLOGO PÚBLICO
-- ============================================================================
-- * `negocios.modo_catalogo` ('dia' | 'noche', default 'dia').
-- * `catalogo_negocio_json` devuelve el modo para que el catálogo abra con la
--   preconfiguración de la dueña.
-- * El visitante puede pisarlo localmente en su navegador; eso NO se guarda en
--   el negocio.
-- * No toca productos, ventas, gastos, caja, balance ni sync.
-- IDEMPOTENTE.
-- ============================================================================

begin;

alter table public.negocios
    add column if not exists modo_catalogo text not null default 'dia';

comment on column public.negocios.modo_catalogo is
    'Modo por defecto del catálogo público: dia | noche. El visitante puede pisarlo localmente.';

do $f70$
begin
    if not exists (
        select 1
          from pg_constraint
         where conrelid = 'public.negocios'::regclass
           and conname = 'negocios_modo_catalogo_valido'
    ) then
        alter table public.negocios
            add constraint negocios_modo_catalogo_valido
            check (modo_catalogo in ('dia', 'noche'))
            not valid;
    end if;
end;
$f70$;

-- Copia actual de catalogo_negocio_json (Fase 52) + modo_catalogo.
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
        'tema_catalogo',  coalesce(v_negocio.tema_catalogo, 'libreta'),
        'modo_catalogo',  coalesce(v_negocio.modo_catalogo, 'dia'),
        'instagram_url',  v_negocio.instagram_url,
        'envios_texto',   coalesce(
            nullif(btrim(v_negocio.envios_texto), ''),
            'Envíos a domicilio en zona de Alta Gracia'
        )
    );
end;
$fn$;

revoke all on function public.catalogo_negocio_json(uuid) from public;
grant execute on function public.catalogo_negocio_json(uuid) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
