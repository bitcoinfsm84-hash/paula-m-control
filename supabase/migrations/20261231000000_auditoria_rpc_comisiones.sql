-- ============================================================================
-- FASE 59 — CIERRE DE AUDITORÍA A–Z (PRIVACIDAD + COMISIÓN POR LINK)
-- ============================================================================
-- A1 (privacidad): el teléfono de una empleada ya no se expone por las RPC
--    públicas. Sólo la revendedora tiene teléfono/nombre públicos. En
--    `catalogo_vendedor_json` se conserva el **nombre** de la empleada porque
--    es la referencia interna que viaja en el mensaje ("Link de: …"); el
--    teléfono queda en NULL. En las RPC históricas el nombre también se limita
--    a revendedoras (la empleada no es vendedora pública desde la Fase 54).
--
-- A4 (comisión): una venta cuenta para la revendedora si la cargó ella
--    (`creado_por`) **o** si llegó por su link (`origen_ref`), aunque la haya
--    cargado la dueña. No toca gastos, caja ni balance.
--
-- IDEMPOTENTE: create or replace. No borra datos.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- A1.1 — catalogo_vendedor_json: teléfono sólo si es revendedora
-- ----------------------------------------------------------------------------
create or replace function public.catalogo_vendedor_json(
    p_slug text,
    p_ref uuid
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select jsonb_build_object(
        'nombre',   coalesce(
            nullif(btrim(p.nombre), ''),
            nullif(btrim(u.nombre), ''),
            nullif(split_part(coalesce(u.email, ''), '@', 1), '')
        ),
        'telefono', case
            when m.rol = 'revendedor' then coalesce(p.telefono, u.telefono)
            else null
        end,
        'rol',      m.rol::text
    )
      from public.negocios n
      join public.miembros_negocio m
        on m.negocio_id = n.id
       and m.usuario_id = p_ref
       and m.activo = true
      left join public.profiles p
        on p.id = p_ref
      left join lateral (
          select u.telefono, u.nombre, u.email
            from public.usuarios u
           where u.user_id = p_ref
           order by u.creado_en, u.id
           limit 1
      ) u on true
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
       and p_ref is not null
     limit 1
$fn$;

-- ----------------------------------------------------------------------------
-- A1.2 — RPC histórica: teléfono sólo para revendedoras
-- ----------------------------------------------------------------------------
create or replace function public.obtener_telefono_vendedor(
    p_slug text,
    p_ref uuid
)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select case
               when m.rol = 'revendedor' then coalesce(p.telefono, u.telefono)
               else null
           end
      from public.negocios n
      join public.miembros_negocio m
        on m.negocio_id = n.id
       and m.usuario_id = p_ref
       and m.activo = true
      left join public.profiles p on p.id = p_ref
      left join lateral (
          select u.telefono
            from public.usuarios u
           where u.user_id = p_ref
           order by u.creado_en, u.id
           limit 1
      ) u on true
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
       and p_ref is not null
     limit 1
$fn$;

-- ----------------------------------------------------------------------------
-- A1.3 — RPC histórica: nombre público sólo para revendedoras
-- ----------------------------------------------------------------------------
create or replace function public.obtener_nombre_vendedor(
    p_slug text,
    p_ref uuid
)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    select case
               when m.rol = 'revendedor' then coalesce(
                   nullif(btrim(p.nombre), ''),
                   nullif(btrim(u.nombre), ''),
                   nullif(split_part(coalesce(u.email, ''), '@', 1), '')
               )
               else null
           end
      from public.negocios n
      join public.miembros_negocio m
        on m.negocio_id = n.id
       and m.usuario_id = p_ref
       and m.activo = true
      left join public.profiles p on p.id = p_ref
      left join lateral (
          select u.nombre, u.email
            from public.usuarios u
           where u.user_id = p_ref
           order by u.creado_en, u.id
           limit 1
      ) u on true
     where n.slug is not null
       and lower(btrim(n.slug)) = lower(btrim(coalesce(p_slug, '')))
       and p_ref is not null
     limit 1
$fn$;

-- ----------------------------------------------------------------------------
-- A4 — Rendimiento: creado_por OR origen_ref de la revendedora
-- ----------------------------------------------------------------------------
create or replace function public.calcular_rendimiento_revendedora(
    p_revendedora_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_self uuid := auth.uid();
    v_negocio uuid;
    v_pct numeric(5,2) := 0;
    v_nombre text;
    v_email text;
    v_total numeric(12,2) := 0;
    v_comision numeric(12,2) := 0;
    v_neto numeric(12,2) := 0;
    v_pagado numeric(12,2) := 0;
    v_pendiente numeric(12,2) := 0;
begin
    if v_self is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select m.negocio_id, m.porcentaje_comision
      into v_negocio, v_pct
      from public.miembros_negocio m
     where m.usuario_id = p_revendedora_id
       and m.rol = 'revendedor'
       and m.activo = true
     order by m.creado_en
     limit 1;

    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_revendedora');
    end if;

    if v_self <> p_revendedora_id
       and not public.es_admin_negocio(v_negocio)
       and not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    -- Fase 59 / A4: cuenta si la cargó ella o si la venta llegó por su link.
    select coalesce(sum(v.total), 0)
      into v_total
      from public.ventas v
     where v.negocio_id = v_negocio
       and (
           v.creado_por = p_revendedora_id
           or v.origen_ref = p_revendedora_id
       )
       and coalesce(v.estado, 'activa') <> 'cancelada';

    select coalesce(sum(l.monto_pagado_a_duena), 0)
      into v_pagado
      from public.liquidaciones_revendedoras l
     where l.negocio_id = v_negocio
       and l.revendedora_id = p_revendedora_id;

    v_comision := round(v_total * coalesce(v_pct, 0) / 100, 2);
    v_neto := round(greatest(0, v_total - v_comision), 2);
    v_pendiente := round(greatest(0, v_neto - v_pagado), 2);

    select coalesce(nullif(btrim(p.nombre), ''), nullif(split_part(coalesce(u.email, ''), '@', 1), ''), 'Revendedora'),
           u.email
      into v_nombre, v_email
      from auth.users u
      left join public.profiles p on p.id = u.id
     where u.id = p_revendedora_id;

    return jsonb_build_object(
        'ok', true,
        'revendedora_id', p_revendedora_id,
        'negocio_id', v_negocio,
        'nombre', coalesce(v_nombre, 'Revendedora'),
        'email', v_email,
        'porcentaje_comision', coalesce(v_pct, 0),
        'ventas_totales', v_total,
        'comision', v_comision,
        'monto_a_transferir', v_neto,
        'total_liquidado', v_pagado,
        'saldo_pendiente', v_pendiente
    );
end;
$fn$;

notify pgrst, 'reload schema';

commit;
