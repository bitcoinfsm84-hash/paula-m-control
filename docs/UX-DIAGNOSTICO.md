# Diagnóstico de experiencia — Paula M control

**Fecha:** 11/11/2026
**Método:** recorrido de la app real (build local) con los datos demo que ya trae la libreta, más revisión del código y de la versión responsive en un viewport de 430 px.
**Alcance:** flujo de cobranza, venta, clientas, catálogo, balance, primer uso, accesibilidad y temas.

> **Estado observado al cierre de la revisión:** el build anterior quedó en “Cargando datos / Cargando cifras”. **Ya está corregido** con timeout, reintentos y lectura directa de respaldo; verificado en una instalación limpia y en un build de producción. La app abre y los cobros actualizan el Radar sin recargar.
>
> Los “usuarios de prueba” son los datos demo de la app (clientas y ventas locales). La app es single-owner en modo local; no hay cuentas separadas salvo que se configure Supabase.

---

## 1. Usuarios de prueba

| Persona | Rol | Datos demo | Qué permite probar |
|---|---|---|---|
| **Paula** | Dueña del negocio | Ve las 4 clientas, 6 ventas y el balance | Rutina diaria completa: abrir, cobrar, vender, cerrar el día |
| **Marta Gómez** | Clienta al día | Campera $60.000, 4 cuotas de $15.000; 2 pagas; cuota 3 vence hoy; cuota 4 el 18 nov | Cobro de cuota del día, recibo, cuota futura |
| **Lucía Fernández** | Clienta morosa | Zapatillas $104.000, 4 cuotas de $26.000; 1 paga; cuota 2 venció el 6 nov (5 días) | Mora, recordatorio, cobro de vencida |
| **Carla Benítez** | Clienta con pago parcial | Cartera $39.000, 2 cuotas de $19.500; pagó $10.000 de la primera; saldo $9.500 | Saldo parcial, historial, importe pendiente |
| **Sofía Ramírez** | Clienta con varias ventas | 3 ventas: $25.000 completada, $32.000 y $24.200 en cobro | Historial multi-venta, progreso, saldo por venta |
| **Sofía (vendedora)** | Empleada hipotética | Usa el mismo teléfono que Paula | Fricción de roles, auditoría y dispositivo compartido |
| **Nueva usuaria** | Primera instalación | La app siembra la demo si la base está vacía | Onboarding, confusión demo/real, primer cobro |
| **Persona con presbicia** | Accesibilidad | Usa el teléfono a 40 cm, una mano | Tamaño de texto, contraste, tap targets, zoom |

### Cómo reiniciar los datos de prueba

- `http://localhost:3000/qa-data.html` muestra el estado de IndexedDB (clientas, ventas, cuotas, pagos y cartera).
- `http://localhost:3000/qa-reset.html` borra la base local. Al volver a abrir la app, la demo se siembra de nuevo si está vacía.
- El respaldo JSON de Admin → Reportes permite guardar/restaurar, pero no hay botón visible de “borrar datos demo” en la UI.

---

## 2. Sesiones simuladas

### 2.0 Bloqueante detectado y corregido: “Cargando datos” infinito

En una copia limpia del build anterior, la app sembraba la demo pero la pantalla Hoy se quedaba en “Cargando datos”. No era un problema de datos: la base estaba completa, pero la suscripción reactiva de Dexie no emitía y no existía un timeout. Se corrigió con `useLiveQueryWithTimeout`: timeout de 10s, dos reintentos, lectura directa de respaldo y botón de reintento. Verificado en instalación limpia y en build de producción: abre con datos y los cobros actualizan el Radar sin recargar.

### 2.1 Primer uso: “¿esto es mío?”

**Recorrido:** abrir la app en un teléfono limpio → aparecen Marta, Lucía, Carla y Sofía, deudas, cuotas de hoy y un balance de $193.200.

- ✅ La app se ve terminada, con datos que permiten entender todo de inmediato.
- ✅ El estado “Cargando datos” evita mostrar ceros como si fueran reales.
- ❌ No hay ningún cartel que diga **“datos de ejemplo”**. Una dueña nueva puede creer que esas deudas son reales, o cargar sus clientas mezcladas con la demo.
- ❌ No hay tour de primer uso ni un botón visible para empezar de cero.
- 🔧 **Prioridad alta:** banner persistente “Estás viendo datos de ejemplo” + acciones “Empezar de cero” y “Explorar demo”; guardar un flag `demoCargado` para no confundir.

### 2.2 Lunes 8:00: abrir y ver qué cobrar

**Recorrido:** Hoy → total $24.500 → dos cobros (Carla $9.500, Marta $15.000) → cartera $193.200 → vencido $26.000 → próximos 7 días.

