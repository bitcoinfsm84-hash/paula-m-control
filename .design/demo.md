# Demo interactiva · catálogo vivo (Fase demo comercial)

## Intención

Que una dueña de boutique entienda, en menos de un minuto, qué hace distinto el
catálogo: se ordena solo por la campaña, entiende "regalo para mamá", arma la
consulta y muestra el mensaje que recibe la boutique por WhatsApp. Todo con
datos ficticios y sin escribir nada.

## Decisiones

- **Fecha simulada, no real:** el selector (Navidad · Día de la Madre · Reyes ·
  Esta semana) usa una fecha determinista. El rótulo "Fecha simulada" y "datos
  de ejemplo" es explícito; el contador de la promo también es de ejemplo.
- **Fotos locales:** `/catalogo/*.jpg` en lugar de Unsplash. Cargan sin red,
  coinciden con el producto y no dependen de un CDN externo.
- **Solo lectura de verdad:** sin Supabase, sin `localStorage`, sin abrir
  `wa.me`. El carrito y las preferencias viven en memoria; el mensaje se copia.
- **Una sola pestaña estrella:** Catálogo vivo reemplaza el buscador simple;
  Ventas y Caja quedan como prueba del resto del sistema.
- **Estados vacíos con salida:** si el filtro no devuelve nada, se ofrece
  limpiar y volver al catálogo completo.

## Piezas

- `src/lib/demoData.ts`: 20 productos con uuid, slug, etiquetas comerciales y de
  ocasión, ofertas y planes; negocio, dueña, revendedora y promo de ejemplo.
- `src/lib/demoCatalogo.ts`: escenarios, orden por ocasión/temporada, filtros,
  preferencias, conteos y fechas de la promo. Puro y testeable.
- `src/components/demo/demo-catalogo.tsx`: escenario, banner, promo relámpago,
  búsqueda por intención, chips, destacados, grilla y barra de consulta.
- `src/components/demo/demo-consulta.tsx`: hoja con ítems, modalidad, consulta
  obligatoria, vista previa del mensaje, copiar y link de venta.

## Detalles de criterio

- El precio muestra oferta tachada + precio vigente; el plan se lee "N × $ M".
- El carrito nunca supera el stock del fixture.
- El mensaje usa `mensajeConsultaCatalogo` (el mismo del catálogo real), con
  saludo a la dueña o a la revendedora, ítems, total, consulta, link del
  catálogo y link de venta con el `producto_id` (uuid).
- El contador de la promo arranca al mediodía del escenario y avanza con la
  sesión; no usa la fecha real.
- En la demo no se navega a `wa.me`: se aclara que en la app real el botón
  envía el mensaje.
- Responsive 390/768/1440, Día/Noche, sin scroll horizontal; targets ≥ 40 px.

## Lo que no se toca

- Negocio real, gastos, caja, balance, `syncEngine.ts` ni los SQL/QA
  protegidos.
- La vidriera pública real: sus RPCs (favoritos, radar, combos) no se montan en
  la demo.
