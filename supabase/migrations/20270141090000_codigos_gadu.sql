-- ============================================================================
-- Fase 102 · Códigos GADU, ciclo visible 30 días / real 40 días
--
-- Extiende el motor existente de `cupones_prepago`:
--   - códigos GADU-XXXXXXX sin caracteres ambiguos;
--   - código permanente por negocio, reutilizable mes a mes;
--   - ciclo 30 días visibles + 10 días de gracia (40 reales);
--   - renovación sin acumular días libres;
--   - Founder no se toca;
--   - sincroniza negocios.plan_codigo / plan_pro.
--
-- Los códigos PROMO-... existentes siguen funcionando.
-- Idempotente.
-- ============================================================================

begin;

alter table public.cupones_prepago
    add column if not exists negocio_id uuid references public.negocios(id) on delete cascade,
    add column if not exists expira_en timestamptz,
    add column if not exists fecha_ancla timestamptz,
    add column if not exists inicio_ciclo timestamptz,
    add column if not exists visible_hasta timestamptz,
    add column if not exists corte_real timestamptz;

alter table public.suscripciones
    add column if not exists fecha_visible_hasta timestamptz;

comment on column public.cupones_prepago.negocio_id is
    'Código GADU atado al negocio; null en los códigos PROMO históricos.';
comment on column public.cupones_prepago.expira_en is
    'Vencimiento del código (no del ciclo de suscripción).';
comment on column public.suscripciones.fecha_visible_hasta is
    'Fin de los 30 días visibles; fecha_vencimiento sigue siendo el corte real de 40 días.';

-- Compatibilidad: para filas viejas, la fecha visible es la que ya mostraba la app.
update public.suscripciones
   set fecha_visible_hasta = fecha_vencimiento
 where fecha_visible_hasta is null;

-- ----------------------------------------------------------------------------
-- 1. Generador de códigos seguros: 7 caracteres, sin 0/O/1/I.
-- ----------------------------------------------------------------------------
create or replace function public.generar_codigo_gadu()
returns text
language plpgsql
as $fn$
declare
    v_alfa text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    v_codigo text := 'GADU-';
begin
    for i in 1..7 loop
        v_codigo := v_codigo ||
            substr(v_alfa, 1 + floor(random() * length(v_alfa))::integer, 1);
    end loop;
    return v_codigo;
end;
$fn$;

revoke all on function public.generar_codigo_gadu() from public;

-- ----------------------------------------------------------------------------
-- 2. Activar/reiniciar un ciclo GADU sin acumular días.
-- ----------------------------------------------------------------------------
create or replace function public.f_gadu_activar_ciclo(
    p_negocio_id uuid,
    p_cupon_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_cupon    public.cupones_prepago%rowtype;
    v_plan     public.planes%rowtype;
    v_susc     public.suscripciones%rowtype;
    v_ancla    timestamptz;
    v_inicio   timestamptz;
    v_visible  timestamptz;
    v_corte    timestamptz;
begin
    select * into v_cupon
      from public.cupones_prepago
     where id = p_cupon_id
       for update;

    if not found or v_cupon.negocio_id is distinct from p_negocio_id then
        return jsonb_build_object('ok', false, 'motivo', 'codigo_invalido');
    end if;

    select * into v_susc
      from public.f4_asegurar_suscripcion(p_negocio_id);

    if coalesce(v_susc.es_lifetime, false) then
        return jsonb_build_object(
            'ok', true,
            'motivo', 'es_founder',
            'es_lifetime', true
        );
    end if;

    select p.* into v_plan
      from public.planes p
     where p.id = coalesce(v_cupon.plan_id, v_susc.plan_id);
    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'plan_invalido');
    end if;

    -- Opción A: ancla fija del contrato. El siguiente ciclo arranca exactamente
    -- al terminar el ciclo visible anterior. Si se paga durante la gracia, el
    -- nuevo ciclo sigue anclado a esa fecha (no se regala el remanente de los
    -- 10 días). Si ya pasó el corte real, se considera una nueva habilitación.
    if v_cupon.inicio_ciclo is null then
        -- Primer uso: el ancla es la habilitación real, no la fecha en que se
        -- generó el código.
        v_ancla := timezone('utc'::text, now());
        v_inicio := v_ancla;
    elsif v_cupon.fecha_ancla is null
       or (v_cupon.corte_real is not null
           and timezone('utc'::text, now()) > v_cupon.corte_real) then
        v_ancla := timezone('utc'::text, now());
        v_inicio := v_ancla;
    else
        v_ancla := v_cupon.fecha_ancla;
        v_inicio := coalesce(
            v_cupon.visible_hasta,
            v_cupon.inicio_ciclo + interval '30 days',
            timezone('utc'::text, now())
        );
    end if;

    v_visible := v_inicio + interval '30 days';
    v_corte   := v_inicio + interval '40 days';

    update public.cupones_prepago
       set fecha_ancla = v_ancla,
           inicio_ciclo = v_inicio,
           visible_hasta = v_visible,
           corte_real = v_corte,
           expira_en = greatest(
               coalesce(expira_en, v_corte),
               v_corte + interval '30 days'
           ),
           plan_id = v_plan.id
     where id = v_cupon.id;

    update public.suscripciones
       set plan_id = v_plan.id,
           estado = 'activo',
           fecha_inicio = coalesce(fecha_inicio, v_inicio),
           fecha_visible_hasta = v_visible,
           fecha_vencimiento = v_corte,
           actualizado_en = timezone('utc'::text, now())
     where negocio_id = p_negocio_id;

    update public.negocios
       set plan_codigo = v_plan.codigo,
           plan_pro = coalesce(v_plan.libera_landing, false),
           actualizado_en = timezone('utc'::text, now())
     where id = p_negocio_id;

    return jsonb_build_object(
        'ok', true,
        'motivo', 'ciclo_activado',
        'inicio_ciclo', v_inicio,
        'fecha_visible_hasta', v_visible,
        'fecha_corte_real', v_corte,
        'dias_visibles', 30,
        'dias_reales', 40,
        'plan_id', v_plan.id,
        'plan_nombre', v_plan.nombre
    );
