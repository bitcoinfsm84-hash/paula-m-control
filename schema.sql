-- Copia directa para ejecutar en el SQL Editor de Supabase
-- Ver supabase/migrations/20261111000000_initial_schema.sql para versionado formal.
--
-- IMPORTANTE: este script es IDEMPOTENTE. Se puede correr las veces que haga
-- falta sobre una base existente: las tablas usan IF NOT EXISTS y cada política
-- va precedida de DROP POLICY IF EXISTS. No borra datos.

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
    tipo_pago TEXT NOT NULL DEFAULT 'credito',
    frecuencia_cuotas TEXT DEFAULT 'semanal',
    cantidad_cuotas INTEGER NOT NULL DEFAULT 1,
    estado TEXT NOT NULL DEFAULT 'activa',
    notas TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 6. TABLA: venta_items (Detalle de productos por venta)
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
    estado TEXT NOT NULL DEFAULT 'pendiente',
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
    metodo_pago TEXT NOT NULL DEFAULT 'efectivo',
    comprobante_numero TEXT,
    notas TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 9. ÍNDICES DE RENDIMIENTO
CREATE INDEX IF NOT EXISTS idx_clientes_user ON public.clientes(user_id);
CREATE INDEX IF NOT EXISTS idx_productos_user ON public.productos(user_id);
CREATE INDEX IF NOT EXISTS idx_ventas_user_cliente ON public.ventas(user_id, cliente_id);
CREATE INDEX IF NOT EXISTS idx_venta_items_venta ON public.venta_items(venta_id);
CREATE INDEX IF NOT EXISTS idx_cuotas_user_fecha ON public.cuotas(user_id, fecha_vencimiento);
CREATE INDEX IF NOT EXISTS idx_cuotas_estado ON public.cuotas(user_id, estado);
CREATE INDEX IF NOT EXISTS idx_cuotas_venta ON public.cuotas(venta_id);
CREATE INDEX IF NOT EXISTS idx_pagos_user_cuota ON public.pagos(user_id, cuota_id);

-- 10. TRIGGER PARA CREACIÓN AUTOMÁTICA DE PERFIL AL REGISTRARSE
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

-- 11. HABILITACIÓN DE ROW LEVEL SECURITY (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ventas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venta_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cuotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagos ENABLE ROW LEVEL SECURITY;

-- 12. POLÍTICAS RLS
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles FOR SELECT USING (auth.uid() = id);
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE USING (auth.uid() = id);

DROP POLICY IF EXISTS "clientes_select_own" ON public.clientes;
CREATE POLICY "clientes_select_own" ON public.clientes FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "clientes_insert_own" ON public.clientes;
CREATE POLICY "clientes_insert_own" ON public.clientes FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "clientes_update_own" ON public.clientes;
CREATE POLICY "clientes_update_own" ON public.clientes FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "clientes_delete_own" ON public.clientes;
CREATE POLICY "clientes_delete_own" ON public.clientes FOR DELETE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "productos_select_own" ON public.productos;
CREATE POLICY "productos_select_own" ON public.productos FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "productos_insert_own" ON public.productos;
CREATE POLICY "productos_insert_own" ON public.productos FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "productos_update_own" ON public.productos;
CREATE POLICY "productos_update_own" ON public.productos FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "productos_delete_own" ON public.productos;
CREATE POLICY "productos_delete_own" ON public.productos FOR DELETE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "ventas_select_own" ON public.ventas;
CREATE POLICY "ventas_select_own" ON public.ventas FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "ventas_insert_own" ON public.ventas;
CREATE POLICY "ventas_insert_own" ON public.ventas FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "ventas_update_own" ON public.ventas;
CREATE POLICY "ventas_update_own" ON public.ventas FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "ventas_delete_own" ON public.ventas;
CREATE POLICY "ventas_delete_own" ON public.ventas FOR DELETE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "venta_items_select_own" ON public.venta_items;
CREATE POLICY "venta_items_select_own" ON public.venta_items FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "venta_items_insert_own" ON public.venta_items;
CREATE POLICY "venta_items_insert_own" ON public.venta_items FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "venta_items_update_own" ON public.venta_items;
CREATE POLICY "venta_items_update_own" ON public.venta_items FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "venta_items_delete_own" ON public.venta_items;
CREATE POLICY "venta_items_delete_own" ON public.venta_items FOR DELETE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "cuotas_select_own" ON public.cuotas;
CREATE POLICY "cuotas_select_own" ON public.cuotas FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "cuotas_insert_own" ON public.cuotas;
CREATE POLICY "cuotas_insert_own" ON public.cuotas FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "cuotas_update_own" ON public.cuotas;
CREATE POLICY "cuotas_update_own" ON public.cuotas FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "cuotas_delete_own" ON public.cuotas;
CREATE POLICY "cuotas_delete_own" ON public.cuotas FOR DELETE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "pagos_select_own" ON public.pagos;
CREATE POLICY "pagos_select_own" ON public.pagos FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "pagos_insert_own" ON public.pagos;
CREATE POLICY "pagos_insert_own" ON public.pagos FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "pagos_update_own" ON public.pagos;
CREATE POLICY "pagos_update_own" ON public.pagos FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "pagos_delete_own" ON public.pagos;
CREATE POLICY "pagos_delete_own" ON public.pagos FOR DELETE USING (auth.uid() = user_id);

-- 13. CONFIGURACIÓN DE STORAGE
INSERT INTO storage.buckets (id, name, public)
VALUES ('productos', 'productos', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "storage_productos_select_public" ON storage.objects;
CREATE POLICY "storage_productos_select_public" ON storage.objects
  FOR SELECT USING (bucket_id = 'productos');

DROP POLICY IF EXISTS "storage_productos_insert_own" ON storage.objects;
CREATE POLICY "storage_productos_insert_own" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'productos' AND
    auth.uid() = (storage.foldername(name))[1]::uuid
  );

DROP POLICY IF EXISTS "storage_productos_update_own" ON storage.objects;
CREATE POLICY "storage_productos_update_own" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'productos' AND
    auth.uid() = (storage.foldername(name))[1]::uuid
  );

