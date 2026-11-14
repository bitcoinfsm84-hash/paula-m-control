# Auditoría técnica — Generación de boletas/comprobantes

**App:** Paula M control (`paula-m-control`)
**Fecha:** 13 nov 2026
**Alcance:** venta nueva, cuotas, registro de pagos y envío de comprobantes
**Resultado:** se identificó y corrigió la causa raíz. La generación de imágenes vuelve a funcionar y fue verificada con los 4 tipos de comprobante.

---

## 1. Resumen ejecutivo

La generación de imágenes **no estaba rota por el diseño ni por html2canvas**: estaba rota por **qué nodo se le pasaba a html2canvas**. El generador construía un documento HTML completo (`<!DOCTYPE html><html><head>…</head><body>…</body></html>`) y lo inyectaba con `innerHTML`. El navegador no elimina `<meta>` ni `<style>`: los deja como hermanos del `<div>` visible. Entonces `container.firstElementChild` devolvía un `<meta charset="utf-8">` invisible (0×0 px) y html2canvas "renderizaba" eso: **PNG vacío**.

A eso se sumaban dos fallas independientes:

- el comprobante de **cobro** se generaba sin la propiedad `tipo` (un `as` de TypeScript no agrega propiedades en runtime), por lo que salía como "Venta Registrada" y sin saldo;
- al **confirmar una venta** no se generaba ningún comprobante: la pantalla redirigía a `/ventas` sin ofrecer la boleta.

---

## 2. Evidencia del bug raíz

Prueba aislada ejecutada en el navegador replicando exactamente el código del generador:

```
container.children = [META, STYLE, DIV]
container.firstElementChild.tagName = META
container.firstElementChild.outerHTML = <meta charset="utf-8">
```

**Consecuencia:** `html2canvas(meta)` produce un canvas invisible/vacío. El `canvas.toBlob()` devolvía un PNG sin contenido y el error se silenciaba con `.catch(() => setReceiptBlob(null))`, así que el usuario no veía ningún aviso: el botón "Enviar por WhatsApp" caía al fallback de texto y "Descargar comprobante" no bajaba nada útil.

---

## 3. Hallazgos por severidad

### P0 — Bloqueantes (corregidos)

| # | Hallazgo | Archivo | Causa | Estado |
|---|----------|---------|-------|--------|
| 1 | Imagen del comprobante vacía en todos los flujos | `src/lib/receiptGenerator.ts` | `innerHTML` de documento completo + `firstElementChild` = `<meta>` | ✅ Corregido |
| 2 | Comprobante de cobro sin `tipo` en runtime | `src/components/cobros/RegistrarPagoModal.tsx:131` | Cast `as ReciboData & { tipo: "pago" }` no agrega la propiedad | ✅ Corregido |
| 3 | La venta nueva no generaba boleta | `src/app/ventas/nueva/page.tsx:313` | Solo `router.push("/ventas")` | ✅ Corregido |
| 4 | Errores de generación silenciados | `RegistrarPagoModal`, `TicketVenta`, ficha | `.catch(() => null)` sin feedback | ✅ Corregido en cobro y venta |

### P1 — Importantes (resueltos en esta iteración)

| # | Hallazgo | Impacto | Estado |
|---|----------|---------|--------|
| 5 | Componentes de comprobante huérfanos: `TicketVenta.tsx`, `ReciboPreviewModal.tsx`, `EstadordeCuentaModal.tsx` no se importan en ninguna pantalla | Lógica duplicada inline en `clientes/[id]/page.tsx`; difícil de mantener y de testear | ✅ Unificado en `ReciboPreviewModal`; huérfanos eliminados |
| 6 | En "Reenviar ticket" de la ficha, `totalCuotas` sale de `PagoFila` y suele ser `undefined`; `totalVenta` usa `pago.monto` en vez del total de la venta | El recibo reenviado omite la cuota y muestra un total incorrecto | ✅ Resuelto con mapas venta/cuota |
| 7 | "Enviar Estado de Cuenta" no envía el array `cuotas` | El comprobante no muestra las próximas cuotas | ✅ Resuelto |
| 8 | `reciboData: any` en la ficha del cliente | Se pierden validaciones del tipo y se repiten bugs como el #2 | ✅ Tipado con `ReciboConTipo` |

### P2 — Mejoras (opcionales)

| # | Recomendación |
|---|---------------|
| 9 | Cachear el `Blob` por `comprobanteId` para no regenerar la imagen al reenviar |
| 10 | Prueba E2E (Playwright) que genere los 4 comprobantes y valide `canvas.width > 0` en CI |
| 11 | Bajar `scale` a 2 en móviles de gama baja y comprimir a JPEG >600 KB |
| 12 | Si se necesita envío automático desde backend (WhatsApp Cloud API), renderizar la boleta en servidor con Satori/Resvg en lugar de html2canvas |
| 13 | Empaquetar una serif real (Cormorant) si se quiere fidelidad tipográfica; hoy usa Georgia del sistema |
| 14 | `Web Share API` en desktop no adjunta la imagen: documentar que en esos casos se comparte texto |

