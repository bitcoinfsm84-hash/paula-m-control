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

-- Perfil extendido: foto y datos personales para los comprobantes.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS contacto_email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS perfil_direccion TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS foto_url TEXT;

-- El cliente sube su perfil con upsert (la fila ya la crea el trigger).
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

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
    nota_promesa TEXT,
    reprogramada_en TIMESTAMPTZ,
    historial_reprogramaciones JSONB NOT NULL DEFAULT '[]'::jsonb,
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

-- Reclamo seguro del primer superadmin.
-- La app no puede autoasignarse el rol por RLS; esta función permite que la
-- primera cuenta logueada lo reclame SOLO si todavía no existe ningún
-- superadmin. Es el arranque del panel en una instalación nueva.
CREATE OR REPLACE FUNCTION public.reclamar_superadmin()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_email text;
    v_existe boolean;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    END IF;

    PERFORM pg_advisory_xact_lock(74219);

    SELECT EXISTS (SELECT 1 FROM public.usuarios WHERE rol = 'superadmin')
    INTO v_existe;

    IF v_existe THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'ya_existe_superadmin');
    END IF;

    SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

    INSERT INTO public.usuarios (user_id, email, nombre, rol)
    VALUES (v_uid, v_email, null, 'superadmin')
    ON CONFLICT (user_id) DO UPDATE
        SET rol = 'superadmin', actualizado_en = now();

    RETURN jsonb_build_object('ok', true, 'motivo', 'reclamado');
EXCEPTION WHEN others THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
END;
$$;

REVOKE ALL ON FUNCTION public.reclamar_superadmin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reclamar_superadmin() TO authenticated;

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

-- 17. AUDITORÍA (Fase 1: confianza)
-- Registro de quién hizo qué. Sin políticas de UPDATE/DELETE: es inmutable
-- desde el cliente. Las altas/cambios de usuarios y apps las escriben triggers
-- del lado del servidor, así que no se pueden saltear desde la app.
CREATE TABLE IF NOT EXISTS public.audit_log (
    id BIGSERIAL PRIMARY KEY,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    actor_user_id UUID,
    actor_email TEXT,
    accion TEXT NOT NULL,
    entidad TEXT,
    entidad_id TEXT,
    entidad_email TEXT,
    app_id UUID,
    detalle JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_audit_creado ON public.audit_log(creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_audit_accion ON public.audit_log(accion);
CREATE INDEX IF NOT EXISTS idx_audit_entidad ON public.audit_log(entidad, entidad_id);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON public.audit_log(actor_user_id);

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- Solo el superadmin lee la auditoría.
DROP POLICY IF EXISTS "audit_select_super" ON public.audit_log;
CREATE POLICY "audit_select_super" ON public.audit_log
    FOR SELECT USING (public.es_superadmin());

-- El superadmin puede anotar eventos de aplicación (soporte, exportaciones).
DROP POLICY IF EXISTS "audit_insert_super" ON public.audit_log;
CREATE POLICY "audit_insert_super" ON public.audit_log
    FOR INSERT WITH CHECK (public.es_superadmin());

-- Auditoría de cambios en cuentas (alta, rol, app, baja).
CREATE OR REPLACE FUNCTION public.audit_usuarios()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_accion TEXT;
    v_actor_email TEXT;
BEGIN
    SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();

    IF TG_OP = 'INSERT' THEN
        v_accion := 'cuenta_alta';
        INSERT INTO public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, app_id, detalle
        ) VALUES (
            auth.uid(), v_actor_email, v_accion, 'usuarios', NEW.user_id::text, NEW.email, NEW.app_id,
            jsonb_build_object('rol', NEW.rol, 'app_id', NEW.app_id)
        );
        RETURN NEW;
    END IF;

    IF TG_OP = 'DELETE' THEN
        INSERT INTO public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, app_id, detalle
        ) VALUES (
            auth.uid(), v_actor_email, 'cuenta_baja', 'usuarios', OLD.user_id::text, OLD.email, OLD.app_id,
            jsonb_build_object('rol', OLD.rol, 'app_id', OLD.app_id)
        );
        RETURN OLD;
    END IF;

    -- UPDATE: solo auditamos lo que importa (rol o app).
    IF NEW.rol IS DISTINCT FROM OLD.rol THEN
        INSERT INTO public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, app_id, detalle
        ) VALUES (
            auth.uid(), v_actor_email, 'cuenta_rol', 'usuarios', NEW.user_id::text, NEW.email, NEW.app_id,
            jsonb_build_object('rol_anterior', OLD.rol, 'rol_nuevo', NEW.rol)
        );
    END IF;

    IF NEW.app_id IS DISTINCT FROM OLD.app_id THEN
        INSERT INTO public.audit_log (
            actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, app_id, detalle
        ) VALUES (
            auth.uid(), v_actor_email, 'cuenta_app', 'usuarios', NEW.user_id::text, NEW.email, NEW.app_id,
            jsonb_build_object('app_anterior', OLD.app_id, 'app_nueva', NEW.app_id)
        );
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_usuarios ON public.usuarios;
CREATE TRIGGER trg_audit_usuarios
    AFTER INSERT OR UPDATE OR DELETE ON public.usuarios
    FOR EACH ROW EXECUTE FUNCTION public.audit_usuarios();

