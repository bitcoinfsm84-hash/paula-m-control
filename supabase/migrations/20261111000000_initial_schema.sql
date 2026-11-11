-- ==============================================================================
-- SCHEMA INICIAL: APP DE CRÉDITOS Y COBRANZAS MOBILE-FIRST
-- Base de datos: Supabase (PostgreSQL 15+)
-- Seguridad: Row Level Security (RLS) habilitada en el 100% de las tablas
-- ==============================================================================

-- 1. EXTENSIONES
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. TABLA: profiles (Vinculada a auth.users de Supabase)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT,
    nombre TEXT,
    negocio_nombre TEXT DEFAULT 'Mi Negocio',
    telefono TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. TABLA: clientes
CREATE TABLE IF NOT EXISTS public.clientes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL,
    telefono TEXT,
    direccion TEXT,
    notas TEXT,
    activo BOOLEAN DEFAULT true NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. TABLA: productos (Catálogo e inventario)
CREATE TABLE IF NOT EXISTS public.productos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL,
    categoria TEXT DEFAULT 'General',
    precio_costo NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    precio_venta NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    stock_actual INTEGER NOT NULL DEFAULT 0,
    imagen_url TEXT,
    activo BOOLEAN DEFAULT true NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 5. TABLA: ventas (Cabecera de ventas a crédito / contado)
CREATE TABLE IF NOT EXISTS public.ventas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE RESTRICT,
    fecha TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    total NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    tipo_pago TEXT NOT NULL DEFAULT 'credito', -- 'credito' | 'contado'
    frecuencia_cuotas TEXT DEFAULT 'semanal', -- 'diario' | 'semanal' | 'quincenal' | 'mensual' | 'personalizado'
    cantidad_cuotas INTEGER NOT NULL DEFAULT 1,
    estado TEXT NOT NULL DEFAULT 'activa',    -- 'activa' | 'completada' | 'cancelada'
    notas TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 6. TABLA: venta_items (Detalle de productos por venta para control de stock)
CREATE TABLE IF NOT EXISTS public.venta_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    venta_id UUID NOT NULL REFERENCES public.ventas(id) ON DELETE CASCADE,
    producto_id UUID REFERENCES public.productos(id) ON DELETE SET NULL,
    nombre_producto TEXT NOT NULL,
    cantidad INTEGER NOT NULL DEFAULT 1,
    precio_unitario NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 7. TABLA: cuotas (Plan de pagos calendarizado)
CREATE TABLE IF NOT EXISTS public.cuotas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    venta_id UUID NOT NULL REFERENCES public.ventas(id) ON DELETE CASCADE,
    numero_cuota INTEGER NOT NULL,
    monto NUMERIC(12, 2) NOT NULL,
    monto_pagado NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    fecha_vencimiento DATE NOT NULL,
    estado TEXT NOT NULL DEFAULT 'pendiente', -- 'pendiente' | 'pagada' | 'atrasada'
    fecha_pago TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 8. TABLA: pagos (Historial de transacciones de cobranza)
CREATE TABLE IF NOT EXISTS public.pagos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    cuota_id UUID NOT NULL REFERENCES public.cuotas(id) ON DELETE CASCADE,
    venta_id UUID NOT NULL REFERENCES public.ventas(id) ON DELETE CASCADE,
    monto NUMERIC(12, 2) NOT NULL,
    fecha_pago TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    metodo_pago TEXT NOT NULL DEFAULT 'efectivo', -- 'efectivo' | 'transferencia' | 'otro'
    comprobante_numero TEXT,
    notas TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ==============================================================================