- ✅ La jerarquía es excelente: primero el dinero, después las acciones.
- ✅ “Vence hoy”, “Vencida hace 5 días”, “Pagó $10.000” y “Faltan $24.500 para cerrar el día” dan contexto sin explicaciones.
- ✅ Los tabs Hoy/Vencidas/Próximas y “Ver vencidas” permiten cambiar de pregunta sin salir de la pantalla.
- ⚠️ “Cartera y mora” repite números que ya están en el hero; ocupa una columna que podría usarse para una acción (“Cobrar todo” o “Cerrar el día”).
- ⚠️ La tarjeta de Carla no muestra el saldo pendiente de la cuota ($9.500) en la fila del cliente; hay que abrir la ficha para verlo. En el radar sí aparece.
- 🔧 Mostrar “pendiente de esta cuota” en la tarjeta de clienta y agregar un acceso “Cobrar las 2 de hoy” o “Cobrar siguiente”.

### 2.3 Cobrar a Marta

**Recorrido:** Cobrar → modal con cuota 3 de 4, vencimiento, saldo $15.000 → botones “Saldo completo” / “Mitad” → efectivo/transferencia → registrar.

- ✅ El modal abre con el monto correcto (ya no en $0), con acciones rápidas y sin ambigüedad.
- ✅ Muestra los días de atraso y el producto; el botón dice cuánto se va a registrar.
- ✅ Se puede anular el pago desde el historial; eso da confianza.
- ⚠️ No muestra explícitamente **cuánto queda debiendo la venta después de este pago** (solo el saldo de la cuota).
- ⚠️ No hay campo de nota/comprobante ni “promesa de pago”.
- 🔧 Añadir “Saldo después del cobro: $X” y un campo opcional de nota/Nº de transferencia; después del cobro, ofrecer “Enviar recibo” como acción principal.

### 2.4 Carla paga la mitad

**Recorrido:** ficha de Carla → cuota 1 de 2, pagó $10.000 de $19.500 → Cobrar → “Mitad” $9.750… (el saldo es $9.500).

- ✅ La app muestra el pago parcial y el saldo restante en la ficha y en el radar.
- ✅ El historial distingue el pago y permite anularlo.
- ⚠️ El botón “Mitad” calcula la mitad del saldo de la cuota ($9.750), no el saldo exacto ($9.500). Es correcto matemáticamente, pero puede confundir si se espera “lo que falta”.
- ⚠️ En el listado de clientas, la columna “Próxima cuota” muestra fecha pero no monto; la deuda total ($29.000) oculta el pendiente real de la cuota ($9.500).
- 🔧 Agregar botón “Saldo exacto” y mostrar el monto pendiente de la próxima cuota en la tabla.

### 2.5 Lucía está atrasada

**Recorrido:** top 5 deudoras → ficha de Lucía → “Recordar por WhatsApp” → llamar → cobrar cuota vencida.

- ✅ La mora está visible en el radar, en la tabla y en el top 5; el mensaje de WhatsApp incluye cuota, producto, monto y días de atraso.
- ✅ Hay acciones de WhatsApp y llamada en la misma fila.
- ❌ No se puede registrar una **promesa de pago** (“me paga el viernes”), ni una nota de contacto (“no contesta”), ni posponer el recordatorio.
- ❌ No hay recordatorios masivos para todas las vencidas; hay que entrar una por una.
- 🔧 Añadir “Promesa de pago” (fecha, monto, nota) y “Recordar a todas las vencidas” con revisión antes de abrir WhatsApp.

### 2.6 Vender dos productos con recargo

**Recorrido:** Nueva venta → Marta → dos productos → cantidades → +10% → 4 cuotas semanales → cronograma → confirmar.

- ✅ El wizard de 3 pasos es claro; el resumen lateral se actualiza en vivo.
- ✅ Multi-producto, cantidades, stock, recargo, frecuencia y “saltar domingos” están bien resueltos.
- ✅ La primera cuota aparece en la fecha correcta (18 nov), sin el bug de un día antes.
- ⚠️ “¿Clienta nueva? Registrala en Clientas y volvé a empezar” corta el flujo: se pierde el carrito.
- ⚠️ El recargo es fijo (0/10/15/20); no se puede escribir un porcentaje libre.
- ⚠️ No hay fecha de primera cuota, notas de la venta ni descuento/anticipo.
- ⚠️ “Aproximado $5.500 por cuota” y “4 semanales” son textos mejorables.
- 🔧 Abrir un sheet de “Nueva clienta” dentro del wizard; permitir recargo libre, fecha de primera cuota y notas; guardar borrador si se sale.

### 2.7 Reponer stock / editar producto

**Recorrido:** Catálogo → alerta “2 productos con stock bajo” → “Ver solo esos” → editar producto.

