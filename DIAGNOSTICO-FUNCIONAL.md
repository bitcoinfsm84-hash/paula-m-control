# Diagnóstico funcional — CrediControl PWA

**Fecha de revisión:** 11/11/2026, 20:00–20:40 (America/Buenos_Aires)
**Alcance:** revisión estática de todo `src/`, esquema Supabase, PWA y configuración; build de producción limpio; pruebas funcionales en Chromium contra `http://localhost:3000` con IndexedDB local y los datos demo.
**Estado del árbol:** durante la revisión se estaban aplicando cambios sin commit en PWA/diseño/tests (otra sesión). No modifiqué código de la app. Los hallazgos de negocio se apoyan en módulos que no cambiaron (`useData`, `RegistrarPagoModal`, `ventas/nueva`, `utils`, `seedLocalData`, `syncEngine`). Revalidar la parte visual/PWA cuando se consoliden esos cambios.

---

## 1. Veredicto

**No está listo para usarse con dinero real ni como respaldo confiable.**

La app navega bien, guarda datos offline en IndexedDB y el build de producción compila sin errores de TypeScript. Pero el núcleo del negocio tiene fallas graves:

- un cobro parcial marca la cuota como pagada y **hace desaparecer el saldo impago**;
- el modal de cobro abre con **monto $0** y, después del primer cobro, **queda bloqueado en la pantalla de éxito**;
- el **recargo por crédito no se guarda** en el total de la venta, por lo que la deuda y el “histórico comprado” no coinciden;
- las fechas de vencimiento se muestran **un día antes** de la fecha real;
- se siembran **clientas, productos y una deuda demo** automáticamente, sin forma de borrarlos;
- el login y la sincronización con Supabase **no funcionan** con la configuración actual y, aunque se configuren, el diseño de sincronización puede perder o mezclar datos.

La app sirve hoy como prototipo funcional/local, no como sistema de cobranza en producción.

---

## 2. Metodología

1. Lectura completa de páginas, hooks, capa Dexie, motor de sincronización, generadores de recibos/Excel, PWA y esquema SQL.
2. `next build` limpio en una copia aislada del proyecto (sin servidores de desarrollo compartiendo `.next`): **compiló correctamente y pasó el chequeo de tipos** (10 rutas). Se observó un fallo intermitente `Invariant: no direct app page entry found for /_not-found` cuando dos servidores de desarrollo y un build compartían el mismo `.next`; en una copia limpia no se reprodujo. Conviene fijar la versión de Next y no correr builds sobre el `.next` de un dev server.
3. Pruebas de flujo en navegador: alta de clienta, alta de producto, venta a crédito con y sin recargo, cobro total, cobro parcial, segundo cobro, ficha de clienta, ventas, admin, login y rutas inválidas.
4. Verificación de respuestas HTTP de manifest, iconos, favicon y service worker.
5. Revisión del esquema Supabase y de las políticas RLS.

**Limitaciones:** no había un proyecto Supabase real conectado (`.env.local` usa placeholders), así que login, RLS, subida/bajada de datos y comportamiento multi-dispositivo no se pudieron probar de punta a punta. Las descargas de CSV y el share nativo de WhatsApp no se pudieron verificar visualmente en el navegador headless.

---

## 3. Lo que sí funciona

