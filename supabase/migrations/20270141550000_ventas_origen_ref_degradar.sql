-- ============================================================================
-- P1 · VENTAS: DEGRADAR `origen_ref` INVÁLIDO SIN BLOQUEAR LA VENTA
-- ============================================================================
-- Contexto:
--   GADU Control conserva el UUID de `?ref=` aunque el dispositivo esté
--   offline. El trigger original lanzaba una excepción si el ref no era un
--   miembro activo del negocio; eso podía dejar la venta `failed` en sync.
--
-- Regla nueva:
--   * Si `origen_ref` es NULL, no se toca.
--   * Si el ref no es un miembro activo del MISMO negocio, se guarda NULL.
--   * La venta sigue siendo válida; solo se pierde la atribución inválida.
--   * No toca `gastos`, caja, balance, `syncEngine` ni catálogo.
--
-- Idempotente: create or replace de la misma función y trigger.
-- ============================================================================

begin;

create or replace function public.ventas_validar_origen_ref()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
    if new.origen_ref is null then
        return new;
    end if;

    if not exists (
        select 1
          from public.miembros_negocio m
         where m.negocio_id = new.negocio_id
           and m.usuario_id = new.origen_ref
           and m.activo = true
    ) then
        -- Atribución inválida: no bloquea la venta.
        new.origen_ref := null;
    end if;

    return new;
end;
$fn$;

comment on function public.ventas_validar_origen_ref() is
    'P1: valida origen_ref; si no es miembro activo del negocio, lo degrada a NULL sin bloquear la venta.';

drop trigger if exists trg_ventas_origen_ref on public.ventas;
create trigger trg_ventas_origen_ref
    before insert or update of origen_ref, negocio_id on public.ventas
    for each row execute function public.ventas_validar_origen_ref();

notify pgrst, 'reload schema';

commit;
