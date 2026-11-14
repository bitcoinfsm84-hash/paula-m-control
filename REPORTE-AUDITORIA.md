# REPORTE DE AUDITORÍA — Paula M control

**Fecha:** 2026-11-14
**Alcance:** código fuente (Next.js 15 + React 19), esquema y políticas de Supabase, motor de sincronización Dexie ↔ Supabase, generación de comprobantes y lógica de negocio.
**Modalidad:** auditoría de solo lectura. **No se modificó código.**

---

## 1. Semáforo de estado

| Área | Estado | Resumen |
|---|---|---|
| A. RLS y ciberseguridad | 🟡 Amarillo | Cobertura completa y consistente, con dos permisos demasiado amplios y un trigger sin `search_path` |
| B. Rol Superadmin | 🟡 Amarillo | Escalada de privilegios bloqueada; faltan 2FA y límites operativos |
| C. Comprobantes / tarjetas | 🟢 Verde | Layout estable para html2canvas y fallback de compartir implementado |
| D. Integridad y sincronización | 🔴 Rojo | Sin resolución de conflictos real; borrados remotos no se propagan; cierres de caja no viajan |
| E. Lógica de negocio y cierres | 🔴 Rojo | Cobro mayor al saldo no se valida en la capa de datos e infla el arqueo |

**Veredicto:** no entregar todavía. Hay dos defectos que afectan dinero y respaldo (R1 y R2). Ambos son acotados y reparable en una iteración corta.

---

## 2. Diagnóstico técnico

### A. Ciberseguridad y RLS

**Cobertura: completa.** Las 12 tablas del esquema tienen RLS habilitada:

`profiles`, `clientes`, `productos`, `ventas`, `venta_items`, `cuotas`, `pagos`, `cash_closures`, `usuarios`, `apps`, `audit_log`, `impersonaciones`.

**Patrón de aislamiento: correcto.** Todas las tablas de negocio usan `auth.uid() = user_id` en SELECT, INSERT, UPDATE (`USING` + `WITH CHECK`) y DELETE. No existe ninguna política con `USING (true)` ni `WITH CHECK (true)`. La baja de clientes y productos es lógica (`activo = false`), no física, lo que además evita huérfanos.

**Hallazgos:**

- **A1 (Alto) — `usuarios_update_own_or_super` permite autoedición de más campos que los previstos.** El `WITH CHECK` exige `rol = 'user'` para la fila propia, lo que bloquea correctamente la escalada a superadmin. Pero no restringe `app_id`, `email` ni `negocio_nombre`: una cuenta puede reasignarse a sí misma a otra app cambiando `app_id` por API. No es escalada de privilegios, sí integridad multi-tenant.
- **A2 (Medio) — `apps_select_autenticado` expone el catálogo de apps.** Cualquier usuario logueado puede listar nombre y slug de todas las apps del sistema (`USING (auth.uid() IS NOT NULL)`). Fuga de información comercial menor, no de datos de clientas.
- **A6 (Medio) — `handle_new_user()` es `SECURITY DEFINER` sin `SET search_path`.** Es la recomendación estándar de Postgres para funciones definer. En este caso el cuerpo usa un nombre calificado (`public.profiles`), por lo que el riesgo práctico es bajo, pero es un hallazgo que cualquier revisión de seguridad va a marcar. Además no tiene `ON CONFLICT`: si la fila ya existe, el alta falla.
- **Storage:** el bucket `productos` es público y su política de SELECT permite leer cualquier objeto del bucket. Las imágenes de producto quedan accesibles por URL. No son datos personales, pero conviene decidirlo explícitamente.
- **Superficie de API:** solo existe un route handler (`/auth/callback`). No hay endpoints propios que expongan datos; todo pasa por PostgREST + RLS. Correcto.
- **Secretos:** `.env.local` no está versionado (solo `.env.example`). Correcto.

### B. Rol Superadmin

**Autenticación:** Google OAuth vía Supabase. El middleware exige cookie de sesión para toda ruta privada y `/superadmin` no está en la lista de rutas públicas.

**Autorización:** el rol vive en `public.usuarios.rol` y se consulta en el cliente (`useAccesoSuperadmin`) contra la tabla, no contra metadatos del JWT. Eso es lo correcto: el JWT no es confiable para autorizar. La política RLS de lectura permite la fila propia y, si `es_superadmin()`, todas.

