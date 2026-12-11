# GADU Control — libreta digital de ventas a crédito y cobranzas

PWA mobile-first y **offline-first** para reemplazar el cuaderno de cobranzas:
clientes, catálogo con stock, ventas en cuotas, radar de cobros del día,
recibos por WhatsApp y balance del negocio.

**El acceso es solo con una cuenta de Google.** No hay modo invitado ni
contraseñas: quien entra con Google obtiene su propia libreta, guardada en el
dispositivo y sincronizada con Supabase. Si ya había datos cargados en el
dispositivo antes de iniciar sesión, se importan la primera vez.

- Diagnóstico técnico y de producto: [`DIAGNOSTICO.md`](./DIAGNOSTICO.md)
- Sistema de diseño y rediseño: [`DISENO.md`](./DISENO.md)
- Dirección y contrato de diseño: [`.design/`](./.design)
- Acceso y recuperación del panel superadmin: [`SUPERADMIN.md`](./SUPERADMIN.md)

---

## Funciones

**Cobranza**
- Radar del día con tres vistas: **Hoy**, **Vencidas** y **Próximas**. Las
  vencidas se pueden cobrar desde la pantalla principal.
- Objetivo y progreso del día, cartera total, mora y previsión de vencimientos.
- Registro de **pagos totales o parciales** (con saldo pendiente y estado
  "parcial"), método de pago y comprobante.
- **Anulación de pagos** con reapertura de la venta.
- Recordatorio por WhatsApp con el saldo real y llamada directa.

**Clientes**
- Directorio con búsqueda, filtros (con deuda / vencidas) y saldo de cada una.
- Ficha con deuda, histórico comprado, ventas, plan de cuotas, historial de pagos
  y notas de cobranza.

**Ventas y catálogo**
- Dos tipos de operación en el mismo flujo: **venta de producto** o **préstamo de
  dinero** (sin producto ni stock, con monto y tasa de interés).
- Alta de venta en tres pasos (cliente → productos → plan), con carrito de varios
  productos, interés total, frecuencia, cantidad de cuotas y opción de saltar
  domingos. Resumen del plan en lenguaje natural: "Total, cuotas y qué días
  vencen".
- **Creación rápida de producto** desde la propia venta: nombre, precio y stock;
  se guarda en el catálogo y se agrega a la operación en curso.
- Cronograma exacto: la suma de las cuotas **siempre** coincide con el total de
  la venta (interés incluido).
- Catálogo con costo, precio, margen, stock bajo, alta y edición; el stock se
  descuenta al confirmar la venta y se valida antes.

**Balance y respaldos**
- Cobrado hoy/mes, cartera, vencido, morosidad sobre cartera, previsión de 7 días,
  top de deudoras y valor de inventario.
- Exportación CSV (clientes, cobros, inventario) y respaldo/restauración completa
  en JSON.
- Plantillas de WhatsApp persistentes con variables y vista previa.

**App**
- Instalable (PWA), con pantalla offline, aviso de actualización y tema claro,
  oscuro o del sistema.

---

## Stack

- **Next.js 15** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS 3** con un sistema de tokens propio ("Libreta")
- **Dexie / IndexedDB** para la base local y la cola de sincronización
- **Supabase** (auth + PostgreSQL con RLS) opcional
- **Serwist reemplazado por un service worker propio** (sin dependencias) para
  garantizar builds reproducibles
- **Fraunces** + **Instrument Sans** auto-hospedadas con `next/font/local`

---

## Requisitos

- Node.js 20+ (probado con Node 24)
- npm 10+

---

## Puesta en marcha

```bash
npm install
npm run dev          # http://localhost:3000
```

Build de producción y verificación:

```bash
npm run typecheck    # tsc --noEmit
npm test             # tests de dinero, fechas, cuotas y rutas de acceso
npm run build        # build de producción
npm start            # sirve el build (PWA y service worker reales)
```

> El service worker sólo se registra en producción. Para probar la instalación y
> el modo offline usá `npm run build && npm start`.

---

## Supabase y acceso con Google

La app **necesita** Supabase para autenticar. Sin esas variables no se puede
entrar y las pantallas de la libreta quedan cerradas.

