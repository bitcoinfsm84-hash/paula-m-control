# Direction — "Libreta": una libreta de campo para el dinero

## PRODUCT / USER / PRIMARY GOAL
CrediControl es una PWA de ventas a crédito y cobranzas para una dueña de
negocio chico en Argentina (ropa, calzado, cosmética, bazar). La usa de pie,
en el local o en la calle, con una mano, muchas veces con mala señal y con
clientas esperando. La acción primaria es **cobrar la cuota de hoy y dejar
constancia**. En cinco segundos tiene que entender: cuánto tengo que cobrar
hoy, cuánto está vencido y a quién le toca.

## VISUAL DIRECTION
Una libreta de cobranza bien llevada, no un dashboard de startup: papel cálido,
renglones finos, cifras tabulares, sellos de goma para los estados y un verde
tinta profundo como único acento. Sobrio, tangible, de confianza. Nada de
degradados, glassmorphism ni tarjetas flotantes genéricas.

## HIERARCHY
1. **El monto a cobrar hoy** — número enorme en serif, el ancla absoluta.
2. **La lista de cobros** — renglones de libreta, uno por clienta, con acción.
3. **Vencidas** — señal de alarma, visible sin scroll ni tabs ocultas.
4. Secundario: cartera, cobrado, progreso del día.
5. Navegación y ajustes: al final, discretos.

## LAYOUT
- Móvil (390px): una columna, cabecera compacta con marca + estado de sync,
  hero de cobro, tabs segmentadas Hoy/Vencidas/Próximas, lista de renglones,
  barra inferior de 5 destinos con indicador de tinta.
- Escritorio (≥1024px): **riel lateral** de 248px (marca, navegación, cuenta) +
  lienzo de 1200px. El Radar se compone en dos columnas asimétricas: 2/3 lista
  de cobros, 1/3 resumen (cartera, mora, previsión). No es un teléfono estirado.
- Las fichas de clienta usan una columna editorial angosta + panel de historial.

## TYPOGRAPHY
- **Display / cifras grandes: Fraunces** (variable, 400–700). Serif editorial con
  carácter; da autoridad de documento y hace que el dinero se lea como un monto
  escrito a mano en una libreta. Solo títulos y cifras héroe.
- **UI / cuerpo: Instrument Sans** (variable, 400–700). Grotesca limpia, con
  personalidad, mejor que Inter por menos genérica.
- **Datos:** cifras tabulares (`tabular-nums`), etiquetas micro en mayúsculas con
  tracking amplio. Sin mono separado.
- Escala: 44–64 / 32 / 24 / 18 / 15 / 13 / 11.

## COLOR (un color, un trabajo)
- **Papel** `#F4F1E9` — fondo, evoca libreta/recibo.
- **Superficie** `#FCFAF5` — tarjetas y hojas.
- **Tinta** `#191712` / `#57534A` / `#857F72` — texto, jerarquía por contraste.
- **Línea** `#DDD6C7` — renglones, separadores hairline.
- **Verde tinta** `#0C5C46` — único acento: acción, cobrado, marca.
- **Ámbar** `#9A5B06` — vence hoy / stock bajo (señal, no decoración).
- **Oxblood** `#9C2B20` — vencido / destructivo.
- Dark mode equivalente: papel `#12110D`, tinta `#F3EFE3`, acento `#6FC3A0`.

## DENSITY / INTERACTION / RESPONSIVE
Densidad media-alta, tipo documento contable: filas de 64–72px, no tarjetas
gigantes. Interacción por renglón completo cuando es navegación y botón
explícito cuando es dinero (cobrar jamás por accidente). Responsive autorado:
en desktop aparecen columnas, riel y densidades nuevas; en móvil todo se vuelve
secuencia con barra de acción fija.

## MOTION
Personalidad **precisa y calmada**. 140–200ms, `cubic-bezier(.2,.8,.2,1)`.
Las hojas (sheets) suben desde el borde; los estados cambian con fade corto;
un sello aparece con un scale(0.96→1) de 180ms. Nada rebota. `prefers-reduced-motion`
reemplaza movimiento por fades.

## IMAGERY
**none** (iconografía de línea propia + ilustraciones SVG mínimas para estados
vacíos). La app es de datos: una foto decorativa sería ruido. Los productos usan
inicial/monograma o la foto real que cargue la usuaria.

## SIGNATURE
**El sello de estado**: chips rectangulares con borde 1.5px, micro-mayúsculas
espaciadas y una rotación de −1.5° en los estados héroe ("VENCE HOY", "VENCIDA",
"PAGADA"), como un sello de goma sobre el renglón. Sumado a las cifras serif
gigantes, hace la app reconocible sin ver el logo.