end;
$fn$;

revoke all on function public.f_gadu_activar_ciclo(uuid, uuid) from public;
revoke all on function public.f_gadu_activar_ciclo(uuid, uuid) from anon;
grant execute on function public.f_gadu_activar_ciclo(uuid, uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Generar (o recuperar) el código GADU permanente del negocio.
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
        return jsonb_build_object(
            'ok', true,
            'codigo', v_existente.codigo,
            'reutilizado', true,
            'plan_nombre', v_plan.nombre,
            'plan_id', v_plan.id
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
        'plan_id', v_plan.id
    );
end;
$fn$;

revoke all on function public.admin_generar_codigo_gadu(uuid, text) from public;
revoke all on function public.admin_generar_codigo_gadu(uuid, text) from anon;
grant execute on function public.admin_generar_codigo_gadu(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Rehabilitar el mismo código, un ciclo limpio.
-- ----------------------------------------------------------------------------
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
begin
    if not public.es_superadmin() then
        return jsonb_build_object('ok', false, 'motivo', 'no_superadmin');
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
           plan_id = v_plan.id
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

revoke all on function public.admin_rehabilitar_gadu(uuid, text) from public;
revoke all on function public.admin_rehabilitar_gadu(uuid, text) from anon;
grant execute on function public.admin_rehabilitar_gadu(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Canje: GADU (ciclo limpio) / PROMO (compatibilidad).
-- ----------------------------------------------------------------------------
create or replace function public.canjear_cupon_prepago(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid       uuid := auth.uid();
    v_negocio   uuid;
    v_cupon     public.cupones_prepago%rowtype;
    v_susc      public.suscripciones%rowtype;
    v_result    jsonb;
    v_plan_nombre text;
    v_es_gadu   boolean;
    v_plan_id   uuid;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    select * into v_cupon
      from public.cupones_prepago c
     where upper(btrim(c.codigo)) = upper(btrim(coalesce(p_codigo, '')))
       for update;

    if not found
       or not v_cupon.activo
       or v_cupon.usos_restantes <= 0
       or (v_cupon.expira_en is not null and v_cupon.expira_en <= timezone('utc'::text, now())) then
        return jsonb_build_object('ok', false, 'motivo', 'codigo_invalido');
    end if;

    v_negocio := public.f4_negocio_del_usuario();
    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    if v_cupon.negocio_id is not null and v_cupon.negocio_id <> v_negocio then
        return jsonb_build_object('ok', false, 'motivo', 'codigo_invalido');
    end if;

    v_susc := public.f4_asegurar_suscripcion(v_negocio);
    if coalesce(v_susc.es_lifetime, false) then
        return jsonb_build_object(
            'ok', true,
            'motivo', 'es_founder',
            'es_lifetime', true,
            'dias_agregados', 0
        );
    end if;

    v_es_gadu := v_cupon.negocio_id is not null
                 or upper(v_cupon.codigo) like 'GADU-%';

    if v_es_gadu then
        v_result := public.f_gadu_activar_ciclo(v_negocio, v_cupon.id);
        if coalesce((v_result->>'ok')::boolean, false) is false then
            return v_result;
        end if;

        update public.cupones_prepago
           set usos_restantes = 0,
               activo = false
         where id = v_cupon.id;

        select p.nombre into v_plan_nombre
          from public.planes p
         where p.id = v_cupon.plan_id;

        return v_result || jsonb_build_object(
            'motivo', 'canjeado',
            'dias_agregados', 30,
            'monto_agregado', 0,
            'plan_nombre', v_plan_nombre
        );
    end if;

    -- Compatibilidad con PROMO-...: conserva el comportamiento aditivo.
    update public.cupones_prepago
       set usos_restantes = usos_restantes - 1,
           activo = case when usos_restantes - 1 <= 0 then false else activo end
     where id = v_cupon.id;

    v_plan_id := coalesce(v_cupon.plan_id, v_susc.plan_id);

    update public.suscripciones
       set saldo_disponible = saldo_disponible + v_cupon.monto_saldo,
           estado = 'activo',
           plan_id = coalesce(v_plan_id, plan_id),
           fecha_inicio = coalesce(fecha_inicio, timezone('utc'::text, now())),
           fecha_visible_hasta = greatest(
               coalesce(fecha_visible_hasta, fecha_vencimiento, timezone('utc'::text, now())),
               timezone('utc'::text, now())
           ) + (v_cupon.dias_duracion || ' days')::interval,
           fecha_vencimiento = greatest(
               coalesce(fecha_vencimiento, timezone('utc'::text, now())),
               timezone('utc'::text, now())
           ) + (v_cupon.dias_duracion || ' days')::interval,
           actualizado_en = timezone('utc'::text, now())
     where negocio_id = v_negocio
     returning * into v_susc;

    select p.nombre into v_plan_nombre
      from public.planes p
     where p.id = v_susc.plan_id;

    update public.negocios n
       set plan_codigo = (select p.codigo from public.planes p where p.id = v_susc.plan_id),
           plan_pro = coalesce((select p.libera_landing from public.planes p where p.id = v_susc.plan_id), false),
           actualizado_en = timezone('utc'::text, now())
     where n.id = v_negocio;

    return jsonb_build_object(
        'ok', true,
        'motivo', 'canjeado',
        'dias_agregados', v_cupon.dias_duracion,
        'monto_agregado', v_cupon.monto_saldo,
        'saldo_disponible', v_susc.saldo_disponible,
        'fecha_vencimiento', v_susc.fecha_vencimiento,
        'fecha_visible_hasta', v_susc.fecha_visible_hasta,
        'plan_id', v_susc.plan_id,
        'plan_nombre', v_plan_nombre
    );
end;
$fn$;

revoke all on function public.canjear_cupon_prepago(text) from public;
grant execute on function public.canjear_cupon_prepago(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Exponer la fecha visible (30) sin cambiar el corte real (40).
-- ----------------------------------------------------------------------------
create or replace function public.mi_suscripcion()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_uid      uuid := auth.uid();
    v_negocio  uuid;
    v_nombre   text;
    v_panel    jsonb;
    v_visible  timestamptz;
    v_dias_visibles integer;
    v_en_gracia boolean;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    v_negocio := public.f4_negocio_del_usuario();
    if v_negocio is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_negocio');
    end if;

    select n.nombre_negocio into v_nombre
      from public.negocios n
     where n.id = v_negocio;

    select coalesce(s.fecha_visible_hasta, s.fecha_vencimiento)
      into v_visible
      from public.suscripciones s
     where s.negocio_id = v_negocio
     limit 1;

    v_panel := public.f4_panel_suscripcion_json(v_negocio);
    v_dias_visibles := case
        when v_visible is null then 0
        else greatest(0, (v_visible::date - current_date))
    end;
    v_en_gracia := v_visible is not null
        and v_visible < timezone('utc'::text, now())
        and coalesce((v_panel->>'vencida')::boolean, false) is false;

    return jsonb_build_object(
        'ok', true,
        'negocio_id', v_negocio,
        'nombre_negocio', v_nombre,
        'plan', v_panel->'plan',
        'suscripcion', jsonb_set(
            v_panel->'suscripcion',
            '{fecha_visible_hasta}',
            coalesce(to_jsonb(v_visible), 'null'::jsonb)
        ),
        'estado_efectivo', v_panel->'estado_efectivo',
        'dias_restantes', v_panel->'dias_restantes',
        'fecha_visible_hasta', v_visible,
        'dias_visibles_restantes', v_dias_visibles,
        'en_gracia', v_en_gracia,
        'vencida', v_panel->'vencida',
        'bloqueada', v_panel->'bloqueada',
        'motivo', v_panel->'motivo',
        'es_gratis', v_panel->'es_gratis',
        'es_lifetime', v_panel->'es_lifetime',
        'uso', v_panel->'uso',
        'limites', v_panel->'limites',
        'sin_suscripcion', v_panel->'sin_suscripcion'
    );
end;
$fn$;

commit;

notify pgrst, 'reload schema';