-- Auditoría de apps (alta, pausa/activación, baja).
CREATE OR REPLACE FUNCTION public.audit_apps()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_accion TEXT;
    v_actor_email TEXT;
BEGIN
    SELECT email INTO v_actor_email FROM auth.users WHERE id = auth.uid();

    IF TG_OP = 'INSERT' THEN
        v_accion := 'app_alta';
        INSERT INTO public.audit_log (actor_user_id, actor_email, accion, entidad, entidad_id, app_id, detalle)
        VALUES (auth.uid(), v_actor_email, v_accion, 'apps', NEW.id::text, NEW.id,
                jsonb_build_object('nombre', NEW.nombre, 'slug', NEW.slug));
        RETURN NEW;
    END IF;

    IF TG_OP = 'DELETE' THEN
        INSERT INTO public.audit_log (actor_user_id, actor_email, accion, entidad, entidad_id, app_id, detalle)
        VALUES (auth.uid(), v_actor_email, 'app_baja', 'apps', OLD.id::text, OLD.id,
                jsonb_build_object('nombre', OLD.nombre, 'slug', OLD.slug));
        RETURN OLD;
    END IF;

    IF NEW.activo IS DISTINCT FROM OLD.activo THEN
        INSERT INTO public.audit_log (actor_user_id, actor_email, accion, entidad, entidad_id, app_id, detalle)
        VALUES (auth.uid(), v_actor_email,
                CASE WHEN NEW.activo THEN 'app_activada' ELSE 'app_pausada' END,
                'apps', NEW.id::text, NEW.id,
                jsonb_build_object('nombre', NEW.nombre, 'activo', NEW.activo));
    ELSIF NEW.nombre IS DISTINCT FROM OLD.nombre THEN
        INSERT INTO public.audit_log (actor_user_id, actor_email, accion, entidad, entidad_id, app_id, detalle)
        VALUES (auth.uid(), v_actor_email, 'app_renombrada', 'apps', NEW.id::text, NEW.id,
                jsonb_build_object('antes', OLD.nombre, 'ahora', NEW.nombre));
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_apps ON public.apps;
CREATE TRIGGER trg_audit_apps
    AFTER INSERT OR UPDATE OR DELETE ON public.apps
    FOR EACH ROW EXECUTE FUNCTION public.audit_apps();