1. Creá un proyecto en [Supabase](https://supabase.com/dashboard).
2. En **SQL Editor**, ejecutá el contenido de [`schema.sql`](./schema.sql) (o la
   migración de [`supabase/migrations`](./supabase/migrations)). Crea las tablas,
   los índices, las políticas RLS (`auth.uid() = user_id`), la tabla `usuarios` y
   el bucket de fotos.
3. Después, en el mismo SQL Editor, ejecutá
   [`supabase/sql/multi-tenant-fase1.sql`](./supabase/sql/multi-tenant-fase1.sql):
   crea `negocios` y `miembros_negocio`, agrega `negocio_id` a todas las tablas
   de datos y reemplaza las políticas RLS por las de multi-tenant (dueña,
   empleada y revendedora). Ver [`MULTI-TENANT.md`](./MULTI-TENANT.md).
4. Y después
   [`supabase/sql/fase2-1-catalogo-publico.sql`](./supabase/sql/fase2-1-catalogo-publico.sql):
   agrega `slug`/`telefono` a `negocios`, `descripcion` a `productos` y las RPC
   públicas del catálogo (`/catalogo/<slug>`, sin login). Ver
   [`CATALOGO-PUBLICO.md`](./CATALOGO-PUBLICO.md).
5. Por último
   [`supabase/sql/fase3-equipo-invitaciones.sql`](./supabase/sql/fase3-equipo-invitaciones.sql):
   crea las RPC del panel de equipo (invitar personas, listar miembros y
   activar/desactivar accesos) y habilita el onboarding de negocios nuevos. Ver
   [`ONBOARDING-Y-EQUIPO.md`](./ONBOARDING-Y-EQUIPO.md).
6. Y para vender el producto, ejecutá
   [`supabase/sql/fase98-planes-freemium-pro-premium.sql`](./supabase/sql/fase98-planes-freemium-pro-premium.sql):
   planes Freemium/Pro/Premium, topes, landing y RPC del superadmin. La **prueba
   Pro opt-in de 15 días** (sin consumir cupo ni precio pactado) es la
   [`fase115-prueba-pro-15-dias.sql`](./supabase/sql/fase115-prueba-pro-15-dias.sql).
   Configurá además `NEXT_PUBLIC_ALIAS_COBRO`,
   `NEXT_PUBLIC_CBU_COBRO` y `NEXT_PUBLIC_WHATSAPP_COBRO`. Ver
   [`SUSCRIPCIONES.md`](./SUSCRIPCIONES.md).
   Para la landing, el video y los códigos con plan, aplicá después, en este
   orden: `fase73-precios-planes.sql`, `fase76-planes-publicos.sql`,
   `fase77-contenido-landing.sql`, `fase78-planes-periodos.sql`,
   `fase81-descuentos-periodos.sql`, `fase80-cupones-con-plan.sql`. Los leads de
   `/registro` requieren `fase75-solicitudes-acceso.sql` y
   `fase79-rubro-detalle.sql`.
7. Para que todos los roles vean la misma identidad, ejecutá
   [`supabase/sql/fase5-identidad-negocio.sql`](./supabase/sql/fase5-identidad-negocio.sql):
   agrega `negocios.logo_url`, hace backfill con la foto del dueño y verifica
   que solo la dueña pueda editar el negocio. Ver
   [`IDENTIDAD-NEGOCIO.md`](./IDENTIDAD-NEGOCIO.md).
8. Para invitar sin que la persona tenga cuenta, ejecutá
   [`supabase/sql/fase6-invitaciones-link.sql`](./supabase/sql/fase6-invitaciones-link.sql):
   crea `invitaciones_pendientes` y las RPC `aceptar_invitacion` e
   `invitaciones_negocio`; `invitar_miembro` devuelve un link para mandar por
   WhatsApp. Ver [`INVITACIONES.md`](./INVITACIONES.md).
9. Antes de lanzar, aplicá los fixes de auditoría
   [`supabase/sql/fase9-fixes-auditoria.sql`](./supabase/sql/fase9-fixes-auditoria.sql):
   trigger que bloquea altas de clientes/ventas con la suscripción vencida y
   unicidad de caja por negocio (`negocio_id, fecha`). Ver
   [`AUDITORIA-SAAS.md`](./AUDITORIA-SAAS.md).
10. Para el catálogo e-commerce, ejecutá **un solo script**:
    [`supabase/sql/fase10-consolidada.sql`](./supabase/sql/fase10-consolidada.sql).
    Incluye la Fase 10 (SKU + bucket + RPC) y la 10.1 (políticas de Storage por
    rol) en orden, sin tocar `storage.objects` con `ALTER TABLE`. No ejecutes
    archivos con “test” en el nombre en Supabase.
11. Para el cockpit de inversores, ejecutá
    [`supabase/sql/fase12-metricas-saas.sql`](./supabase/sql/fase12-metricas-saas.sql):
    crea `admin_metricas_saas()` (MRR, activos/trial/vencidos, ventas, clientes
    y productos, sólo superadmin).
12. Para las URLs legibles del catálogo, ejecutá
    [`supabase/sql/fase13-slugs-productos.sql`](./supabase/sql/fase13-slugs-productos.sql):
    agrega `productos.slug`, el `slugify`/trigger de unicidad y las RPC públicas
    con `slug` (la ficha acepta slug y conserva compatibilidad con UUID).
13. Habilitá el proveedor **Google** en Supabase y configurá el cliente OAuth de
    Google Cloud siguiendo [`AUTENTICACION-GOOGLE.md`](./AUTENTICACION-GOOGLE.md).
14. Copiá `.env.example` a `.env.local` y completá:

```env
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu-anon-key
# Opcionales: puente con GADU Turnos (ver más abajo)
NEXT_PUBLIC_GADU_TURNOS_URL=
NEXT_PUBLIC_GADU_TURNOS_SUPERADMIN_URL=
```

15. En **Authentication → URL Configuration** agregá la URL del sitio y
   `https://TU-APP.vercel.app/auth/callback` (y `http://localhost:3000/auth/callback`
   para desarrollo).

Con esas variables, `/` redirige a `/login`: no hay forma de usar la libreta sin
una sesión de Google. El middleware y `AuthGate` cierran la app; las políticas
RLS de Supabase son la seguridad real de los datos.

### Puente con GADU Turnos

El link público de reservas de la landing se guarda en
`negocios.landing_url_turnos`. Aplicá los scripts en este orden:

1. [`fase109-puente-turnos-landing.sql`](./supabase/sql/fase109-puente-turnos-landing.sql):
   columna, CHECK https y las RPC `mi_landing_propia`, `guardar_mi_landing` y
   `landing_publica` con `url_turnos`.
2. [`fase115-prueba-pro-15-dias.sql`](./supabase/sql/fase115-prueba-pro-15-dias.sql):
   overlay de la prueba Pro; recrea esas RPC, conserva `url_turnos` y **requiere
   la 109** porque no vuelve a crear la columna.

La columna acepta entre **12 y 500 caracteres**; `guardar_mi_landing` recorta a
500 y valida https, mientras que la longitud mínima la exige el CHECK.

Configurá las variables **opcionales** `NEXT_PUBLIC_GADU_TURNOS_URL` y
`NEXT_PUBLIC_GADU_TURNOS_SUPERADMIN_URL` (ambas `https://`). Si faltan, los
enlaces de salida se ocultan; no se inventan dominios. Son de build: después de
cambiarlas hay que redeployar.

### Cómo viajan los datos

1. Todo se escribe primero en IndexedDB (la UI nunca espera a la red).
2. Cada mutación se encola en `sync_queue` con reintentos y backoff.
3. Al iniciar sesión con Google, los datos que estaban en el modo invitado del
   dispositivo se importan a la base exclusiva de esa cuenta y después se suben
   a Supabase.
4. El pull descarga los datos visibles según tu rol y tu negocio (RLS). Desde
   la Fase 1 multi-tenant, las ventas de la empleada y de la revendedora caen en
   el mismo negocio de la dueña: la contabilidad es una sola.

Limitaciones conocidas: la sincronización es *last-write-wins*, los ajustes
(tema, datos del negocio, plantillas) viven en el dispositivo, y el pull no borra
local lo que se eliminó en la nube.

---

## Instalación como PWA

- **Android/Chrome:** menú ⋮ → *Instalar aplicación*.
- **iOS/Safari:** Compartir → *Agregar al inicio*.

Requiere HTTPS (Vercel o un dominio con certificado). En la red local, usá la URL
HTTPS que provea el túnel; `http://192.168.x.x` no permite instalar el service
worker.

---

## Despliegue

```bash
npm run build
```

En Vercel: importá el repositorio, agregá las variables `NEXT_PUBLIC_SUPABASE_*`
(son obligatorias: sin ellas la app queda cerrada en el login) y desplegá. El
build ya no depende de Serwist: el service worker es un archivo propio en
`public/sw.js`.

---

## Estructura

```plaintext
src/
  app/                 # Rutas (Hoy, clientes, ventas, catálogo, balance, cuenta)
  components/
    layout/            # AppShell, riel, barra inferior, cabecera, sync
    ui/                # Sistema "Libreta": botones, hojas, toasts, sellos, etc.
    clientes/ cobros/ productos/
  db/                  # Dexie (v2), semilla demo, motor de sincronización
  hooks/               # useData (dominio reactivo), useDbStatus
  lib/                 # format, domain, cuotasCalculator, constantes, recibos, CSV
  fonts/               # Fraunces e Instrument Sans (woff2)
public/                # manifest, iconos, service worker, offline.html
tests/                 # node:test (format, domain, cuotas)
```

---

## Decisiones de calidad

- **El dinero no se pierde:** una cuota sólo pasa a "pagada" cuando el saldo es
  cero; los pagos parciales se acumulan y se muestran.
- **Fechas locales:** las fechas de calendario se parsean y formatean en hora
  local (sin el corrimiento UTC que mostraba los vencimientos un día antes).
- **El total de una venta es la suma de sus cuotas** (incluido el recargo).
- **Estados derivados:** el estado de una venta se calcula con sus cuotas, no se
  confía en un valor guardado que puede quedar viejo.
- **Sin estados mentirosos:** skeletons mientras carga; vacíos reales cuando no
  hay datos.
- **Accesibilidad:** zoom habilitado, etiquetas asociadas, foco visible, diálogos
  con foco atrapado y Escape, targets de 44 px.
- **Base robusta entre pestañas:** el upgrade de Dexie cierra conexiones viejas y
  la UI avisa si otra pestaña bloquea la actualización.
