# Diagnóstico completo — Paula M control v0.1.0

**Fecha:** 11 de noviembre de 2026
**Alcance:** revisión de código, build de producción, ejecución real en navegador,
calidad de datos y diagnóstico de diseño/UX.
**Nombre del producto:** Paula M control (en el commit auditado figuraba como "CrediControl").
**Commit auditado:** `f91ae8f` (rama `main`, árbol limpio)
**Stack:** Next.js 15.5.29 · React 19 · TypeScript · Tailwind 3.4 · Dexie 4 (IndexedDB)
· Supabase (auth + Postgres/RLS) · PWA

> Cómo leer este documento: cada hallazgo tiene **síntoma**, **causa raíz**,
> **evidencia** y **impacto**. Los niveles son P0 (bloqueante / pérdida de dinero),
> P1 (funcionalidad rota o riesgosa), P2 (calidad, accesibilidad, PWA, diseño).
> Las referencias de archivo:línea corresponden al commit auditado.

---

## 1. Resumen ejecutivo

La aplicación **funciona en desarrollo y parece usable**, pero en el estado
auditado tiene cinco problemas que la vuelven **no apta para producción**:

| # | Hallazgo | Severidad | Impacto de negocio |
|---|---|---|---|
| 1 | **El build de producción falla** (`next build` termina con error) | P0 | No se puede desplegar. La PWA nunca se actualiza ni se instala. |
| 2 | **Un pago parcial marca la cuota como pagada** | P0 | Se pierde plata: la deuda restante desaparece de la cartera. |
| 3 | **Todas las fechas se muestran un día antes** y "hoy" cambia a las 21:00 | P0 | Se cobra el día equivocado; las cuotas de hoy no aparecen en el radar. |
| 4 | **El total de la venta no coincide con la suma de las cuotas** | P0 | Reportes y ganancias mal calculados; la clienta paga un monto distinto al registrado. |
| 5 | **El radar oculta las cuotas vencidas** (sólo muestra las que vencen exactamente hoy) | P0 | La función central del producto (cobranza) falla: la mora no se ve. |

Y un segundo grupo de riesgos serios (P1): autenticación decorativa con
sincronización que mezcla cuentas, datos demo inyectados en instalaciones reales,
ausencia total de estados de carga, plantillas de WhatsApp que no funcionan,
imposibilidad de corregir errores (anular un pago, editar/borrar), recibos que
declaran saldo $0, y login que muestra errores técnicos crudos.

En **diseño**, la app es correcta pero genérica: escala tipográfica de 10–11 px,
tarjetas flotantes con gradiente esmeralda, columna móvil de 448 px estirada en
escritorio, sin estados de carga ni de error, feedback por `alert()`. No tiene una
identidad reconocible ni una jerarquía que ponga el dinero en primer plano.

**Conclusión:** el producto tiene una base de dominio razonable (modelo de datos,
offline-first, cálculo de cuotas, recibos), pero no está terminado: falla en los
cinco comportamientos que un negocio de cobranza no puede permitirse. Este
documento detalla cada caso y el plan de corrección.

---

## 2. Metodología y evidencia

| Prueba | Resultado |
|---|---|
| `tsc --noEmit` | ✅ Sin errores de tipos |
| `next build` | ❌ **Falla** — `Invariant: no direct app page entry found for /_not-found` |
| Build con Serwist desactivado | ✅ Compila (10 rutas) → aísla la causa |
| Navegación real (Chromium, 1280×800) | ✅ La app carga; datos en IndexedDB |
| Flujo de cobro con monto parcial ($1.000 sobre $15.000) | ❌ Cuota pasa a "Pagada"; $14.000 desaparecen de la cartera |
| Fechas en ficha de clienta | ❌ Cuota `2026-10-28` se muestra como "27 oct" |
| Consistencia venta vs. cuotas | ❌ Venta $22.000 con 4 cuotas de $6.050 = $24.200 |
| Estado de carga de listados | ❌ Muestra "0 registradas"/"$0" durante ~1 s y luego los datos |
| Configuración de Supabase (`.env.local`) | ⚠️ Placeholders (`placeholder.supabase.co`) → login imposible |