| Función | Estado | Observación |
|---|---|---|
| Carga de la app y navegación entre Radar/Clientes/Ventas/Productos/Admin | ✅ | Layout mobile-first correcto, max-w-md centrado. |
| Persistencia local con Dexie/IndexedDB | ✅ | Los datos sobreviven recargas y se actualizan en vivo. |
| Radar del día (cobros de hoy, cobrado, cartera, atrasadas) | ⚠️ | Calcula, pero arrastra los bugs de fecha y de cobro parcial. |
| Alta de clienta | ✅ | Guarda y aparece en el listado; sin edición/borrado. |
| Alta de producto | ✅ | Guarda stock, costo, precio y margen; sin edición/restock. |
| Búsqueda/filtro de clientas y productos | ✅ | Búsqueda simple por nombre/teléfono y filtro por categoría. |
| Venta a crédito | ⚠️ | Genera venta, ítem, cuotas y descuenta stock; falla con recargo. |
| Plan de cuotas diario/semanal/quincenal/mensual + saltar domingos | ✅ | Cálculo y preview funcionan; fechas visibles un día antes. |
| Cobro de una cuota completa | ✅ | Marca pagada, crea pago y completa la venta si corresponde. |
| Recibo PNG + compartir por WhatsApp | ⚠️ | Genera imagen, pero el saldo restante está hardcodeado en 0 y el teléfono puede quedar inválido. |
| Ficha de clienta con compras y cuotas | ✅ | Muestra deuda, histórico y cuotas; no permite editar. |
| Listado de ventas con progreso | ✅ | Barra de progreso y estado Completada/En Cobro. |
| Métricas de admin (cobrado, cartera, mora, stock, previsión) | ⚠️ | Funcionan con datos, pero heredan bugs de fecha/cobro parcial. |
| Exportación CSV (clientas, cobros, inventario) | ✅ | El handler se ejecuta; CSV con BOM. |
| PWA (manifest, iconos, service worker) | ⚠️ | Manifest/iconos responden 200; el registro del SW solo ocurre en producción. Había cambios PWA en curso. |
| Build de producción + tipos | ✅/⚠️ | Build limpio exitoso y tipos OK; se observó un fallo intermitente de Next/Serwist al compartir `.next` con dev servers. No hay tests ni lint configurados en la versión evaluada. |

---

## 4. Hallazgos críticos (P0)

### C1. Un cobro parcial borra el saldo impago de la cuota

**Qué pasa:** se registró un pago de **$1.000** sobre una cuota de **$15.000**. La cuota pasó a “Pagada”, la deuda de la clienta bajó de **$30.000 a $15.000** y el sistema perdió los **$14.000** restantes.