**Interacción con RLS:** `es_superadmin()` es `SECURITY DEFINER` con `search_path` fijado y solo lee `usuarios`; el resto de las políticas de administración (`apps_*`, `audit_*`, `audit_log`) delegan en ella. La función de soporte `resumen_cuenta(target, motivo)` también es definer, exige superadmin, exige motivo y **escribe su propia entrada en `audit_log`**: no depende de que el cliente la registre. Buen diseño.

**¿Puede una dueña de negocio volverse superadmin?** No por las vías normales:
- Insertarse a sí misma solo se permite con `rol = 'user'`.
- Actualizarse el rol propio está bloqueado por el `WITH CHECK`.
- La tabla `impersonaciones` no tiene políticas de escritura: solo la Edge Function con service role escribe.

**Hallazgos:**

- **A9 (Medio) — sin segundo factor.** El panel es la llave de todas las cuentas y hoy se protege solo con la sesión de Google. Se detecta el nivel `aal1/aal2` pero no se exige.
- **A10 (Bajo) — auditoría forzable por el propio superadmin.** `audit_insert_super` permite insertar filas a mano; un superadmin podría fabricar eventos. Aceptable por confianza, pero un revisor externo lo va a señalar.
- **B1 (Bajo) — un superadmin sin fila previa ve "sin-fila"** y necesita SQL para entrar. Es correcto por seguridad, pero es fricción operativa documentada.

### C. Generación y envío de comprobantes

**Estabilidad para html2canvas: correcta.**
- Nodo raíz único con `id`, ancho fijo (600 px), `box-sizing: border-box` y `padding: 40 px`, **sin altura fija** → la imagen crece con el contenido.
- El contenido no usa `position: absolute` ni `fixed`: todo es flujo normal con `flex`, márgenes explícitos y `line-height` declarado en cada bloque de texto. Esto es lo que evita el solapamiento clásico de html2canvas.
- Textos largos protegidos con `word-break: break-word`.
- Espera `document.fonts.ready`, decodifica la foto de perfil y cualquier `<img>` antes de capturar.
- El contenedor se monta fuera de pantalla (`left: -10000px`) y **siempre** se elimina en `finally`.
- Valida el resultado: si el canvas sale vacío o el blob es nulo, lanza error en vez de entregar una imagen en blanco.
- Los colores salen del tema activo (`paleta.fondo`), y el `backgroundColor` del canvas usa la misma paleta: no hay franjas por desalineación.

**Fallback de compartir: existe y es razonable.**
1. Si hay `navigator.share` **y** `navigator.canShare({ files })`, comparte la imagen con texto.
2. Si el usuario cancela (`AbortError`), se reporta "cancelado" y no se abre nada.
3. Si no hay soporte de archivos, o falla el share, abre `wa.me` con el texto del comprobante.
4. En la UI, `ReciboPreviewModal` y `RegistrarPagoModal` ofrecen **"Descargar"** como camino explícito, y el mensaje de error del pago sugiere reintentar por descarga.

**Hallazgo menor:** en el fallback por `wa.me` la imagen no se adjunta (limitación de la plataforma, no del código). Está bien resuelto por la UI, pero conviene que el texto lo aclare cuando se comparte sin imagen.

### D. Integridad de la base y sincronización

**Modelo:** cola local (`sync_queue`) con reintentos y backoff; push por `upsert`; pull que reemplaza el contenido local por el remoto.

**Hallazgos:**

