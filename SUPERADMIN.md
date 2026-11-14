# Recuperar el panel Superadmin

El panel `/superadmin` no se abre solo: el rol se lee de la tabla
`public.usuarios` de Supabase y las políticas RLS impiden que una cuenta común
se autoasigne `superadmin`. Si entraste con Google y no ves el panel, es porque
tu cuenta todavía no tiene ese rol (o porque faltan tablas de la última
migración).

## Camino rápido (1 minuto)

1. Abrí la app y entrá a **Balance → Cuenta → Superadmin → Ver acceso al panel**
   (o directamente `/superadmin`).
2. En la tarjeta **“Recuperar acceso de superadmin”**, tocá **Copiar SQL**.
   El SQL ya viene con el email de tu cuenta de Google.
3. En Supabase: **SQL Editor → New query**, pegá y tocá **Run**.
4. Volvé a la app y tocá **“Volver a leer mi rol”**.
5. Si el panel se abre pero muestra un aviso de tablas faltantes, descargá
   [`reparar-superadmin.sql`](../supabase/sql/reparar-superadmin.sql) desde el
   mismo cartel, pegalo en el SQL Editor y ejecutalo. Crea `audit_log`,
   `impersonaciones` y las funciones del panel sin borrar datos.

## Por qué hace falta el SQL

La tabla `usuarios` tiene RLS:

- un usuario común solo puede crear su fila con rol `user`;
- solo un `superadmin` puede cambiar roles.

Eso es correcto desde el punto de vista de seguridad. El SQL del cartel se
ejecuta en el SQL Editor de Supabase (con permisos de administrador del
proyecto) y es la única forma de destrabar la primera cuenta.

## Si querés que el primer usuario se auto-reclame

Después de ejecutar `supabase/sql/reparar-superadmin.sql`, la función
`public.reclamar_superadmin()` permite que la primera cuenta logueada reclame
el rol **solo si todavía no existe ningún superadmin**. En la pantalla de
acceso vas a ver el botón **“Reclamar superadmin”**.

## Promover otra cuenta

Desde Supabase → SQL Editor:

```sql
insert into public.usuarios (user_id, email, nombre, rol)
select id, email, coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name'), 'superadmin'
from auth.users
where email = 'OTRO-CORREO@gmail.com'
on conflict (user_id) do update set rol = 'superadmin';
```

Después, esa persona tiene que tocar **“Volver a leer mi rol”** en
`/superadmin` o recargar la app.

## Si el panel se ve incompleto

La última versión del panel usa:

- `public.audit_log` (auditoría),
- `public.impersonaciones` (soporte/seguridad),
- `public.apps` (apps/locales),
- `public.resumen_cuenta(...)` (resumen de soporte).

Si falta alguna, el panel muestra un cartel **“Faltan tablas para el panel
completo”** con el link para descargar
[`reparar-superadmin.sql`](../supabase/sql/reparar-superadmin.sql). Ejecutalo
completo en el SQL Editor y recargá.

## Si ya existe otro superadmin

La función de reclamo no te deja entrar (devuelve `ya_existe_superadmin`).
Entrá con esa cuenta o usá el bloque manual de arriba para asignarte el rol.