- ✅ La alerta de stock bajo es accionable y el buscador/filtros responden.
- ✅ Editar y dar de baja están disponibles; el valor de inventario y el margen se entienden.
- ⚠️ No hay un acceso rápido “Reponer stock” ni historial de movimientos (entradas/salidas).
- ⚠️ “4 en stock” convive con “Quedan 3” y “Quedan 2”; unificar el lenguaje.
- 🔧 Agregar “+ Reponer” con cantidad y motivo, y un historial de stock por producto.

### 2.8 Cierre del día

**Recorrido:** Balance → cobrado hoy/mes, cartera, vencido, morosidad, previsión, top 5, inventario → Reportes/Respaldo.

- ✅ El balance responde “¿cómo voy?” y el top 5 responde “¿a quién visito primero?”.
- ✅ La previsión de 7 días y el inventario están integrados.
- ❌ No hay **cierre de caja**: total por efectivo/transferencia, diferencia contra lo contado, pendientes del día y un resumen para compartir/imprimir.
- ❌ No hay gastos, por lo que no se puede ver ganancia real del mes (solo cobranza).
- ⚠️ “Morosidad 25%” se calcula sobre clientas, pero el texto dice “Parte de la cartera que ya venció”; la etiqueta no coincide con el cálculo.
- ⚠️ “1 clientas con atraso” y “1 cuotas vencidas” (gramática).
- 🔧 “Cerrar el día” con arqueo por método, pendientes, promesas y exportación; agregar gastos y resultado neto.

### 2.9 Dispositivo compartido / empleada

- ✅ La app funciona local y sin cuenta.
- ❌ Cualquiera que tome el teléfono puede cobrar, anular pagos, borrar datos o restaurar un respaldo.
- ❌ No hay roles, PIN de empleada, auditoría (“quién anuló este pago”) ni bloqueo por inactividad.
- 🔧 Modo empleada con permisos (cobrar/vender, no anular/borrar), PIN y bitácora de acciones.

### 2.10 Accesibilidad y uso con una mano

- ✅ Tap targets de 44 px, labels, roles y foco visible; el modo oscuro está cuidado.
- ✅ En móvil las tablas se convierten en tarjetas legibles.
- ⚠️ Hay textos de 9–11 px (badges, notas, fechas); con presbicia se sufren.
- ⚠️ Los botones de contacto son solo íconos; el nombre/la ficha no siempre tiene un “Ver ficha” explícito en móvil.
- ⚠️ No hay control de tamaño de letra ni modo de alto contraste.
- 🔧 Ajuste de tamaño de texto (3 niveles) y un tema de alto contraste; barra de acción fija en la ficha (“Cobrar” siempre a mano).

---

## 3. Lo que está bien (no tocar)

1. **Identidad visual “Libreta”**: papel cálido, tipografía serif, un solo acento. Se siente propia, no una plantilla.
2. **Jerarquía del dinero**: en Hoy y en la ficha, el saldo es lo primero.
3. **Radar accionable**: total del día, cobrado, cartera, mora, tabs y “Ver vencidas”.
4. **Wizard de venta**: multi-producto, cantidades, stock, recargo, frecuencia y cronograma.
5. **Cobro con contexto**: monto precargado, pagos parciales, días de atraso, métodos y anulación.
6. **Tabla de clientas** con búsqueda, filtros, deuda, próxima cuota, estado y contacto.
7. **Catálogo** con stock bajo accionable, edición, baja y margen.
8. **Balance** con top 5 deudoras, previsión e inventario.
9. **Responsive real**: en 430 px las tablas se vuelven tarjetas y el flujo sigue siendo usable.
10. **Respaldo/restauración y modo offline** con aviso de actualización de la PWA.
11. **Temas**: claro/oscuro/sistema + 6 paletas nuevas (ver sección 5).

---

## 4. Lo que agregaría (backlog priorizado)

