# Rediseño "Libreta" — Paula M control

**Objetivo:** convertir una PWA funcional pero genérica en un producto que se
sienta terminado, confiable y propio del negocio de cobranza: jerarquía clara,
identidad reconocible, estados reales y comportamiento intencional en móvil y
escritorio.

Documento de dirección: [`.design/direction.md`](.design/direction.md)
Contrato técnico y de componentes: [`.design/contract.md`](.design/contract.md)

---

## 1. Concepto

**Una libreta de cobranza bien llevada, no un dashboard de startup.**

La dueña no necesita "métricas de negocio": necesita saber **cuánto cobra hoy**,
**quién está atrasada** y **dejar constancia del pago**. Esa es una tarea de
documento, no de dashboard. Por eso el rediseño abandona el banner con degradado
esmeralda y las tarjetas flotantes genéricas y adopta el lenguaje de una libreta
contable: papel cálido, renglones finos, cifras tabulares, sellos de goma para los
estados y un único acento verde tinta.

Consecuencias directas:

| Antes | Después |
|---|---|
| El monto a cobrar es un `text-3xl` dentro de una tarjeta de gradiente | Cifra serif de hasta 68 px, primer elemento de la vista |
| Estados como pastillas de color suaves | **Sellos** de borde 1.5 px, micro-mayúsculas y rotación −1.5° |
| Listas como tarjetas apiladas | **Renglones** de libreta con separador hairline |
| Escritorio = teléfono de 448 px centrado | Riel de navegación + lienzo de 1200 px con columnas |
| 10–11 px para todo | Escala 11/13/15/18/28/44–68 px con 3 familias de peso |

---

## 2. Fundamentos

### 2.1 Color — un color, un trabajo

| Token | Claro | Oscuro | Función |
|---|---|---|---|
| `paper` | `#F4F1E9` | `#12110D` | Fondo: papel, no gris de dashboard |
| `surface` | `#FCFAF5` | `#191812` | Tarjetas, hojas, renglones |
| `surface-2` | `#F0ECE1` | `#201E17` | Hover, campos, fondo de chips |
| `ink` | `#191712` | `#F3EFE3` | Texto principal, cifras |
| `ink-2` | `#57534A` | `#B4AD9C` | Texto secundario |
| `ink-3` | `#857F72` | `#8A8475` | Micro-etiquetas, hints |
| `line` | `#DDD6C7` | `#2C2A21` | Renglones y bordes hairline |
| `accent` | `#0C5C46` | `#6FC3A0` | Único acento: acción, cobrado, marca |
| `amber` | `#9A5B06` | `#E0A64B` | Sólo "vence hoy" y stock bajo |
| `danger` | `#9C2B20` | `#E4857A` | Sólo vencido y destructivo |

Reglas:
- Máximo **un** acento por vista. El verde no decora: indica acción o cobro.
- Ámbar y oxblood son **señales**, no variedad cromática.
- Ningún color comunica dos significados distintos.
- Contraste: `ink` sobre `paper` ≈ 15:1; `ink-2` ≈ 6.4:1; `accent` sobre `paper`
  ≈ 7.1:1; texto blanco sobre `accent` ≈ 7.4:1. Todos ≥ AA.

### 2.2 Tipografía

- **Fraunces** (variable, 400–700): títulos y cifras héroe. Serif editorial que da
  autoridad de documento y hace que el dinero se lea como un monto escrito.
- **Instrument Sans** (variable, 400–700): interfaz, tablas y cuerpo. Grotesca
  limpia, con más carácter que Inter.
- Ambas **auto-hospedadas** en `src/fonts` vía `next/font/local`: el build no
  depende de Google Fonts y no hay FOIT.
- Cifras siempre `tabular-nums` (`.tabular` / `.amount`), para que las columnas de
  dinero alineen y no "bailen" al actualizarse.

Escala:

| Token | Tamaño | Uso |
|---|---|---|
| `text-display` | `clamp(2.6rem, 7vw, 4.25rem)` | Cifra "a cobrar hoy" |
| `text-display-sm` | `clamp(2rem, 4.5vw, 2.75rem)` | Totales de sección |
| `text-title` | 28 px | Títulos de pantalla |
| `text-h2` | 18 px | Títulos de bloque |
| `text-body` | 15 px / 1.55 | Cuerpo y renglones |
| `text-sm` | 13 px / 1.45 | Metadatos, ayudas |
| `text-micro` | 11 px + tracking .12em | Eyebrows y sellos |

### 2.3 Espacio, forma y profundidad

