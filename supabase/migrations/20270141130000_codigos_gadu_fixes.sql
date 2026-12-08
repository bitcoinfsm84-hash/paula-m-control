-- ----------------------------------------------------------------------------
-- Fase 107 · Códigos GADU: correcciones de reutilización y Founder
--
-- * Reutilizar un código sincroniza plan_id y extiende expira_en 365 días.
-- * Rehabilitar extiende expira_en y protege a Founder antes de tocar el cupón.
-- * admin_codigo_gadu() permite mostrar el código existente sin generarlo.
--
-- Idempotente y aditiva. No borra datos ni ejecuta migraciones históricas.
-- ----------------------------------------------------------------------------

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
    if not public.es_superadmin() then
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
        -- El código es permanente por negocio, pero el plan puede cambiar:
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
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
    end if;

    if not exists (select 1 from public.negocios where id = p_negocio_id) then
        return jsonb_build_object('ok', false, 'motivo', 'negocio_invalido');
    end if;

    -- Founder: no se toca el cupón ni el ciclo.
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

    -- La rehabilitación ya aplicó el ciclo: el código queda consumido hasta
    -- la próxima rehabilitación mensual, que reutiliza el mismo código.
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
    if not public.es_superadmin() then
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

revoke all on function public.admin_generar_codigo_gadu(uuid, text) from public;
revoke all on function public.admin_generar_codigo_gadu(uuid, text) from anon;
grant execute on function public.admin_generar_codigo_gadu(uuid, text) to authenticated;

revoke all on function public.admin_rehabilitar_gadu(uuid, text) from public;
revoke all on function public.admin_rehabilitar_gadu(uuid, text) from anon;
grant execute on function public.admin_rehabilitar_gadu(uuid, text) to authenticated;

revoke all on function public.admin_codigo_gadu(uuid) from public;
revoke all on function public.admin_codigo_gadu(uuid) from anon;
grant execute on function public.admin_codigo_gadu(uuid) to authenticated;

notify pgrst, 'reload schema';
