-- ============================================================================
-- Bootstrap SOLO PARA PRUEBAS LOCALES (no ejecutar en Supabase).
--
-- Simula el entorno de Supabase sobre un PostgreSQL 17 pelado:
--   * roles anon / authenticated / service_role
--   * schema auth con auth.users y auth.uid()
--   * schema storage mínimo + storage.foldername()
--   * usuarios de prueba (Paula dueña, empleada, revendedora, superadmin,
--     y un usuario de otro negocio para comprobar el aislamiento)
--
-- Se corre ANTES de schema.sql y de la migración multi-tenant.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ---------------------------------------------------------------------------
-- Roles de Supabase
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        CREATE ROLE anon NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        CREATE ROLE service_role NOLOGIN BYPASSRLS;
    END IF;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Schema auth
-- ---------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS auth;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS auth.users (
    id uuid PRIMARY KEY,
    email text,
    raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
    raw_app_meta_data jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
    SELECT NULLIF(
        coalesce(
            nullif(current_setting('request.jwt.claim.sub', true), ''),
            nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
        ),
        ''
    )::uuid;
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS text
LANGUAGE sql
STABLE
AS $$
    SELECT coalesce(
        nullif(current_setting('request.jwt.claim.role', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
    );
$$;

CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
    SELECT coalesce(
        nullif(current_setting('request.jwt.claims', true), '')::jsonb,
        '{}'::jsonb
    );
$$;

GRANT SELECT ON auth.users TO authenticated;

-- ---------------------------------------------------------------------------
-- Schema storage (lo mínimo que usan las políticas del schema)
-- ---------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS storage;
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS storage.buckets (
    id text PRIMARY KEY,
    name text NOT NULL,
    public boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS storage.objects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    bucket_id text,
    name text NOT NULL,
    owner uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- storage.foldername('productos/<uid>/foto.jpg') => {productos, <uid>}
CREATE OR REPLACE FUNCTION storage.foldername(name text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1];
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;

-- ---------------------------------------------------------------------------
-- Usuarios de prueba (UUIDs fijos para los tests)
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    ('11111111-1111-1111-1111-111111111111', 'paula@test.local',   '{"full_name":"Paula"}'::jsonb),
    ('22222222-2222-2222-2222-222222222222', 'empleada@test.local', '{"full_name":"Empleada"}'::jsonb),
    ('33333333-3333-3333-3333-333333333333', 'revendedora@test.local', '{"full_name":"Revendedora"}'::jsonb),
    ('44444444-4444-4444-4444-444444444444', 'superadmin@test.local', '{"full_name":"Superadmin"}'::jsonb),
    ('55555555-5555-5555-5555-555555555555', 'otra@test.local',     '{"full_name":"Otra Dueña"}'::jsonb),
    ('66666666-6666-6666-6666-666666666666', 'intrusa@test.local',  '{"full_name":"Sin negocio"}'::jsonb)
ON CONFLICT (id) DO NOTHING;
