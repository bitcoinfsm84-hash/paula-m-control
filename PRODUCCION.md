# Pase a producción real — Paula M control

> **Acceso:** la app ya no tiene modo invitado ni login por correo/teléfono.
> Todas las personas entran con Google. Antes de desplegar revisá
> [`AUTENTICACION-GOOGLE.md`](AUTENTICACION-GOOGLE.md): proveedor Google,
> Redirect URLs y variables de Vercel.
>
> Estado del código: build de producción limpio, typecheck OK, tests OK y
> recorrido local probado. El QA contra Supabase real queda pendiente de
> credenciales/acceso al proyecto (ver el final).

---

## 0. Antes de tocar nada

1. **Backup de Supabase** si ya hay datos reales:
   Supabase → Database → Backups (o `pg_dump`).
2. **Cerrar la app** en todos los dispositivos/navegadores donde la hayas usado.
3. Tené a mano:
   - URL del proyecto Supabase (`https://xxxx.supabase.co`).
   - Clave **anon/public** (nunca la `service_role`).
   - URL de producción de Vercel.

---

## 1. Limpiar la base de datos (manual, en Supabase)

**No puedo ejecutar SQL en tu proyecto desde acá.** Tenés que hacerlo vos:

1. Supabase → **SQL Editor** → New query.
2. Pegá **todo** el contenido de [`supabase/sql/limpiar_datos.sql`](supabase/sql/limpiar_datos.sql).
3. **Run**.
4. Ejecutá la consulta de verificación que está al final del archivo: debe dar
   **0** en `clientes`, `productos`, `ventas`, `venta_items`, `cuotas` y `pagos`.

### Qué hace exactamente

- `TRUNCATE` de las tablas de negocio: `pagos`, `cuotas`, `venta_items`,
  `ventas`, `clientes`, `productos`.
- Si existiera una tabla `gastos`, la limpia también (la app actual **no tiene**
  tabla ni módulo de gastos).
- **No** borra `public.profiles`, **no** borra `auth.users`, **no** toca RLS,
  políticas, índices, triggers ni Storage.
- Los IDs son **UUID**, no números autoincrementales: no hay secuencia que
  reiniciar. Las filas nuevas tendrán UUID nuevos.
- `RESTART IDENTITY` queda por compatibilidad, pero no cambia los UUID.

> Si volvés a correr el script, es seguro: `TRUNCATE` no falla por datos y no
> toca la estructura.

---

## 2. Limpiar los datos locales del navegador (MUY IMPORTANTE)

La app es local-first: **limpiar Supabase no limpia IndexedDB**. Si el navegador
todavía tiene la demo (Marta, Lucía, etc.) o datos de prueba, al abrir la app
con sesión iniciada se pueden volver a subir a Supabase.

### Opción A — con el build nuevo (recomendado)

Después de desplegar este código:

1. Abrí la app → **Balance/Admin → Cuenta**.
2. Bajá hasta **“Datos de este dispositivo”**.
3. **Borrar datos locales** → confirmar.
4. La app recarga y queda en cero.

### Opción B — sin depender del build

En el navegador donde usaste la app:

- Chrome/Edge en PC: DevTools → Application → Storage → **Clear site data**.
- Android: Ajustes → Sitios → la app → **Borrar y restablecer**.
- iPhone: Ajustes → Safari → Avanzado → Datos de sitios web → buscar el dominio
  → eliminar.
- Si está instalada como PWA, desinstalala y volvé a instalarla después.

> Hacelo **antes** de ejecutar el SQL o, como mínimo, **con la app cerrada**.
> El botón “Borrar datos locales” no borra Supabase; solo este dispositivo.

---

## 3. Variables de entorno en Vercel

Vercel → tu proyecto → **Settings → Environment Variables**. Cargalas para
**Production** y **Preview**:

| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://TU-PROYECTO.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | tu clave **anon/public** |
| `NEXT_PUBLIC_DEMO_MODE` | `false` |
| `NEXT_PUBLIC_APP_NAME` | `Paula M control` (opcional) |
| `NEXT_PUBLIC_DEFAULT_CURRENCY` | `ARS` (opcional) |

- **No** cargues `SUPABASE_SERVICE_ROLE_KEY`: la app no la usa y no debe estar en
  el cliente.
- Las variables `NEXT_PUBLIC_*` se congelan en el build: después de cambiarlas,
  hacé **Redeploy**.
- `NEXT_PUBLIC_DEMO_MODE=false` es lo que evita que una instalación nueva siembre
  a Marta/Lucía. Si no está definida, el código también asume `false`.

---

## 4. Configurar Auth en Supabase (manual)

1. **Authentication → URL Configuration**
   - Site URL: `https://TU-APP.vercel.app`
   - Redirect URLs: `https://TU-APP.vercel.app/**`
