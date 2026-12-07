-- ============================================================================
-- FASE 99 — audit_negocios: salida temprana en UPDATE sin cambios auditables
-- ============================================================================
-- Espejo manual de
-- `supabase/migrations/20270141060000_audit_negocios_early_return.sql`
-- para pegar en el SQL Editor de Supabase.
--
-- Evita dos `select` a `auth.users` en cada guardado de `negocios` que no
-- cambia `moneda` ni `nombre_negocio`. Aditivo e idempotente.
-- ============================================================================

begin;

create or replace function public.audit_negocios()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
    v_actor_email text;
    v_dueno_email text;
begin
    -- Salida temprana: UPDATE sin cambios auditables.
    if tg_op = 'UPDATE'
       and new.moneda is not distinct from old.moneda
       and new.nombre_negocio is not distinct from old.nombre_negocio then
        return new;
    end if;

    select email into v_actor_email from auth.users where id = auth.uid();
    select email into v_dueno_email from auth.users where id = new.dueno_id;

    if tg_op = 'INSERT' then
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'negocio_alta', 'negocios', new.id::text, v_dueno_email,
            jsonb_build_object(
                'slug', new.slug,
                'moneda', new.moneda,
                'moneda_confirmada', new.moneda_confirmada_en is not null
            )
        );
        return new;
    end if;

    if new.moneda is distinct from old.moneda then
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'negocio_moneda', 'negocios', new.id::text, v_dueno_email,
            jsonb_build_object(
                'moneda_anterior', old.moneda,
                'moneda_nueva', new.moneda
            )
        );
    end if;

    if new.nombre_negocio is distinct from old.nombre_negocio then
        insert into public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
        ) values (
            auth.uid(), v_actor_email, 'negocio_renombrado', 'negocios', new.id::text, v_dueno_email,
            jsonb_build_object(
                'nombre_anterior', old.nombre_negocio,
                'nombre_nuevo', new.nombre_negocio
            )
        );
    end if;

    return new;
end;
$fn$;

commit;