- **A3 (Alto) — no hay resolución de conflictos.** El push es un `upsert` ciego: gana el último que llega, sin comparar `updated_at`. El pull hace `bulkPut` de lo remoto **sin mirar si la fila local tiene cambios más nuevos**, así que una edición hecha sin conexión puede "revertirse" en pantalla hasta que la cola se vacíe. Con dos dispositivos editando el mismo cliente, el resultado depende del orden de llegada y no queda registro de quién pisó a quién.
- **A4 (Alto) — el pull no propaga borrados.** Solo inserta/actualiza; nunca elimina filas locales que ya no existen en la nube. Un registro borrado en el otro teléfono sigue vivo acá. Mitigado en parte porque clientes y productos usan baja lógica, pero ventas/cuotas/pagos no.
- **D1 (Medio) — tablas fuera del ciclo de sincronización.** `pullDataFromSupabase` sincroniza `clientes`, `productos`, `ventas`, `venta_items`, `cuotas` y `pagos`. **`cash_closures` no se baja nunca**, y `usuarios` no se sincroniza en ninguna dirección (se lee directo de Supabase). Ver R1 en la sección de riesgos.
- **A5 (Medio) — errores silenciosos.** Hay varios `catch` que no reportan motivo: `intentarSincronizarEnSegundoPlano` (`.catch(() => {})`), `pullDataFromSupabase` (devuelve `false` sin decir por qué), el hook de la cola y `SessionGuard`. La UI muestra contadores de pendientes/fallidos, pero **no el motivo**, así que un fallo de RLS o de red es indistinguible para la usuaria.
- **Claves foráneas:** en Supabase están declaradas con `ON DELETE CASCADE` hacia `auth.users`, y las referencias internas (`venta_id`, `cliente_id`, `cuota_id`) se guardan completas en cada escritura. En IndexedDB no hay FKs: la integridad depende del código, y hoy se sostiene porque las bajas son lógicas y las ventas no se borran.

### E. Lógica de negocio y cierres

**Pagos parciales — el dominio está bien, la escritura no lo usa.**

`aplicarPago()` en `domain.ts` es correcto: valida monto finito y mayor a cero, rechaza sobrepago con tolerancia de un centavo, recorta centavos de redondeo y devuelve `monto_pagado`, `estado` y saldo. `saldoCuota()` y `redondear2()` también son sólidos, y `estadoEfectivoCuota()` deriva "parcial" cuando hay pago pero queda saldo.

**El problema es que `registrarPagoCuotaLocal()` no llama a `aplicarPago()`** (está importada pero sin uso). Reimplementa la lógica a mano y:

- No rechaza monto negativo ni cero.
- No rechaza sobrepago: topa `cuota.monto_pagado` al total, pero **guarda en `pagos.monto` el importe completo ingresado**.

Consecuencia: pagar $10.000 sobre un saldo de $5.000 deja la cuota saldada y un pago de $10.000. El "Cobrado hoy" del Radar, el "Cobrado este mes" del Balance y el **efectivo del sistema en el Cierre de Caja** suman `pagos.monto`, así que el arqueo queda inflado y la diferencia contra el efectivo real aparece como faltante inexistente.

Hoy el formulario (`RegistrarPagoModal`) valida `excedeSaldo` y rechaza el envío, así que el camino normal está protegido. Pero la invariante no vive donde corresponde: cualquier llamador futuro (importación, reintento, script, endpoint) puede corromper la caja.

**Cierre de caja:**

- Se guarda en local (Dexie) y **se encola** para Supabase: `cerrarCajaLocal` hace `encolarOperacion("cash_closures", ...)`. La intención de sincronizar existe.
- **Pero no se sincroniza** (ver R1): la fila se crea con `user_id = "local-user"`, y `claimLocalData` no incluye `cash_closures`, así que el `upsert` choca contra la política `auth.uid() = user_id` y queda en `failed` para siempre. Tampoco se baja en el pull.
- **A7 (Medio) — doble cierre:** la UI deshabilita el botón si ya hay cierre del día, pero la función de escritura no lo valida. Un segundo cierre del mismo día se crea igual en local; en la nube lo frenaría el `UNIQUE (user_id, fecha)`, pero como hoy ni siquiera llega, el control efectivo es solo visual.

---

## 3. Riesgos críticos (ponen en peligro los datos de la clienta)

### R1 — El cierre de caja no llega a la nube y parece que sí

**Qué pasa:** el cierre queda guardado solo en el dispositivo. La cola lo intenta subir, RLS lo rechaza (por `user_id = "local-user"`), el ítem pasa a `failed` y se queda ahí.

**Impacto:** la clienta cree tener respaldo del arqueo diario y no lo tiene. Si pierde el teléfono, pierde los cierres. Y el panel de superadmin muestra "Cierres de caja: 0 registros" en la nube, aunque en el dispositivo haya decenas.

**Por qué es crítico:** es exactamente el dato con el que se controla el efectivo. Es un problema de dinero, no de UI.

### R2 — Un cobro mayor al saldo infla la caja

**Qué pasa:** aunque la cuota se topa al total, el `pago` se registra por el importe ingresado completo.

