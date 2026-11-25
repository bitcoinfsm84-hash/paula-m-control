-- ============================================================================
-- Fase 85 · Moneda de trabajo del negocio (LATAM + USD)
--
-- Guarda la moneda con la que la dueña ve y carga sus importes. Es **sólo
-- formato**: los montos existentes no se convierten ni se reescriben. Un
-- negocio = una moneda; el catálogo y los mensajes la usan para mostrar el
-- símbolo correcto.
--
-- Sin RPC nueva de escritura: la columna se actualiza con el UPDATE que ya
-- hace la dueña (RLS admin) y se lee en el select de membresía. Para el
-- catálogo público se recrea `catalogo_negocio_json` agregando `moneda`.
-- Idempotente.
-- ============================================================================

alter table public.negocios
  add column if not exists moneda text not null default 'ARS'
  check (moneda in ('ARS', 'USD', 'MXN', 'CLP', 'COP', 'UYU', 'PEN', 'BRL'));

comment on column public.negocios.moneda is
  'Fase 85: moneda de trabajo del negocio (sólo formato; no convierte importes).';

-- El JSON público del negocio gana `moneda` (contrato de Fase 70 + Fase 85).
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
        'moneda',         coalesce(v_negocio.moneda, 'ARS'),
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
