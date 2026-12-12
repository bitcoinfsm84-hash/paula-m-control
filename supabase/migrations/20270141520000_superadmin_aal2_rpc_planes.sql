-- ============================================================================
-- FASE 118C — SUPERADMIN AAL2: RPC PLANES, CONTENIDO Y AUDITORÍA
-- ============================================================================
-- Requiere 20270141500000_superadmin_aal2_base.sql (helper + RLS).
-- No toca gastos_select_admin (excepción protegida).
-- ============================================================================

begin;

-- planes_periodos_admin (definición vigente: 20270123000000_planes_periodos.sql)
create or replace function public.planes_periodos_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_superadmin_aal2() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  return (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'plan_id', p.id,
          'nombre', p.nombre,
          'precios', coalesce(p.precios_periodos, '{}'::jsonb)
        )
        order by p.precio_usd asc, p.nombre asc
      ),
      '[]'::jsonb
    )
    from public.planes p
  );
end;
$$;

-- guardar_plan_periodos (definición vigente: 20270123000000_planes_periodos.sql)
create or replace function public.guardar_plan_periodos(
  p_plan_id uuid,
  p_precios jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clave text;
begin
  if not public.es_superadmin_aal2() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  if p_plan_id is null or not exists (
    select 1 from public.planes p where p.id = p_plan_id
  ) then
    raise exception 'plan_invalido' using errcode = '22023';
  end if;

  if p_precios is null or jsonb_typeof(p_precios) <> 'object' then
    raise exception 'precios_invalidos' using errcode = '22023';
  end if;

  for v_clave in select jsonb_object_keys(p_precios)
  loop
    if v_clave not in ('30', '90', '180', '365') then
      raise exception 'plazo_invalido' using errcode = '22023';
    end if;
    if coalesce((p_precios ->> v_clave)::numeric, 0) <= 0 then
      raise exception 'precio_invalido' using errcode = '22023';
    end if;
  end loop;

  if coalesce((p_precios ->> '30')::numeric, 0) <= 0
     or coalesce((p_precios ->> '90')::numeric, 0) <= 0
     or coalesce((p_precios ->> '180')::numeric, 0) <= 0
     or coalesce((p_precios ->> '365')::numeric, 0) <= 0
  then
    raise exception 'faltan_plazos' using errcode = '22023';
  end if;

  update public.planes
     set precios_periodos = p_precios,
         actualizado_en = timezone('utc'::text, now())
   where id = p_plan_id;
end;
$$;

-- planes_periodos_admin_v2 (definición vigente: 20270136000000_planes_usd_base.sql)
create or replace function public.planes_periodos_admin_v2()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_superadmin_aal2() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  return (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'plan_id', p.id,
          'nombre', p.nombre,
          'precio_base', p.precio_usd,
          'precio_usd_base', p.precio_base_usd,
          'precios', coalesce(p.precios_periodos, '{}'::jsonb),
          'descuentos', coalesce(p.descuentos_periodos, '{}'::jsonb),
          'activo', p.activo,
          'actualizado_en', p.actualizado_en,
          'plazos', (
            select coalesce(
                       jsonb_agg(
                           jsonb_build_object(
                               'dias', pp.dias,
                               'activo', pp.activo,
                               'orden', pp.orden
                           )
                           order by pp.orden, pp.dias
                       ),
                       '[]'::jsonb
                   )
              from public.planes_plazos pp
          )
        )
        order by p.precio_usd asc, p.nombre asc
      ),
      '[]'::jsonb
    )
    from public.planes p
  );
end;
$$;