**Causa:** [`registrarPagoCuotaLocal`](src/hooks/useData.ts#L377-L378) siempre guarda `estado: "pagada"` y `monto_pagado: monto`, sin comparar contra `cuota.monto` ni dejar saldo pendiente. Además, la venta se completa contando cuotas marcadas como pagadas, no el dinero efectivamente cobrado ([useData.ts](src/hooks/useData.ts#L393-L401)).

**Impacto:** pérdida directa de dinero y de trazabilidad. Es el bug más grave de la app.

**Fix esperado:** permitir pagos parciales acumulativos (`monto_pagado += monto`), estado `pendiente`/`parcial` mientras `monto_pagado < monto`, estado `pagada` solo al llegar al total; completar la venta solo si todas las cuotas tienen saldo cero; validar sobrepagos (rechazar o acreditar).

---

### C2. El modal de cobro abre en $0 y queda pegado en la pantalla de éxito

**Qué pasa:**
1. Al abrir “Registrar Pago”, el campo “Monto Abonado” muestra **0** y el botón “Confirmar Cobro de $0” está deshabilitado, aunque la cuota sea de $15.000.
2. Después de cobrar y cerrar, al abrir otra cuota el modal vuelve a mostrar la **pantalla de éxito del cobro anterior** (“¡Pago Confirmado! $1.000 – Cuota 3 de 4”), sin formulario para cobrar la nueva cuota. Solo se recupera recargando la página.

**Causa:** [`monto`](src/components/cobros/RegistrarPagoModal.tsx#L36) se inicializa una sola vez, cuando `cuota` todavía es `null`; [`pagoExitoso`](src/components/cobros/RegistrarPagoModal.tsx#L38) nunca se resetea al cerrar o cambiar de cuota. El componente permanece montado en la página, por eso conserva el estado.

**Impacto:** el flujo normal de cobro queda roto desde el primer uso y obliga a recargar entre cobros. Además, el usuario puede cobrar un monto equivocado si no lo corrige manualmente.

**Fix esperado:** sincronizar el estado cuando cambia `cuota` (`useEffect` o remount con `key={cuota.id}`), resetear `pagoExitoso`/`monto`/`metodoPago` al cerrar, y deshabilitar el cobro si no hay monto válido.

---

### C3. El recargo por crédito no se guarda en el total de la venta

**Qué pasa:** se creó una venta de $22.000 con recargo +10%. El preview y las cuotas sumaron **$24.200** ($6.050 × 4), pero la venta quedó guardada con total **$22.000**. En la ficha de la clienta se ven las cuotas por $24.200 y un “Histórico Comprado” que suma $22.000; la deuda sube $24.200.

**Causa:** la venta se crea con `precioUnitario: selectedProduct.precio_venta` ([ventas/nueva/page.tsx](src/app/ventas/nueva/page.tsx#L102)) y `crearVentaACreditoLocal` calcula `total = precioUnitario * cantidad` ([useData.ts](src/hooks/useData.ts#L269)), mientras las cuotas se generan con `totalCalculado` (que incluye el recargo).

**Impacto:** los totales de venta, cartera, histórico, reportes y recibos no cuadran. Se pierde el recargo en la contabilidad y la clienta debe más de lo que dice la venta.

**Fix esperado:** usar el total con recargo para la venta y el ítem (o guardar `recargo` y calcular el total), y agregar una validación `sum(cuotas) === venta.total` al confirmar.

---

### C4. Las fechas de vencimiento se muestran un día antes

**Qué pasa:** una cuota guardada como `2026-11-11` se muestra como **“Vence: 10 nov”**; la primera cuota de una venta nueva, guardada como `2026-11-18`, se muestra como **“17 nov”**. En el Radar, la misma cuota sí aparece como “vence hoy” el 11.

**Causa:** [`formatDate`](src/lib/utils.ts#L22-L27) hace `new Date("YYYY-MM-DD")`, que JavaScript interpreta como **medianoche UTC**. En Argentina (UTC-3) eso cae el día anterior a las 21:00. Los strings de fecha sin hora se guardan como fecha local (`cuotaCalculator.toDateString`), pero se formatean como UTC.

**Impacto:** el cronograma visible está corrido un día. La dueña puede cobrar antes de la fecha real, y la ficha de la clienta contradice al Radar.

**Fix esperado:** parsear fechas date-only como locales (por ejemplo `parseISO` o construir `new Date(y, m-1, d)`), o guardar timestamps completos y formatear siempre en la zona local. Añadir pruebas con `TZ=America/Argentina/Buenos_Aires`.

**Bug relacionado (misma raíz):** “hoy” se calcula con `new Date().toISOString().split("T")[0]` en Radar, clientes, admin y seed ([useData.ts](src/hooks/useData.ts#L66), [useData.ts](src/hooks/useData.ts#L117), [useData.ts](src/hooks/useData.ts#L414)). Después de las 21:00 local, ese string ya es el día siguiente UTC: el Radar muestra cuotas de mañana y “cobrado hoy” deja de contar los pagos de la tarde/noche. Lo mismo ocurre con los cortes mensuales de admin.

---

### C5. Los datos demo se siembran como deuda real y no se pueden borrar

**Qué pasa:** al abrir la app en un dispositivo limpio se crean automáticamente **3 clientas, 6 productos y una venta de $60.000** con una cuota que “vence hoy” ([seedLocalData.ts](src/db/seedLocalData.ts#L7-L12)). No hay ningún botón para borrar clientas, productos ni ventas. Esos datos no se encolan para Supabase, así que quedan solo en el teléfono y se mezclan con los datos reales que se creen después.

**Impacto:** una usuaria nueva ve una deuda de $60.000 de “Marta Gómez” que no existe y puede intentar cobrarla. Es un problema de confianza y de datos desde el primer minuto.

**Fix esperado:** sembrar solo en desarrollo o detrás de un flag explícito (“cargar datos de ejemplo”), marcar los registros demo con un `is_demo`, y ofrecer “borrar datos de ejemplo”. En producción, arrancar vacío.

---

### C6. Login/nube no funciona y la app no protege ni aísla los datos

**Qué pasa:**
- `.env.local` tiene `https://placeholder.supabase.co` y `placeholder-anon-key`. Al intentar ingresar, la app muestra **“Failed to fetch”**; no hay sesión, no hay pull y no hay push.
- La app es completamente usable **sin iniciar sesión**: no hay middleware, guard de ruta ni redirección. El login es decorativo.
- El “Cerrar Sesión” solo hace `signOut()`; **no limpia IndexedDB**.
- Los datos locales se crean siempre con `user_id: "local-user"` ([useData.ts](src/hooks/useData.ts#L202)), y las consultas de clientes/productos **no filtran por usuario** ([useData.ts](src/hooks/useData.ts#L59), [useData.ts](src/hooks/useData.ts#L103)). Si dos cuentas usan el mismo dispositivo, ven y mezclan los datos de ambas. La cola pendiente de la cuenta anterior se subiría con el `user_id` de la cuenta nueva.

**Impacto:** la promesa de “autenticación segura con RLS” y “sincronización en la nube” no se cumple. En un dispositivo compartido hay fuga de datos entre cuentas.

**Fix esperado:** configurar Supabase real, exigir sesión (o un modo local explícito), guardar/filtrar todo por `user_id`, limpiar o migrar la base local al cambiar de cuenta, y no reutilizar la cola de sincronización entre usuarios.

---

## 5. Hallazgos altos (P1)

### A1. La sincronización con la nube es frágil y puede perder datos

En [`syncEngine.ts`](src/db/syncEngine.ts):

- Solo procesa ítems con estado `"pending"`. Los que fallan quedan `"failed"` y **nunca se reintentan**; la sincronización manual tampoco los recupera.
- No hay listener de `online` que dispare la cola al recuperar conexión. `AppHeader` cambia el badge a “Online”, pero no sincroniza nada.
- `queueSyncOperation` se llama **dentro de transacciones Dexie** ([useData.ts](src/hooks/useData.ts#L313-L335)) y dispara `syncPendingQueue()` sin esperar. Eso puede ejecutar lecturas/escrituras de la cola mientras la transacción original sigue abierta, provocar contención, duplicar envíos o hacer que el último cambio no se suba.
- En el login, primero se hace `pullDataFromSupabase()` ([login/page.tsx](src/app/login/page.tsx#L94-L99)) y **no** se sube la cola pendiente antes; los cambios offline pueden quedar pisados por la nube.
- `pullDataFromSupabase` no pagina (Supabase devuelve como máximo ~1000 filas) y no borra registros eliminados en la nube.
- No hay resolución de conflictos (last-write-wins).
- `createClient()` se invoca en cada operación; `@supabase/ssr` recomienda un cliente único por navegador para evitar múltiples instancias de GoTrue y carreras de sesión.
- Los datos de negocio (`profiles`) no se sincronizan: el nombre/teléfono del negocio vive solo en IndexedDB.

**Impacto:** el usuario cree que respaldó datos que en realidad solo están en el teléfono; o al revés, puede perder cambios locales.

**Fix esperado:** encolar después de confirmar la transacción, un solo worker con lock, reintentos con backoff, listener `online`, subir pendientes antes de bajar, paginación, política de conflictos explícita y singleton de Supabase.

---

### A2. Los links de WhatsApp se generan sin código de país

Se creó una clienta con el teléfono del placeholder **“11 2345 6789”** y el link quedó en `https://wa.me/1123456789` ([clientes/page.tsx](src/app/clientes/page.tsx#L130), [page.tsx](src/app/page.tsx#L216), [clientes/[id]/page.tsx](src/app/clientes/[id]/page.tsx#L130)). WhatsApp necesita el formato internacional (`5491123456789`); el mensaje no llega o abre un número inexistente. `tel:` también conserva espacios (`tel:11 2345 6789`).

**Fix esperado:** normalizar a E.164 con código de país configurable (Argentina +54 9), validar el número al guardar y usar el mismo helper en todos los links.

---

### A3. Recibo: saldo restante siempre $0 y “Cuota X de Y” incorrecto desde el Radar

- En el recibo se pasa `saldoRestante: 0` hardcodeado ([RegistrarPagoModal.tsx](src/components/cobros/RegistrarPagoModal.tsx#L70)), aunque la clienta deba miles de pesos. El mensaje de WhatsApp también dice “Saldo restante: $0”.
- Desde el Radar, la cuota no incluye `totalCuotas`, así que el recibo usa `cuota.numero_cuota` como total ([RegistrarPagoModal.tsx](src/components/cobros/RegistrarPagoModal.tsx#L66)): una cuota 3 de 4 puede salir como “Cuota 3 de 3”.
- El badge del modal dice siempre **“Vence Hoy”**, incluso si la cuota es futura o está atrasada ([RegistrarPagoModal.tsx](src/components/cobros/RegistrarPagoModal.tsx#L182)).

**Fix esperado:** calcular el saldo pendiente real (cuota + resto de la venta), pasar `totalCuotas` desde Radar, y mostrar el estado real de vencimiento.

---

### A4. No existe CRUD: no se puede editar, borrar, anular ni reponer stock

No hay operaciones de actualización/borrado de clientes, productos, ventas, cuotas ni pagos en la UI (solo altas y el pago). Consecuencias:

- una clienta con un teléfono mal cargado no se puede corregir;
- un producto con precio o stock equivocado no se puede editar;
- no se puede reponer stock después de una venta;
- una venta mal cargada no se puede anular;
- un pago mal registrado no se puede revertir;
- los datos demo no se pueden eliminar.

**Impacto:** cualquier error humano queda permanente; el inventario solo puede bajar.

**Fix esperado:** edición/borrado lógico (desactivar), ajuste de stock con motivo, anulación de venta con devolución de stock, reverso de pago y auditoría.

---

### A5. Las cuotas atrasadas no tienen una lista accionable

El Radar muestra el monto y la cantidad de cuotas vencidas, pero **no muestra cuáles son ni de qué clientas**. Para cobrar una cuota atrasada hay que entrar clienta por clienta. La tarjeta “Atrasadas” es solo un número ([page.tsx](src/app/page.tsx#L94-L109)).

**Fix esperado:** sección/lista de morosos con clienta, cuota, días de atraso, monto y botón de cobro/WhatsApp.

---

### A6. No se puede vender más de una unidad ni varios productos

- La página de venta define `cantidad` ([ventas/nueva/page.tsx](src/app/ventas/nueva/page.tsx#L35)) pero **no hay ningún control para cambiarla**: `setCantidad` no se usa. Siempre se vende 1 unidad.
- La venta solo admite un producto (`productoId` único). Una clienta que compra tres prendas distintas requiere tres ventas separadas.
- Tampoco hay campo de notas ni de anticipo.

**Impacto:** funcionalidad incompleta para el caso de uso real (ropa, calzado, cosmética).

**Fix esperado:** selector de cantidad, carrito/ítems múltiples con subtotales, anticipo y notas; el modelo `venta_items` ya soporta varios ítems.

---

### A7. Admin: formulario de negocio desactualizado, plantillas falsas y sync engañoso

- El formulario de “Negocio” inicializa el estado con el perfil que aún no cargó ([admin/page.tsx](src/app/admin/page.tsx#L48-L49)). Tras guardar “Showroom Diagnóstico” y recargar, el encabezado muestra el nombre nuevo pero el input vuelve a “Mi Negocio”; si se guarda sin retipear, se pisa el nombre correcto. El login sí sincroniza con `useEffect`; admin no.
- Las “Plantillas de WhatsApp” no se guardan en ningún lado y no se usan en ningún botón. “Guardar Plantillas” solo muestra un `alert` ([admin/page.tsx](src/app/admin/page.tsx#L418-L423)). El mensaje del Radar está hardcodeado.
- “Sincronizar Manualmente Ahora” puede mostrar “✓ Sincronizado (0 registros)” aunque no haya sesión ni se haya subido nada ([admin/page.tsx](src/app/admin/page.tsx#L76-L86)). `pullDataFromSupabase` devuelve `true` incluso si las consultas fallan.
- No hay botón de cerrar sesión en Admin (el ícono `LogOut` está importado pero no se usa).
- “Excel” en realidad descarga CSV; es compatible, pero no es un `.xlsx`.

---

### A8. Estados de carga y “no encontrado” rotos

- Todas las páginas muestran el estado vacío (“Aún no tienes clientas/productos/ventas”, métricas en $0) durante un instante antes de que Dexie responda. No hay skeletons ni `isLoading` visible ([clientes/page.tsx](src/app/clientes/page.tsx#L26), [productos/page.tsx](src/app/productos/page.tsx#L33), [admin/page.tsx](src/app/admin/page.tsx#L44)). En una app de cobranza parece que se perdieron los datos.
- Una ruta válida con un ID inexistente, por ejemplo `/clientes/no-existe`, queda **para siempre** en “Cargando ficha de clienta…” porque `clienteData === null` se trata igual que “cargando” ([clientes/[id]/page.tsx](src/app/clientes/[id]/page.tsx#L71-L79)). No hay estado “no encontrada”.

---

## 6. Hallazgos medios (P2)

| # | Hallazgo | Detalle |
|---|---|---|
| M1 | Previsión semanal y mora con zona horaria UTC | `previsionSemanal` arma fechas con `toISOString()` y las cruza con vencimientos locales ([useData.ts](src/hooks/useData.ts#L490-L513)); la primera cuota de la venta nueva no aparecía en los 7 días. “Mora” puede incluir cuotas de hoy después de las 21:00. |
| M2 | Selección automática de clienta y producto | La venta nueva preselecciona la primera clienta y el primer producto ([ventas/nueva/page.tsx](src/app/ventas/nueva/page.tsx#L44-L54)); un confirm apurado puede cargar la venta a la persona equivocada. |
| M3 | Orden inestable de listados | `useClientes`/`useProductos` no ordenan; el orden queda a merced de las claves UUID de IndexedDB (el producto nuevo apareció primero). Conviene ordenar por nombre/created_at. |
| M4 | Validaciones de dinero ausentes | Precios negativos aceptados en “Nuevo Producto”; cantidad de cuotas sin máximo (se pueden crear cientos/miles, incluso cuotas de $0); pagos mayores al saldo aceptados; montos con decimales se redondean a 0 decimales en pantalla. |
| M5 | Imágenes de producto no implementadas | El esquema, el bucket y `imagen_url` existen, el modal siempre guarda `null` ([NuevoProductoModal.tsx](src/components/productos/NuevoProductoModal.tsx#L50)) y la UI muestra un ícono genérico. La promesa del README no se cumple. |
| M6 | Modo oscuro muerto | `tailwind.config.ts` usa `darkMode: ["class"]` y hay clases `dark:` por todos lados, pero ningún código agrega/quita la clase `dark`; el modo oscuro nunca se activa. |
| M7 | Esquema sin constraints | `cuotas` no tiene único `(venta_id, numero_cuota)`; no hay checks de `monto >= 0`, `stock_actual >= 0`, estados válidos; no hay trigger de `updated_at`; las políticas RLS no son idempotentes (re-ejecutar `schema.sql` falla en `CREATE POLICY`). |
| M8 | Riesgo de inyección CSV | Los CSV exportados no neutralizan celdas que empiezan con `=`, `+`, `-` o `@`; un nombre de clienta malicioso puede ejecutarse al abrir en Excel. |
| M9 | Sin tests ni lint | En la versión evaluada no hay configuración ESLint ni tests; `npm run lint` no es confiable y no hay cobertura de los cálculos de dinero/fechas. Había trabajo en curso agregando `typecheck`/`test`; verificar que quede. |
| M10 | Sin manejo de errores de IndexedDB | `useLiveQuery` no captura errores: en modo privado/cuota llena las páginas quedan vacías sin mensaje. No hay error boundary. |
| M11 | Accesibilidad | `maximumScale: 1` y `userScalable: false` bloquean el zoom; botones solo-icono sin `aria-label`; modales sin focus trap ni cierre con Escape; textos de 10–11 px. |
| M12 | Sin paginación/rendimiento | Se cargan todas las tablas y se recorren en memoria para cada métrica; con miles de cuotas/clientas la app se degradará. `pull` tampoco pagina. |

---

## 7. Hallazgos bajos (P3)

- “1 cuotas” en el Radar (plural fijo).
- El nombre del producto en el Radar sale de `venta.notas`, no del ítem; si el usuario cambia las notas, el Radar miente ([page.tsx](src/app/page.tsx#L155)).
- El recibo usa `maximumFractionDigits: 0`; montos con centavos se redondean.
- El comprobante no se guarda ni se puede reimprimir después; solo existe la imagen en memoria de esa sesión.
- `comprobante_numero` se genera con los últimos 6 dígitos de `Date.now()` (colisión posible) y el recibo muestra el UUID, no ese número.
- `window.open` del fallback de WhatsApp puede ser bloqueado por el navegador.
- El login no tiene “olvidé mi contraseña” ni maneja el caso de email sin confirmar; el alta muestra “Cuenta creada” sin verificar si Supabase exige confirmación.
- El login muestra la barra de navegación inferior y permite entrar a la app.
- `PwaRegistration` solo registra el SW en producción; al probar con `npm run dev` nunca hay PWA/offline, lo que puede confundir durante el desarrollo.
- El botón “Bajar” de Excel no ofrece guardado en `.xlsx` real.
- No hay filtros por estado en Ventas, ni búsqueda de ventas.
- No hay orden por deuda/atraso en Clientes.
- No hay límite de longitud en nombres/notas.
- No hay confirmación antes de registrar un cobro; un toque equivocado impacta dinero.

---

## 8. Matriz de pruebas ejecutadas

| Prueba | Resultado observado |
|---|---|
| Abrir `/` con IndexedDB vacía | ✅ Carga; ⚠️ siembra 3 clientas + 6 productos + venta demo |
| Navegar Clientes/Ventas/Productos/Admin | ✅ Carga correcta |
| Crear clienta “Cliente Prueba” / tel. “11 2345 6789” | ✅ Se crea; ❌ WhatsApp `wa.me/1123456789` |
| Crear producto “Producto Prueba” ($10.000, costo $5.000, stock 1) | ✅ Se crea y muestra margen 50% |
| Crear venta $22.000 + recargo 10% | ⚠️ Cuotas $24.200; venta guardada $22.000 |
| Verificar stock tras vender 1 unidad | ✅ Bajó de 6 a 5 |
| Cobrar cuota de $15.000 | ✅ Se marca pagada; venta demo pasa a Completada |
| Cobrar $1.000 de una cuota de $15.000 | ❌ Cuota pagada, deuda baja $15.000 y se pierden $14.000 |
| Abrir segunda cuota después de cobrar | ❌ Muestra el éxito anterior, no el formulario |
| Ver fecha de cuota | ❌ Guardada 11 nov, mostrada 10 nov |
| Cobrar con monto vacío | ❌ Campo inicial 0, botón deshabilitado |
| Entrar a `/clientes/no-existe` | ❌ “Cargando ficha…” infinito |
| Guardar negocio “Showroom Diagnóstico” y recargar Admin | ❌ Input vuelve a “Mi Negocio” |
| Login con `.env.local` placeholder | ❌ “Failed to fetch” |
| Usar la app sin login | ✅/❌ Funciona, pero no debería ser el modo seguro |
| Exportar CSV | ⚠️ Handler sin excepción; descarga no verificada en headless |
| Manifest/iconos/SW por HTTP | ✅ 200; favicon faltaba en la versión inicial (se estaba corrigiendo) |
| Build de producción limpio | ✅ Compila; tipos OK |

---

## 9. Plan de corrección recomendado

### Fase 0 — Seguridad del dinero (antes de usar con clientas reales)
1. Reescribir el cobro: pagos parciales acumulativos, saldo por cuota, estado parcial, completar venta solo con saldo 0, validar sobrepagos.
2. Resetear/reinicializar el modal de pago por cuota; no reutilizar estado entre cuotas.
3. Unificar `venta.total` con la suma de cuotas (incluido recargo) y validar la invariante al guardar.
4. Corregir el parseo de fechas date-only y centralizar `todayLocal()` en una sola utilidad; usarla en Radar, Clientes, Admin, seed y previsiones.
5. Desactivar el seed demo en producción y agregar “borrar datos de ejemplo”.

### Fase 1 — Confianza y datos
6. Configurar Supabase real y decidir el modelo: sesión obligatoria o modo local explícito.
7. Aislar todos los datos por `user_id`; limpiar/migrar al cambiar de cuenta; no compartir cola entre usuarios.
8. Reescribir la sincronización: post-commit, lock único, reintentos/backoff, listener online, pull paginado, subir antes de bajar, conflictos.
9. Agregar edición/borrado/desactivación, ajuste de stock, anulación de venta y reverso de pago.
10. Corregir recibos (saldo real, total de cuotas) y teléfonos E.164.

### Fase 2 — Operación diaria
11. Lista accionable de cuotas atrasadas.
12. Cantidad + múltiples ítems por venta + notas/anticipo.
13. Admin: sincronizar formulario de perfil, persistir/usar plantillas, mostrar estado real de sync, exportar XLSX.
14. Estados de carga, “no encontrado”, errores de IndexedDB, orden y búsqueda.
15. PWA: SW en producción, fallback offline, iconos/favicon, prompt de actualización (ya había cambios en curso).
16. Tests unitarios de `cuotasCalculator`, pagos, métricas y fechas; E2E de venta→cobro→completa; lint/CI.

---

## 10. Casos de prueba mínimos para la regresión

- Cuota 15.000: pagar 1.000 → saldo 14.000, estado `parcial`, venta NO completada.
- Pagar 14.000 después → saldo 0, estado `pagada`, venta completada.
- Pagar 20.000 sobre cuota de 15.000 → rechazo o saldo a favor controlado.
- Venta 22.000 + 10% → `venta.total = 24.200 = suma(cuotas)`.
- Fecha `2026-11-11` en TZ `America/Argentina/Buenos_Aires` → mostrar “11 nov”.
- Pago a las 21:30 local → cuenta como “cobrado hoy”.
- Dispositivo limpio en producción → cero datos demo.
- Cliente A y Cliente B en el mismo teléfono → cada uno ve solo sus datos.
- Sin conexión: crear clienta/venta/pago → al volver online se suben automáticamente; los fallos se reintentan.
- `/clientes/id-inexistente` → “Clienta no encontrada”, no spinner infinito.
- WhatsApp con “11 2345 6789” → `wa.me/5491123456789`.

---

## 11. Conclusión

La base técnica (Next 15 + React 19 + Dexie + Supabase + PWA) está bien elegida y el build es sano. El problema no es de infraestructura sino de **lógica de negocio y de confianza**: cobros que borran deuda, totales que no cuadran, fechas corridas, datos demo indistinguibles de los reales y una nube que no está conectada. Corregir la Fase 0 es imprescindible antes de que una clienta real use la app; la Fase 1 es lo que convierte el prototipo en un sistema de cobranza utilizable.