---

## 4. Correcciones aplicadas

### 4.1 `src/lib/receiptGenerator.ts` (reescrito)

- `crearHTML()` ahora devuelve **solo el fragmento visible** (un único `<div id="pm-receipt">`), sin `html/head/body`.
- El nodo a capturar se obtiene con `contenedor.querySelector('#pm-receipt')`, **nunca** `firstElementChild`.
- Contenedor fuera de pantalla con ancho fijo y limpieza garantizada en `finally`.
- Validación post-render: si el canvas mide menos de 2×2 px, lanza error explícito.
- `escapeHtml` con regex (no depende del DOM) y `slug()` para nombres de archivo.
- Se eliminó el `@types/html2canvas` obsoleto (0.5.35) y el `as any`; html2canvas 1.4.1 trae sus propios tipos.
- Log de diagnóstico solo en desarrollo.

### 4.2 `src/components/cobros/RegistrarPagoModal.tsx`

- `datosRecibo` ahora incluye `tipo: "pago"` de forma real.
- Se agregó estado `errorRecibo` y un aviso visible (`role="alert"`) cuando falla la generación.
- `descargar()` reporta el error real en consola y en pantalla.
- `compartir()` avisa cuando cae al fallback de WhatsApp sin imagen.

### 4.3 `src/app/ventas/nueva/page.tsx`

- Al confirmar la venta se arma y genera la **boleta inicial** (`venta_inicial`).
- Se muestra un `Sheet` de éxito con vista previa, **Enviar por WhatsApp**, **Descargar boleta** y **Ver ventas**.
- Ya no redirige sin dar acceso al comprobante.

### 4.4 Unificación de componentes (P1)

- Se creó **un único** `ReciboPreviewModal` (antes había tres implementaciones inline y dos componentes huérfanos).
- La ficha del cliente ahora usa ese modal para **reenviar ticket**, **enviar plan de cuotas** y **enviar estado de cuenta**.
- La pantalla de **venta nueva** también lo usa al confirmar (antes tenía un `Sheet` propio).
- Se eliminaron `TicketVenta.tsx` y `EstadordeCuentaModal.tsx` (código muerto).
- El modal ahora **genera la vista previa al abrir**, permite editar nombre/notas/método y comparte/descarga con manejo de errores visible.

### 4.5 Datos completos de los comprobantes (P1)

- El reenvío de un pago ahora resuelve la venta y la cuota reales (`ventasPorId`, `cuotasPorId`), por lo que muestra **cuota X de Y**, el **producto** y el **total de la venta** correctos.
- El **estado de cuenta** envía el array de cuotas pendientes (con monto, vencimiento y producto), por lo que el comprobante lista las próximas cuotas.
- La **boleta de venta** incluye el **cronograma completo** de cuotas.
- Se corrigió un bug del modal: la generación automática usaba el método por defecto ("efectivo") antes de que el formulario se sincronizara. Ahora la primera vista previa usa los datos reales del comprobante.
- En el generador, "MÉTODO" solo aparece en comprobantes de pago; en venta/cancelación se rotula "CONDICIÓN" y en estado de cuenta se omite.

---

## 5. Verificación

Prueba de integración temporal (página `/receipt-test`, eliminada después) usando el generador real:

| Tipo | Dimensiones | Peso |
|------|-------------|------|
| `pago` | 1500 × 2607 px | 235 KB |
| `estado_de_cuenta` | 1500 × 2607 px | 261 KB |
| `venta_inicial` | 1500 × 2310 px | 210 KB |
| `cta_cancelada` | 1500 × 2247 px | 195 KB |

- Ancho 1500 px = 500 px × escala 3. ✅
- Flujo real de cobro probado en la ficha: modal con **Enviar por WhatsApp** y **Descargar comprobante** sin errores. ✅
- Modal de comprobante probado dentro de un viewport móvil real (320 px y 374 px): botones apilados, imagen contenida, sin scroll horizontal. ✅
- `npm run typecheck` → sin errores. ✅
- `npm run build` → compila y genera 11 rutas. ✅

---

## 6. Auditoría responsive y PWA

Metodología: laboratorio temporal con iframes de **320 px** y **374 px** de ancho (viewport interno real, por lo que aplican los breakpoints de Tailwind) y un script que mide `scrollWidth` vs `clientWidth` y lista los elementos que exceden el viewport. Se eliminó al terminar.

