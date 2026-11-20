# Panel Superadmin

Esta guía cubre dos cosas: **cómo recuperar el acceso** al panel de la
plataforma y **cómo administrar las licencias Founder / Lifetime** (acceso
gratis de por vida para los negocios elegidos).

| Pieza | Archivo |
| --- | --- |
| SQL de acceso al panel | [`supabase/sql/reparar-superadmin.sql`](./supabase/sql/reparar-superadmin.sql) |
| SQL de licencias Founder | [`supabase/sql/fase40-founders-lifetime.sql`](./supabase/sql/fase40-founders-lifetime.sql) |
| Migración formal (idéntica) | [`supabase/migrations/20261221000000_founders_lifetime.sql`](./supabase/migrations/20261221000000_founders_lifetime.sql) |
| Verificación SQL | [`supabase/tests/local/240_founders_lifetime.sql`](./supabase/tests/local/240_founders_lifetime.sql) |
| Pantalla de negocios | [`src/app/superadmin/negocios/page.tsx`](./src/app/superadmin/negocios/page.tsx) |
| Reglas de suscripción | [`SUSCRIPCIONES.md`](./SUSCRIPCIONES.md) |

---

## Recuperar el acceso al panel

El panel `/superadmin` no se abre solo: el rol se lee de la tabla
`public.usuarios` de Supabase y las políticas RLS impiden que una cuenta común
se autoasigne `superadmin`. Si entraste con Google y no ves el panel, es porque
tu cuenta todavía no tiene ese rol (o porque faltan tablas de la última
migración).

### Camino rápido (1 minuto)

1. Abrí la app y entrá a **Balance → Cuenta → Superadmin → Ver acceso al panel**
   (o directamente `/superadmin`).
2. En la tarjeta **“Recuperar acceso de superadmin”**, tocá **Copiar SQL**.
   El SQL ya viene con el email de tu cuenta de Google.
3. En Supabase: **SQL Editor → New query**, pegá y tocá **Run**.
4. Volvé a la app y tocá **“Volver a leer mi rol”**.
5. Si el panel se abre pero muestra un aviso de tablas faltantes, descargá
   [`reparar-superadmin.sql`](./supabase/sql/reparar-superadmin.sql) desde el
   mismo cartel, pegalo en el SQL Editor y ejecutalo. Crea `audit_log`,
   `impersonaciones` y las funciones del panel sin borrar datos.

### Por qué hace falta el SQL

La tabla `usuarios` tiene RLS:

- un usuario común solo puede crear su fila con rol `user`;
- solo un `superadmin` puede cambiar roles.

Eso es correcto desde el punto de vista de seguridad. El SQL del cartel se
ejecuta en el SQL Editor de Supabase (con permisos de administrador del
proyecto) y es la única forma de destrabar la primera cuenta.

### Si querés que el primer usuario se auto-reclame

Después de ejecutar `supabase/sql/reparar-superadmin.sql`, la función
`public.reclamar_superadmin()` permite que la primera cuenta logueada reclame
el rol **solo si todavía no existe ningún superadmin**. En la pantalla de
acceso vas a ver el botón **“Reclamar superadmin”**.

### Promover otra cuenta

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

### Si el panel se ve incompleto

La última versión del panel usa:

- `public.audit_log` (auditoría),
- `public.impersonaciones` (soporte/seguridad),
- `public.apps` (apps/locales),
- `public.resumen_cuenta(...)` (resumen de soporte).

Si falta alguna, el panel muestra un cartel **“Faltan tablas para el panel
completo”** con el link para descargar
[`reparar-superadmin.sql`](./supabase/sql/reparar-superadmin.sql). Ejecutalo
completo en el SQL Editor y recargá.

### Si ya existe otro superadmin

La función de reclamo no te deja entrar (devuelve `ya_existe_superadmin`).
Entrá con esa cuenta o usá el bloque manual de arriba para asignarte el rol.

---

## Licencias Founder / Lifetime