-- guardar_plan_periodos_v2 (definición vigente: 20270136000000_planes_usd_base.sql)
create or replace function public.guardar_plan_periodos_v2(
  p_plan_id uuid,
  p_precio_base numeric,
  p_descuentos jsonb,
  p_precios jsonb,
  p_precio_base_usd numeric default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clave text;
begin
  if not public.es_superadmin_aal2() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  if p_plan_id is null or not exists (
    select 1 from public.planes p where p.id = p_plan_id
  ) then
    raise exception 'plan_invalido' using errcode = '22023';
  end if;

  if p_precio_base is null or p_precio_base <= 0 then
    raise exception 'precio_base_invalido' using errcode = '22023';
  end if;

  if p_precio_base_usd is not null
     and (p_precio_base_usd <= 0 or p_precio_base_usd > 100000)
  then
    raise exception 'precio_base_usd_invalido' using errcode = '22023';
  end if;

  if p_descuentos is null or jsonb_typeof(p_descuentos) <> 'object'
     or p_precios is null or jsonb_typeof(p_precios) <> 'object'
  then
    raise exception 'matriz_invalida' using errcode = '22023';
  end if;

  for v_clave in select jsonb_object_keys(p_descuentos)
  loop
    if not exists (
      select 1 from public.planes_plazos pp where pp.dias::text = v_clave
    ) then
      raise exception 'plazo_invalido' using errcode = '22023';
    end if;
    if coalesce((p_descuentos ->> v_clave)::numeric, -1) < 0
       or coalesce((p_descuentos ->> v_clave)::numeric, 101) > 100
    then
      raise exception 'descuento_invalido' using errcode = '22023';
    end if;
  end loop;

  for v_clave in select jsonb_object_keys(p_precios)
  loop
    if not exists (
      select 1 from public.planes_plazos pp where pp.dias::text = v_clave
    ) then
      raise exception 'plazo_invalido' using errcode = '22023';
    end if;
    if coalesce((p_precios ->> v_clave)::numeric, 0) <= 0 then
      raise exception 'precio_invalido' using errcode = '22023';
    end if;
  end loop;

  if not (p_precios ? '30' and p_descuentos ? '30') then
    raise exception 'faltan_plazos' using errcode = '22023';
  end if;

  if exists (
    select 1
      from public.planes_plazos pp
     where pp.activo
       and (
         not (p_precios ? pp.dias::text)
         or not (p_descuentos ? pp.dias::text)
       )
  ) then
    raise exception 'faltan_plazos' using errcode = '22023';
  end if;

  update public.planes
     set precio_usd = p_precio_base,
         precio_base_usd = coalesce(p_precio_base_usd, precio_base_usd),
         precios_periodos = p_precios,
         descuentos_periodos = p_descuentos,
         actualizado_en = timezone('utc'::text, now())
   where id = p_plan_id;
end;
$$;

-- admin_set_plazo (definición vigente: 20270134000000_planes_plazos.sql)
create or replace function public.admin_set_plazo(p_dias integer, p_activo boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.es_superadmin_aal2() then
    return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
  end if;

  if p_dias is null or p_dias < 7 or p_dias > 730 then
    return jsonb_build_object('ok', false, 'motivo', 'dias');
  end if;

  if not exists (select 1 from public.planes_plazos pp where pp.dias = p_dias) then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;

  -- El plazo base (30 dÃ­as) no se apaga: la landing necesita el mensual.
  if p_dias = 30 and p_activo = false then
    return jsonb_build_object('ok', false, 'motivo', 'base');
  end if;

  update public.planes_plazos
     set activo = coalesce(p_activo, true)
   where dias = p_dias;

  return jsonb_build_object('ok', true, 'dias', p_dias, 'activo', coalesce(p_activo, true));
end;
$$;

-- admin_agregar_plazo (definición vigente: 20270134000000_planes_plazos.sql)
create or replace function public.admin_agregar_plazo(p_dias integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_orden integer;
begin
  if not public.es_superadmin_aal2() then
    return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
  end if;

  if p_dias is null or p_dias < 7 or p_dias > 730 then
    return jsonb_build_object('ok', false, 'motivo', 'dias');
  end if;

  if exists (select 1 from public.planes_plazos pp where pp.dias = p_dias) then
    return jsonb_build_object('ok', false, 'motivo', 'existe');
  end if;

  select coalesce(max(pp.orden), 0) + 1 into v_orden
    from public.planes_plazos pp;

  insert into public.planes_plazos (dias, activo, orden)
  values (p_dias, true, v_orden);

  return jsonb_build_object('ok', true, 'dias', p_dias);
end;
$$;

-- admin_editar_plazo (definición vigente: 20270134000000_planes_plazos.sql)
create or replace function public.admin_editar_plazo(p_dias_viejo integer, p_dias_nuevo integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.es_superadmin_aal2() then
    return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
  end if;

  if p_dias_viejo is null or p_dias_nuevo is null
     or p_dias_nuevo < 7 or p_dias_nuevo > 730 then
    return jsonb_build_object('ok', false, 'motivo', 'dias');
  end if;

  if p_dias_viejo = 30 then
    return jsonb_build_object('ok', false, 'motivo', 'base');
  end if;

  if not exists (select 1 from public.planes_plazos pp where pp.dias = p_dias_viejo) then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;

  if p_dias_viejo <> p_dias_nuevo
     and exists (select 1 from public.planes_plazos pp where pp.dias = p_dias_nuevo)
  then
    return jsonb_build_object('ok', false, 'motivo', 'existe');
  end if;

  update public.planes_plazos
     set dias = p_dias_nuevo
   where dias = p_dias_viejo;

  update public.planes p
     set precios_periodos = case
           when p.precios_periodos ? (p_dias_viejo::text)
             then (p.precios_periodos - (p_dias_viejo::text))
               || jsonb_build_object(
                    p_dias_nuevo::text,
                    p.precios_periodos -> (p_dias_viejo::text)
                  )
           else p.precios_periodos
         end,
         descuentos_periodos = case
           when p.descuentos_periodos ? (p_dias_viejo::text)
             then (p.descuentos_periodos - (p_dias_viejo::text))
               || jsonb_build_object(
                    p_dias_nuevo::text,
                    p.descuentos_periodos -> (p_dias_viejo::text)
                  )
           else p.descuentos_periodos
         end
   where (p.precios_periodos ? (p_dias_viejo::text))
      or (p.descuentos_periodos ? (p_dias_viejo::text));

  return jsonb_build_object('ok', true, 'dias', p_dias_nuevo);
end;
$$;

-- admin_eliminar_plazo (definición vigente: 20270134000000_planes_plazos.sql)
create or replace function public.admin_eliminar_plazo(p_dias integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total integer;
begin
  if not public.es_superadmin_aal2() then
    return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
  end if;

  if p_dias = 30 then
    return jsonb_build_object('ok', false, 'motivo', 'base');
  end if;

  if not exists (select 1 from public.planes_plazos pp where pp.dias = p_dias) then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;

  select count(*) into v_total from public.planes_plazos pp;
  if v_total <= 1 then
    return jsonb_build_object('ok', false, 'motivo', 'ultimo');
  end if;

  delete from public.planes_plazos where dias = p_dias;

  update public.planes p
     set precios_periodos = p.precios_periodos - (p_dias::text),
         descuentos_periodos = p.descuentos_periodos - (p_dias::text)
   where (p.precios_periodos ? p_dias::text)
      or (p.descuentos_periodos ? p_dias::text);

  return jsonb_build_object('ok', true, 'dias', p_dias);
end;
$$;

-- admin_eliminar_plan (definición vigente: 20270134000000_planes_plazos.sql)
create or replace function public.admin_eliminar_plan(p_plan_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total integer;
begin
  if not public.es_superadmin_aal2() then
    return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
  end if;

  if p_plan_id is null or not exists (
    select 1 from public.planes p where p.id = p_plan_id
  ) then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;

  if exists (
    select 1 from public.suscripciones s where s.plan_id = p_plan_id
  ) then
    return jsonb_build_object('ok', false, 'motivo', 'con_suscripciones');
  end if;

  select count(*) into v_total from public.planes p;
  if v_total <= 1 then
    return jsonb_build_object('ok', false, 'motivo', 'ultimo');
  end if;

  delete from public.planes where id = p_plan_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- admin_generar_cupon (definición vigente: 20261212000000_tools_saas.sql)
create or replace function public.admin_generar_cupon(
    p_dias int,
    p_monto numeric default 0,
    p_usos int default 1
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_codigo text;
    v_id uuid;
    v_intentos int := 0;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;
    if p_dias is null or p_dias <= 0 then
        return jsonb_build_object('ok', false, 'motivo', 'dias_invalidos');
    end if;
    if p_monto is null or p_monto < 0 then
        return jsonb_build_object('ok', false, 'motivo', 'monto_invalido');
    end if;
    if p_usos is null or p_usos <= 0 then
        return jsonb_build_object('ok', false, 'motivo', 'usos_invalidos');
    end if;

    while v_id is null and v_intentos < 8 loop
        v_intentos := v_intentos + 1;
        v_codigo := 'PROMO-' || p_dias || 'D-' ||
            upper(substr(md5(random()::text), 1, 6));
        begin
            insert into public.cupones_prepago
                (codigo, dias_duracion, monto_saldo, usos_totales, usos_restantes, activo)
            values
                (v_codigo, p_dias, p_monto, p_usos, p_usos, true)
            returning id into v_id;
        exception when unique_violation then
            v_id := null;
        end;
    end loop;

    if v_id is null then
        return jsonb_build_object('ok', false, 'motivo', 'error');
    end if;

    return jsonb_build_object(
        'ok', true,
        'id', v_id,
        'codigo', v_codigo,
        'dias_duracion', p_dias,
        'monto_saldo', p_monto,
        'usos_totales', p_usos,
        'usos_restantes', p_usos
    );
end;
$fn$;

-- admin_generar_cupon_plan (definición vigente: 20270125000000_cupones_con_plan.sql)
create or replace function public.admin_generar_cupon_plan(
  p_dias int,
  p_monto numeric,
  p_usos int,
  p_plan_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_codigo text;
  v_id uuid;
  v_intentos int := 0;
  v_plan public.planes%rowtype;
begin
  if not public.es_superadmin_aal2() then
    return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
  end if;
  if p_dias is null or p_dias <= 0 then
    return jsonb_build_object('ok', false, 'motivo', 'dias_invalidos');
  end if;
  if p_monto is null or p_monto < 0 then
    return jsonb_build_object('ok', false, 'motivo', 'monto_invalido');
  end if;
  if p_usos is null or p_usos <= 0 then
    return jsonb_build_object('ok', false, 'motivo', 'usos_invalidos');
  end if;

  if p_plan_id is not null then
    select * into v_plan
      from public.planes p
     where p.id = p_plan_id
       and coalesce(p.activo, true) = true;
    if not found then
      return jsonb_build_object('ok', false, 'motivo', 'plan_invalido');
    end if;
  end if;

  while v_id is null and v_intentos < 8 loop
    v_intentos := v_intentos + 1;
    v_codigo := 'PROMO-' || p_dias || 'D-' ||
      upper(substr(md5(random()::text), 1, 6));
    begin
      insert into public.cupones_prepago
        (codigo, dias_duracion, monto_saldo, usos_totales, usos_restantes, activo, plan_id)
      values
        (v_codigo, p_dias, p_monto, p_usos, p_usos, true, p_plan_id)
      returning id into v_id;
    exception when unique_violation then
      v_id := null;
    end;
  end loop;

  if v_id is null then
    return jsonb_build_object('ok', false, 'motivo', 'error');
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'codigo', v_codigo,
    'dias_duracion', p_dias,
    'monto_saldo', p_monto,
    'usos_totales', p_usos,
    'usos_restantes', p_usos,
    'plan_id', p_plan_id,
    'plan_nombre', v_plan.nombre
  );
end;
$$;

-- admin_guardar_configuracion_cobro (definición vigente: 20270141160000_paywall_negocios_alias.sql)
create or replace function public.admin_guardar_configuracion_cobro(
    p_alias text,
    p_cbu text,
    p_whatsapp text,
    p_mensaje text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    insert into public.configuracion_plataforma (
        id, alias_pago, cbu, whatsapp_cobro, mensaje_activacion,
        actualizado_por, actualizado_en
    ) values (
        true,
        nullif(left(btrim(coalesce(p_alias, '')), 120), ''),
        nullif(left(btrim(coalesce(p_cbu, '')), 40), ''),
        nullif(left(btrim(coalesce(p_whatsapp, '')), 40), ''),
        nullif(left(btrim(coalesce(p_mensaje, '')), 500), ''),
        auth.uid(),
        timezone('utc'::text, now())
    )
    on conflict (id) do update
       set alias_pago = excluded.alias_pago,
           cbu = excluded.cbu,
           whatsapp_cobro = excluded.whatsapp_cobro,
           mensaje_activacion = excluded.mensaje_activacion,
           actualizado_por = excluded.actualizado_por,
           actualizado_en = excluded.actualizado_en;

    return jsonb_build_object('ok', true);
end;
$fn$;

-- admin_generar_codigo_gadu (definición vigente: 20270141130000_codigos_gadu_fixes.sql)
create or replace function public.admin_generar_codigo_gadu(
    p_negocio_id uuid,
    p_plan_codigo text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_plan     public.planes%rowtype;
    v_codigo   text;
    v_existente public.cupones_prepago%rowtype;
    v_id       uuid;
    v_intentos integer := 0;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;
    if not exists (select 1 from public.negocios where id = p_negocio_id) then
        return jsonb_build_object('ok', false, 'motivo', 'negocio_invalido');
    end if;

    select p.* into v_plan
      from public.planes p
     where p.codigo = lower(btrim(coalesce(p_plan_codigo, '')))
       and coalesce(p.activo, true) = true;
    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'plan_invalido');
    end if;

    select * into v_existente
      from public.cupones_prepago
     where negocio_id = p_negocio_id
       and codigo like 'GADU-%'
     order by creado_en desc
     limit 1;

    if found then
        -- El cÃ³digo es permanente por negocio, pero el plan puede cambiar:
        -- sincronizarlo y renovar su vencimiento al reutilizarlo.
        update public.cupones_prepago
           set plan_id = v_plan.id,
               expira_en = greatest(
                   coalesce(expira_en, timezone('utc'::text, now())),
                   timezone('utc'::text, now()) + interval '365 days'
               )
         where id = v_existente.id;

        return jsonb_build_object(
            'ok', true,
            'codigo', v_existente.codigo,
            'reutilizado', true,
            'plan_nombre', v_plan.nombre,
            'plan_id', v_plan.id,
            'plan_codigo', v_plan.codigo
        );
    end if;

    while v_id is null and v_intentos < 12 loop
        v_intentos := v_intentos + 1;
        v_codigo := public.generar_codigo_gadu();
        begin
            insert into public.cupones_prepago (
                codigo, dias_duracion, monto_saldo, usos_totales,
                usos_restantes, activo, plan_id, negocio_id,
                expira_en, fecha_ancla
            ) values (
                v_codigo, 30, 0, 1, 1, true, v_plan.id, p_negocio_id,
                timezone('utc'::text, now()) + interval '365 days',
                timezone('utc'::text, now())
            )
            returning id into v_id;
        exception when unique_violation then
            v_id := null;
        end;
    end loop;

    if v_id is null then
        return jsonb_build_object('ok', false, 'motivo', 'error_generacion');
    end if;

    return jsonb_build_object(
        'ok', true,
        'codigo', v_codigo,
        'reutilizado', false,
        'plan_nombre', v_plan.nombre,
        'plan_id', v_plan.id,
        'plan_codigo', v_plan.codigo
    );
end;
$fn$;

-- admin_rehabilitar_gadu (definición vigente: 20270141130000_codigos_gadu_fixes.sql)
create or replace function public.admin_rehabilitar_gadu(
    p_negocio_id uuid,
    p_plan_codigo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_gen      jsonb;
    v_cupon    public.cupones_prepago%rowtype;
    v_plan     public.planes%rowtype;
    v_result   jsonb;
    v_codigo_plan text;
    v_susc     public.suscripciones%rowtype;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if not exists (select 1 from public.negocios where id = p_negocio_id) then
        return jsonb_build_object('ok', false, 'motivo', 'negocio_invalido');
    end if;

    -- Founder: no se toca el cupÃ³n ni el ciclo.
    select * into v_susc
      from public.f4_asegurar_suscripcion(p_negocio_id);
    if coalesce(v_susc.es_lifetime, false) then
        return jsonb_build_object(
            'ok', true,
            'motivo', 'es_founder',
            'es_lifetime', true
        );
    end if;

    select * into v_cupon
      from public.cupones_prepago
     where negocio_id = p_negocio_id
       and codigo like 'GADU-%'
     order by creado_en desc
     limit 1;

    if not found then
        v_codigo_plan := coalesce(nullif(btrim(p_plan_codigo), ''), 'pro');
        v_gen := public.admin_generar_codigo_gadu(p_negocio_id, v_codigo_plan);
        if coalesce((v_gen->>'ok')::boolean, false) is false then
            return v_gen;
        end if;
        select * into v_cupon
          from public.cupones_prepago
         where negocio_id = p_negocio_id
           and codigo like 'GADU-%'
         order by creado_en desc
         limit 1;
    end if;

    v_codigo_plan := coalesce(
        nullif(btrim(p_plan_codigo), ''),
        (select p.codigo from public.planes p where p.id = v_cupon.plan_id),
        'pro'
    );

    select p.* into v_plan
      from public.planes p
     where p.codigo = lower(v_codigo_plan)
       and coalesce(p.activo, true) = true;
    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'plan_invalido');
    end if;

    update public.cupones_prepago
       set usos_restantes = 1,
           usos_totales = 1,
           activo = true,
           plan_id = v_plan.id,
           expira_en = greatest(
               coalesce(expira_en, timezone('utc'::text, now())),
               timezone('utc'::text, now()) + interval '365 days'
           )
     where id = v_cupon.id;

    v_result := public.f_gadu_activar_ciclo(p_negocio_id, v_cupon.id);
    if coalesce((v_result->>'ok')::boolean, false) is false then
        return v_result;
    end if;

    -- La rehabilitaciÃ³n ya aplicÃ³ el ciclo: el cÃ³digo queda consumido hasta
    -- la prÃ³xima rehabilitaciÃ³n mensual, que reutiliza el mismo cÃ³digo.
    update public.cupones_prepago
       set usos_restantes = 0,
           activo = false
     where id = v_cupon.id;

    return v_result || jsonb_build_object(
        'codigo', v_cupon.codigo,
        'plan_nombre', v_plan.nombre
    );
end;
$fn$;

-- admin_codigo_gadu (definición vigente: 20270141130000_codigos_gadu_fixes.sql)
create or replace function public.admin_codigo_gadu(p_negocio_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_cupon public.cupones_prepago%rowtype;
    v_plan  public.planes%rowtype;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    select * into v_cupon
      from public.cupones_prepago c
     where c.negocio_id = p_negocio_id
       and upper(c.codigo) like 'GADU-%'
     order by c.creado_en desc
     limit 1;

    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_existe');
    end if;

    select * into v_plan
      from public.planes p
     where p.id = v_cupon.plan_id;

    return jsonb_build_object(
        'ok', true,
        'codigo', v_cupon.codigo,
        'reutilizado', true,
        'plan_id', v_cupon.plan_id,
        'plan_codigo', v_plan.codigo,
        'plan_nombre', v_plan.nombre,
        'expira_en', v_cupon.expira_en,
        'activo', v_cupon.activo,
        'usos_restantes', v_cupon.usos_restantes
    );
end;
$fn$;

-- contenido_landing_admin (definición vigente: 20270122000000_contenido_landing.sql)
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
  if not public.es_superadmin_aal2() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  return query
    select c.youtube_url, c.youtube_video_id, c.actualizado_en
    from public.contenido_landing c
    where c.id = 1;
end;
$$;

-- guardar_contenido_landing (definición vigente: 20270122000000_contenido_landing.sql)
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
  if not public.es_superadmin_aal2() then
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

-- guardar_videos_landing (definición vigente: 20270128000000_videos_landing.sql)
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
  if not public.es_superadmin_aal2() then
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

-- admin_metricas_saas (definición vigente: 20270141190000_metricas_contador_publico.sql)
create or replace function public.admin_metricas_saas()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_mrr       numeric;
    v_total     bigint;
    v_activos   bigint;
    v_trial     bigint;
    v_vencidos  bigint;
    v_ventas    bigint;
    v_clientes  bigint;
    v_productos bigint;
    v_planes    jsonb;
    v_tramos    jsonb;
    v_founders  bigint;
    v_founders_activos bigint;
begin
    if not public.es_superadmin_aal2() then
        raise exception 'Solo el superadmin puede consultar las mÃ©tricas SaaS'
            using errcode = '42501';
    end if;

    if to_regclass('public.planes') is null
       or to_regclass('public.suscripciones') is null then
        raise exception 'Faltan las tablas public.planes y/o public.suscripciones'
            using errcode = '42P01';
    end if;

    if to_regclass('public.pro_cupos') is null then
        raise exception 'Falta public.pro_cupos: aplicÃ¡ la fase 111 antes de la 113'
            using errcode = '42P01';
    end if;

    -- MRR: precio pactado real; legacy sin snapshot cae al precio de lista.
    select coalesce(sum(coalesce(s.precio_pactado_ars, p.precio_usd)), 0)
      into v_mrr
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.estado = 'activo'
       and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
       and not s.es_lifetime;

    select count(*) into v_total from public.negocios;

    select count(*)
      into v_activos
      from public.suscripciones s
     where s.estado = 'activo'
       and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
       and not s.es_lifetime;

    select count(*)
      into v_trial
      from public.suscripciones s
     where s.estado = 'trial'
       and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
       and not s.es_lifetime;

    select count(*)
      into v_founders
      from public.suscripciones s
     where s.es_lifetime;

    select count(*)
      into v_founders_activos
      from public.suscripciones s
     where s.es_lifetime
       and exists (
           select 1
             from public.miembros_negocio m
            where m.negocio_id = s.negocio_id
              and m.activo
       );

    v_vencidos := greatest(0, v_total - v_activos - v_trial - v_founders);

    select count(*) into v_ventas    from public.ventas;
    select count(*) into v_clientes  from public.clientes;
    select count(*) into v_productos from public.productos;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'nombre',     t.nombre,
                       'precio_usd', t.precio_usd,
                       'negocios',   t.negocios,
                       'mrr_usd',    t.mrr_usd
                   )
                   order by t.precio_usd desc, t.nombre
               ),
               '[]'::jsonb
           )
      into v_planes
      from (
          select p.nombre,
                 p.precio_usd,
                 count(*) as negocios,
                 coalesce(sum(coalesce(s.precio_pactado_ars, p.precio_usd)), 0) as mrr_usd
            from public.suscripciones s
            join public.planes p on p.id = s.plan_id
           where s.estado = 'activo'
             and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
             and not s.es_lifetime
           group by p.id, p.nombre, p.precio_usd
      ) t;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'tramo', x.tramo,
                       'etiqueta', x.etiqueta,
                       'cupos', x.cupos,
                       'mrr_ars', x.mrr_ars
                   )
                   order by x.tramo
               ),
               '[]'::jsonb
           )
      into v_tramos
      from (
          select c.tramo,
                 t.etiqueta,
                 count(*) as cupos,
                 coalesce(sum(c.precio_ars), 0) as mrr_ars
            from public.pro_cupos c
            join public.pro_tramos t on t.tramo = c.tramo
            join public.suscripciones s on s.negocio_id = c.negocio_id
            join public.planes p on p.id = s.plan_id and p.codigo = 'pro'
           where c.estado = 'activo'
             and s.estado = 'activo'
             and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
             and not s.es_lifetime
           group by c.tramo, t.etiqueta
      ) x;

    return jsonb_build_object(
        'mrr_usd',           coalesce(v_mrr, 0),
        'mrr_ars',           coalesce(v_mrr, 0),
        'negocios_total',    v_total,
        'negocios_activos',  v_activos,
        'negocios_trial',    v_trial,
        'negocios_vencidos', v_vencidos,
        'founders_total',    coalesce(v_founders, 0),
        'founders_activos',  coalesce(v_founders_activos, 0),
        'ventas_total',      v_ventas,
        'clientes_total',    v_clientes,
        'productos_total',   v_productos,
        'planes',            v_planes,
        'por_tramo',         v_tramos
    );
end;
$fn$;

-- admin_actividad_reciente (definición vigente: 20261209000000_actividad_superadmin.sql)
create or replace function public.admin_actividad_reciente(p_limit int default 6)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_limit int := greatest(1, least(coalesce(p_limit, 6), 20));
    v_eventos jsonb;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin', 'eventos', '[]'::jsonb);
    end if;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', e.id,
                'tipo', e.tipo,
                'titulo', e.titulo,
                'detalle', e.detalle,
                'monto', e.monto,
                'fecha', e.fecha
            )
            order by e.fecha desc
        ),
        '[]'::jsonb
    )
      into v_eventos
      from (
          select n.id, 'negocio'::text as tipo,
                 n.nombre_negocio as titulo,
                 'Nuevo negocio registrado'::text as detalle,
                 null::numeric as monto,
                 n.creado_en as fecha
            from public.negocios n
          union all
          select b.id,
                 'billetera'::text as tipo,
                 coalesce(n.nombre_negocio, 'Negocio') as titulo,
                 case b.tipo
                     when 'recarga' then 'Recarga de billetera'
                     else 'Movimiento de billetera'
                 end as detalle,
                 b.monto,
                 b.creado_en as fecha
            from public.billetera_movimientos b
            left join public.negocios n on n.id = b.negocio_id
          union all
          select v.id,
                 'venta'::text as tipo,
                 coalesce(n.nombre_negocio, 'Negocio') as titulo,
                 'Venta procesada'::text as detalle,
                 v.total,
                 v.created_at as fecha
            from public.ventas v
            left join public.negocios n on n.id = v.negocio_id
         order by fecha desc
         limit v_limit
      ) e;

    return jsonb_build_object('ok', true, 'eventos', v_eventos);