| Ruta | 374 px | 320 px | Resultado |
|------|--------|--------|-----------|
| `/` (Radar) | ✅ | ✅ | Sin scroll horizontal |
| `/clientes` | ✅ | ✅ | Lista en tarjetas, no tabla |
| `/clientes/[id]` | ✅ | ✅ | Una columna |
| `/ventas` | ✅ | ✅ | Tarjetas en móvil |
| `/ventas/nueva` | ✅ | ✅ | Pasos y resumen apilados |
| `/admin` | ✅ | ✅ | Sin overflow |
| Modal comprobante | ✅ | ✅ | Sheet full-width, botones apilados |

**Lo que ya está bien en la PWA**

- `manifest.json` completo: `display: standalone`, `start_url`, `scope`, `theme_color`, iconos 192/512 + **maskable**, `shortcuts` y `orientation`.
- `viewport` con `viewportFit: "cover"` y `themeColor`; sin `maximumScale` (permite zoom, buena accesibilidad).
- Safe areas: `safe-b` en el `main`, `safe-pb` en la barra inferior y `env(safe-area-inset-bottom)` en el pie de las hojas.
- Navegación móvil propia (`BottomNav`, 5 destinos, objetivo táctil ≥ 56 px) y riel en desktop (`lg:`).
- Service worker: shell en caché, navegación network-first, `offline.html` de respaldo, `skipWaiting` + aviso de actualización.
- Hojas (`Sheet`): bottom-sheet en móvil, centradas en desktop, foco atrapado, Escape, scroll bloqueado y `max-h-[92dvh]`.

**Hallazgos y recomendaciones (menores)**

1. **Tabs de filtro con scroll horizontal**: a 320 px la tira de filtros (`Segmented`) mide ~384 px y la última opción requiere swipe. No genera overflow del documento (el contenedor tiene `overflow-x-auto`), pero falta una pista visual. *Recomendación:* degradado sutil en el borde derecho o `scroll-snap`.
2. **`orientation: "portrait-primary"`**: bloquea el giro en tablets. Si se espera uso en tablet, cambiarlo a `"any"`.
3. **Manifest sin `screenshots`**: agregar capturas mejoraría el install prompt en Android (opcional).
4. **Fecha del comprobante**: en estado de cuenta se usa la fecha de generación; es correcto, pero conviene rotularla "EMITIDO".

---

## 7. Propuestas de mejora priorizadas

1. ~~Unificar los comprobantes en un solo componente~~ ✅ **Hecho**.
2. ~~Tipar los datos (quitar `any`) y completar `totalCuotas`/`totalVenta`/`cuotas[]`~~ ✅ **Hecho**.
3. **Test E2E** que recorra venta → cobro → reenvío y valide dimensiones del PNG (> 2 px).
4. **Cache de blobs** por `comprobanteId` para no regenerar la imagen al reenviar.
5. **Pista visual en los tabs** de filtro para pantallas < 360 px.
6. **Manifest**: `screenshots` + evaluar `orientation: "any"`.

---

## 8. Comandos Git

```bash
git status
git add .
git commit -m "feat(receipts): unify receipt UI, complete data, fix generation

- Root cause: crearHTML returned a full HTML document; firstElementChild
  resolved to <meta> (0x0) so html2canvas produced empty images.
- Fix: render a single #pm-receipt fragment and capture it by id.
- Add runtime tipo to cobro receipt; auto-generate preview with real data.
- Unify all receipts in ReciboPreviewModal; remove orphan components.
- Client detail: resend ticket/plan/statement with correct venta+cuota data.
- Sale flow: generate venta_inicial receipt with full schedule.
- Generator: show cronograma, omit METODO outside payments, add dates.
- Responsive/PWA audit at 320/374px: no horizontal overflow on main routes.
- Verified: typecheck and build pass."

git push origin main
```

---

## 9. Temas de comprobante

Tres diseños seleccionables desde el modal de comprobante, persistidos en `localStorage` (`pm-recibo-tema`):

| Tema | Paleta | Tipografía |
|------|--------|------------|
| **Elegante** | crema, blanco y dorado | serif |
| **Noir** | verde profundo y oro | serif |
| **Tinta** | papel, blanco y verde | sans |

- Definidos en `TEMAS_RECIBO` dentro de `src/lib/receiptGenerator.ts`, con `obtenerTemaRecibo()`, `leerTemaRecibo()` y `guardarTemaRecibo()`.
- Selector accesible (`role="radiogroup"`) en `ReciboPreviewModal`; regenera la vista previa al instante.
- El tema elegido se aplica a **pagos, venta inicial, estado de cuenta y cuenta cancelada**; `RegistrarPagoModal` usa el último tema guardado.
- Protección contra carreras: si se cambia de tema rápido, solo se muestra el último resultado.
- Evidencia visual: `auditoria/temas-comprobante.png`.