DROP POLICY IF EXISTS "storage_productos_delete_own" ON storage.objects;
CREATE POLICY "storage_productos_delete_own" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'productos' AND
    auth.uid() = (storage.foldername(name))[1]::uuid
  );

-- 14. TABLA: cash_closures (Cierre de Caja / Arqueo Diario)
CREATE TABLE IF NOT EXISTS public.cash_closures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    fecha DATE NOT NULL,  -- fecha del cierre (día que se cierra)
    total_cobrado NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    efectivo_sistema NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    transferencia_sistema NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    efectivo_real NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    diferencia NUMERIC(12, 2) NOT NULL DEFAULT 0.00,  -- efectivo_real - efectivo_sistema
    estado TEXT NOT NULL DEFAULT 'cerrado',
    notas TEXT,
    creado_por UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    creado_en TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    cerrado_en TIMESTAMPTZ,
    actualizado_en TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE (user_id, fecha)  -- un solo cierre por día por usuario
);

-- Índice para consultas por usuario y fecha
CREATE INDEX IF NOT EXISTS idx_cash_closures_user_fecha ON public.cash_closures(user_id, fecha);

-- Auto-reparación: esta tabla existió con formas distintas según la versión del
-- script. Se agregan, una por una, todas las columnas que la app sincroniza.
ALTER TABLE public.cash_closures
    ADD COLUMN IF NOT EXISTS total_cobrado         NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS efectivo_sistema      NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS transferencia_sistema NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS efectivo_real         NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS diferencia            NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS estado                TEXT NOT NULL DEFAULT 'cerrado',
    ADD COLUMN IF NOT EXISTS notas                 TEXT,
    ADD COLUMN IF NOT EXISTS creado_por            UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS creado_en             TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    ADD COLUMN IF NOT EXISTS cerrado_en            TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS actualizado_en        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- Rellena la auditoría de las filas viejas con `user_id` (siempre existe).
UPDATE public.cash_closures
   SET creado_por = user_id
 WHERE creado_por IS NULL;

-- RLS
ALTER TABLE public.cash_closures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cash_closures_select_own" ON public.cash_closures;
CREATE POLICY "cash_closures_select_own" ON public.cash_closures FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "cash_closures_insert_own" ON public.cash_closures;
CREATE POLICY "cash_closures_insert_own" ON public.cash_closures FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "cash_closures_update_own" ON public.cash_closures;
CREATE POLICY "cash_closures_update_own" ON public.cash_closures FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "cash_closures_delete_own" ON public.cash_closures;
CREATE POLICY "cash_closures_delete_own" ON public.cash_closures FOR DELETE USING (auth.uid() = user_id);

