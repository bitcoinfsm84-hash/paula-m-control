# Acceso con Google — puesta en marcha

Esta app ya no tiene modo invitado ni contraseñas. **Para usarla hay que entrar
con una cuenta de Google.** Cada cuenta tiene su propia libreta; los datos se
guardan en el dispositivo y se sincronizan con Supabase.

---

## 1. Cómo funciona (rápido)

1. Cualquier ruta privada (`/`, `/clientes`, `/ventas`, `/admin`, …) pasa por
   `src/middleware.ts`. Si no hay cookie de sesión de Supabase, redirige a
   `/login?next=…`.
2. `/login` solo ofrece **Continuar con Google**. No hay formulario de correo ni
   de teléfono.
3. Google vuelve a `/auth/callback`, la app canjea el código por una sesión y
   entra a la libreta.
4. `AuthGate` vuelve a comprobar la sesión en el cliente antes de montar la
   libreta (defensa extra y cierre al cerrar sesión).
5. La primera vez que una persona entra con Google, los datos que estaban
   cargados en el modo invitado de ese dispositivo se importan a su cuenta y se
   suben a la nube. Después se muestra un aviso: *“Tus datos ya están en tu
   cuenta”*.
6. Las políticas RLS de Supabase (`auth.uid() = user_id`) siguen siendo la
   seguridad real de los datos.

---

## 2. Estado actual del proyecto

Verificado contra el proyecto de producción:

- El proveedor **Google ya está habilitado** en Supabase (el login redirige a
  `accounts.google.com`).
- La app de producción es `https://paula-m-control-app.vercel.app`.
- La configuración de correo (`mailer_autoconfirm`) no afecta al ingreso con
  Google: Google ya valida el correo.

Si el botón “Continuar con Google” falla, revisá los puntos 3 y 4.

---

## 3. Supabase

### 3.1 Proveedor Google

1. Supabase → tu proyecto → **Authentication → Providers → Google**.
2. Activá el proveedor.
3. Pegá el **Client ID** y el **Client Secret** del cliente OAuth de Google
   Cloud (punto 4).
4. Guardá.

### 3.2 URL Configuration

Supabase → **Authentication → URL Configuration**:

- **Site URL**: `https://paula-m-control-app.vercel.app`
- **Redirect URLs**:
  - `https://paula-m-control-app.vercel.app/**`
  - `http://localhost:3000/**` (solo si probás en tu máquina)

La app vuelve siempre a `/auth/callback`; no hace falta agregar esa ruta por
separado si usás el comodín `/**`.

### 3.3 Tablas y roles

El esquema está en [`schema.sql`](schema.sql). Si es un proyecto nuevo, ejecutalo
completo en **SQL Editor**. Además de las tablas de negocio crea `public.usuarios`
y las políticas de roles.

Para que la dueña pueda entrar al panel de superadmin, asignale el rol una vez:

```sql
insert into public.usuarios (user_id, email, nombre, rol)
select id,
       email,
       coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'nombre'),
       'superadmin'
from auth.users
where email = 'TU-CORREO@gmail.com'
on conflict (user_id) do update set rol = 'superadmin';
```

Las demás cuentas que entran con Google se crean solas como `user` (la app hace
un alta best-effort en `public.usuarios` al iniciar sesión).

---

## 4. Google Cloud

1. Entrá a <https://console.cloud.google.com/> y creá (o elegí) un proyecto.
2. **APIs y servicios → Pantalla de consentimiento de OAuth**:
   - Tipo: **Externo**.
   - Completá nombre de la app, correo de soporte y correo de contacto.
   - En *Usuarios de prueba* agregá tu Gmail mientras la app esté en modo
     “Testing”; si no, Google solo deja entrar a las cuentas autorizadas.
3. **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de
   OAuth**:
   - Tipo: **Aplicación web**.
   - **URI de redirección autorizado**:
     `https://<TU-PROYECTO>.supabase.co/auth/v1/callback`
     (es el callback de Supabase, **no** el de la app).
4. Copiá el Client ID y el Client Secret a Supabase (punto 3.1).
5. Si la app está en modo Testing, agregá como usuario de prueba a cada persona
   que vaya a entrar, o publicá la app (Google puede pedir verificación si pedís
   scopes sensibles; esta app solo usa `email` y `profile`, que no lo requieren).

---

## 5. Vercel

En **Settings → Environment Variables** (Production y Preview):

| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<TU-PROYECTO>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | la clave **anon/publishable** (nunca la service_role) |
| `NEXT_PUBLIC_DEMO_MODE` | `false` |

Después de cambiar variables, **Redeploy**. Las variables `NEXT_PUBLIC_*` se
congelan en el build.

---

## 6. Prueba recomendada (sin perder las pruebas cargadas)

> **No borres los datos del navegador antes de este paso.** Si ya cargaste
> clientes/ventas de prueba, la app los importa a tu cuenta en el primer ingreso.

1. Abrí `https://paula-m-control-app.vercel.app` en el mismo navegador donde
   están los datos de prueba.
2. Debería llevarte a `/login`.
3. Tocá **Continuar con Google** y elegí tu cuenta.
4. Vas a volver a la libreta. Revisá que aparezcan tus clientes/ventas y que se
   muestre el aviso de importación.
5. Andá a **Balance → Nube y sincronización** y tocá **Sincronizar ahora**.
6. Abrí la app desde otro dispositivo con la misma cuenta: los datos deberían
   estar ahí.

---

## 7. Problemas típicos

| Síntoma | Causa probable | Solución |
|---|---|---|
| “El ingreso con Google no está habilitado en Supabase” | Falta activar el proveedor | Punto 3.1 |
| `redirect_uri_mismatch` | La URI de Google Cloud no es el callback de Supabase | Punto 4.3 |
| Vuelve a `/login?error=intercambio` | URL Configuration de Supabase o el código venció | Revisar 3.2 y reintentar desde una sola pestaña |
| La app queda en “Verificando tu cuenta…” | Falta `NEXT_PUBLIC_SUPABASE_*` en el build | Punto 5 y Redeploy |
| Entra pero no aparecen los datos de prueba | Se inició sesión con otra cuenta en el mismo dispositivo | El modo invitado solo se importa una vez, a la primera cuenta |
| La libreta no sincroniza | Sin conexión o RLS/tablas sin crear | Revisar `schema.sql` y el estado en Balance |

---

## 8. Archivos involucrados

- [`src/middleware.ts`](src/middleware.ts) — cierre de rutas privadas.
- [`src/lib/authRoutes.ts`](src/lib/authRoutes.ts) — reglas de rutas públicas y
  validación del destino `next`.
- [`src/components/auth/AuthGate.tsx`](src/components/auth/AuthGate.tsx) —
  comprobación de sesión en el cliente.
- [`src/components/auth/SessionGuard.tsx`](src/components/auth/SessionGuard.tsx)
  — importación de los datos del modo invitado y sincronización inicial.
- [`src/app/login/page.tsx`](src/app/login/page.tsx) — pantalla de ingreso con
  Google.
- [`src/app/auth/callback/route.ts`](src/app/auth/callback/route.ts) — vuelta de
  Google y creación de cookies.
- [`src/app/cuenta/page.tsx`](src/app/cuenta/page.tsx) — datos de la cuenta,
  sincronización y cierre de sesión.