-- 9. ÍNDICES DE RENDIMIENTO (Optimización para radar del día y filtros frecuentes)
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_clientes_user ON public.clientes(user_id);
CREATE INDEX IF NOT EXISTS idx_productos_user ON public.productos(user_id);
CREATE INDEX IF NOT EXISTS idx_ventas_user_cliente ON public.ventas(user_id, cliente_id);
CREATE INDEX IF NOT EXISTS idx_venta_items_venta ON public.venta_items(venta_id);
CREATE INDEX IF NOT EXISTS idx_cuotas_user_fecha ON public.cuotas(user_id, fecha_vencimiento);
CREATE INDEX IF NOT EXISTS idx_cuotas_estado ON public.cuotas(user_id, estado);
CREATE INDEX IF NOT EXISTS idx_cuotas_venta ON public.cuotas(venta_id);
CREATE INDEX IF NOT EXISTS idx_pagos_user_cuota ON public.pagos(user_id, cuota_id);

-- ==============================================================================
-- 10. TRIGGER PARA CREACIÓN AUTOMÁTICA DE PERFIL AL REGISTRARSE
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, nombre)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'nombre', split_part(NEW.email, '@', 1))
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==============================================================================
-- 11. HABILITACIÓN DE ROW LEVEL SECURITY (RLS) EN TODAS LAS TABLAS
-- ==============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ventas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venta_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cuotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagos ENABLE ROW LEVEL SECURITY;

-- ==============================================================================
-- 12. POLÍTICAS RLS (Cada usuaria solo lee y muta sus propios registros)
-- ==============================================================================

-- PROFILES
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id);

-- CLIENTES
CREATE POLICY "clientes_select_own" ON public.clientes
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "clientes_insert_own" ON public.clientes
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "clientes_update_own" ON public.clientes
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "clientes_delete_own" ON public.clientes
  FOR DELETE USING (auth.uid() = user_id);

-- PRODUCTOS
CREATE POLICY "productos_select_own" ON public.productos
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "productos_insert_own" ON public.productos
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "productos_update_own" ON public.productos
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "productos_delete_own" ON public.productos
  FOR DELETE USING (auth.uid() = user_id);

-- VENTAS
CREATE POLICY "ventas_select_own" ON public.ventas
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "ventas_insert_own" ON public.ventas
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "ventas_update_own" ON public.ventas
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "ventas_delete_own" ON public.ventas
  FOR DELETE USING (auth.uid() = user_id);

-- VENTA_ITEMS
CREATE POLICY "venta_items_select_own" ON public.venta_items
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "venta_items_insert_own" ON public.venta_items
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "venta_items_update_own" ON public.venta_items
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "venta_items_delete_own" ON public.venta_items
  FOR DELETE USING (auth.uid() = user_id);

-- CUOTAS
CREATE POLICY "cuotas_select_own" ON public.cuotas
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "cuotas_insert_own" ON public.cuotas
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "cuotas_update_own" ON public.cuotas
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "cuotas_delete_own" ON public.cuotas
  FOR DELETE USING (auth.uid() = user_id);

-- PAGOS
CREATE POLICY "pagos_select_own" ON public.pagos
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "pagos_insert_own" ON public.pagos
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "pagos_update_own" ON public.pagos
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "pagos_delete_own" ON public.pagos
  FOR DELETE USING (auth.uid() = user_id);

-- ==============================================================================
-- 13. CONFIGURACIÓN DE SUPABASE STORAGE (BUCKET: productos)
-- ==============================================================================
-- Permite guardar fotos de los productos organizadas por carpeta de usuario: productos/{user_id}/*

INSERT INTO storage.buckets (id, name, public)
VALUES ('productos', 'productos', true)
ON CONFLICT (id) DO NOTHING;

-- Políticas de Storage
CREATE POLICY "storage_productos_select_public" ON storage.objects
  FOR SELECT USING (bucket_id = 'productos');

CREATE POLICY "storage_productos_insert_own" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'productos' AND
    auth.uid() = (storage.foldername(name))[1]::uuid
  );

CREATE POLICY "storage_productos_update_own" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'productos' AND
    auth.uid() = (storage.foldername(name))[1]::uuid
  );

CREATE POLICY "storage_productos_delete_own" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'productos' AND
    auth.uid() = (storage.foldername(name))[1]::uuid
  );