end;
$fn$;

-- admin_negocios_salud (definición vigente: 20261210000000_salud_negocios.sql)
create or replace function public.admin_negocios_salud()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_negocios jsonb;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin', 'negocios', '[]'::jsonb);
    end if;

    select jsonb_agg(
               jsonb_build_object(
                   'negocio_id', n.id,
                   'ultima_actividad',
                   greatest(
                       n.creado_en,
                       coalesce(
                           (select max(v.created_at::timestamptz)
                              from public.ventas v
                             where v.negocio_id = n.id),
                           n.creado_en
                       ),
                       coalesce(
                           (select max(b.creado_en)
                              from public.billetera_movimientos b
                             where b.negocio_id = n.id),
                           n.creado_en
                       )
                   )
               )
               order by n.creado_en, n.id
           )
      into v_negocios
      from public.negocios n;

    return jsonb_build_object('ok', true, 'negocios', coalesce(v_negocios, '[]'::jsonb));
end;
$fn$;

-- admin_novedades (definición vigente: 20270133000000_notificaciones_auditoria.sql)
create or replace function public.admin_novedades(p_dias integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_dias  integer := greatest(1, least(coalesce(p_dias, 7), 365));
    v_desde timestamptz := timezone('utc', now()) - make_interval(days => v_dias);
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    return jsonb_build_object(
        'ok', true,
        'dias', v_dias,
        'negocios', (
            select count(*) from public.negocios n where n.creado_en >= v_desde
        ),
        'usuarios', (
            select count(*)
              from public.audit_log a
             where a.accion = 'usuario_alta'
               and a.creado_en >= v_desde
        ),
        'empleadas', (
            select count(*)
              from public.miembros_negocio m
             where m.rol = 'empleado'
               and m.activo
               and m.creado_en >= v_desde
        ),
        'revendedoras', (
            select count(*)
              from public.miembros_negocio m
             where m.rol = 'revendedor'
               and m.activo
               and m.creado_en >= v_desde
        ),
        'leads_nuevos', (
            select count(*)
              from public.solicitudes_acceso s
             where s.creado_en >= v_desde
        ),
        'leads_pendientes', (
            select count(*)
              from public.solicitudes_acceso s
             where s.estado = 'nuevo'
        ),
        'leads_convertidos', (
            select count(*)
              from public.solicitudes_acceso s
             where s.estado = 'convertido'
               and s.actualizado_en >= v_desde
        ),
        'ultimos', (
            select coalesce(
                       jsonb_agg(
                           jsonb_build_object(
                               'id', u.id,
                               'accion', u.accion,
                               'entidad_email', u.entidad_email,
                               'creado_en', u.creado_en
                           )
                           order by u.creado_en desc, u.id desc
                       ),
                       '[]'::jsonb
                   )
              from (
                  select a.id, a.accion, a.entidad_email, a.creado_en
                    from public.audit_log a
                   order by a.creado_en desc, a.id desc
                   limit 5
              ) u
        )
    );
end;
$fn$;

-- admin_auditoria (definición vigente: 20270133000000_notificaciones_auditoria.sql)
create or replace function public.admin_auditoria(
    p_accion   text default null,
    p_texto    text default null,
    p_limit    integer default 50,
    p_antes_de bigint default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_limit  integer := greatest(1, least(coalesce(p_limit, 50), 100));
    v_texto  text := nullif(
        regexp_replace(coalesce(p_texto, ''), '[%_(),*''";]', '', 'g'),
        ''
    );
    v_hay    boolean;
    v_filas  jsonb;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    select count(*) > v_limit
      into v_hay
      from (
          select a.id
            from public.audit_log a
           where (p_accion is null or p_accion = '' or a.accion = p_accion)
             and (p_antes_de is null or a.id < p_antes_de)
             and (
                 v_texto is null
                 or a.entidad_email ilike v_texto || '%'
                 or a.actor_email ilike v_texto || '%'
                 or a.accion ilike v_texto || '%'
                 or a.entidad ilike v_texto || '%'
             )
           order by a.id desc
           limit v_limit + 1
      ) x;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'id', t.id,
                       'creado_en', t.creado_en,
                       'actor_email', t.actor_email,
                       'accion', t.accion,
                       'entidad', t.entidad,
                       'entidad_email', t.entidad_email,
                       'app_id', t.app_id,
                       'detalle', t.detalle
                   )
                   order by t.id desc
               ),
               '[]'::jsonb
           )
      into v_filas
      from (
          select a.id, a.creado_en, a.actor_email, a.accion, a.entidad,
                 a.entidad_email, a.app_id, a.detalle
            from public.audit_log a
           where (p_accion is null or p_accion = '' or a.accion = p_accion)
             and (p_antes_de is null or a.id < p_antes_de)
             and (
                 v_texto is null
                 or a.entidad_email ilike v_texto || '%'
                 or a.actor_email ilike v_texto || '%'
                 or a.accion ilike v_texto || '%'
                 or a.entidad ilike v_texto || '%'
             )
           order by a.id desc
           limit v_limit
      ) t;

    return jsonb_build_object('ok', true, 'eventos', v_filas, 'hay_mas', v_hay);
