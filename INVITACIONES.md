# Invitaciones por link y WhatsApp (Fase 6)

Antes, invitar a una empleada o revendedora **solo funcionaba si ya había
entrado alguna vez con Google**: la RPC buscaba el correo en `auth.users` y, si
no existía, respondía `no_existe`. Ahora la dueña genera un **link de
invitación** y se lo manda por WhatsApp; la persona lo abre, entra con Google y
queda vinculada automáticamente al negocio.

| Pieza | Archivo |
| --- | --- |
| SQL aditivo | [`supabase/sql/fase6-invitaciones-link.sql`](./supabase/sql/fase6-invitaciones-link.sql) |
| Migración formal (idéntica) | [`supabase/migrations/20261120000000_invitaciones_link.sql`](./supabase/migrations/20261120000000_invitaciones_link.sql) |
| Verificación SQL | [`supabase/tests/local/80_invitaciones_link.sql`](./supabase/tests/local/80_invitaciones_link.sql) |
| Helpers puros | [`src/lib/invitaciones.ts`](./src/lib/invitaciones.ts) |
| Cliente Supabase | [`src/lib/negocioNube.ts`](./src/lib/negocioNube.ts) (`aceptarInvitacion`, `listarInvitacionesPendientes`) |
| Página del invitado | [`src/app/invitacion/[token]/page.tsx`](./src/app/invitacion/[token]/page.tsx) |
| Panel de la dueña | [`src/app/admin/equipo/page.tsx`](./src/app/admin/equipo/page.tsx) |
| Vinculación automática | [`AccesoProvider.tsx`](./src/components/auth/AccesoProvider.tsx) · [`RutaPorRol.tsx`](./src/components/auth/RutaPorRol.tsx) |

---

## 1. Aplicar el SQL

Supabase → SQL Editor → `supabase/sql/fase6-invitaciones-link.sql` → Run.
Aditivo e idempotente. Requiere Fases 1, 2.1, 3, 4 y 5.

### Tabla `invitaciones_pendientes`

| Columna | Tipo | Detalle |
| --- | --- | --- |
| `id` | uuid | PK. |
| `negocio_id` | uuid | FK a `negocios` (`on delete cascade`). |
| `email` | text | Correo invitado, en minúsculas. |
| `rol` | text | `empleado` o `revendedor`. |
| `token` | uuid | Único, default `gen_random_uuid()`. Es el link. |
| `creado_por` | uuid | Admin que invitó. |
| `creado_en` | timestamptz | Alta. |
| `usado` | boolean | `false` hasta que la persona acepta. |
| `usado_en` / `usado_por` | timestamptz / uuid | Auditoría del uso. |

Índice único parcial `(negocio_id, lower(email)) WHERE NOT usado`: una sola
invitación activa por correo y negocio. Reinvitar **rota el token** (el link
viejo deja de servir), no duplica filas.

### RPC

| RPC | Quién | Qué hace |
| --- | --- | --- |
| `invitar_miembro(p_email, p_rol)` | admin | Igual que siempre si el correo ya existe. Si **no** existe: crea/refresca la invitación y devuelve `{ok, pendiente:true, token, link_invitacion, negocio_id, nombre_negocio, email, rol}`. |
| `aceptar_invitacion(p_token uuid default null)` | authenticated | Con token valida link + correo y vincula la cuenta. Sin token busca la invitación pendiente del correo logueado (auto-vinculación). |
| `invitaciones_negocio()` | admin | Lista los links sin usar del negocio (`email`, `rol`, `token`, `link_invitacion`, `creado_en`). |

**Límites del plan:** al invitar se cuentan **miembros activos + invitaciones
pendientes** del rol (así no se generan links que después no van a poder
aceptarse). Al aceptar se vuelve a validar contra los miembros activos; si el
plan se llenó mientras tanto, la invitación queda sin usar y se devuelve
`limite_empleados` / `limite_revendedores`.

**Link:** se arma con `app.public_url` y, si no está configurado, usa
`https://paula-m-control-app.vercel.app`:

```sql
alter database postgres set app.public_url = 'https://tu-app.vercel.app';
-- (o el SQL del proyecto: alter role authenticator set app.public_url = ...)
```

El frontend igual prioriza `window.location.origin`, así en desarrollo el link
apunta a `localhost` sin tocar la base.

### Seguridad (RLS)

- La tabla tiene RLS: **solo el admin del negocio** (o superadmin) puede leer sus
  invitaciones. No hay políticas de escritura para clientes: todo pasa por RPC
  `SECURITY DEFINER`.
- `anon` no lee ni ejecuta nada.
- El token es un UUID aleatorio; el correo de la sesión debe coincidir con el de
  la invitación (`email_no_coincide` si no).
- Usar dos veces el mismo link devuelve `ya_usada`.
- No se exponen clientes, ventas ni datos de la libreta en ninguna RPC.

---