**Impacto:** el efectivo del sistema del cierre diario queda por encima del real. La diferencia aparece como "falta" y la clienta va a buscar un faltante que no existe. Con el tiempo, los totales de cobranza dejan de ser confiables.

**Por qué es crítico:** contamina la contabilidad de caja de forma acumulativa y silenciosa. El formulario lo evita hoy, pero la protección no está en la capa que persiste el dato.

### R3 — Conflictos y borrados fantasma entre dispositivos

**Qué pasa:** gana el último que sincroniza y los borrados remotos no bajan.

**Impacto:** una venta o un pago pueden "reaparecer" o desaparecer según el orden de sincronización, sin rastro de quién pisó qué. En un negocio con dos teléfonos, esto se nota el mismo día.

---

## 4. Sugerencias de mejora

**Seguridad**

- Exigir 2FA (TOTP) para el rol superadmin y bloquear el panel sin `aal2`.
- Revocar el INSERT directo en `audit_log` para clientes y dejar solo triggers y funciones `definer`; así la auditoría deja de ser forzable.
- Rate limit en la Edge Function de impersonación (por actor y por hora) y alerta si alguien impersona más de N veces al día.
- Evaluar bucket privado para `productos` con URLs firmadas.
- Agregar `SET search_path` a `handle_new_user` y `ON CONFLICT DO NOTHING`.
- Revisar si conviene que `profiles` y `usuarios` sean una sola tabla: hoy hay dos fuentes de nombre/negocio.

**Integridad de datos**

- Mover la validación de cobros a la capa de escritura (una sola función, usada por todos los llamadores) y cubrirla con tests.
- Resolver conflictos con `updated_at` (y idealmente `device_id`) en el pull: no pisar filas locales con cambios pendientes.
- Propagar borrados con `deleted_at` (tombstones) en lugar de ausencia de fila.
- Incluir `cash_closures` en `claimLocalData`, en el pull y en la transacción; backfill de los cierres ya creados con `user_id = 'local-user'`.

**Observabilidad y operación**

- Mostrar en Administración el **motivo** del último fallo de sincronización (tabla, código HTTP, mensaje de PostgREST), no solo el contador.
- Log estructurado de sincronización con `requestId` para poder rastrear un caso puntual.
- Chequeo de salud diario: filas en `failed`, cierres sin subir, cuotas con `monto_pagado > monto`.
- Tests: hoy solo hay cobertura de `authRoutes`. Faltan tests de dinero, cierre y sincronización, que son justamente las áreas rojas.

**UX**

- Avisar en el Cierre de Caja cuando el cierre **no** está respaldado en la nube.
- En el Radar, cuando el cobro ingresado iguala el saldo, sugerir "saldo completo" (ya existe el atajo) y deshabilitar el resto.
- Mensaje explícito en compartir sin imagen: "se envió el resumen en texto; la imagen se puede descargar".

---

## 5. Plan de reparación (para ejecutar después de tu aprobación)

Ordenado por riesgo. Cada punto es independiente y verificable.

**Bloque 1 — Dinero y respaldo (obligatorio antes de entregar)**

1. **Cierre de caja a la nube (R1).**
   1. Al crear el cierre, usar el usuario activo real en `user_id` y `creado_por`, no `"local-user"`.
   2. Agregar `cash_closures` a `claimLocalData` y a `reapropiarTabla`.
   3. Agregar `cash_closures` al pull y a la transacción de `pullDataFromSupabase`.
   4. Script de backfill para los cierres existentes con `user_id = 'local-user'`.
   5. Verificación: cerrar caja en un dispositivo, sincronizar, ver la fila en Supabase y en el panel de superadmin.

2. **Validación de cobros en la capa de datos (R2).**
   1. `registrarPagoCuotaLocal` debe delegar en `aplicarPago()` y abortar si `ok === false`.
   2. Persistir en `pagos.monto` el importe **efectivamente aplicado**, no el ingresado.
   3. Rechazar monto ≤ 0 y monto > saldo con mensajes existentes.
   4. Tests unitarios: pago exacto, pago parcial, sobrepago, monto cero, monto negativo, redondeo de centavos.

3. **Doble cierre (A7).**
   1. Validar en la función de escritura que no exista cierre para la fecha (además del `UNIQUE` remoto).
   2. Devolver error claro y no encolar.

