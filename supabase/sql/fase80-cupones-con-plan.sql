-- ============================================================================
-- Fase 80 · Códigos prepago que activan plan y plazo
--
-- Un código puede llevar `plan_id` (opcional). Al canjearlo:
--   * suma los días y el saldo de siempre;
--   * si trae plan, cambia la suscripción a ese plan;
--   * no toca una licencia Founder.
--
-- Se agrega una RPC nueva (`admin_generar_cupon_plan`) para no romper la
-- anterior. Idempotente.
-- ============================================================================

alter table public.cupones_prepago
  add column if not exists plan_id uuid references public.planes(id) on delete set null;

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
  if not public.es_superadmin() then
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

revoke all on function public.admin_generar_cupon_plan(int, numeric, int, uuid) from public;
grant execute on function public.admin_generar_cupon_plan(int, numeric, int, uuid) to authenticated;

-- Canje: mismos días/saldo, y además activa el plan del código si lo trae.
create or replace function public.canjear_cupon_prepago(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_negocio uuid;
  v_cupon public.cupones_prepago%rowtype;
  v_susc public.suscripciones%rowtype;
  v_plan_nombre text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
  end if;

  select * into v_cupon
    from public.cupones_prepago c
   where upper(btrim(c.codigo)) = upper(btrim(coalesce(p_codigo, '')))
   for update;

  if not found or not v_cupon.activo or v_cupon.usos_restantes <= 0 then
    return jsonb_build_object('ok', false, 'motivo', 'codigo_invalido');
  end if;

  v_negocio := public.f4_negocio_del_usuario();
  if v_negocio is null then
    return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
  end if;

  v_susc := public.f4_asegurar_suscripcion(v_negocio);

  update public.cupones_prepago c
     set usos_restantes = c.usos_restantes - 1,
         activo = case when c.usos_restantes - 1 <= 0 then false else c.activo end
   where c.id = v_cupon.id;

  update public.suscripciones s
     set saldo_disponible = s.saldo_disponible + v_cupon.monto_saldo,
         estado = 'activo',
         plan_id = case
           when coalesce(s.es_lifetime, false) then s.plan_id
           else coalesce(v_cupon.plan_id, s.plan_id)
         end,
         fecha_inicio = coalesce(s.fecha_inicio, timezone('utc'::text, now())),
         fecha_vencimiento = greatest(
             coalesce(s.fecha_vencimiento, timezone('utc'::text, now())),
             timezone('utc'::text, now())
         ) + (v_cupon.dias_duracion || ' days')::interval,
         actualizado_en = timezone('utc'::text, now())
   where s.id = v_susc.id
   returning * into v_susc;

  if v_cupon.plan_id is not null then
    select p.nombre into v_plan_nombre
      from public.planes p
     where p.id = v_cupon.plan_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'motivo', 'canjeado',
    'dias_agregados', v_cupon.dias_duracion,
    'monto_agregado', v_cupon.monto_saldo,
    'saldo_disponible', v_susc.saldo_disponible,
    'fecha_vencimiento', v_susc.fecha_vencimiento,
    'es_lifetime', v_susc.es_lifetime,
    'plan_id', v_susc.plan_id,
    'plan_nombre', v_plan_nombre
  );
end;
$$;

revoke all on function public.canjear_cupon_prepago(text) from public;
grant execute on function public.canjear_cupon_prepago(text) to authenticated;

comment on column public.cupones_prepago.plan_id is
  'Plan que activa el código al canjearse (null = solo suma días/saldo).';

notify pgrst, 'reload schema';
