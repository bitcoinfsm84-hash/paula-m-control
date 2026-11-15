# Auditoría de diseño y PWA — Paula M Control

**Fecha:** 2026-11-15
**Alcance:** sistema visual (`globals.css`, `tailwind.config`), componentes UI, shell/PWA, landing, catálogo público, Radar del día y Superadmin.
**Modo:** auditoría visual/UX estática, con capturas existentes. **No se modificó código de la app.**

---

## 1. Veredicto ejecutivo

**Producto con identidad real, a una iteración de verse “Silicon Valley”.**

No es un template de Tailwind: hay una dirección de arte coherente (“libreta editorial”: papel cálido, tinta verde, Fraunces, hairlines, sellos). La landing y el Radar tienen momentos de producto premium. El catálogo público se siente boutique, no marketplace. El problema no es la falta de diseño: son **inconsistencias de ejecución** y **dos pantallas que todavía parecen otro producto**.

| Área | Nota | Lectura |
|---|---:|---|
| Consistencia visual / Design System | **7,0/10** | Tokens sólidos; se rompen en Superadmin/offline y en micro-tipografía. |
| Mobile-first y safe areas | **6,5/10** | Shell privado bien resuelto; pantallas públicas y PWA no respetan notch/gestos. |
| PWA / instalación / offline | **6,0/10** | Manifest correcto pero básico; offline parece una página de error. |
| Micro-interacciones y feedback | **7,0/10** | Buenos skeletons, empty states y entrada de sheets; falta salida y algunos estados. |
| Landing `/inicio` | **8,5/10** | Hero, pricing y preview cuentan la historia en 3 segundos. |
| Catálogo público | **8,0/10** | Boutique, editorial, fotos 4:5; falta pulido de carga/móvil. |
| Radar / app privada | **8,0/10** | La plata a cobrar tiene prioridad real; densidad móvil mejorable. |
| Superadmin | **6,5/10** | Overview nuevo prometedor; Configuración vieja y placeholders rompen la ilusión. |
| **Global VC-ready** | **7,3/10** | Muy por encima de la media; aún se nota la costura entre módulos. |

---

## 2. Consistencia visual (Design System)

### Lo que está bien

- **Tokens reales** en `globals.css` + `tailwind.config`: papel, superficie, tinta, línea, acento, ámbar, peligro, radios y sombras. No hay colores “a mano” en la mayoría de las pantallas.
- **Tipografía con intención:** Fraunces para títulos/cifras; Instrument Sans para UI; tamaños `display`, `title`, `h2`, `body`, `micro`.
- **Radios jerárquicos:** controles `10px`, tarjetas `16px`, sheets `24px` superior; no se mezcla arbitrariamente.
- **Sombras discretas:** `shadow-paper`, `shadow-sheet`; el producto no abusa del “card flotante”.
- **Botones/inputs consistentes:** `Button` con alturas 44/52, `Input` 44, `Field` con label/hint/error y foco visible.
- **5 temas** y modo oscuro; el comprobante consume variables CSS del tema.

### Dónde se rompe

1. **Superadmin tiene dos lenguajes.**
   - `overview` usa sidebar oscuro `bg-ink`, tarjetas con bordes finos y colores de gráfico hardcodeados (`#0C5C46`, `#E5E1D8`, `#F4F1E9`, `#9edcbc`).
   - `configuracion` sigue siendo el panel viejo, en papel claro y con `PageHeader`/formularios largos.
   - El usuario percibe “app nueva” al entrar y “admin viejo” al ir a Configuración.
2. **Gráficos fuera de tokens.**
   - `metricas-saas.tsx` y `command-center.tsx` usan hex fijos; en tema oscuro o en las otras paletas no se adaptan.
3. **Offline no comparte el sistema.**
   - `public/offline.html` usa Georgia y hex fijos; no usa Fraunces ni los tokens. Es intencional por ser estático, pero visualmente pertenece a otra generación.
4. **Micro-tipografía con contraste bajo.**
   - `.eyebrow` y múltiples labels `text-[10px]/text-ink-3` sobre papel tienen contraste aproximado **3,3–3,8:1**, por debajo de WCAG AA para texto pequeño. Se ven elegantes en desktop, pero en móvil y con sol se leen mal.
5. **Controles nativos sueltos.**
   - Los pills de filtros, empty state y algunos botones de landing/superadmin usan clases propias en lugar de `Button`/tokens; funciona, pero abre la puerta a deriva.

---

## 3. Mobile-first, touch y safe areas

### Lo que está bien

- `viewport-fit=cover` y `theme-color` correctos.
- Shell privado:
  - `AppHeader` usa `safe-pt`.
  - `BottomNav` usa `safe-pb`.
  - `Sheet` agrega `env(safe-area-inset-bottom)` en el footer.
  - `.safe-pt/.safe-pb/.safe-px` existen en CSS.
- Targets principales: botones 44/52, icon buttons 44, bottom nav 60, CTA de catálogo 56, búsqueda 48.
- Bottom nav tiene badging de vencidas y estado activo claro.
- `Sheet` móvil sube desde abajo, bloquea scroll, atrapa foco y cierra con Escape. Muy por encima de la media.