2. **Authentication → Providers → Email**: habilitado.
3. Para producción, creá la cuenta de la dueña:
   - **Authentication → Users → Add user**
   - Email y contraseña.
   - Marcá **Auto Confirm User** (así no depende del correo).
4. Opcional: desactivá el registro público si solo va a haber una cuenta
   (Authentication → Sign In / Providers → “Allow new users to sign up”).
5. Si vas a usar registro por email, configurá SMTP propio o tené en cuenta los
   límites del proveedor de correo de Supabase.

---

## 5. Recorrido de QA

### Lo que ya probé (build de producción, modo local)

| Paso | Resultado |
|---|---|
| a) Login/registro | **No probado contra Supabase real** (sin credenciales). Código revisado; el registro con sesión ahora dispara sincronización. |
| b) Crear clienta | OK: “Ana Test” creada y visible con deuda $0. |
| c) Crear producto con stock | OK: “Cartera Test”, stock 5, costo $10.000, venta $15.000. |
| d) Venta a crédito en 3 cuotas | OK: venta semanal de $15.000, 3 cuotas de $5.000. |
| e) Radar / cobrar / recibo | La primera cuota queda a **7 días** (política actual del plan), así que no aparece en “Hoy”; se cobra desde la ficha. Cobro OK y recibo generado. |
| f) Stock y deuda | OK: stock 5 → 4; deuda $0 → $15.000 → $10.000 tras cobrar la cuota 1. |
| g) Cierre de caja | **No está implementado**. El Balance muestra cobrado hoy/mes, pero no hay arqueo/cierre bloqueado. |

### Bugs encontrados y corregidos en este pase

- **Demo en producción:** ahora se controla con `NEXT_PUBLIC_DEMO_MODE`.
- **Sincronización:** antes solo se disparaba al hacer login o tocar
  “Sincronizar ahora”. Ahora:
  - cada escritura encola y dispara un intento;
  - al recuperar la red se sincroniza automáticamente;
  - al abrir la app con sesión se hace push + pull;
  - se recuperan operaciones que quedaron “syncing” por un cierre abrupto;
  - “Sincronizar ahora” reintenta las fallidas.
- **Reset local:** agregado **Admin → Cuenta → Borrar datos locales**.
- **WhatsApp:** los links ahora normalizan el número argentino a `549...`
  (`11 5555-0101` → `5491155550101`).
- **Registro:** si el alta devuelve sesión, ahora sincroniza antes de navegar.

### Para completar el QA con Supabase real

Necesito una de estas dos cosas:

1. Que cargues las variables reales en este entorno y me pases la URL de Vercel
   + una cuenta de prueba; o
2. Que ejecutes vos esta checklist en la app desplegada:
   - Crear cuenta / iniciar sesión.
   - Ver el badge “Al día” y “Sesión activa”.
   - Crear clienta, producto, venta de 3 cuotas.
   - Cobrar la cuota 1 desde la ficha (o Radar si vence hoy).
   - Verificar stock y deuda.
   - Ir a **Admin → Cuenta → Sincronizar ahora**; confirmar “operaciones
     subidas”.
   - Abrir en otro navegador/dispositivo, iniciar sesión: deben bajar los datos.
   - Activar modo avión, cobrar, volver a conectar: debe subir sola.

---

## 6. Limitaciones conocidas

- **Cierre de caja:** no implementado (no hay tabla de cierres ni bloqueo de
  caja). El Balance es informativo, no un cierre contable.
- **Gastos:** no existe tabla ni módulo; el SQL lo contempla por si se agrega.
- **Primera cuota:** los planes nuevos empiezan en el próximo vencimiento
  (semanal = 7 días). Si querés cobrar la primera cuota el mismo día de la
  venta, hay que cambiar la regla de negocio.
- **Pull y datos locales viejos:** el pull no borra filas locales del usuario que
  ya no están en la nube. Por eso el paso 2 (borrar datos locales) es
  obligatorio antes de la limpieza.
- **Un solo dueño:** no hay roles/PIN para empleadas.

---

## 7. Commit y push final

```powershell
cd "C:\Users\Usuario\Desktop\app de deudas"

git status
git diff --stat

git add .
git commit -m "feat: produccion limpia, sync automatico y fixes de QA"

git pull --rebase origin main
git push origin main
```

Vercel despliega solo al detectar el push. Después:

1. Confirmá en Vercel que el deployment terminó bien.
2. Si cambiaste variables, hacé **Redeploy**.
3. Abrí la URL de producción y seguí la checklist del punto 5.

**No subas `.env.local`.** Verificá antes:

```powershell
git check-ignore -v .env.local
git ls-files public/sw.js
```

El primero debe mostrar que está ignorado; el segundo debe mostrar `public/sw.js`.
