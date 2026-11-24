-- ============================================================================
-- EVENTOS PROMOCIONALES — FASE 80
-- ============================================================================
-- Plantillas rápidas: Black Friday, CyberMonday, Liquidación, Personalizado
-- Permite asignar descuento porcentual grupal o precio promocional por producto
-- Sin pisar precio_venta ni precio_cuotas - reversión automática al vencer
-- ============================================================================
-- Idempotente: ADD COLUMN IF NOT EXISTS, CREATE TABLE IF NOT EXISTS, DROP IF EXISTS + CREATE
-- ============================================================================

begin;

-- 1. TABLA: eventos_promocionales
-- ----------------------------------------------------------------------------
create table if not exists public.eventos_promocionales (
  id UUID primary key default gen_random_uuid(),
  negocio_id UUID not null references public.negocios(id) on delete cascade,
  nombre TEXT not null,
  slug TEXT,
  tipo TEXT not null default 'personalizado', -- 'black-friday' | 'cyber-monday' | 'liquidacion' | 'personalizado'
  fecha_inicio DATE not null,
  fecha_fin DATE not null,
  porcentaje_descuento numeric(5, 2), -- descuento grupal opcional
  mensaje TEXT,
  activo BOOLEAN default false not null,
  aprobado BOOLEAN default false not null,
  aprobado_por UUID references auth.users(id),
  aprobado_en TIMESTAMPTZ,
  creado_por UUID not null references auth.users(id),
  creado_en TIMESTAMPTZ default timezone('utc'::text, now()) not null,
  actualizado_en TIMESTAMPTZ default timezone('utc'::text, now()) not null
);

-- Comentarios
comment on column public.eventos_promocionales.nombre is 'Nombre del evento: Black Friday, Liquidación, etc.';
comment on column public.eventos_promocionales.tipo is 'Tipo de evento para presets y comportamiento';
comment on column public.eventos_promocionales.aprobado is 'Solo visible en el catálogo público cuando está aprobado';
comment on column public.eventos_promocionales.porcentaje_descuento is 'Descuento aplicado a todos los productos del evento';

-- 2. TABLA: evento_productos (relación muchos-a-muchos)
-- ----------------------------------------------------------------------------
create table if not exists public.evento_productos (
  id UUID primary key default gen_random_uuid(),
  evento_id UUID not null references public.eventos_promocionales(id) on delete cascade,
  producto_id UUID not null references public.productos(id) on delete cascade,
  precio_promocional numeric(12, 2), -- NO toca precio_venta ni precio_cuotas base
  unique(evento_id, producto_id)
);

comment on column public.evento_productos.precio_promocional is 'Precio promocional especial - NO se aplica al precio base del producto';

-- 3. ÍNDICES (sin current_date en el predicado para evitar 42P17)
-- ----------------------------------------------------------------------------
create index if not exists idx_eventos_activos 
  on public.eventos_promocionales (negocio_id, activo, aprobado, fecha_inicio, fecha_fin);

create index if not exists idx_evento_productos_evento 
  on public.evento_productos (evento_id);

create index if not exists idx_evento_productos_producto 
  on public.evento_productos (producto_id);

-- 4. TRIGGER: actualizar actualizado_en
-- ----------------------------------------------------------------------------
create or replace function public.actualizar_en_eventos()
returns trigger
language plpgsql
as $fn$
begin
  new.actualizado_en := timezone('utc'::text, now());
  return new;
end;
$fn$;

drop trigger if exists trg_actualizar_en_eventos on public.eventos_promocionales;
create trigger trg_actualizar_en_eventos
  before update on public.eventos_promocionales
  for each row
  execute function public.actualizar_en_eventos();

-- 5. POLÍTICAS RLS / PERMISOS
-- ----------------------------------------------------------------------------
alter table public.eventos_promocionales enable row level security;
alter table public.evento_productos enable row level security;

revoke all on public.eventos_promocionales from public;
revoke all on public.evento_productos from public;
grant select, insert, update, delete on public.eventos_promocionales to authenticated;
grant select, insert, update, delete on public.evento_productos to authenticated;