```bash
git add src/lib/receiptGenerator.ts src/components/receipt/ReciboPreviewModal.tsx src/components/cobros/RegistrarPagoModal.tsx auditoria/temas-comprobante.png AUDITORIA-COMPROBANTES.md
git commit -m "feat(receipts): add 3 selectable receipt themes

- Elegante, Noir and Tinta palettes with serif/sans typography
- Theme selector in ReciboPreviewModal with localStorage persistence
- Applies to payments, initial sale, account statement and cancellation
- Guard against stale previews on rapid theme changes"
git push origin main
```



---

## 10. Multiusuario, registro por tel�fono y legal

### Arquitectura de aislamiento

Cada cuenta usa **su propia base IndexedDB**:

| Situaci�n | Base local | `user_id` de los datos |
|-----------|------------|------------------------|
| Sin sesi�n (invitado) | `CrediControlDB` | `local-user` |
| Con sesi�n | `CrediControlDB_<uid>` | uid de Supabase |

- `src/lib/session.ts`: cuenta activa, nombre de base y bandera de reclamo del modo invitado.
- `src/lib/constants.ts`: `USER_ID_LOCAL` se resuelve al cargar el m�dulo (uid o invitado).
- `src/db/dexie.ts`: la conexi�n toma el nombre seg�n la cuenta; `crearConexionDb()` permite migrar.
- `src/components/auth/SessionGuard.tsx`: alinea la sesi�n de Supabase con la base local, recarga al cambiar de cuenta, escucha cambios entre pesta�as y sincroniza una vez por pesta�a.
- `src/lib/migracionLocal.ts`: al primer inicio de sesi�n copia los datos invitados a la cuenta, reescribe `user_id` y vac�a la base invitada para que otra cuenta no los vea.
- `src/lib/ingreso.ts`: `finalizarIngreso()` (migra + activa + recarga) y `finalizarSalida()`.

### Registro por tel�fono

- `src/app/registro/page.tsx`: alta e ingreso con tel�fono, contrase�a, nombre, negocio y aceptaci�n de t�rminos.
- `src/lib/telefono.ts`: normaliza n�meros argentinos y genera un email interno determin�stico.
- `src/lib/supabase/authTelefono.ts`: alta/ingreso con Supabase Auth usando ese email.

**Requisito de Supabase:** Authentication ? Providers ? Email ? desactivar **�Confirm email�**. Sin eso, el alta queda pendiente de un correo interno que no existe. Si m�s adelante se quiere c�digo SMS, hay que configurar un proveedor (Twilio/MessageBird) y cambiar el flujo a OTP.

### Legal

- `src/app/terminos/page.tsx` y `src/app/aviso-legal/page.tsx`.
- Checkbox obligatorio en el alta; la versi�n aceptada y la fecha se guardan en `user_metadata`.
- Links en el pie de la app (todas las pantallas) y en `/login`.
- `src/lib/legal.ts` centraliza versi�n y datos del titular. **Completar domicilio, CUIT y correo reales antes de publicar.** Son borradores: conviene revisi�n profesional.

### Prueba de aislamiento ejecutada

| Paso | Base | Clientes |
|------|------|----------|
| Invitado | `CrediControlDB` | 1 (Juan P�rez) |
| Cuenta A | `CrediControlDB_test-a` | 0 ? 1 (cliente creado) |
| Cuenta B | `CrediControlDB_test-b` | 0 (no ve el de A) |
| Cuenta A de nuevo | `CrediControlDB_test-a` | 1 (persiste) |
| Invitado | `CrediControlDB` | 1 (intacto) |

### Comandos Git sugeridos (dos commits)

```bash
# 1) Temas de comprobante (quedaron sin commitear)
git add src/lib/receiptGenerator.ts \
        src/components/receipt/ReciboPreviewModal.tsx \
        src/components/cobros/RegistrarPagoModal.tsx \
        auditoria/temas-comprobante.png
git commit -m "feat(receipts): add 3 selectable receipt themes"

# 2) Multiusuario + legal
git add src/lib/session.ts src/lib/telefono.ts src/lib/legal.ts \
        src/lib/ingreso.ts src/lib/migracionLocal.ts \
        src/lib/supabase/authTelefono.ts src/lib/constants.ts \
        src/db/dexie.ts src/db/seedLocalData.ts \
        src/components/auth src/components/legal \
        src/components/layout/app-shell.tsx \
        src/app/registro src/app/terminos src/app/aviso-legal \
        src/app/login/page.tsx public/sw.js AUDITORIA-COMPROBANTES.md
git commit -m "feat(auth): per-account data isolation, phone signup and legal pages"
git push origin main
```

> `src/db/dexie.ts` tambi�n contiene la tabla `usuarios` de otro trabajo en curso. No se incluyen `superadmin/`, `useUsuarios`, `verificacion` ni `rolRemoto`.
