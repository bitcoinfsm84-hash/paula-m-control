# Contrato de trabajo — CrediControl "Libreta"

Documento **autoritativo** para todo el equipo. Si algo no está aquí, se decide
siguiendo `.design/direction.md` y se avisa al Lead. Nadie cambia este contrato
sin avisar al Lead.

## 1. Propiedad de archivos (write scopes — no invadir)

| Owner | Archivos |
|---|---|
| **Lead** | `.design/**`, `src/app/globals.css`, `tailwind.config.ts`, `src/lib/fonts.ts`, `next.config.mjs`, `package.json`, `public/**`, `src/sw.ts`, `src/components/common/PwaRegistration.tsx`, `README.md`, `DIAGNOSTICO.md`, `DISENO.md` |
| **T1 (datos)** | `src/lib/utils.ts`, `src/lib/format.ts`, `src/lib/domain.ts`, `src/lib/cuotasCalculator.ts`, `src/lib/constants.ts`, `src/lib/supabase/client.ts`, `src/db/**`, `src/hooks/**`, `tests/**` |
| **T2 (UI base)** | `src/components/ui/**`, `src/components/layout/**`, `src/app/layout.tsx` |
| **T3 (pantallas A)** | `src/app/page.tsx`, `src/app/clientes/**`, `src/components/clientes/**`, `src/components/cobros/**` |
| **T4 (pantallas B)** | `src/app/ventas/**`, `src/app/productos/**`, `src/app/admin/**`, `src/app/login/**`, `src/components/productos/**`, `src/lib/exportExcel.ts`, `src/lib/receiptGenerator.ts` |

T4 es dueño de `src/lib/exportExcel.ts` y `src/lib/receiptGenerator.ts`; T1 no los
toca (aunque estén en `src/lib`).

## 2. Reglas de producto y código

- **Todo en español** (es-AR). Sin lorem ipsum, sin `alert()`, sin `confirm()` nativos.
- **Moneda:** siempre `formatMoney()` de `@/lib/format`. Nunca `toLocaleString` suelto.
- **Fechas:** siempre helpers de `@/lib/format`. **Prohibido** `new Date("YYYY-MM-DD")`
  para fechas de calendario (se interpreta UTC y resta un día). Usar `parseISODate`.
- **Idioma de datos:** el dominio se calcula con funciones puras de `@/lib/domain`.
- **Estados:** toda pantalla con datos de IndexedDB debe manejar `isLoading`
  (skeleton), `empty` (EmptyState) y error. **Nunca** mostrar "0" o "sin datos"
  mientras carga.
- **A11y:** `label htmlFor` + `id` en cada campo; botones de solo icono con
  `aria-label`; foco visible; diálogos con `role="dialog"`, `aria-modal`, foco
  atrapado y cierre con Escape; no bloquear zoom.
- **Touch:** objetivo táctil ≥ 44×44px en móvil.
- **Iconos:** solo `lucide-react`, stroke 1.75–2, tamaño 16/18/20. Cero emojis en UI.
- **Colores:** solo tokens (`text-ink`, `bg-surface`, `border-line`, `text-accent`…).
  Cero hex sueltos, cero `bg-emerald-600`, cero degradados. Máximo un acento por vista.
- **Números tabulares** en toda cifra: clase `tabular`.
- **Copy:** frases cortas, concretas, sin promesas falsas. "Cobrar", "Registrar pago",
  "Vence hoy", "Vencida hace 3 días".
- **No romper** el modo offline ni IndexedDB: toda escritura pasa por hooks/T1.

## 3. Tokens y utilidades (los escribe el Lead)

Colores Tailwind: `paper`, `surface`, `surface-2`, `ink`, `ink-2`, `ink-3`, `line`,
`line-strong`, `accent`, `accent-soft`, `accent-ink`, `amber`, `amber-soft`,
`danger`, `danger-soft` (+ `-foreground` donde aplique).

Tipografía: `font-display` (Fraunces), `font-sans` (Instrument Sans).
Escala: `text-display` (clamp 2.6–4.25rem), `text-title` (1.5rem),
`text-h2` (1.125rem), `text-body` (0.9375rem), `text-sm` (0.8125rem),
`text-micro` (0.6875rem).

Utilidades CSS disponibles (`globals.css`):
- `.surface` — panel papel con borde hairline y radio `--r-lg`.
- `.surface-flat` — igual, sin sombra.
- `.card-pad` — padding 16px (20px ≥md).
- `.eyebrow` — micro mayúsculas tracking amplio, color `ink-3`.
- `.tabular` — cifras tabulares.
- `.ledger-row` — fila de libreta: separador inferior, hover, `grid` base.
- `.stamp` + `.stamp-accent|amber|danger|muted` — el sello de estado (rotación opcional `.stamp-tilt`).
- `.rule` — hr hairline.
- `.amount` — cifra serif de importe (usar con tamaño).
- `.focus-ring` — foco accesible estándar.
- `.safe-pb` / `.safe-pt` — safe areas.
- `.no-scrollbar` — ocultar scrollbar en carruseles.
- `.animate-rise` / `.animate-fade` — entradas suaves (respetan reduced-motion).
- `.skeleton` — bloque de carga shimmer.