Una **licencia Founder** le da a un negocio acceso **gratis de por vida**: no
vence, no se bloquea por saldo ni por facturación y no tiene tope de empleadas
ni revendedoras. Es la forma de reconocer a los clientes fundadores sin
mantenerlos en el circuito de cobro.

### Qué es (semántica por negocio)

- La licencia vive en **`public.suscripciones.es_lifetime`** y es **1:1 con el
  negocio** (`negocio_id`). No existe un `is_founder` en cuentas ni en perfiles.
- Si una misma persona tiene **dos negocios**, hay que marcar **cada negocio**
  por separado. La licencia no se hereda por email.
- Si el negocio se elimina, la marca se va con él (cascade). Crear un negocio
  nuevo no la recupera.
- La marca deja trazabilidad en la misma fila:
  `lifetime_otorgado_en`, `lifetime_otorgado_por` y `lifetime_motivo`.
- **No hay cupo:** podés marcar todos los negocios que quieras, sin límite de
  cantidad.

### Cómo otorgar la licencia

Todo se hace desde **`/superadmin/negocios`**:

1. **Encontrá el negocio**: buscador por nombre, slug o email del dueño.
2. **Filtrá si hace falta**: chips `Todos · Founders · Activo · Trial ·
   Vencido · Bloqueado` (cada uno con su contador). El header muestra el total
   de **Founders**.
3. Tocá **Hacer Founder** en la tarjeta del negocio.
4. Se abre una confirmación que explica el efecto y tiene un campo
   **Motivo (opcional)** de hasta 280 caracteres.
5. Confirmá con **Marcar Founder**.

El motivo queda en la auditoría y se muestra en la tarjeta del negocio junto a
la fecha (`Licencia Founder · 12/03/2027 · Fundadora 2027`).

> **Ojo con el motivo:** la fecha y el motivo también se le muestran **a la
> dueña** en `/suscripcion`. Escribilo en un tono que ella pueda leer; para
> notas internas, usá la auditoría o un canal privado.

Si el negocio **ya era Founder**, la acción es idempotente: el panel avisa
**“Sin cambios”** y no se duplica el registro de auditoría.

### Qué cambia para el negocio

| Antes | Con licencia Founder |
| --- | --- |
| Vence y hay que recargar saldo | **No vence nunca** (`dias_restantes = 9999`) |
| `activo` sin saldo → bloqueado (`sin_saldo`) | **Nunca bloqueado**, `motivo = ok` |
| Vencido → bloqueado (`vencida`) | Sigue operando aunque la fecha haya pasado |
| Tope de empleadas/revendedoras del plan | **Sin tope** (invitar no falla por límite) |
| Suma al MRR y al conteo de activos | **Fuera del MRR**; se cuenta aparte en `founders_total` / `founders_activos` |

### Qué NO cambia

- **No** se toca `estado`, `fecha_vencimiento`, `saldo_disponible` ni `plan_id`:
  la licencia es un flag ortogonal y se puede revocar sin perder el historial
  del plan.
- **No** cambia el aislamiento multi-tenant: el negocio sigue viendo sólo sus
  datos.
- **No** otorga permisos nuevos a las personas del negocio (los roles siguen
  siendo `admin`, `empleado`, `revendedora`).

### Cómo quitarla

Mismo lugar: **Quitar Founder** → confirmación (en rojo) → **Quitar Founder**.

- Se limpian `lifetime_otorgado_en`, `lifetime_otorgado_por` y
  `lifetime_motivo`; el historial queda en `audit_log`.
- El negocio vuelve al ciclo normal: si estaba vencido o sin saldo, **se vuelve
  a bloquear** apenas se refresque su suscripción.
- A partir de ese momento la recarga de saldo vuelve a estar disponible.

### Dónde más se ve