Capturas del estado auditado en [`docs/capturas/`](docs/capturas/).

---

## 3. Hallazgos P0 — bloqueantes

### P0-1 · El build de producción no compila (Serwist + Next 15.5)

**Síntoma.** `next build` compila, genera páginas y aborta en *Collecting page
data*:

```
✓ Compiled successfully in 29.5s
Collecting page data ...
[Error: Invariant: no direct app page entry found for /_not-found]
```

**Causa raíz.** `@serwist/next@9.5.13` (dependencia de `next.config.mjs`) es
incompatible con la versión resuelta de Next (`^15.2.1` → **15.5.29**). Desactivar
la integración hace que el build pase completo. Mover el service worker fuera de
`src/app/` no alcanza: aparece otro fallo (`Cannot find module for page: /_document`
al prerenderizar `/404` y `/500`).

**Evidencia.** `next.config.mjs:1-7`; build reproducible desde cero (`rm -rf .next`).
Con `disable: true` el build produce la tabla de 10 rutas sin errores.

**Impacto.** No se puede desplegar en Vercel. El `public/sw.js` existente es un
artefacto viejo (42 KB): la PWA que se instala **no corresponde al código actual**.
Además `^15.2.1` es un rango flotante: cualquiera que instale hoy obtiene otro
Next sin que nadie lo detecte (no hay CI).

**Corrección aplicada.** Se elimina Serwist y se reemplaza por un service worker
propio (`public/sw.js`, sin dependencias) con navegación *network-first*,
estáticos *cache-first*, fallback `offline.html` y aviso de actualización. Se fija
el build en CI (typecheck + tests) y se documenta.

---

### P0-2 · Un pago parcial marca la cuota como pagada → se pierde dinero

**Síntoma.** Cuota de $15.000. La usuaria registra un abono de $1.000. La pantalla
la muestra como **"Pagada"** y la cartera total baja $15.000 en lugar de $1.000.
Los $14.000 restantes dejan de existir para la app.

**Causa raíz.** `registrarPagoCuotaLocal` no compara el monto abonado con el saldo:

```ts
// src/hooks/useData.ts:376-381
const updatedCuota: Partial<Cuota> = {
  estado: "pagada",          // ← siempre
  monto_pagado: monto,       // ← reemplaza, no acumula
  fecha_pago: fechaPago,
};
```

Además `useRadarDelDia`/`calcularRadar` excluyen toda cuota con `estado === "pagada"`
al calcular cartera, así que el saldo residual desaparece de todos los totales.

**Impacto.** Pérdida directa de dinero y de trazabilidad. Es el peor tipo de bug
para una app de cobranzas: silencioso, plausible y contablemente catastrófico.
También se permite **sobrepagar** (monto > saldo) sin validación.

**Corrección aplicada.** `aplicarPago` puro: acumula `monto_pagado`, sólo pasa a
`pagada` con saldo ≤ 0,01, rechaza sobrepagos y devuelve `saldoRestante`. La
cuota queda en estado efectivo `parcial`. Se agrega **anulación de pagos**
(`anularPagoLocal`) y una migración que corrige cuotas históricas mal marcadas.

---

### P0-3 · Desfase de zona horaria: las fechas se muestran un día antes

**Síntoma.** La cuota sembrada con vencimiento `2026-10-28` se muestra como
**"Vence: 27 oct"**. Después de las 21:00 de Argentina, el "hoy" de la app pasa a
ser el día siguiente.

**Causa raíz.** Dos patrones mezclados:

1. `new Date("2026-10-28")` interpreta el string como **UTC medianoche**; al
   formatearlo en `America/Buenos_Aires` (UTC−3) retrocede al día anterior
   (`src/lib/utils.ts:22-27`).
2. `new Date().toISOString().split("T")[0]` produce la fecha **UTC**, no la local:
   a las 21:00 de Buenos Aires ya es el día siguiente en UTC
   (`src/hooks/useData.ts:66,117,414`; mismo patrón en `exportExcel.ts:31,56`).