## 4. API de componentes (`src/components/ui`)

```tsx
// button.tsx
<Button variant="primary|secondary|outline|ghost|danger|success" size="sm|md|lg|icon"
        loading? fullWidth? iconLeft? iconRight? />

// card.tsx  (Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter)
<Card tone="default|flat|accent|danger|amber" />

// input.tsx  (Input, Textarea, Select, Field)
<Field label hint error htmlFor required>
  <Input id ... />
</Field>

// badge.tsx
<Badge tone="neutral|accent|amber|danger|outline" stamp? tilt? />

// skeleton.tsx
<Skeleton className /><ListSkeleton rows={4} /><StatSkeleton />

// sheet.tsx
<Sheet open onClose title? description? footer? size="sm|md|lg">{children}</Sheet>

// toast.tsx
<ToastProvider>...</ToastProvider>  // va en el root layout
const { toast } = useToast(); toast({ title, description?, tone?: "success"|"error"|"info", duration? })

// segmented.tsx
<Segmented value onChange options={[{ value, label, count? }]} />

// avatar.tsx
<Avatar name size={40} />

// empty-state.tsx
<EmptyState icon={Icon} title description action? tone? />

// stat.tsx
<Stat label value hint? icon? tone="default|accent|amber|danger" />

// progress.tsx
<ProgressBar value={0..1} tone? /><ProgressRing value={0..1} size={56} label? />

// confirm-dialog.tsx
<ConfirmDialog open title description confirmLabel cancelLabel tone onConfirm onClose />

// page-header.tsx
<PageHeader title subtitle? eyebrow? backHref? action? />

// section.tsx
<SectionHeading title hint? action? />
```

`src/components/layout`:
- `<AppShell>{children}</AppShell>` — en `src/app/layout.tsx`. Móvil: contenido +
  `BottomNav`. Desktop ≥lg: `RailNav` 248px + `<main class="mx-auto w-full max-w-[1200px] px-8 py-8">`.
- `BottomNav` interno (Hoy, Clientes, Ventas, Catálogo, Balance) con badge de vencidas
  (prop opcional `overdueCount`; puede leer de un context que exponga T2).
- `AppHeader` para cabeceras internas de página (título, subtítulo, acción, back).

## 5. API de datos (`src/hooks/useData.ts` + `src/lib/domain.ts`)

```ts
// format.ts
formatMoney(n, {compact?}) => "$ 15.000" | "$15k"
formatMoneyParts(n) => { integer, decimals }   // para cifras héroe
formatPercent(n) => "12%"
toISODate(d: Date) => "YYYY-MM-DD" (local)
todayISO() => "YYYY-MM-DD" (local)
parseISODate("YYYY-MM-DD") => Date local 00:00
formatDateShort(s) => "11 nov"
formatDateLong(s) => "miércoles 11 de noviembre"
formatDateTime(s) => "11 nov, 20:05"
daysFromToday(iso) => number (negativo = vencida)
dueLabel(iso) => { label, tone: "overdue"|"today"|"soon"|"later" }
initials(name) => "MG"
```

```ts
// domain.ts (puro, testeable)
saldoCuota(c) => number
estadoEfectivoCuota(c, hoyISO) => "pagada"|"parcial"|"vencida"|"hoy"|"pendiente"|"futura"
aplicarPago(cuota, monto) => { ok, nuevoMontoPagado, estado, error? }  // no permite sobrepago
resumenVenta(cuotas) => { total, pagado, saldo, pagadas, totalCuotas, pct, estado }
calcularRadar({ cuotas, ventas, clientes, pagos, hoy }) => {
  aCobrarHoy, cobradoHoy, cobradoSemana, carteraTotal, vencidoTotal,
  vencidasCount, clientesConAtraso, progresoHoy, // 0..1
  hoy: CuotaConRelaciones[], vencidas: CuotaConRelaciones[], proximas: CuotaConRelaciones[]
}
```

