-- ============================================================================
-- FASE 47 — PROVEEDORES Y EGRESOS (pagos a proveedores)
-- ============================================================================
-- Hasta acá la contabilidad estaba modelada sólo desde las ENTRADAS:
--   * `pagos`                      → cobros de clientas.
--   * `cash_closures`              → arqueo del día (efectivo/transferencia).
--   * `liquidaciones_revendedoras` → la revendedora le transfiere a la dueña.
--
-- No había dónde cargar un pago a proveedor (egreso, insumos, compras).
-- Esta fase agrega `public.gastos`: libro de egresos por negocio.
--
-- Decisiones (O1–O7 aprobadas):
--   * O1: tabla `gastos` con `proveedor` texto + `categoria` (sin tabla
--         `proveedores` en v1; se puede agregar después sin migrar datos).
--   * O3: SÓLO la dueña (admin) ve y carga. Empleadas y revendedoras no.
--   * O4: soft delete (`activo = false`): el historial queda para el balance.
--   * O5: sin comprobante adjunto en v1 (sólo `notas`).
--   * O6: `medio` = 'efectivo' | 'transferencia' | 'otro'.
--   * O7: sin vínculo a producto (es caja, no costeo por unidad).
--
-- `fecha` es DATE (día del gasto, hora local del negocio): el cierre y el
-- balance agrupan por día. La app siempre la envía; sin default para no
-- depender de la zona horaria del servidor.
--
-- IDEMPOTENTE: create table/index if not exists, drop policy if exists.
-- No borra datos ni crea triggers sobre otras tablas.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Tabla
-- ----------------------------------------------------------------------------
create table if not exists public.gastos (
    id uuid primary key default gen_random_uuid(),
    negocio_id uuid not null references public.negocios(id) on delete cascade,
    user_id uuid not null default auth.uid(),
    proveedor text not null,
    categoria text not null default 'insumos',
    monto numeric(12, 2) not null,
    medio text not null default 'efectivo',
    fecha date not null,
    notas text,
    activo boolean not null default true,
    created_at timestamptz not null default timezone('utc'::text, now()),
    updated_at timestamptz not null default timezone('utc'::text, now()),
    constraint gastos_proveedor_valido
        check (char_length(btrim(proveedor)) between 1 and 80),
    constraint gastos_categoria_valida
        check (char_length(btrim(categoria)) between 1 and 40),
    constraint gastos_monto_positivo
        check (monto > 0 and monto <= 9999999999.99),
    constraint gastos_medio_valido
        check (medio in ('efectivo', 'transferencia', 'otro')),
    constraint gastos_notas_cortas
        check (notas is null or char_length(notas) <= 500)
);

comment on table public.gastos is
    'Egresos del negocio (pagos a proveedores, insumos, compras). Soft delete con activo=false.';
comment on column public.gastos.fecha is
    'Día del gasto en hora local del negocio. El cierre y el balance agrupan por día.';
comment on column public.gastos.medio is
    'efectivo | transferencia | otro. El efectivo resta del arqueo del día.';

-- ----------------------------------------------------------------------------
-- 2. Índices
-- ----------------------------------------------------------------------------
create index if not exists idx_gastos_negocio_fecha
    on public.gastos (negocio_id, fecha desc);
create index if not exists idx_gastos_negocio_activo
    on public.gastos (negocio_id, activo);

-- ----------------------------------------------------------------------------
-- 3. RLS: sólo la dueña del negocio (lectura extra para superadmin)
-- ----------------------------------------------------------------------------
alter table public.gastos enable row level security;

drop policy if exists gastos_select_admin on public.gastos;
create policy gastos_select_admin on public.gastos
    for select using (
        public.es_superadmin() or public.es_admin_negocio(negocio_id)
    );

drop policy if exists gastos_insert_admin on public.gastos;
create policy gastos_insert_admin on public.gastos
    for insert with check (public.es_admin_negocio(negocio_id));

drop policy if exists gastos_update_admin on public.gastos;
create policy gastos_update_admin on public.gastos
    for update using (public.es_admin_negocio(negocio_id))
    with check (public.es_admin_negocio(negocio_id));

drop policy if exists gastos_delete_admin on public.gastos;
create policy gastos_delete_admin on public.gastos
    for delete using (public.es_admin_negocio(negocio_id));

-- ----------------------------------------------------------------------------
-- 4. Permisos: `authenticated` pasa por RLS; `anon` no toca contabilidad.
-- ----------------------------------------------------------------------------
revoke all on table public.gastos from anon;
grant select, insert, update, delete on table public.gastos to authenticated;

-- PostgREST recarga el esquema para que la tabla exista en la API.
notify pgrst, 'reload schema';

commit;
