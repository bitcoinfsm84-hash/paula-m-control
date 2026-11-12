# Paula M control — libreta digital de ventas a crédito y cobranzas

PWA mobile-first y **offline-first** para reemplazar el cuaderno de cobranzas:
clientes, catálogo con stock, ventas en cuotas, radar de cobros del día,
recibos por WhatsApp y balance del negocio. Funciona completa **sin cuenta ni
conexión**; Supabase es opcional para respaldar en la nube y abrir la libreta
desde otro dispositivo.

- Diagnóstico técnico y de producto: [`DIAGNOSTICO.md`](./DIAGNOSTICO.md)
- Sistema de diseño y rediseño: [`DISENO.md`](./DISENO.md)
- Dirección y contrato de diseño: [`.design/`](./.design)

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
npm test             # 31 tests de dinero, fechas y cuotas
npm run build        # build de producción
npm start            # sirve el build (PWA y service worker reales)
```

> El service worker sólo se registra en producción. Para probar la instalación y
> el modo offline usá `npm run build && npm start`.

---

## Supabase (opcional)

La app funciona sin Supabase. Para habilitar cuentas y sincronización:

1. Creá un proyecto en [Supabase](https://supabase.com/dashboard).
2. En **SQL Editor**, ejecutá el contenido de [`schema.sql`](./schema.sql) (o la
   migración de [`supabase/migrations`](./supabase/migrations)). Crea las tablas,
   los índices, las políticas RLS (`auth.uid() = user_id`) y el bucket de fotos.
3. Copiá `.env.example` a `.env.local` y completá:

```env
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu-anon-key
```

4. Entrá a **Tu cuenta** (`/login`) y creá la cuenta de la dueña.

Sin esas variables la app muestra "Modo local" y no intenta conectarse.

### Cómo viajan los datos

1. Todo se escribe primero en IndexedDB (la UI nunca espera a la red).
2. Cada mutación se encola en `sync_queue` con reintentos y backoff.
3. Al iniciar sesión, los registros locales (`local-user`) se **reclaman** para
   la cuenta autenticada antes de subirlos.
4. El pull descarga sólo los datos del usuario y no mezcla cuentas.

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
(si usás Supabase) y desplegá. El build ya no depende de Serwist: el service
worker es un archivo propio en `public/sw.js`.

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