**Impacto.** El radar del día muestra cuotas del día equivocado durante 3 horas
por día; los vencimientos se ven un día antes; las "atrasadas" se cuentan mal; los
recibos y exportaciones llevan fecha incorrecta.

**Corrección aplicada.** `parseISODate`/`toISODate`/`todayISO` en hora local,
`dueLabel` ("Vence hoy", "Vencida hace 3 días"), y tests unitarios que fijan el
comportamiento en cualquier zona horaria.

---

### P0-4 · El total de la venta no coincide con la suma de las cuotas

**Síntoma.** Venta registrada por **$22.000** con 4 cuotas de **$6.050** =
**$24.200** (recargo del 10 %). La ficha muestra $22.000 y $24.200 a la vez.

**Causa raíz.** El simulador calcula `totalCalculado` con recargo
(`src/app/ventas/nueva/page.tsx:66-70`) y genera las cuotas con ese total, pero
la mutación recompone el total **sin recargo**:

```ts
// src/hooks/useData.ts:269
const total = precioUnitario * cantidad;   // ignora recargoPorcentaje
```

y el recargo ni siquiera se pasa a `crearVentaACreditoLocal` (`ventas/nueva:97-106`).

**Impacto.** Reportes de venta, ganancia proyectada y "capital en la calle"
quedan inconsistentes; la clienta debe más de lo que dice la venta; los cálculos
de mora y de cuota promedio se distorsionan.

**Corrección aplicada.** `venta.total = Σ cuotas.monto` (invariante garantizada al
escribir) y el recargo viaja explícito; test de consistencia.

---

### P0-5 · El "Radar del Día" oculta las cuotas vencidas

**Síntoma.** Sólo aparecen las cuotas cuya `fecha_vencimiento` es **exactamente
hoy**. Una cuota vencida ayer —la más urgente de cobrar— no aparece en la lista
principal; sólo se resume en la tarjeta "Atrasadas" como monto total, sin nombre
ni acción.

**Causa raíz.** `src/hooks/useData.ts:146`:

```ts
if (c.fecha_vencimiento === hoyStr) { ... }
```

No hay lista de vencidas ni de próximas, ni forma de cobrarlas desde el inicio.