-- Política: dueña (admin) crea y aprueba
drop policy if exists eventos_admin_aprobar on public.eventos_promocionales;
create policy eventos_admin_aprobar
  on public.eventos_promocionales
  for all using (
    auth.role() = 'admin' 
    and negocio_id in (select id from public.negocios where dueno_id = auth.uid())
  );

drop policy if exists eventos_admin_aprobar_items on public.evento_productos;
create policy eventos_admin_aprobar_items
  on public.evento_productos
  for all using (
    auth.role() = 'admin' 
    and exists (
      select 1 
      from public.eventos_promocionales e 
      where e.id = evento_productos.evento_id 
        and e.negocio_id in (select id from public.negocios where dueno_id = auth.uid())
    )
  );

-- Política: empleada puede editar sin aprobar (borrador)
drop policy if exists eventos_empleado_editar on public.eventos_promocionales;
create policy eventos_empleado_editar
  on public.eventos_promocionales
  for update using (
    (auth.role() = 'admin' or auth.role() = 'empleado')
    and negocio_id in (
      select negocio_id from public.miembros_negocio 
      where usuario_id = auth.uid() 
        and activo = true
        and auth.role() = 'empleado'
    )
  );

drop policy if exists eventos_empleado_editar_items on public.evento_productos;
create policy eventos_empleado_editar_items
  on public.evento_productos
  for all using (
    (auth.role() = 'admin' or auth.role() = 'empleado')
    and exists (
      select 1 
      from public.eventos_promocionales e 
      where e.id = evento_productos.evento_id 
        and e.negocio_id in (
          select negocio_id from public.miembros_negocio 
          where usuario_id = auth.uid() 
            and activo = true
        )
    )
  );

-- Política: revendedora SOLO lectura (ya permitido por select)

-- 6. RPC PÚBLICA: obtener eventos activos con todos sus productos
-- ----------------------------------------------------------------------------
create or replace function public.catalogo_eventos_activos(p_negocio_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_negocio_id uuid;
  v_evento record;
begin
  -- Obtener negocio
  select n.id into v_negocio_id
    from public.negocios n
   where n.slug is not null 
     and lower(btrim(n.slug)) = lower(btrim(coalesce(p_negocio_slug, '')))
     and n.activo = true;

  if v_negocio_id is null then
    return '[]'::jsonb;
  end if;

  -- Obtener primer evento vigente y aprobado (fechas filtradas aquí, no en el índice)
  for v_evento in 
    select e.id, e.nombre, e.tipo, e.fecha_inicio, e.fecha_fin, 
           e.porcentaje_descuento, e.mensaje
    from public.eventos_promocionales e
    where e.negocio_id = v_negocio_id
      and e.activo = true
      and e.aprobado = true
      and e.fecha_inicio <= current_date
      and e.fecha_fin >= current_date
    order by e.fecha_inicio desc
    limit 1
  loop
    return jsonb_build_object(
      'evento_id', v_evento.id,
      'nombre', v_evento.nombre,
      'tipo', v_evento.tipo,
      'fecha_inicio', v_evento.fecha_inicio,
      'fecha_fin', v_evento.fecha_fin,
      'porcentaje_descuento', v_evento.porcentaje_descuento,
      'mensaje', v_evento.mensaje,
      'productos', (
        select jsonb_agg(
          jsonb_build_object(
            'producto_id', ep.producto_id,
            'precio_promocional', ep.precio_promocional
          )
        )
        from public.evento_productos ep
        where ep.evento_id = v_evento.id
      )
    );
  end loop;

  return '[]'::jsonb;
end;
$fn$;

-- Permisos de ejecución para la RPC pública
grant execute on function public.catalogo_eventos_activos(text) to anon;
grant execute on function public.catalogo_eventos_activos(text) to authenticated;

-- 7. SQL DE SEMILLA INICIAL (idempotente)
-- ----------------------------------------------------------------------------
-- Ejecutar una sola vez para crear un evento de ejemplo
-- NOTA: Este seed está en supabase/sql/demo_catalogo_seed.sql para la demo

commit;