-- 15. TABLA: usuarios (panel de superadmin)
-- Roles: superadmin (gestiona todas las cuentas), admin (su negocio) y user.
DO $$
BEGIN
    CREATE TYPE public.rol_usuario AS ENUM ('superadmin', 'admin', 'user');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT,
    nombre TEXT,
    negocio_nombre TEXT,
    telefono TEXT,
    rol public.rol_usuario NOT NULL DEFAULT 'user',
    creado_en TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Una cuenta de auth tiene una sola fila de usuario.
CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_user_id ON public.usuarios(user_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_rol ON public.usuarios(rol);

ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;

-- Helper SECURITY DEFINER: evita la recursión de RLS al consultar el propio rol.
CREATE OR REPLACE FUNCTION public.es_superadmin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.usuarios u
        WHERE u.user_id = auth.uid() AND u.rol = 'superadmin'
    );
$$;

DROP POLICY IF EXISTS "usuarios_select_own_or_super" ON public.usuarios;
CREATE POLICY "usuarios_select_own_or_super" ON public.usuarios
    FOR SELECT USING (auth.uid() = user_id OR public.es_superadmin());

-- Limpia la política insegura de versiones anteriores de este script.
DROP POLICY IF EXISTS "usuarios_insert_own_or_super" ON public.usuarios;
DROP POLICY IF EXISTS "usuarios_insert_self_sin_rol" ON public.usuarios;
-- Un usuario común solo puede crear SU fila y siempre con rol 'user':
-- si no, cualquiera podría autoasignarse 'superadmin'.
CREATE POLICY "usuarios_insert_self_sin_rol" ON public.usuarios
    FOR INSERT WITH CHECK (
        public.es_superadmin()
        OR (auth.uid() = user_id AND rol = 'user')
    );

DROP POLICY IF EXISTS "usuarios_update_own_or_super" ON public.usuarios;
-- Igual que en el alta: el rol solo lo cambia un superadmin.
CREATE POLICY "usuarios_update_own_or_super" ON public.usuarios
    FOR UPDATE USING (auth.uid() = user_id OR public.es_superadmin())
    WITH CHECK (
        public.es_superadmin()
        OR (auth.uid() = user_id AND rol = 'user')
    );

DROP POLICY IF EXISTS "usuarios_delete_super" ON public.usuarios;
CREATE POLICY "usuarios_delete_super" ON public.usuarios
    FOR DELETE USING (public.es_superadmin());

-- 16. TABLA: apps (apps/locales administrados por el superadmin)
-- Un superadmin ve todas; cada cuenta pertenece a una app vía usuarios.app_id.
CREATE TABLE IF NOT EXISTS public.apps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre TEXT NOT NULL,
    slug TEXT NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT true,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_apps_slug ON public.apps(slug);

ALTER TABLE public.apps ENABLE ROW LEVEL SECURITY;

-- Cualquier cuenta logueada puede leer la app a la que pertenece.
DROP POLICY IF EXISTS "apps_select_autenticado" ON public.apps;
CREATE POLICY "apps_select_autenticado" ON public.apps
    FOR SELECT USING (auth.uid() IS NOT NULL);

-- Crear, renombrar y borrar apps: solo superadmin.
DROP POLICY IF EXISTS "apps_insert_super" ON public.apps;
CREATE POLICY "apps_insert_super" ON public.apps
    FOR INSERT WITH CHECK (public.es_superadmin());

DROP POLICY IF EXISTS "apps_update_super" ON public.apps;
CREATE POLICY "apps_update_super" ON public.apps
    FOR UPDATE USING (public.es_superadmin())
    WITH CHECK (public.es_superadmin());

DROP POLICY IF EXISTS "apps_delete_super" ON public.apps;
CREATE POLICY "apps_delete_super" ON public.apps
    FOR DELETE USING (public.es_superadmin());

-- Pertenencia de cada cuenta a una app (NULL = cuenta suelta / superadmin).
ALTER TABLE public.usuarios
    ADD COLUMN IF NOT EXISTS app_id UUID REFERENCES public.apps(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_usuarios_app ON public.usuarios(app_id);
