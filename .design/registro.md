# Direction — `/registro`: el paso previo que filtra sin frenar

Addendum del mundo **Libreta** para el formulario de solicitud de acceso
(Fase 75). No cambia tokens: mismos colores, fuentes y componentes.

## PRODUCT / USER / PRIMARY GOAL

Dueña de boutique que llegó desde la landing y quiere probar el sistema. No
tiene cuenta todavía. En un paso corto deja cinco datos (nombre, WhatsApp,
negocio, rubro, equipo y forma de trabajo) y acepta la prueba de 15 días. La
acción primaria es **continuar con Google**; el botón se habilita recién cuando
la solicitud está completa y el consentimiento marcado.

## VISUAL DIRECTION

El mismo papel de la libreta, aplicado a un formulario de alta: una tarjeta
principal, campos del sistema, chips para "cómo trabajás hoy" y una columna de
contexto (qué incluye la prueba y qué pasa al vencer). Sobrio, sin fricción
decorativa.

## HIERARCHY

1. Título y promesa ("Empezá con tu boutique").
2. Formulario (tarjeta) con el botón de continuar al final.
3. Contexto lateral: qué incluye la prueba y el modo lectura al vencer.
4. Enlace a "Ya tengo cuenta" siempre visible.

## LAYOUT

- Móvil 390: una columna, formulario primero, contexto después; CTA full width.
- Tablet 768: una columna; los pares de campos pasan a dos columnas desde `sm`.
- Desktop 1440: formulario (1fr) + contexto (360px), ambos alineados arriba.

## TYPOGRAPHY / COLOR / MOTION

Fraunces solo en el H1 y en los títulos de tarjeta; Instrument Sans para el
resto. Un acento (verde tinta) para el CTA, los chips activos y los enlaces.
Sin animaciones propias: el foco y los estados de los controles alcanzan.
`prefers-reduced-motion` no necesita nada especial.

## GUARDAS

- El consentimiento **no** se restaura del borrador: se vuelve a pedir.
- El botón deshabilitado no es un callejón: cada campo muestra su error al
  salir y el texto de ayuda dice qué falta.
- No se piden datos que el onboarding ya cubra sin prellenarlos después.
- El formulario no bloquea el login de cuentas existentes ni las invitaciones.