```ts
// useData.ts (hooks)
useRadarDelDia() -> { radar, isLoading }
useClientes(filtro?: "todas"|"con-deuda"|"vencidas") -> { clientes: ClienteConDeuda[], isLoading }
useClienteDetalle(id) -> { cliente, ventas, pagos, deudaTotal, totalComprado, cuotasVencidas, isLoading, notFound }
useProductos() -> { productos, isLoading, lowStockCount, valorInventario }
useVentas() -> { ventas, isLoading }
useAdminMetrics() -> { metrics: { cobradoHoy, cobradoMes, cobradoMesAnterior, carteraTotal, vencidoTotal, morosidadPct, clientesConAtraso, totalClientes, valorCostoInventario, valorVentaInventario, gananciaProyectada, unidadesStock, prevision: Array<{ fecha, label, monto, cuotas, esHoy }> }, isLoading }
useSettings() -> { settings: { negocioNombre, negocioTelefono, plantillaHoy, plantillaVencida, tema }, updateSettings, isLoading }

// mutaciones
crearClienteLocal(datos)
actualizarClienteLocal(id, datos)
crearProductoLocal(datos)
actualizarProductoLocal(id, datos)
crearVentaACreditoLocal({ clienteId, items: [{ productoId, nombreProducto, cantidad, precioUnitario }], frecuencia, cuotas, recargoPct, notas })
registrarPagoCuotaLocal({ cuotaId, monto, metodoPago }) -> { pago, cuota, saldoRestante, ventaCompletada }
anularPagoLocal({ pagoId }) -> { ok }
eliminarClienteLocal(id) / eliminarProductoLocal(id) (soft delete)
```

Reglas de oro de datos:
- Cuota **solo** pasa a `pagada` si `monto_pagado >= monto` (tolerancia 0.01).
- Pago parcial deja la cuota `pendiente` con `monto_pagado` acumulado y devuelve `saldoRestante`.
- `venta.total` **debe** ser igual a la suma de `cuotas.monto` (incluye recargo).
- `ventas.estado = "completada"` solo si todas las cuotas están pagadas; al anular un pago se reabre.
- Migración Dexie v2: corregir cuotas históricas mal marcadas (`pagada` con `monto_pagado < monto` → `pendiente`).
- Semilla demo: **solo** si la base está vacía, con fechas relativas a hoy, y borrable desde Admin.

## 6. Estructura de pantallas (T3 / T4)

Todos los `<main>` van dentro de `AppShell` (lo pone el root layout). Nunca poner
`MobileContainer` ni `max-w-md` por pantalla.

**T3**
1. `/` **Hoy**: hero con `formatMoneyParts` (serif enorme) + sello "Vence hoy" +
   progreso del día (ring/barra). Tabs `Hoy` / `Vencidas (n)` / `Próximas`.
   Renglones: iniciales, nombre, producto, "Cuota 2 de 4 · Vence hoy", monto,
   botón `Cobrar` (44px). Acciones WhatsApp/llamar en el renglón. EmptyState por tab.
   En desktop: lista 2/3 + panel 1/3 con cartera/mora/previsión corta.
2. `/clientes`: buscador, segmento `Todas/Con deuda/Vencidas`, lista con deuda y
   próxima cuota; acciones WhatsApp/llamar; botón "Nueva clienta"; en desktop tabla.
3. `/clientes/[id]`: cabecera con nombre, badges, deuda, total comprado; botones
   WhatsApp/llamar/recordar; historial de ventas con cuotas; **historial de pagos**
   con opción "Anular"; estado not-found real; loading skeleton.
4. Modales: `NuevoClienteModal` (Sheet), `RegistrarPagoModal` (Sheet): monto
   editable con botón "Saldo completo", método, validación de sobrepago, estado
   de éxito con recibo y saldo restante real, "Enviar por WhatsApp", "Descargar".

**T4**
5. `/ventas`: lista con progreso (barra + N de M), estado, filtro por estado; desktop tabla.
6. `/ventas/nueva`: flujo por pasos (1 Clienta · 2 Producto(s) · 3 Plan) con
   resumen pegajoso y CTA "Confirmar venta"; recargo; frecuencia; cantidad de
   cuotas; saltar domingos; previsualización del cronograma; validación de stock;
   al confirmar, toast + redirección a la venta/clienta.
7. `/productos`: buscador + filtro categorías, lista con margen y stock; alerta de
   stock bajo; alta/edición de producto (Sheet); sin fotos falsas (monograma).
8. `/admin`: 4 secciones (Balance, Reportes, Mensajes, Cuenta). Balance con
   previsión de 7 días en barras SVG/CSS, morosidad, top deudoras, stock.
   Reportes CSV + respaldo JSON (descargar/restaurar). Mensajes: plantillas
   persistentes con variables y vista previa. Cuenta: negocio, tema, sync
   (estado real, última sincronización), cerrar sesión.
9. `/login`: estado de conexión con Supabase, formulario de acceso/registro con
   errores humanos ("No pudimos conectar con Supabase. Revisá la configuración."),
   sesión activa, sin romper el modo local.

## 7. Definición de terminado

- `node ./node_modules/typescript/bin/tsc --noEmit` sin errores.
- `next build` sin errores (el Lead lo corre).
- Sin `alert`, `confirm`, `console.log` de debug, sin `any` nuevos injustificados.
- Estados loading / empty / error reales.
- Probado a 390px y 1440px (capturas del Lead).
- Copy en español, sin promesas falsas.
