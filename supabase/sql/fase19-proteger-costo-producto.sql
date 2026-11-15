-- ============================================================================
-- FASE 19 — PROTEGER EL COSTO DE PRODUCTOS PARA ROLES NO ADMIN
-- ============================================================================
-- Aunque la UI oculte el costo a empleadas/revendedoras, un cliente podría
-- llamar PostgREST directamente. Este trigger impide que un no-admin escriba
-- un precio_costo distinto:
--   * UPDATE de empleada/revendedor: conserva el costo anterior.
--   * INSERT de empleada/revendedor: fuerza 0 (el costo se completa luego por
--     la dueña).
--   * Admin del negocio: puede leer/escribir el costo normalmente.
--   * SQL Editor / service_role (auth.uid() NULL): no se bloquea.
--
-- No modifica datos existentes. Es aditivo e idempotente.
-- ============================================================================

begin;

create or replace function public.f19_proteger_costo_producto()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $f19$
begin
    -- Sin usuario autenticado (SQL Editor, service_role, migraciones) se permite.
    if auth.uid() is null or new.negocio_id is null then
        return new;
    end if;

    -- Sólo el admin del negocio puede fijar/cambiar el costo.
    if public.es_admin_negocio(new.negocio_id) then
        return new;
    end if;

    if tg_op = 'UPDATE' then
        -- Preserva el costo previo aunque el payload del cliente lo cambie.
        new.precio_costo := old.precio_costo;
    elsif tg_op = 'INSERT' then
        -- Un no-admin no puede introducir un costo nuevo.
        new.precio_costo := 0;
    end if;

    return new;
end;
$f19$;

comment on function public.f19_proteger_costo_producto() is
    'Fase 19: protege productos.precio_costo de escrituras por empleadas/revendedoras; el admin conserva el control.';

drop trigger if exists trg_f19_proteger_costo on public.productos;
create trigger trg_f19_proteger_costo
    before insert or update of precio_costo on public.productos
    for each row execute function public.f19_proteger_costo_producto();

commit;
