-- ============================================================================
-- FASE 74 — PRUEBA GRATIS DE 15 DÍAS
-- ============================================================================
-- Cambia la duración del trial automático de 45 a 15 días.
--
-- Sólo se reemplaza el helper `f4_asegurar_suscripcion`, que es el que crea la
-- suscripción cuando nace un negocio (trigger `trg_f4_trial_negocio`). No se
-- toca ninguna fila existente: los trials ya iniciados conservan su fecha de
-- vencimiento original (45 días) y los negocios nuevos pasan a 15.
--
-- El bloqueo al vencer ya existe en `mi_suscripcion()`: cuando la fecha pasa,
-- `estado_efectivo = 'vencido'` y `bloqueada = true`; la app queda en modo
-- lectura hasta que el superadmin cargue saldo / active un plan.
--
-- NO toca gastos, caja, balance, datos de negocio ni el motor de sync.
--
-- Copia formal (idéntica): supabase/migrations/20270119000000_prueba_15_dias.sql
-- ============================================================================

begin;

create or replace function public.f4_asegurar_suscripcion(p_negocio_id uuid)
returns public.suscripciones
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_plan  uuid;
    v_susc  public.suscripciones%rowtype;
begin
    select * into v_susc
      from public.suscripciones s
     where s.negocio_id = p_negocio_id;

    if v_susc.id is not null then
        return v_susc;
    end if;

    v_plan := public.f4_plan_base();

    -- Si no hay planes activos, cae a cualquier plan existente (no bloquea el
    -- alta de negocios por una mala configuración de precios).
    if v_plan is null then
        select p.id into v_plan
          from public.planes p
         order by p.precio_usd asc, p.nombre asc, p.id asc
         limit 1;
    end if;

    if v_plan is null then
        raise exception 'No hay planes configurados en public.planes';
    end if;

    insert into public.suscripciones
        (negocio_id, plan_id, estado, fecha_inicio, fecha_vencimiento, saldo_disponible)
    values
        (p_negocio_id, v_plan, 'trial', timezone('utc'::text, now()),
         timezone('utc'::text, now()) + interval '15 days', 0)
    on conflict (negocio_id) do nothing
    returning * into v_susc;

    -- Si otra transacción la creó justo antes (conflicto), la leemos.
    if v_susc.id is null then
        select * into v_susc
          from public.suscripciones s
         where s.negocio_id = p_negocio_id;
    end if;

    return v_susc;
end;
$fn$;

comment on function public.f4_asegurar_suscripcion(uuid) is
    'Helper interno Fase 4: devuelve la suscripción del negocio; si no existe crea un trial de 15 días con el plan base y saldo 0.';

notify pgrst, 'reload schema';

commit;

-- ----------------------------------------------------------------------------
-- Verificación (no modifica nada): los trials nuevos deben vencer en ~15 días.
-- ----------------------------------------------------------------------------
select s.negocio_id,
       s.estado,
       s.fecha_vencimiento,
       (s.fecha_vencimiento::date - current_date) as dias_restantes
  from public.suscripciones s
 where s.estado = 'trial'
 order by s.fecha_vencimiento asc
 limit 10;