| Prioridad | Mejora | Por qué | Esfuerzo |
|---|---|---|---|
| **P0** | Banner “datos demo” + “Empezar de cero” + borrar demo | Evita confundir prueba con dinero real | Bajo |
| **P0** | Onboarding de 3 pasos (clienta → producto → primera venta) | Primera usuaria entiende el modelo sin leer | Medio |
| **P0** | Cierre del día / arqueo de caja | Es el momento más importante después de cobrar | Medio |
| **P0** | Editar clienta y “Nueva clienta” dentro del wizard | Errores de tipeo y alta en el momento | Bajo |
| **P1** | Promesa de pago + notas de contacto + recordatorio | Convierte la mora en seguimiento | Medio |
| **P1** | Recordatorio masivo de vencidas con vista previa | Ahorra tiempo real en el día de cobro | Medio |
| **P1** | Detalle de venta + anular/devolver | Corregir una venta mal cargada | Medio |
| **P1** | Mostrar pendiente de la próxima cuota en la tabla | Evita abrir ficha para saber cuánto cobrar | Bajo |
| **P1** | Historial de stock y “Reponer” | Inventario confiable | Medio |
| **P1** | Roles/PIN/auditoría para empleada | Dispositivo compartido | Alto |
| **P2** | Metas diarias/semanales y celebración de cierre | Motivación y foco | Bajo |
| **P2** | Gastos y resultado neto | Saber si el negocio gana | Medio |
| **P2** | Estado de cuenta PDF/imagen para la clienta | Transparencia y menos preguntas | Bajo |
| **P2** | Búsqueda global / command palette | Escalar a muchas clientas | Medio |
| **P2** | Tamaño de letra y alto contraste | Accesibilidad real | Bajo |
| **P2** | Copia automática y estado de sincronización más claro | Evitar pérdida de datos | Medio |
| **P3** | Fotos de producto, etiquetas, cumpleaños | Diferenciación y marketing | Medio |
| **P3** | Portal de clienta (saldo/recibo) | Autoservicio | Alto |

### Ideas de alto impacto para el día a día

- **“Cobrar el día”**: una cola con las cuotas de hoy, cobrar/omitir/promesa, y un resumen al final.
- **“Semáforo de clientas”**: al día / pagó parcial / vencida / prometió pagar.
- **Recordatorio inteligente**: “Lucía venció hace 5 días; última vez le escribiste el 4/11” y botón “Reintentar”.
- **Cierre en 30 segundos**: efectivo contado → diferencia → “cerrar día” → imagen para el cuaderno/WhatsApp.
- **Modo empleada**: la vendedora cobra y vende; no puede anular pagos ni borrar datos.
- **Clienta nueva en 15 segundos**: nombre + WhatsApp + “guardar y seguir con la venta”.
- **Estado de cuenta**: “Marta debe $30.000; próximas cuotas 18/11 y 25/11” en imagen/PDF.

---

## 5. Temas (implementados)

Se agregaron **6 paletas** independientes del modo claro/oscuro:

| Tema | Papel | Acento | Sensación |
|---|---|---|---|
| **Libreta** | Crema | Verde tinta | La identidad original, cálida y de cuaderno |
| **Cielo** | Azul grisáceo | Azul | Serena, ordenada, para trabajar de día |
| **Rosé** | Rosa empolvado | Vino | Cálida y femenina, sin perder contraste |
| **Bosque** | Verde salvia | Oliva | Natural, tranquila, buena para exterior |
| **Ámbar** | Arena | Cobre | Cálida, de almacén/bazar |
| **Grafito** | Gris neutro | Carbón | Monocroma, sobria, alto contraste |

**Cómo se eligen:** Admin → Cuenta → Apariencia → “Color de la libreta”. El modo (Claro/Oscuro/Sistema) es independiente; se puede tener “Cielo + Oscuro” o “Rosé + Claro”.

**Verificación:** se probó el selector en un build de desarrollo y en la vista previa; las 6 paletas cambian papel, superficies, tinta y acento sin tocar los datos. En el servidor de producción que está corriendo hace falta rebuild para que aparezca el selector nuevo.

**Detalles técnicos:**

- Persistencia en `localStorage` (`cc-tema-color`), sin tocar los datos de la clienta.
- Se aplica antes del primer paint (script anti-flash) y se sincroniza entre pestañas.
- Actualiza `<meta name="theme-color">` para la barra del navegador.
- `data-tema` en `<html>` + variables CSS; no duplica clases de Tailwind.
- Los colores de señal (ámbar = vencida, rojo = peligro, verde = pagada) se mantienen para no perder significado.

**Siguiente paso sugerido:** sumar “tamaño de letra” (normal/grande/muy grande) y un tema de **alto contraste**; evaluar contraste AA de cada paleta en oscuro con datos reales.

---

## 6. Conclusión

La app ya está en un nivel de producto muy por encima del prototipo: el flujo de cobro, la venta en 3 pasos, la ficha, el catálogo y el balance están bien pensados, y en móvil se sienten cómodos.

Lo que más falta no es “más pantallas”, sino **cerrar los momentos de confianza**:

1. que la usuaria sepa si está en demo o en datos reales;
2. que pueda cerrar el día y cuadrar la caja;
3. que pueda prometer/seguir un pago y no perder el hilo de la mora;
4. que pueda corregir sin miedo (clienta, venta, pago, stock);
5. que pueda sumar a una empleada sin regalarle el control total.

Con esas cinco cosas, la app deja de ser una gran libreta digital y pasa a ser el sistema operativo del negocio.