end;
$fn$;

-- resumen_cuenta (definición vigente: 20270133000000_notificaciones_auditoria.sql)
create or replace function public.resumen_cuenta(target uuid, motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_resultado      jsonb;
    v_email          text;
    v_creado         timestamptz;
    v_nombre         text;
    v_negocio_id     uuid;
    v_negocio_nombre text;
    v_rol            text;
begin
    if not public.es_superadmin_aal2() then
        raise exception 'Solo un superadmin puede ver el resumen de una cuenta'
            using errcode = '42501';
    end if;

    if motivo is null or length(btrim(motivo)) < 3 then
        raise exception 'IndicÃ¡ un motivo (mÃ­nimo 3 caracteres) para ver esta cuenta'
            using errcode = '22023';
    end if;

    select u.email, u.created_at
      into v_email, v_creado
      from auth.users u
     where u.id = target;

    if v_email is null then
        raise exception 'No encontramos esa cuenta' using errcode = 'P0002';
    end if;

    select p.nombre into v_nombre
      from public.profiles p
     where p.id = target;

    select n.id, n.nombre_negocio
      into v_negocio_id, v_negocio_nombre
      from public.negocios n
     where n.dueno_id = target
     order by n.creado_en, n.id
     limit 1;

    if v_negocio_id is not null then
        v_rol := 'admin';
    else
        select m.negocio_id, n.nombre_negocio, m.rol
          into v_negocio_id, v_negocio_nombre, v_rol
          from public.miembros_negocio m
          join public.negocios n on n.id = m.negocio_id
         where m.usuario_id = target
           and m.activo
         order by m.creado_en, m.id
         limit 1;
    end if;

    select jsonb_build_object(
        'user_id', target,
        'email', v_email,
        'nombre', coalesce(
            nullif(btrim(v_nombre), ''),
            nullif(split_part(v_email, '@', 1), '')
        ),
        'negocio_nombre', v_negocio_nombre,
        'rol', v_rol,
        'app_id', null,
        'creado_en', v_creado,
        'clientes', (
            select count(*) from public.clientes c where c.negocio_id = v_negocio_id
        ),
        'productos', (
            select count(*) from public.productos p where p.negocio_id = v_negocio_id
        ),
        'ventas', (
            select count(*) from public.ventas v where v.negocio_id = v_negocio_id
        ),
        'cuotas', (
            select count(*) from public.cuotas q where q.negocio_id = v_negocio_id
        ),
        'pagos', (
            select count(*) from public.pagos g where g.negocio_id = v_negocio_id
        ),
        'cierres', (
            select count(*) from public.cash_closures cc where cc.negocio_id = v_negocio_id
        )
    ) into v_resultado;

    insert into public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
    ) values (
        auth.uid(),
        (select email from auth.users where id = auth.uid()),
        'soporte_ver_cuenta',
        'usuarios',
        target::text,
        v_email,
        jsonb_build_object('motivo', btrim(motivo))
    );

    return v_resultado;
end;
$fn$;

-- purgar_auditoria (definición vigente: 20270133000000_notificaciones_auditoria.sql)
create or replace function public.purgar_auditoria(p_dias integer default 365)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_dias     integer := greatest(90, least(coalesce(p_dias, 365), 3650));
    v_borrados integer;
begin
    if not public.es_superadmin_aal2() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    delete from public.audit_log a
     where a.creado_en < timezone('utc', now()) - make_interval(days => v_dias);

    get diagnostics v_borrados = row_count;

    return jsonb_build_object(
        'ok', true,
        'dias', v_dias,
        'borrados', v_borrados
    );
end;
$fn$;

notify pgrst, 'reload schema';

commit;