### Dónde falla (crítico)

1. **Las pantallas públicas no respetan safe areas.**
   - `PublicShell` (landing, login, registro, catálogo, demo, legales) no usa `safe-pt`/`safe-pb`; arranca con `pt-6` fijo.
   - En una PWA instalada en iPhone con notch, el logo/nav de `/inicio`, el encabezado del catálogo y la barra sticky de búsqueda pueden quedar debajo del status bar.
   - `offline.html` tiene `viewport-fit=cover`, pero su `body` usa `padding: 24px` fijo, sin `env(safe-area-inset-*)`.
2. **La búsqueda sticky del catálogo está en `top-0` sin safe area.**
   - En standalone puede tapar el notch o quedar debajo del status bar.
3. **Bottom nav muy densa en 390 px.**
   - Dueña: 6 destinos (5 + perfil) con labels de 10 px; entra, pero el pulgar y la lectura sufren. En 320 puede ser al límite.
4. **PWA incompleta para instalación premium.**
   - Manifest correcto: nombre, scope, display, iconos 192/512/maskable, shortcuts.
   - Faltan `screenshots` (para el instalador), iconos de 1024 para tiendas/instalador, y un `theme_color` coherente en modo oscuro.
   - `start_url: "/"` está bien, pero en instalación sin sesión aterriza en `/inicio`; conviene que el shortcut “Cobrar hoy” apunte a una ruta que no dependa de la landing.
5. **Offline no se siente premium.**
   - Es una tarjeta centrada correcta, pero genérica: Georgia, sin ilustración propia, sin estado de reintento, sin safe area, sin Fraunces.

---

## 4. Micro-interacciones y feedback

### Fortalezas

- **Skeletons reales** en Radar, listas, cuenta y Superadmin; shimmer de papel, no un spinner genérico.
- **Empty states** con ilustración SVG propia de libreta sellada, copy amable y CTA. Es uno de los mejores detalles del producto.
- **Sheet** con entrada `animate-sheet`, backdrop `animate-fade`, foco atrapado, cierre con Escape, scroll lock.
- **Hover/transiciones** en tarjetas, pills, bottom nav, botones y landing.
- `prefers-reduced-motion` desactiva animaciones; accesibilidad considerada.

### Debilidades

1. **No hay animación de salida de modales.**
   - El `Sheet` se desmonta inmediatamente (`if (!open) return null`): entra suave y desaparece de golpe. Eso es el detalle que más “abaratiza” la sensación.
2. **Algunas pantallas no tienen estado de carga propio.**
   - Catálogo público es RSC y no necesita skeleton de datos, pero **sí** necesita transición de imagen: las fotos locales/Unsplash aparecen con pop o fallback sin fade.
   - Configuración de Superadmin carga muchas secciones sin un skeleton global; se ven huecos mientras resuelven.
3. **Feedback de acciones globales.**
   - Hay toasts, pero acciones de “Compartir”, “Copiar Link”, “Cargar saldo” conviven con estados locales; no hay un patrón único de éxito/error.
4. **El buscador global de Superadmin parece funcional y no lo es.**
   - En una demo, un VC hará clic. Un campo con `⌘K` que no responde es peor que no tenerlo.
5. **Sin transición entre tabs/páginas.**
   - No es obligatorio, pero el cambio Radar/Hoy/Vencidas/Próximas y el cambio de tabs del Superadmin podrían tener un fade/slide mínimo.

---

## 5. Auditoría por pantalla

### Landing `/inicio` — 8,5/10

**Lo que impacta:** hero grande con “El sistema operativo de las boutiques”, preview de libreta con cifras reales de ejemplo, CTA claro, pricing de 3 planes, testimonios visuales de producto y footer sobrio. En 3 segundos se entiende qué hace y para quién.

**Lo que resta:** en móvil el hero + preview puede empujar el pricing demasiado abajo; la barra superior no usa safe-area; el nav no es sticky. La landing es más fuerte en desktop que en PWA instalada.

### Catálogo público — 8/10

**Lo que impacta:** nombre en Fraunces, aire editorial, grilla 2/4 columnas, fotos 4:5, precio y SKU, búsqueda sticky con pills, empty state cuidado. Con las fotos locales se acerca a Zara/Farfait sin copiarlos.

**Lo que resta:** la barra sticky no respeta notch; falta fade-in de imágenes y skeleton por tarjeta; el filtro sticky puede ocupar demasiado alto en móvil; los “Últimas unidades” compiten con el precio si hay muchas señales.

### Radar / app privada — 8/10

**Lo que impacta:** la jerarquía está bien: primero **“Total a cobrar hoy”** en Fraunces enorme, progreso, cartera/mora, y luego la lista de cobros con WhatsApp/llamar/Cobrar. La plata que hay que cobrar manda.

**Lo que resta:** sidebar + main + bottom nav + 6 destinos es mucho para 390; los labels de 10 px y el gris `ink-3` pierden legibilidad; el shell privado es sólido, pero la densidad de cards puede sentirse “panel” en móvil.