- Ritmo único: 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 px. Sin márgenes inventados.
- Radios por intención: `sm` 6 px (sellos), `md` 10 px (controles), `lg` 16 px
  (tarjetas), `xl` 24 px (hojas). No se mezclan al azar.
- Profundidad = hairline + sombra de papel apenas perceptible. Sólo las hojas y
  barras fijas se elevan. Nada de sombras grandes ni "glass".
- Un detalle de textura (`paper-lines`) sólo en paneles editoriales del escritorio.

### 2.4 Movimiento

- Personalidad precisa y calmada; 140–240 ms; `cubic-bezier(.2,.8,.2,1)`.
- Las hojas suben desde el borde; el sello aparece con `scale(.96→1)`; los toasts
  entran con `rise`.
- `prefers-reduced-motion` convierte movimiento en fades y nunca elimina
  información.

---

## 3. Componentes

Sistema completo en `src/components/ui` (implementado por T2 sobre el contrato):

| Componente | Rol |
|---|---|
| `Button` | 6 variantes × 4 tamaños, `loading`, iconos; primario = verde tinta |
| `Card` | 5 tonos; borde hairline, sin sombra salvo `paper` |
| `Field` / `Input` / `Textarea` / `Select` | Etiqueta asociada (`htmlFor`), hint, error |
| `Badge` | Chip neutro + **`stamp`** (sello de estado, con `tilt`) |
| `Sheet` | Diálogo accesible: rol, `aria-modal`, foco atrapado, Escape, scroll lock |
| `Toast` | Feedback no bloqueante con `aria-live`; reemplaza a `alert()` |
| `Segmented` | Filtros Hoy/Vencidas/Próximas y estados de venta |
| `Avatar` | Iniciales sobre `accent-soft`; sin fotos falsas |
| `EmptyState` | Ilustración de línea + copy + CTA |
| `Stat` | Métrica con etiqueta, valor y hint; 4 tonos |
| `ProgressBar` / `ProgressRing` | Progreso de cuota / objetivo del día |
| `ConfirmDialog` | Acciones destructivas (anular pago, eliminar) |
| `PageHeader` / `SectionHeading` | Jerarquía de pantalla y bloque |
| `Skeleton` / `ListSkeleton` | Carga sin saltos ni "0" mentirosos |

Layout (`src/components/layout`): `AppShell`, `RailNav` (≥1024), `BottomNav`
(móvil, con badge de vencidas), `AppHeader`, `SyncBadge`, `ThemeToggle`.

---

## 4. Composición y responsive

### Móvil (≈390 px)
Secuencia vertical: header → hero de cobro → tabs → renglones → acciones.
Barra inferior fija de 5 destinos con safe-area. Target táctil mínimo 44 px.
La acción de dinero nunca es accidental: `Cobrar` es un botón explícito, el resto
del renglón navega.

### Escritorio (≥1024 px)
- Riel fijo de 248 px: marca + firma, navegación, estado de sincronización, cuenta.
- Lienzo `max-w-[1200px]` con padding 32 px.
- **Hoy**: 2 columnas asimétricas — lista 2/3, panel de cartera/mora/previsión 1/3.
- **Clientes / Ventas**: tabla densa en vez de tarjetas apiladas.
- **Admin**: grilla de métricas + gráfico de previsión; reportes en tarjetas.
- La barra inferior desaparece; la navegación vive en el riel.

No se "comprime" el móvil: se compone distinto. El contenido, los datos y las
acciones son los mismos; la geometría y la densidad cambian.

---

## 5. Estados (el sistema completo)

| Estado | Tratamiento |
|---|---|
| **Carga** | Skeleton con la forma del contenido real (hero, renglones, tabla). Nunca un "0" antes de tener datos. |
| **Vacío** | `EmptyState` con ilustración de línea, copy específico y CTA ("Cargar la primera venta"). |
| **Error** | Mensaje humano + acción de reintento (`Toast` o bloque inline). Nada de `Failed to fetch`. |
| **Éxito** | `Toast` + cambio visual en el dato (sello "PAGADA", monto actualizado). |
| **Parcial** | Sello "PARCIAL" + saldo restante visible en el renglón y en el recibo. |
| **Vencido** | Sello oxblood + `dueLabel` ("Vencida hace 3 días") + prioridad en la lista. |
| **Sin conexión** | Indicador discreto + SW con `offline.html`; los cobros se guardan y encolan. |

---

## 6. Rediseño pantalla por pantalla

### Hoy (Radar)
Antes: banner verde con tres métricas + dos tarjetas + lista sólo de hoy.
Ahora: cifra héroe a cobrar hoy; sello del día; progreso; tres pestañas
(Hoy / Vencidas / Próximas); renglones con nombre, producto, cuota, vencimiento
relativo y monto; `Cobrar` primario y contacto secundario. En escritorio, panel
lateral con cartera, mora y previsión.

