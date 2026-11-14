-- =============================================================================
-- REPARACIÓN DEL PANEL SUPERADMIN
--
-- Para una base existente de Paula M control (la tabla public.usuarios ya
-- tiene que existir). Si la base es nueva, ejecutá schema.sql completo.
--
-- Ejecutar TODO este archivo en Supabase -> SQL Editor -> New query -> Run.
-- Es idempotente: crea lo que falta (auditoría, impersonaciones, funciones)
-- sin borrar datos. No toca las tablas de negocio.
--
-- Después de ejecutarlo:
--   1) Volvé a la app -> Superadmin -> "Volver a leer mi rol".
--   2) Si tu cuenta no tiene rol, usá el botón "Reclamar superadmin" o el
--      bloque manual del final del archivo.
-- =============================================================================

create or replace function public.es_superadmin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.usuarios u
        where u.user_id = auth.uid() and u.rol = 'superadmin'
    );
$$;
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
-- =============================================================================
-- RECLAMO SEGURO DEL PRIMER SUPERADMIN
-- Permite que la primera cuenta logueada reclame el rol si todavía no existe
-- ningún superadmin. Las siguientes cuentas no pueden usarlo.
-- =============================================================================

create or replace function public.reclamar_superadmin()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid uuid := auth.uid();
    v_email text;
    v_existe boolean;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
    end if;

    -- Serializa dos reclamos simultáneos.
    perform pg_advisory_xact_lock(74219);

    select exists (
        select 1 from public.usuarios where rol = 'superadmin'
    ) into v_existe;

    if v_existe then
        return jsonb_build_object('ok', false, 'motivo', 'ya_existe_superadmin');
    end if;

    select email into v_email from auth.users where id = v_uid;

    insert into public.usuarios (user_id, email, nombre, rol)
    values (v_uid, v_email, null, 'superadmin')
    on conflict (user_id) do update
        set rol = 'superadmin',
            actualizado_en = now();

    return jsonb_build_object('ok', true, 'motivo', 'reclamado');
exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'error', 'detalle', sqlerrm);
end;
$$;

revoke all on function public.reclamar_superadmin() from public;
grant execute on function public.reclamar_superadmin() to authenticated;

-- =============================================================================
-- OPCIÓN MANUAL (si ya existe otro superadmin o querés forzar tu cuenta)
-- Descomentá, cambiá el email y ejecutá esta parte.
-- =============================================================================

-- insert into public.usuarios (user_id, email, nombre, rol)
-- select id, email, coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name'), 'superadmin'
-- from auth.users
-- where email = 'TU-CORREO@gmail.com'
-- on conflict (user_id) do update set rol = 'superadmin';

-- Verificación final:
select user_id, email, rol, creado_en
from public.usuarios
order by creado_en;