| Pantalla | Qué muestra |
| --- | --- |
| `/superadmin/overview` | KPI **Founders** (`founders_activos` / `founders_total`) y MRR “sin Founders”. Las alertas de *trial por vencer* y *sin saldo* **no** aparecen para Founders. |
| `/superadmin/negocios` | Badge `FOUNDER`, badge de estado (`Activo`), `Saldo: Sin cargo`, `Vence: Nunca`, filtro y contador. |
| `/superadmin/ingresos` | Badge `FOUNDER` + detalle de fecha/motivo; el botón **Cargar saldo** queda deshabilitado (“Founder · sin recarga”). |
| `/superadmin/cuentas` | Badge `Founder` en la fila de la cuenta dueña (se cruza por email del dueño). |
| `/suscripcion` (cliente) | “Founder — Gratis de por vida (sin vencimiento)”, “Sin límite” en equipo, y sin precio, sin fecha de vencimiento y sin botón de Cargar Saldo. |

### Auditoría

Cada alta y cada baja escriben una fila en **`public.audit_log`** (inmutable
desde el cliente; sólo el superadmin la lee):

| Campo | Alta | Baja |
| --- | --- | --- |
| `accion` | `founder_activado` | `founder_revocado` |
| `entidad` | `suscripcion` | `suscripcion` |
| `entidad_id` | `negocio_id` del negocio | `negocio_id` del negocio |
| `actor_user_id` / `actor_email` | superadmin que otorgó | superadmin que revocó |
| `detalle` | `motivo`, `plan_id`, `estado`, `fecha_vencimiento`, `otorgado_en` | `motivo`, `otorgado_en_anterior`, `otorgado_por_anterior` |

Últimos movimientos (desde el SQL Editor de Supabase):

```sql
select creado_en, accion, actor_email, entidad_id, detalle
  from public.audit_log
 where accion in ('founder_activado', 'founder_revocado')
 order by creado_en desc
 limit 20;
```

Historial de un negocio puntual (reemplazá el placeholder por el `negocio_id`):

```sql
select creado_en, accion, actor_email, detalle
  from public.audit_log
 where entidad = 'suscripcion'
   and entidad_id = '<negocio_id>'
 order by creado_en desc;
```

Estado actual de las licencias:

```sql
select n.nombre_negocio,
       s.lifetime_otorgado_en,
       s.lifetime_motivo
  from public.negocios n
  join public.suscripciones s on s.negocio_id = n.id
 where s.es_lifetime
 order by s.lifetime_otorgado_en desc nulls last;
```

### Requisito: el SQL de la Fase A

La función que usa el panel es
`public.admin_marcar_lifetime(p_negocio_id uuid, p_es_lifetime boolean, p_motivo text default null)`
y depende de las columnas de trazabilidad. Si todavía no corriste
[`fase40-founders-lifetime.sql`](./supabase/sql/fase40-founders-lifetime.sql):

- **sin motivo**, la acción sigue funcionando (el panel manda sólo dos
  argumentos, compatibles con la versión anterior);
- **con motivo**, el panel muestra *“Falta aplicar el SQL de la Fase A
  (Founders/Lifetime) en Supabase”*. Se resuelve ejecutando el script una vez.

### Quién ve qué

| Quién | Qué ve |
| --- | --- |
| **Superadmin** | Todo: filtros, contador, fecha y motivo, quién otorgó, y el historial en `audit_log`. |
| **Dueña del negocio** | En `/suscripcion`: “Founder — Gratis de por vida”, la fecha y el motivo, y “Sin límite” en equipo. No ve botones de cobro. |
| **Empleada / revendedora** | Nada nuevo: no ven la licencia; sólo notan que se puede sumar gente sin toparse con el tope del plan. |

### Cómo se revierte (sin perder datos)

Quitar la licencia desde el panel es la vía recomendada: no borra nada y deja
auditoría. A nivel de esquema, la Fase A es **aditiva**: las columnas son
nulables y `es_lifetime` tiene `default false`, así que revertir el script (si
alguna vez hiciera falta) no rompe los datos existentes. Ver el detalle en
[`SUSCRIPCIONES.md`](./SUSCRIPCIONES.md#8-revertir-entorno-de-prueba).