-- Soporte: resumen de solo lectura de una cuenta.
-- SECURITY DEFINER (salta RLS) y deja registro propio: el acceso queda auditado
-- aunque el cliente no lo anote. Pide un motivo obligatorio.
CREATE OR REPLACE FUNCTION public.resumen_cuenta(target UUID, motivo TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_resultado JSONB;
    v_email TEXT;
BEGIN
    IF NOT public.es_superadmin() THEN
        RAISE EXCEPTION 'Solo un superadmin puede ver el resumen de una cuenta'
            USING ERRCODE = '42501';
    END IF;

    IF motivo IS NULL OR length(btrim(motivo)) < 3 THEN
        RAISE EXCEPTION 'Indicá un motivo (mínimo 3 caracteres) para ver esta cuenta'
            USING ERRCODE = '22023';
    END IF;

    SELECT email INTO v_email FROM public.usuarios WHERE user_id = target;

    SELECT jsonb_build_object(
        'user_id', u.user_id,
        'email', u.email,
        'nombre', u.nombre,
        'negocio_nombre', u.negocio_nombre,
        'rol', u.rol,
        'app_id', u.app_id,
        'creado_en', u.creado_en,
        'clientes', (SELECT count(*) FROM public.clientes c WHERE c.user_id = u.user_id),
        'productos', (SELECT count(*) FROM public.productos p WHERE p.user_id = u.user_id),
        'ventas', (SELECT count(*) FROM public.ventas v WHERE v.user_id = u.user_id),
        'cuotas', (SELECT count(*) FROM public.cuotas q WHERE q.user_id = u.user_id),
        'pagos', (SELECT count(*) FROM public.pagos g WHERE g.user_id = u.user_id),
        'cierres', (SELECT count(*) FROM public.cash_closures cc WHERE cc.user_id = u.user_id)
    )
    INTO v_resultado
    FROM public.usuarios u
    WHERE u.user_id = target;

    IF v_resultado IS NULL THEN
        RAISE EXCEPTION 'No encontramos esa cuenta' USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.audit_log (
        actor_user_id, actor_email, accion, entidad, entidad_id, entidad_email, detalle
    ) VALUES (
        auth.uid(),
        (SELECT email FROM auth.users WHERE id = auth.uid()),
        'soporte_ver_cuenta',
        'usuarios',
        target::text,
        v_email,
        jsonb_build_object('motivo', btrim(motivo))
    );

    RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.resumen_cuenta(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resumen_cuenta(UUID, TEXT) TO authenticated;

-- 19. IMPERSONACIÓN (soporte real, auditado y con vencimiento)
-- La escribe SOLO la Edge Function `impersonar` con service role: no hay
-- políticas de INSERT/UPDATE/DELETE, así que el cliente no puede tocarla.
CREATE TABLE IF NOT EXISTS public.impersonaciones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID NOT NULL,
    actor_email TEXT,
    target_user_id UUID NOT NULL,
    target_email TEXT,
    motivo TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'activa',
    creado_en TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    expira_en TIMESTAMPTZ NOT NULL,
    finalizada_en TIMESTAMPTZ,
    CONSTRAINT impersonaciones_estado_valido
        CHECK (estado IN ('activa', 'finalizada', 'expirada'))
);

CREATE INDEX IF NOT EXISTS idx_impersonaciones_actor
    ON public.impersonaciones(actor_user_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_impersonaciones_estado
    ON public.impersonaciones(estado, expira_en);

ALTER TABLE public.impersonaciones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "impersonaciones_select_super" ON public.impersonaciones;
CREATE POLICY "impersonaciones_select_super" ON public.impersonaciones
    FOR SELECT USING (public.es_superadmin());

-- ==============================================================================
-- 20. MULTI-TENANT (FASE 1) — PASO SIGUIENTE
-- ==============================================================================
-- Después de este script, ejecutá en el mismo SQL Editor:
--     supabase/sql/multi-tenant-fase1.sql
-- Crea `negocios` y `miembros_negocio`, agrega `negocio_id` a las tablas de
-- datos y reemplaza las políticas RLS por las de multi-tenant (admin/empleado/
-- revendedor; superadmin solo negocios y miembros).
-- Migración formal: supabase/migrations/20261115000000_multi_tenant.sql
-- Documentación: MULTI-TENANT.md

-- ==============================================================================
-- 21. CATÁLOGO PÚBLICO (FASE 2.1) — PASO SIGUIENTE
-- ==============================================================================
--     supabase/sql/fase2-1-catalogo-publico.sql
-- Agrega `slug`/`telefono` a `negocios`, `descripcion` a `productos` y las RPC
-- públicas `catalogo_publico` / `catalogo_producto_publico` (catálogo sin login).
-- Migración formal: supabase/migrations/20261116000000_catalogo_publico.sql
-- Documentación: CATALOGO-PUBLICO.md

-- ==============================================================================
-- 22. EQUIPO E INVITACIONES (FASE 3) — PASO SIGUIENTE
-- ==============================================================================
--     supabase/sql/fase3-equipo-invitaciones.sql
-- Crea las RPC `invitar_miembro`, `equipo_negocio` y `cambiar_estado_miembro`
-- (SECURITY DEFINER, solo `authenticated`) para invitar por email sin exponer
-- datos de terceros. El alta de negocio del onboarding es un INSERT normal en
-- `negocios` (RLS: dueno_id = auth.uid(); el trigger de Fase 1 deja admin).
-- Migración formal: supabase/migrations/20261117000000_equipo_invitaciones.sql
-- Documentación: ONBOARDING-Y-EQUIPO.md

-- ==============================================================================
-- 23. SUSCRIPCIONES Y BILLETERA PREPAGA (FASE 4) — PASO SIGUIENTE
-- ==============================================================================
--     supabase/sql/fase4-suscripciones.sql
-- Crea `planes` (Emprendedor/Equipo/Mayorista), `suscripciones` (una por
-- negocio) y `billetera_movimientos`; asigna trial de 45 días a los negocios
-- nuevos y a los existentes; agrega validación de límites a `invitar_miembro`;
-- y crea las RPC `mi_suscripcion`, `cargar_saldo_negocio` y `admin_negocios`.
-- Los datos de cobro (alias/CBU/WhatsApp) se configuran por variables de
-- entorno: NEXT_PUBLIC_ALIAS_COBRO, NEXT_PUBLIC_CBU_COBRO y
-- NEXT_PUBLIC_WHATSAPP_COBRO.
-- Migración formal: supabase/migrations/20261118000000_suscripciones.sql
-- Documentación: SUSCRIPCIONES.md

-- ==============================================================================
-- 24. IDENTIDAD DEL NEGOCIO (FASE 5) - PASO SIGUIENTE
-- ==============================================================================
--     supabase/sql/fase5-identidad-negocio.sql
-- Agrega `negocios.logo_url` (logo del negocio), hace backfill con la foto del
-- dueño y redefine `catalogo_negocio_json` para priorizar el logo del negocio.
-- La cabecera y los comprobantes leen nombre/teléfono/logo del negocio para
-- TODOS los roles; el UPDATE de `negocios` queda restringido al admin/dueño.
-- Migración formal: supabase/migrations/20261119000000_identidad_negocio.sql
-- Documentación: IDENTIDAD-NEGOCIO.md

-- ==============================================================================
-- 25. INVITACIONES POR LINK Y WHATSAPP (FASE 6) - PASO SIGUIENTE
-- ==============================================================================
--     supabase/sql/fase6-invitaciones-link.sql
-- Crea `invitaciones_pendientes` (token único por negocio/email), reemplaza
-- `invitar_miembro` para devolver un link cuando el correo todavía no tiene
-- cuenta, y agrega `aceptar_invitacion` e `invitaciones_negocio`. El link se
-- arma con `app.public_url` (por defecto https://paula-m-control-app.vercel.app).
-- Migración formal: supabase/migrations/20261120000000_invitaciones_link.sql
-- Documentación: INVITACIONES.md

-- ==============================================================================
-- 26. FIXES DE AUDITORÍA (FASE 9) - PASO SIGUIENTE
-- ==============================================================================
--     supabase/sql/fase9-fixes-auditoria.sql
-- H-01: trigger BEFORE INSERT en clientes/ventas que bloquea altas si la
-- suscripción del negocio está vencida (pagos queda sin bloqueo para cobrar).
-- H-02: reemplaza UNIQUE(user_id, fecha) de cash_closures por
-- UNIQUE(negocio_id, fecha) para que un mismo usuario cierre caja en dos
-- negocios el mismo día.
-- Migración formal: supabase/migrations/20261121000000_fixes_auditoria.sql
-- Documentación: AUDITORIA-SAAS.md

-- ==============================================================================
-- 27. CATÁLOGO E-COMMERCE (FASE 10) - PASO SIGUIENTE
-- ==============================================================================
--     supabase/sql/fase10-catalogo-ecommerce.sql
-- Agrega `productos.codigo` (SKU único por negocio, case-insensitive), crea el
-- bucket público `productos` con políticas de Storage por negocio y agrega
-- `codigo` a las RPC `catalogo_publico` / `catalogo_producto_publico`.
-- Migración formal: supabase/migrations/20261122000000_catalogo_ecommerce.sql
-- Documentación: CATALOGO-PUBLICO.md

-- ==============================================================================
-- 28. HARDENING DE ROLES EN STORAGE (FASE 10.1) - PASO SIGUIENTE
-- ==============================================================================
--     supabase/sql/fase10-1-storage-roles.sql
-- Reemplaza las políticas de storage.objects del bucket `productos` para que
-- INSERT/UPDATE/DELETE apliquen explícitamente a `authenticated` y validen
-- negocio/rol con f10_puede_escribir_foto; revendedor y anon solo leen.
-- Migración formal: supabase/migrations/20261123000000_storage_roles.sql
-- Documentación: CATALOGO-PUBLICO.md

-- ==============================================================================
-- 29. MÉTRICAS SAAS PARA SUPERADMIN (FASE 12) - PASO SIGUIENTE
-- ==============================================================================
--     supabase/sql/fase12-metricas-saas.sql
-- RPC `admin_metricas_saas()`: MRR de planes activos, negocios activos/trial/
-- vencidos, ventas/clientes/productos globales y desglose por plan.
-- Sólo superadmin; no expone datos personales.
-- Migración formal: supabase/migrations/20261125000000_metricas_saas.sql

-- ==============================================================================
-- 30. SLUGS DE PRODUCTOS (FASE 13) - PASO SIGUIENTE
-- ==============================================================================
--     supabase/sql/fase13-slugs-productos.sql
-- Agrega productos.slug, slugify + trigger de unicidad por negocio, backfill y
-- RPC de catálogo que devuelven slug (incluye búsqueda por slug legible).
-- Migración formal: supabase/migrations/20261203000000_slugs_productos.sql