### Clientas
Buscador + segmento Todas/Con deuda/Vencidas; deuda y próxima cuota por clienta;
contacto en un toque; alta desde el encabezado. Tabla en escritorio.

### Ficha de clienta
Cabecera con identidad y sellos, dos cifras (deuda / histórico), contacto,
historial de ventas con cuotas selladas y **historial de pagos con anulación**.
Not-found real (antes: "Cargando…" infinito).

### Cobrar (hoja)
Monto editable con atajos ("Saldo completo"), método, validación de sobrepago,
resultado con **saldo restante real**, recibo para WhatsApp y descarga.

### Ventas
Lista con progreso (N de M), estado y filtro. Tabla en escritorio.

### Nueva venta
Tres pasos con resumen pegajoso: clienta → producto(s) → plan. Recargo, frecuencia,
cuotas, saltar domingos y cronograma en vivo. Total = suma exacta de cuotas.

### Catálogo
Búsqueda, categorías, margen y stock con alerta de stock bajo; alta y **edición**;
monograma en lugar de foto falsa (no hay upload real en el producto).

### Balance (Admin)
Cobrado hoy/mes, cartera, mora, previsión de 7 días en barras, top deudoras,
valor de inventario; reportes CSV + respaldo/restauración JSON; plantillas de
WhatsApp persistentes con vista previa; cuenta, tema y sincronización real.

### Acceso
Si Supabase no está configurado: tarjeta "Modo local" que explica que la app
funciona completa sin cuenta. Si está configurado: login/registro, sesión activa,
errores humanos.

---

## 7. Accesibilidad

- Zoom habilitado (se eliminaron `maximumScale` y `userScalable: false`).
- Etiquetas asociadas a campos; `aria-label` en acciones de icono.
- Diálogos con rol, `aria-modal`, foco atrapado, retorno de foco y Escape.
- Foco visible global con `outline` de acento y offset.
- Contraste AA en texto y controles; ninguna información depende sólo del color
  (siempre sello + texto).
- Targets ≥44 px; safe-areas de iOS respetadas.
- Movimiento respeta `prefers-reduced-motion`.
- Toasts con `aria-live` para anunciar el resultado del cobro.

---

## 8. QA visual (verificado)

Se renderizó el **build de producción** (`next start`) y se revisaron las ocho
pantallas en dos anchos: **390 px** (iPhone) y **1280 px** (escritorio ≥1024).
Capturas en [`docs/capturas/`](docs/capturas/):

| Pantalla | Escritorio | Móvil |
|---|---|---|
| Hoy / Radar | [despues-01](docs/capturas/despues-01-hoy-desktop.png) | [despues-02](docs/capturas/despues-02-hoy-mobile.png) |
| Clientas | [despues-03](docs/capturas/despues-03-clientes.png) | — |
| Ficha de clienta | [despues-04](docs/capturas/despues-04-ficha.png) | — |
| Ventas | [despues-05](docs/capturas/despues-05-ventas.png) | — |
| Nueva venta | [despues-06](docs/capturas/despues-06-nueva-venta.png) | — |
| Catálogo | [despues-07](docs/capturas/despues-07-productos.png) | — |
| Balance | [despues-08](docs/capturas/despues-08-admin.png) | [despues-09](docs/capturas/despues-09-admin-mobile.png) |
| Tu cuenta | [despues-10](docs/capturas/despues-10-login.png) | — |
| Hoy en oscuro | [despues-11](docs/capturas/despues-11-hoy-dark.png) | — |

**Checklist verificado**

- Sin overflow horizontal en móvil (`scrollWidth = clientWidth = 390` en Hoy y
  Catálogo, medido en el DOM).
- Estados de carga con skeleton en todas las pantallas; nunca aparece un "0"
  antes de tener datos.
- Diálogos con foco atrapado, Escape y `role="dialog"`; el cobro parcial muestra
  "Quedarían $ 4.500 pendientes" antes de confirmar.
- Contraste de botones primarios correcto en claro y oscuro (texto `--surface`
  resuelto; se corrigió un conflicto de `tailwind-merge` entre `text-body` y
  `text-surface`).
- Gráfico de previsión legible a 390 px (etiquetas cortas L 12 / V 13 con
  etiqueta accesible completa).
- Siembra demo coherente: 4 clientas, 6 productos, 5 ventas, 14 cuotas y 6 pagos;
  una cuota vence hoy, una está vencida y una tiene pago parcial.