**Bloque 2 — Sincronización confiable (antes de escalar a más dispositivos)**

4. **Conflictos (A3).** En el pull, comparar `updated_at` remoto contra local y contra la cola: no pisar una fila con cambios pendientes; dejar traza del descarte.
5. **Borrados (A4).** Introducir `deleted_at` y aplicar tombstones en el pull.
6. **Errores visibles (A5).** Guardar en `settings` el último error de sync con tabla, operación y mensaje; exponerlo en Administración.

**Bloque 3 — Endurecimiento (antes de abrir a más negocios)**

7. **RLS de `usuarios` (A1).** Separar la autoedición permitida (nombre, negocio, teléfono) y bloquear `app_id` y `email` para no-superadmin.
8. **Lectura de `apps` (A2).** Restringir a la app propia, o exponer solo lo mínimo en una vista.
9. **`handle_new_user` (A6).** Fijar `search_path` y agregar `ON CONFLICT DO NOTHING`.
10. **Auditoría no forzable (A10).** Quitar la política de INSERT al cliente; dejar solo triggers y funciones `definer`.
11. **Storage.** Decidir bucket público o privado y documentarlo.

**Bloque 4 — Operación**

12. **2FA** para superadmin y bloqueo del panel sin `aal2` (queda para otra jornada, como acordamos).
13. **Rate limit** y alertas en impersonación.
14. **Suite de tests** de dinero/cierre/sync + CI que corra `tsc`, `next build` y los tests en cada push.

---

### Anexo — Evidencia revisada

- `schema.sql` (619 líneas antes de este reporte): 12 tablas, 12 `ENABLE ROW LEVEL SECURITY`, 45 políticas, 0 con `using (true)`.
- `src/db/syncEngine.ts`: cola, `claimLocalData` (6 tablas), `pullDataFromSupabase` (6 tablas), `upsert` sin comparación de versión.
- `src/hooks/useData.ts`: `registrarPagoCuotaLocal`, `cerrarCajaLocal` (`user_id: USER_ID_LOCAL`), `eliminarClienteLocal` (baja lógica).
- `src/lib/domain.ts`: `aplicarPago`, `saldoCuota`, `estadoEfectivoCuota`, `redondear2`, `TOLERANCIA_MONTO = 0.01`.
- `src/lib/receiptGenerator.ts` (798 líneas): HTML inline sin posicionamiento absoluto, validación de canvas/blobl, `compartirReciboWhatsApp` con cadena de fallback.
- `src/components/receipt/ReciboPreviewModal.tsx` y `src/components/cobros/RegistrarPagoModal.tsx`: botones de compartir/descargar y validación `excedeSaldo` en el formulario.
- `src/lib/auditoriaNube.ts`, `src/lib/impersonacionNube.ts`, `supabase/functions/impersonar/index.ts`: auditoría y soporte auditado.
- `tsc --noEmit`: 0 errores. `next build`: exit 0.

---

## Anexo — Estado posterior a las reparaciones aprobadas

Aprobados los Bloques 1 y 2, se aplicaron estos cambios (el diagnóstico de arriba queda como registro del estado auditado):

| Hallazgo | Estado | Qué se hizo |
|---|---|---|
| R1 cierre de caja no sincronizaba | ✅ Resuelto | `cerrarCajaLocal` usa el uid activo; `claimLocalData` reclama `cash_closures` (incluido `creado_por`, que es UUID) y el pull ahora baja cierres |
| R2 sobrepago inflaba la caja | ✅ Resuelto | `registrarPagoCuotaLocal` delega en `planificarPago()`; se guarda una fila de `pagos` por cuota con el monto imputado y el sobrante se informa a la clienta |
| R3 conflictos y borrados fantasma | ✅ Parcial | Pull con comparación de versión, protección por cola y propagación de borrados por ausencia; falta tombstone explícito (`deleted_at`) para borrados físicos selectivos |
| A7 doble cierre | ✅ Resuelto | Guarda en la función de escritura, no solo en la UI |

**Verificación:** 57 tests en verde (11 nuevos de dinero), `tsc` 0 errores, `next build` exit 0.
**Pendiente de tu lado:** ejecutar `supabase/sql/reparacion-bloque-1-2.sql` (backfill de auditoría del cierre + consultas de detección de sobrepagos históricos).

