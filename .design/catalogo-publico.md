# Catálogo público — "La vidriera de la libreta"

Dirección de diseño para `/catalogo/[slug]` y `/catalogo/[slug]/[producto_id]`
(Fase 2.1). Extiende `.design/direction.md`; no lo reemplaza.

## Concepto

La libreta privada es el mostrador de atrás; el catálogo público es **la
vidriera de la calle**. La misma estética de papel cálido, tinta profunda y
líneas finas, pero con la foto como protagonista: una clienta abre el link desde
WhatsApp y en dos segundos entiende qué vende el negocio, a qué precio y cómo
consultar.

No es un e-commerce: no hay carrito, checkout, descuentos ni urgencias falsas.
Es una **vidriera de consulta**: la conversación sigue en WhatsApp. El catálogo
tiene que verse como una publicación de boutique bien impresa, no como una
landing genérica de plantilla.

## Jerarquía

Catálogo:

1. **Nombre del negocio** en Fraunces, grande. Es el ancla de identidad.
2. **Foto del producto** (3:4), protagonista de la retícula.
3. Nombre del producto y **precio en serif**.
4. Disponibilidad, solo si hace falta (agotado / últimas unidades).
5. **Consultar** por WhatsApp, por producto.
6. CTA general de WhatsApp en el encabezado.

Ficha de producto:

1. Foto grande (56% en escritorio).
2. Categoría (eyebrow), **nombre** en Fraunces.
3. **Precio** en serif, grande.
4. Descripción y disponibilidad.
5. CTA primario "Consultar por WhatsApp" + secundario "Ver todo el catálogo".

## Composición

- El `PublicShell` ya da el ancho máximo de 1200px y el padding 12/16/24. La
  página no inventa otro contenedor ni otra barra de navegación.
- **Encabezado**: móvil apilado y compacto (logo + "Catálogo" + conteo, nombre,
  CTA a lo ancho). Escritorio asimétrico: nombre enorme a la izquierda, CTA
  alineado abajo a la derecha, cerrado por una línea hairline inferior.
- **Retícula**: 2 columnas en 390px, 3 en ≥768px, 4 en ≥1280px. Foto 3:4,
  caption debajo y alineado a la izquierda. Sin marcos pesados ni sombras por
  tarjeta: la imagen y el espacio en blanco son el marco.
- **Ficha**: dos columnas 56/44 con gap de 48px en escritorio; en móvil la foto
  va a ancho completo y después la información. No es un teléfono estirado.
- **Ritmo**: 4 / 8 / 12 / 16 / 24 / 32 / 48. Filas de grilla con más aire
  vertical que horizontal para que se lea como vidriera, no como tabla.
- Líneas finas (`border-line`) separan encabezado, sección "Vidriera" y estados;
  nunca encierran cada producto.

## Tipografía

- **Fraunces** (`font-display`) para nombre del negocio, nombre del producto,
  precio (clase `amount`) e iniciales del logo. Aporta el aire de documento.
- **Instrument Sans** (`font-sans`) para todo lo demás: conteos, categorías,
  descripciones, botones y links.
- Eyebrows en micro-mayúsculas con tracking amplio (`.eyebrow`); cifras con
  `.tabular`; precios sin centavos (`precioCatalogo`).
- Se usan los tokens de escala existentes (`text-display-sm`, `text-display`,
  `text-title`, `text-body`, `text-sm`, `text-micro`). No se agregan fuentes.

## Color

- Papel (`bg-paper`) de fondo, superficie (`bg-surface`) para la banda del estado
  vacío, `surface-2` para el respaldo de imágenes.
- Tinta (`text-ink`, `ink-2`, `ink-3`) para la jerarquía; `line` para las líneas.
- **Verde tinta** (`accent`) como único acento de acción: CTA, link "Consultar",
  punto de "Disponible".
- Ámbar / oxblood solo como señal real de disponibilidad (sello de últimas
  unidades / agotado). Nunca como decoración.
- Sin gradientes, sin glassmorphism, sin glow, sin sombras flotantes. El modo
  oscuro sale gratis porque todo son tokens.

## Responsive

- **390px**: dos productos por fila (~177px de ancho, foto 236px de alto), CTA
  de WhatsApp a lo ancho, ficha con foto full width y targets de 44px.
- **768px**: tres columnas y encabezado con más aire; la ficha sigue apilada.
- **1280/1440px**: cuatro columnas en la vidriera; encabezado asimétrico con el
  CTA abajo a la derecha; ficha 56/44 con la foto grande.
- La composición cambia de verdad en cada breakpoint, no solo se apila.

## Estados

- **404** (`not-found.tsx`): marca discreta, eyebrow "Catálogo", título en
  Fraunces ("Este catálogo no existe o ya no está disponible"), explicación
  corta y botón "Volver" (cliente, `history.back()`). Nada de links al área
  privada, stack traces ni formularios. Metadata `noindex` cuando el negocio o
  el producto no existe.
- **Negocio sin teléfono**: se oculta el CTA de WhatsApp en encabezado, tarjetas
  y estado vacío. Nunca se muestra un link roto.
- **Catálogo vacío**: banda con bordes hairline arriba y abajo, eyebrow
  "Vidriera", título serif y copy honesto. Si hay teléfono, se ofrece escribir;
  si no, se pide volver más tarde.
- **Producto sin imagen**: bloque 3:4 sobre `surface-2` con las iniciales del
  producto en Fraunces. No se usan fotos de relleno ni placeholders externos.
- **Stock bajo / agotado**: sello (`stamp`) ámbar o danger con el texto de
  `etiquetaDisponibilidad`; con stock normal, punto verde y "Disponible".
- **Imagen inválida**: si la URL no es http(s), data:image o ruta interna, se
  cae al monograma. Para Open Graph solo se aceptan URLs absolutas http(s).

## Firma

**El precio en Fraunces sobre papel, con el sello de disponibilidad y una línea
fina arriba.** Es la misma firma de la libreta (cifra serif + sello de goma +
renglón), trasladada a una vidriera: hace que el catálogo se reconozca como
parte de Paula M control sin necesidad de un logo grande ni de adornos.

## SEO / social

- `generateMetadata` en ambas páginas: title, description, canonical relativo,
  Open Graph (`website`, `es_AR`, siteName) y Twitter card.
- Imagen social: logo del negocio o primera foto de producto que sea URL
  absoluta http(s); si no hay, se omite (nunca una data URL rota).
- `dynamic = "force-dynamic"` para leer stock/precios frescos; `cache` de React
  memoiza la RPC por request entre metadata y página.
- Un solo `h1` por página y jerarquía `h2`/`h3` en la grilla.

## Accesibilidad

- `alt` con el nombre del producto; logo con alt del negocio; fallback decorativo.
- Links externos con `target="_blank"` y `rel="noopener noreferrer"`.
- Foco visible (`focus-ring`), targets ≥44px y contraste por tokens.
- El único JavaScript cliente es el botón "Volver" del 404.
