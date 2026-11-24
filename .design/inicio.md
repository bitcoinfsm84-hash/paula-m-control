# Direction — `/inicio`: "la pila del mostrador"

Addendum del mundo **Libreta** (ver [`direction.md`](./direction.md)) para la
landing pública. No cambia el sistema visual: mismos tokens, mismas fuentes,
mismo acento. Cambia la tesis, la composición y el copy.

## PRODUCT / USER / PRIMARY GOAL

Dueña de boutique chica en Argentina (ropa, calzado, accesorios, cosmética) que
vende por WhatsApp, cobra en cuotas y cierra caja a mano. Llega desde un link
compartido, en el celular, muchas veces con mala señal. En cinco segundos tiene
que entender que esto **no es un anotador**: es el mostrador completo de su
boutique. Acción primaria: **empezar los 15 días gratis**. Acción secundaria:
ver la demo sin cuenta.

## VISUAL DIRECTION

Una libreta de campo cruzada con la vidriera de una boutique: papel cálido,
renglones finos, cifras serif y sellos de goma. La landing muestra el día real
del local (ficha de catálogo, mensaje de WhatsApp, recibo de cierre) en lugar
de abstracciones de SaaS. Sobria, tangible, sin degradados ni glass.

## HIERARCHY

1. **Tesis**: "Tu boutique, de la vidriera al cierre de caja."
2. **La pila del mostrador** — catálogo + WhatsApp + cierre, como prueba visual.
3. **El circuito** de 5 pasos (catálogo → publicación → link → cobro → cierre),
   dentro de un panel con divisores hairline.
4. **Las tres profundidades** (catálogo vivo, atribución, caja y Bóveda).
5. Matriz de roles → offline/PWA/RLS → **bloque de prueba de 15 días** →
   tarifario en cuadros → FAQ → demo.

## LAYOUT

- Móvil 390: una columna; la pila se apila y pierde el desplazamiento lateral;
  la matriz de roles se vuelve tres bloques por rol; los cuadros de plan se
  apilan sin elevación.
- Tablet 768: tres cuadros de plan compactos (tipografía y padding reducidos),
  sin elevación para no romper la alineación.
- Desktop 1440: grilla editorial; hero asimétrico 1.05/0.95; profundidades en
  12 columnas (7 + 5, luego 12 con recibo al costado); **el plan Recomendado
  crece ~24 px arriba y abajo (`lg:-my-6`), gana sombra más profunda, marco de
  acento y `z-10`**.
- Relieve: las tres tarjetas usan sombras por token (`--shadow-card*`), visibles
  en Día y Noche; en móvil el Recomendado se distingue por marco, sello y sombra
  más fuerte, sin cambiar de tamaño para no desalinear el apilado.

## TYPOGRAPHY

Fraunces solo en H1/H2, nombres de plan y cifras héroe; Instrument Sans para
todo lo demás; `tabular` en montos y fechas; `.eyebrow` en etiquetas.

## COLOR

Un solo acento (verde tinta) para acción y confirmación; ámbar solo para la
oferta relámpago; el resto es papel/tinta/línea. Sin color decorativo nuevo.

## DENSITY / INTERACTION / RESPONSIVE

Densidad media, tipo documento. Interacción: links y `details` nativos (la FAQ
funciona sin JS). Foco visible en todo; targets ≥ 44px. Ambos modos (Día/Noche)
se verifican con captura.

## MOTION

Un solo momento: la entrada del hero (`.animate-rise`) y el giro del chevron en
la FAQ. El sello "CERRADO" es estático a propósito: el sello no se anima dos
veces. Las tarjetas de plan tienen hover/focus-within de 4 px con sombra más
firme; `prefers-reduced-motion` deja la sombra pero anula el desplazamiento.

## IMAGERY

**none.** La página se sostiene con tipografía, composición y artefactos de
producto (fichas y recibos hechos con HTML/CSS). Los datos del hero son de
ejemplo y están rotulados.

## SIGNATURE

**La pila del mostrador**: tres papeles levemente rotados —ficha de catálogo con
sello de oferta, burbuja de WhatsApp con el link de venta y recibo de cierre con
sello "CERRADO"— apoyados sobre la textura de libreta. Es la versión landing del
sello de estado que ya identifica a la app.

## GUARDAS

- Los precios se leen de `planes_publicos()` (Fase 76) y caen a
  `src/lib/planesComerciales.ts`; nunca se escriben a mano en la página. La
  landing es dinámica para no publicar un precio viejo.
- Las tarjetas de plan eligen plazo (30/90/120/180/365) y llevan a
  `/suscripcion?plan=…&dias=…`; la prueba de 15 días queda como acción
  secundaria. El acompañamiento personalizado se menciona al contratar/pagar.
- El bloque de video (Fase 77) solo existe si Superadmin cargó un link válido;
  la miniatura se ve, pero el iframe se monta recién al tocar “Ver video”.
- No hay feature gating: los tres planes incluyen el sistema completo.
- La landing comunica **15 días de prueba**; la base todavía otorga 45
  (`f4_trigger_trial`) hasta aplicar la Fase 74. Alinear trigger + términos antes
  de promocionarlo.
- No se promete "abre sin internet desde cero": se promete "seguís operando si
  se corta la señal, con la app ya abierta".
- Sin métricas, testimonios ni logos inventados.
