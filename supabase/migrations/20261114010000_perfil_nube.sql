-- Perfil extendido: foto y datos personales que se imprimen en los comprobantes.
-- Idempotente: se puede correr sobre una base existente sin borrar datos.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS contacto_email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS perfil_direccion TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS foto_url TEXT;

-- El cliente guarda su perfil con upsert. La fila inicial la crea el trigger
-- handle_new_user (SECURITY DEFINER), pero el upsert del cliente necesita esta
-- política de INSERT para el caso de filas nuevas.
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);