## 2. Flujo de la dueña

1. `/admin/equipo` → escribe el correo y el rol → **Invitar**.
2. Si el correo **no tiene cuenta**, se abre el modal **“Invitación creada”**
   con el link y dos acciones:
   - **Compartir por WhatsApp**: `wa.me/?text=Hola! Aceptá la invitación para
     unirte a mi equipo de <negocio> en este link: …`.
   - **Copiar link**: portapapeles con fallback.
3. Debajo, una tarjeta muestra las **invitaciones por link sin usar** con
   “Copiar” y “WhatsApp” para reenviar.
4. Si el correo **ya tiene cuenta**, se mantiene el flujo anterior (la persona
   aparece directo en el equipo, sin link).

## 3. Flujo de la persona invitada

1. Abre `https://tu-app/invitacion/<token>` (ruta pública, no exige sesión).
2. **Sin sesión:** ve “Te invitaron a un negocio” y el botón **Continuar con
   Google**. El login conserva `?next=/invitacion/<token>` y vuelve ahí después
   del OAuth.
3. **Con sesión:** la página llama `aceptar_invitacion(token)`, vincula la
   cuenta, muestra “¡Listo! Ya sos parte del equipo de <negocio>” y redirige al
   inicio.
4. Errores claros: link inválido, invitación ya usada, correo que no coincide
   (con botón **“Cerrar sesión y usar otra cuenta”**), plan sin lugar, SQL sin
   aplicar.
5. **Auto-vinculación:** si entra a la app normal con una invitación pendiente
   para su correo, `AccesoProvider` la reclama sin token y refresca el acceso.
   Mientras lo hace se muestra “Estamos vinculando tu invitación…” en vez del
   onboarding; si no hay invitación, aparece el “Crear mi negocio” de siempre.

---

## 4. Probar

```powershell
.\.pgtest\pg.ps1 reset -Name mt_inv
.\.pgtest\pg.ps1 exec -File supabase\tests\local\00_bootstrap.sql -Name mt_inv
.\.pgtest\pg.ps1 exec -File schema.sql -Name mt_inv
.\.pgtest\pg.ps1 exec -File supabase\tests\local\01_seed_datos.sql -Name mt_inv
.\.pgtest\pg.ps1 exec -File supabase\sql\multi-tenant-fase1.sql -Name mt_inv
.\.pgtest\pg.ps1 exec -File supabase\sql\fase2-1-catalogo-publico.sql -Name mt_inv
.\.pgtest\pg.ps1 exec -File supabase\sql\fase3-equipo-invitaciones.sql -Name mt_inv
.\.pgtest\pg.ps1 exec -File supabase\sql\fase4-suscripciones.sql -Name mt_inv
.\.pgtest\pg.ps1 exec -File supabase\sql\fase5-identidad-negocio.sql -Name mt_inv
.\.pgtest\pg.ps1 exec -File supabase\sql\fase6-invitaciones-link.sql -Name mt_inv
.\.pgtest\pg.ps1 exec -File supabase\tests\local\80_invitaciones_link.sql -Name mt_inv

npx tsc --noEmit
npm test
```

El test 80 cubre creación/refresh de pendientes, contrato intacto para correos
existentes, límites con pendientes, aceptación con y sin token, token usado,
correo incorrecto, límite al aceptar, visibilidad RLS por rol y anon.

> Nota: el test 50 de equipo se actualizó a la nueva regla. Antes, invitar un
> correo sin cuenta devolvía `no_existe`; ahora, si el plan tiene cupo, devuelve
> la invitación por link, y si está lleno devuelve `limite_empleados` /
> `limite_revendedores` (con `detalle`). El flujo completo del link lo verifica
> el test 80.

Prueba manual: en `/admin/equipo` invitá un correo que no exista → copiá el link
→ abrilo en una ventana privada → “Continuar con Google” con **otra** cuenta →
debe vincularse y entrar al negocio.

---

## 5. Límites conocidos (Fase 6.1)

- Los links **no expiran solos**: valen hasta que se usan o se reinvita (lo que
  rota el token). Se puede agregar vencimiento (`expira_en`) y limpieza.
- No se envía email automático: el envío es por WhatsApp/copia manual.
- Un correo de Google distinto al invitado no puede aceptar; debe cerrar sesión
  y entrar con la cuenta correcta.
- La lista de pendientes es solo para el admin del negocio; no hay pantalla de
  “invitaciones enviadas” con estado de entrega.
- Reinvitar a alguien que ya es miembro actualiza rol/activo; no genera link.

## 6. Revertir (entorno de prueba)

```sql
drop function if exists public.invitaciones_negocio();
drop function if exists public.aceptar_invitacion(uuid);
drop function if exists public.f6_link_invitacion(uuid);
drop table if exists public.invitaciones_pendientes;
-- Restaurar invitar_miembro de la Fase 4.
```

> En producción, restaurar el backup previo.
