-- ============================================================================
-- FASE 55 — ATRIBUCIÓN INTERNA DE VENTAS POR LINK (?ref=)
-- ============================================================================
-- Cuando una EMPLEADA comparte un link, la consulta va al negocio (Fase 54).
-- Para que la dueña pueda medir el rendimiento de esos links sin pagar
-- comisiones, la venta guarda `origen_ref` (el uuid del miembro que compartió).
--
-- Reglas:
--   * `ventas.origen_ref` uuid nullable (NULL = venta sin link).
--   * Trigger: si viene, tiene que ser un miembro ACTIVO del MISMO negocio.
--   * Índice `(negocio_id, origen_ref)` para el reporte interno.
--   * NO genera comisiones: `calcular_rendimiento_revendedora` sigue filtrando
--     `rol = 'revendedor'` (una empleada nunca liquida).
--
-- IDEMPOTENTE: add column if not exists, index if not exists, drop/create
-- trigger + create or replace function. No borra datos.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Columna e índice
-- ----------------------------------------------------------------------------
alter table public.ventas
    add column if not exists origen_ref uuid;

create index if not exists idx_ventas_negocio_origen_ref
    on public.ventas (negocio_id, origen_ref)
    where origen_ref is not null;

comment on column public.ventas.origen_ref is
    'Miembro que compartió el link (?ref=) que originó la venta. Atribución interna, sin comisiones.';

-- ----------------------------------------------------------------------------
-- 2. Validación: el ref tiene que ser miembro activo del mismo negocio
-- ----------------------------------------------------------------------------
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
        raise exception
            'El link de origen debe pertenecer a un miembro activo del negocio'
            using errcode = '23514';
    end if;

    return new;
end;
$fn$;

drop trigger if exists trg_ventas_origen_ref on public.ventas;
create trigger trg_ventas_origen_ref
    before insert or update of origen_ref, negocio_id on public.ventas
    for each row execute function public.ventas_validar_origen_ref();

notify pgrst, 'reload schema';

commit;