**Impacto.** La pantalla principal del producto no cumple su promesa ("Radar del
Día"). La mora se vuelve invisible y la usuaria depende de revisar clienta por
clienta.

**Corrección aplicada.** Tabs **Hoy / Vencidas / Próximas** con conteos, y acción
de cobro sobre cada una; las vencidas se ordenan por antigüedad.

---

## 4. Hallazgos P1 — funcionalidad rota o riesgosa

### P1-1 · La autenticación es decorativa y la sincronización puede mezclar cuentas

- No hay guardas de sesión: todas las pantallas operan con datos locales bajo
  `user_id = "local-user"` (`useData.ts:202,224,257`).
- Al iniciar sesión, `queueSyncOperation` **reescribe** `user_id` con el de la
  sesión (`syncEngine.ts:68-71`): todos los datos locales —incluidos los de otra
  persona que usó el dispositivo— se suben a la cuenta que acaba de entrar.
- `pullDataFromSupabase` hace `bulkPut` sin limpiar la base local
  (`syncEngine.ts:111-158`): los datos de dos cuentas conviven.
- Las operaciones `failed` **nunca se reintentan** (sólo se procesan `pending`);
  no hay orden garantizado (dos updates del mismo registro pueden aplicarse al
  revés); no hay resolución de conflictos; la cola `synced` crece sin límite.
- `createClient()` se instancia en cada llamada (`lib/supabase/client.ts:3-8`), con
  fallback silencioso a `placeholder.supabase.co`: si falta configuración, la app
  parece funcionar y el login falla con `Failed to fetch`.

**Impacto.** Fuga de datos entre cuentas en un dispositivo compartido (caso real:
la dueña y una empleada). Sincronización no confiable.

### P1-2 · Datos demo en instalaciones reales, con fechas fijas

`seedInitialDataIfNeeded()` se ejecuta desde la portada
(`src/app/page.tsx:36-38`) y crea 3 clientas, 6 productos y una venta **si no hay
clientes** (`seedLocalData.ts:8-9`). Las cuotas usan fechas hardcodeadas
(`2026-10-28`, `2026-11-18`) y la cuota 3 se marca "vence hoy" con `new Date()`
pero las demás no. En una instalación nueva la usuaria ve deuda de "Marta Gómez"
como si fuera real. Si una cuenta real no tiene clientes todavía pero sí
productos, la semilla se vuelve a disparar.

**Impacto.** Datos falsos indistinguibles de datos reales; primeros reportes
contaminados.

### P1-3 · Cero estados de carga: la app "miente" durante el primer segundo

Todas las pantallas renderizan el fallback vacío mientras `useLiveQuery` resuelve:
"0 registradas", "0 créditos", "$ 0" y el estado vacío ("Aún no tienes clientas"),
y luego saltan a los datos reales. Evidencia en las capturas `antes-01..05`.
`useClientes` devuelve `[]` cuando `undefined` (`useData.ts:92-95`), igual
`useProductos` (106-109) y `useRadarDelDia` (184-194). No hay skeletons.

**Impacto.** Percepción de app rota, saltos de layout y riesgo de que la usuaria
cree una clienta duplicada al ver el estado vacío.

### P1-4 · Las plantillas de WhatsApp no funcionan

La pantalla "Mensajes" declara que guarda plantillas en `localStorage`
(`admin/page.tsx:54-60`), pero:
- no lee ni escribe `localStorage`;
- el botón "Guardar Plantillas" sólo muestra un `alert()` (`admin/page.tsx:420`);
- el radar usa un texto **hardcodeado** (`app/page.tsx:216-218`).

**Impacto.** Función fantasma: la dueña personaliza mensajes que nunca se envían.

### P1-5 · No se puede corregir ningún error

No existe forma de editar/eliminar clientas, productos o ventas, ni de **anular un
pago** mal registrado. Sólo hay `crearClienteLocal`, `crearProductoLocal`,
`crearVentaACreditoLocal`, `registrarPagoCuotaLocal`. Un cobro cargado a la
clienta equivocada no tiene vuelta atrás.

### P1-6 · El recibo declara "Saldo restante: $ 0" siempre

`RegistrarPagoModal.tsx:70` envía `saldoRestante: 0` fijo al generador de recibo.
El comprobante que recibe la clienta por WhatsApp dice que no debe nada aunque
tenga 5 cuotas pendientes.

### P1-7 · Login con errores técnicos y sin diagnóstico de configuración

Con `.env.local` de ejemplo, el botón "Ingresar" queda en "Ingresando…" y luego
muestra literalmente **"Failed to fetch"** (`login/page.tsx:79-92`). No hay
validación de que `NEXT_PUBLIC_SUPABASE_URL` sea una URL real, ni estado "modo
local" explicado, ni timeout.

### P1-8 · Stock y consistencia de ventas

- El control de stock se hace sólo en la UI; la mutación aplica
  `Math.max(0, stock - cantidad)` sin validar (`useData.ts:323-327`). Dos pestañas
  o un doble clic pueden vender sin stock.
- `venta_items` se escribe pero nunca se lee: el nombre del producto mostrado sale
  de `ventas.notas` (`useData.ts:155`, `clientes/[id]:205`). Si se editan las notas,
  se pierde el producto.
- El estado `"atrasada"` existe en el tipo (`models.ts:3`) pero **nunca se
  persiste**; es estado derivado, no almacenado.
- `useVentas` hace una consulta por venta (N+1) (`ventas/page.tsx:27-39`).

### P1-9 · Datos de negocio y categorías duplicados

Las categorías están hardcodeadas en dos archivos (`productos/page.tsx:22-30` y
`NuevoProductoModal.tsx:15-22`); el nombre/teléfono del negocio se edita en
`/login` y en `/admin` con dos copias de estado independientes. Cualquier cambio
debe hacerse dos veces y puede quedar desincronizado.

---

## 5. Hallazgos P2 — calidad, PWA, accesibilidad y datos

### PWA
- **Iconos falsos:** `scripts/generate-icons.js:77-81` genera **cuadrados verdes
  sólidos** (546 B / 1880 B). No hay marca.
- **`purpose: "any maskable"`** en el mismo icono (`manifest.json:17-21`): maskable
  exige zona segura; el resultado es un icono recortado.
- **Favicon inexistente:** el metadata referencia `/favicon.ico`
  (`layout.tsx:16`) pero el archivo no existe (404).
- **Sin fallback offline** ni aviso de actualización; el SW se registraba sólo en
  producción pero el build estaba roto, así que nunca hubo SW actualizado.
- Manifest sin `id`, `scope`, `shortcuts`, `categories` ni screenshots.
- `theme_color` (#059669) no coincide con el `primary` del CSS
  (`hsl(158 64% 38%)` ≈ #23A06F).

### Accesibilidad (WCAG)
- `userScalable: false` + `maximumScale: 1` (`layout.tsx:25-26`): **bloquea el
  zoom** — falla 1.4.4.
- Labels sin `htmlFor`/`id` en login y en todos los modales: el lector de pantalla
  no asocia campo y etiqueta.
- Modales sin `role="dialog"`, `aria-modal`, foco atrapado ni cierre con Escape
  (`RegistrarPagoModal.tsx:99`, `NuevoClienteModal.tsx:58`,
  `NuevoProductoModal.tsx:70`).
- Enlaces de sólo icono (WhatsApp, teléfono) sin `aria-label` (sólo `title`).
- Textos de 10–11 px en gris claro (`text-slate-400`) con contraste insuficiente.
- `alert()` como único feedback (11 usos): bloquea el hilo, no es accesible ni
  consistente.

### Tema y responsive
- `darkMode: ["class"]` y decenas de clases `dark:*`, pero **nunca se agrega la
  clase `dark`** al `<html>`: el modo oscuro es código muerto.
- En escritorio la app es una columna de `max-w-md` (448 px) en el centro de la
  pantalla (`MobileContainer.tsx:19`): ~65 % del ancho desperdiciado y sin
  aprovechar la densidad de una tabla/libreta.

### Arquitectura y calidad
- **Sin tests** de ningún tipo, justo en la lógica más crítica (dinero y fechas).
- Sin `not-found.tsx`, `error.tsx`, `loading.tsx`: una ruta inválida muestra
  "Cargando ficha de clienta..." para siempre (`clientes/[id]/page.tsx:71-79`
  confunde "no existe" con "cargando").
- Sin CI, sin linter configurado (`next lint` pediría configuración), sin `.nvmrc`
  ni `engines`.
- Dependencias flotantes (`^15.2.1`) sin lock verificado en CI.
- Cálculos de dinero en `number` flotante sin redondeo a centavos.
- `formatCurrency` fuerza 0 decimales (`utils.ts:9-19`).
- Documentación con **mojibake**: `.env.example` y comentarios de la migración
  tienen `CONFIGURACIÃ“N` (UTF-8 leído como Latin-1).
- El README promete funciones inexistentes: subida de fotos a Storage
  (`imagen_url` nunca se escribe: siempre `null`) y "planillas Excel" cuando el
  export es **CSV** con extensión `.csv` (`exportExcel.ts:7-10`).
- `crypto.randomUUID()` exige contexto seguro (HTTPS/localhost): en pruebas por
  red local (`http://192.168.x.x`) falla.
- N+1 y recorridos completos de tablas en cada cambio de IndexedDB; con 2.000
  cuotas el radar se recalcula de cero en cada pago.
- El estado "Salud de la cartera" dibuja la barra al revés (`100 - morosidad`)
  mientras la etiqueta dice "% de morosidad" (`admin/page.tsx:227-238`): al 0 % de
  mora la barra se ve llena y "verde", que se lee como "100 % mora".

---

## 6. Diagnóstico de diseño

### Lo que sí funciona
- Paleta verde/neutra coherente y legible; iconografía Lucide consistente.
- Mobile-first con targets táctiles razonables y navegación inferior clara.
- Densidad de tarjetas correcta para una usuaria no técnica.
- La ficha de clienta comunica bien el historial de cuotas.

### Los problemas de diseño (con evidencia)

| # | Problema | Por qué importa |
|---|---|---|
| D1 | **Jerarquía invertida**: la cifra más importante ("a cobrar hoy") es un `text-3xl` dentro de un banner con gradiente; compite con tarjetas de igual peso visual. | En 5 segundos no se entiende qué hacer. El dinero debe ser el ancla. |
| D2 | **Escala tipográfica diminuta**: 10–11 px para datos y etiquetas; todo en negrita; sin familia con carácter. | Se lee mal en la calle, con sol, y todo parece igual de importante. |
| D3 | **Estética de plantilla**: gradiente esmeralda, tarjetas flotantes, pills, radios mezclados (rounded-lg/2xl/3xl), "Objetivo de Cobro Hoy". | No transmite confianza ni pertenencia; podría ser cualquier app. |
| D4 | **Sin estados**: no hay skeletons, ni errores, ni distinción carga/vacío; feedback con `alert()`. | La app parece rota en cada arranque y en cada error. |
| D5 | **Escritorio desaprovechado**: columna de 448 px centrada. | En el local, con notebook, es incómodo y poco profesional. |
| D6 | **Sin identidad**: no hay sello, textura, gesto ni detalle memorable. | No se recuerda; no se recomienda. |
| D7 | **Micro-copy inconsistente**: "Clientes" en el nav y "Clientas" en el contenido; "Objetivo de Cobro Hoy" (jerga de OKR). | Ruido y pérdida de confianza. |
| D8 | **Modo oscuro muerto** y tema no elegible. | Promesa visual incumplida. |

### Dirección de diseño propuesta e implementada: **"Libreta"**

- **Concepto:** una libreta de cobranza bien llevada, no un dashboard de startup.
  Papel cálido, renglones, sellos de goma, cifras tabulares.
- **Tipografía:** **Fraunces** (serif variable) para títulos y cifras héroe +
  **Instrument Sans** para UI/datos. Auto-hospedadas (sin red en build).
- **Color:** papel `#F4F1E9`, superficie `#FCFAF5`, tinta `#191712`, un único
  acento verde tinta `#0C5C46`; ámbar sólo para "vence hoy"/stock bajo; oxblood
  sólo para vencido/destructivo.
- **Firma:** el **sello de estado** (chip con borde 1.5 px, micro-mayúsculas,
  rotación −1.5°) sobre renglones de libreta.
- **Composición:** móvil = secuencia con barra fija; escritorio ≥1024 = riel de
  248 px + lienzo de 1200 px; radar en 2 columnas asimétricas.
- **Estados:** loading con skeletons, vacíos con ilustración de línea, errores y
  toasts; sin `alert()`.
- Detalle completo en [`.design/direction.md`](.design/direction.md).

---

## 7. Plan de corrección

| Fase | Trabajo | Estado |
|---|---|---|
| 1 | Build de producción + PWA real (SW propio, iconos, manifest, favicon, offline, update) | ✅ Implementado |
| 2 | Dominio de dinero y fechas: pagos parciales, anulación, fechas locales, invariante total = Σ cuotas, tests | ✅ Implementado |
| 3 | Datos: migración Dexie v2, semilla segura, sync con reintentos/claim, settings persistentes | ✅ Implementado |
| 4 | Rediseño "Libreta": tokens, tipografía, componentes, AppShell, 8 pantallas | ✅ Implementado |
| 5 | A11y: labels, diálogos, zoom, foco, contraste, aria | ✅ Implementado |
| 6 | QA: build, typecheck, tests, flujos reales 390 px y 1440 px | ✅ Verificado |

---

## 8. Cómo verificar

```bash
npm run typecheck      # tsc --noEmit
npm test               # tests de dinero, fechas y cuotas
npm run build          # build de producción (antes fallaba)
npm start              # servir el build (PWA + SW reales)
```

Checklist manual:

1. Registrar un pago **parcial** → la cuota sigue pendiente, la cartera baja sólo
   el monto abonado, el recibo muestra el saldo real.
2. Anular ese pago → la cuota vuelve a pendiente y la venta se reabre.
3. Crear una venta con recargo del 10 % → `total` = suma exacta de cuotas.
4. Con una cuota vencida → aparece en la pestaña **Vencidas** de Hoy y se puede
   cobrar desde ahí.
5. Ver una cuota que vence `2026-11-18` → se muestra **18 nov**, no 17.
6. Abrir en móvil (390 px) y escritorio (1440 px) → composición intencional en
   ambos, sin columna estirada.
7. Instalar la PWA → icono con marca, splash con `theme_color`, funciona offline
   con la pantalla de "sin conexión".

---

## 9. Anexo — evidencia del build

```
▲ Next.js 15.5.29
- Environments: .env.local

Creating an optimized production build ...
✓ (serwist) Bundling the service worker script with the URL '/sw.js' and the scope '/'...
✓ Compiled successfully in 29.5s
Linting and checking validity of types ...
Collecting page data ...

> Build error occurred
[Error: Invariant: no direct app page entry found for /_not-found]
```

Con la integración desactivada, el mismo proyecto produce:

```
Route (app)                                 Size  First Load JS
┌ ○ /                                    5.78 kB         234 kB
├ ○ /_not-found                            993 B         104 kB
├ ○ /admin                               6.71 kB         227 kB
├ ○ /clientes                            4.07 kB         224 kB
├ ƒ /clientes/[id]                       2.71 kB         231 kB
├ ○ /login                               3.82 kB         221 kB
├ ○ /productos                           4.09 kB         221 kB
├ ○ /ventas                              4.69 kB         151 kB
└ ○ /ventas/nueva                        5.85 kB         226 kB
```

Eso confirma que el problema era la capa de servicio PWA y no el código de la app.

---

## 10. Verificación final de las correcciones

### Automática

| Chequeo | Resultado |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | ✅ 0 errores |
| `npm test` | ✅ 31/31 tests (dinero, fechas, cuotas, radar) |
| `npm run build` | ✅ Compila y prerenderiza 10 rutas (antes fallaba) |
| Service worker | ✅ Registrado, activo, 37 recursos en caché, `offline.html` |
| Manifest / iconos / favicon | ✅ 200 OK; 192, 512, maskable, apple-touch y .ico reales |

### Manual (build de producción, Chromium)

| Flujo | Resultado observado |
|---|---|
| Pago **parcial** de $ 5.000 sobre una cuota de $ 19.500 | ✅ La cuota sigue pendiente con saldo $ 4.500; la cartera baja exactamente $ 5.000; el recibo informa el saldo real |
| **Anular** ese pago | ✅ La cuota vuelve a $ 9.500 de saldo, el pago desaparece del historial y la venta se reabre |
| Venta con **recargo 10 %** | ✅ Total $ 24.200 = suma exacta de 4 cuotas de $ 6.050; stock descontado (6 → 5) |
| Cuota vencida el 6 nov | ✅ Aparece en la pestaña **Vencidas**, muestra "Vencida hace 5 días" y se puede cobrar |
| Fechas de calendario | ✅ `2026-11-18` se muestra **18 nov** (antes: 17 nov) |
| Arranque sin datos | ✅ Semilla demo coherente con cuotas de hoy, vencida, parcial y futura |
| Carga inicial | ✅ Skeletons; sin "0 clientas" ni "$0" mentirosos |
| Móvil 390 px | ✅ Sin scroll horizontal; barra inferior con badge de vencidas |
| Escritorio 1280 px | ✅ Riel + lienzo; tablas densas en Clientas y Ventas |
| Modo oscuro | ✅ Conmutable, persistente y con contraste correcto en botones |

### Limitaciones que quedan documentadas

- **Supabase no está configurado** en este entorno (`.env.local` con placeholders):
  el login, el RLS y la sincronización multi-dispositivo no se pudieron probar de
  punta a punta. La app funciona completa en modo local, y la UI ahora lo explica
  en vez de fallar con "Failed to fetch".
- La sincronización es *last-write-wins* y los ajustes (tema, datos del negocio,
  plantillas) viven en el dispositivo; viajarlos a la nube requiere una tabla
  `settings` en Supabase.
- El pull no borra en local lo eliminado en remoto.
- El radar toma la fecha al montar: si la app queda abierta cruzando medianoche
  hay que recargar (mejora pendiente: refresco por intervalo/visibilidad).