### Superadmin — 6,5/10

**Lo que impacta:** `overview` nuevo tiene sidebar oscuro, KPI strip, chart de MRR, alertas y lectura de negocio en 5 segundos. Es el módulo que más creció.

**Lo que resta:** Configuración sigue siendo el panel viejo; hay dos personalidades. Negocios/Ingresos/Auditoría son placeholders visibles. El buscador global es decorativo. El chart dice “Serie estimada”, correcto, pero un VC puede preguntar por el histórico real. La navegación del sidebar es buena; el contenido aún no está completo.

### Login / PWA offline — 5,5/10

- Login es claro y honesto, pero pertenece al shell público sin safe area.
- Offline está por debajo del resto: es una tarjeta genérica, sin Fraunces ni ilustración de libreta, con un solo botón “Reintentar” sin estado de carga.

---

## 6. Los 5 “detalles que matan”

1. **Safe area ausente en todo el shell público y en offline.**
   En una PWA instalada, el notch/gesture bar puede tapar el logo, el buscador sticky o el botón de reintentar. Es el detalle que más grita “no está terminado en iPhone”.

2. **Micro-labels grises con contraste insuficiente.**
   `eyebrow`, SKU/categoría, metadatos y labels de 10–11 px en `ink-3` sobre papel quedan por debajo de AA. En desktop se ven elegantes; en móvil con sol, desaparecen.

3. **Superadmin parece dos productos distintos.**
   Overview oscuro y moderno; Configuración claro, largo y con formularios viejos. El VC va a notar el cambio de piel.

4. **Los modales se cierran de golpe.**
   Entrada suave, salida instantánea. Un `exit` de 150–180 ms con fade/translate cambiaría la percepción de calidad en todos los flujos.

5. **El offline es una página de error, no una experiencia de marca.**
   Georgia en vez de Fraunces, sin ilustración, sin safe area, sin mensaje de “tus datos están a salvo” con el tono del producto.

> Mención especial: el buscador global del Superadmin y las rutas “Negocios/Ingresos/Auditoría” parecen funcionales pero son placeholders. En una demo, eso se clickea.

---

## 7. Propuesta de rediseño priorizada (3 cosas SÍ o SÍ)

### P0 — PWA Shell: que se sienta app, no web en un frame

- Aplicar `safe-pt`/`safe-pb`/`safe-px` a `PublicShell`, landing, catálogo, demo, login y legales.
- Hacer que la búsqueda sticky del catálogo respete `env(safe-area-inset-top)`.
- Rehacer `offline.html` con Fraunces local, ilustración de libreta, estado de reintento con spinner, safe area y copy “Tus datos siguen en este teléfono”.
- Completar manifest con `screenshots` y un icono 1024; revisar shortcuts.
- **Criterio:** abrir la PWA instalada en iPhone/Android y ver que nada queda debajo del notch ni de la barra de gestos.

### P1 — Superadmin cohesionado y honesto

- Llevar Configuración al mismo shell oscuro/claro de Overview; migrar formularios a sheets/drawers en vez de una página de 1.000 líneas.
- Implementar búsqueda global real o quitarla de la vista (sin `⌘K` decorativo).
- Completar Negocios/Ingresos/Auditoría o **ocultarlas** del sidebar hasta que estén listas.
- Reemplazar hex de gráficos por tokens del tema.
- **Criterio:** un VC recorre Overview → Negocios → Configuración sin sentir que cambió de producto.

### P2 — Storefront y accesibilidad premium

- Subir contraste de `ink-3` para micro-texto o reservarlo solo para metadatos grandes; definir un token `ink-4` accesible.
- Agregar fade-in de imágenes del catálogo y un shimmer 4:5 por tarjeta.
- Reducir la densidad del bottom nav en 390 (5 destinos + “Más” o iconos sin label secundario).
- Agregar transición de salida a `Sheet`/`ConfirmDialog`; respetar `prefers-reduced-motion`.
- **Criterio:** capturas a 390 px sin letras de 10 px ilegibles, sin pop de imágenes y sin modales que desaparecen de golpe.

---

## 8. Quick wins (si hay poco tiempo)

1. `safe-pt` en `PublicShell` + `safe-pt` en offline: 30 minutos, impacto altísimo.
2. Subir el color de `.eyebrow` y labels de 10 px a `ink-2` en móvil.
3. Agregar `animate-fade` de salida al Sheet (estado `closing` de 150 ms).
4. Quitar visualmente el buscador/no-placeholders del Superadmin hasta implementarlos.
5. Reemplazar Georgia por Fraunces en offline usando `@font-face` con el woff2 local.

---

## 9. Conclusión

La plataforma ya tiene una **voz visual propia** y momentos de producto realmente buenos: la landing vende, el Radar prioriza la cobranza y el catálogo se siente boutique. Lo que separa de “Silicon Valley” no es un rediseño total: es **cerrar las costuras**—safe areas, contraste, un Superadmin único y una PWA offline a la altura del resto.

Con P0 + P1, la percepción sube de **7,3 a ~8,5**. Con P2, queda en territorio “producto terminado”.
