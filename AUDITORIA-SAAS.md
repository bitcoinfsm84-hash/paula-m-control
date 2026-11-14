# Auditoría SaaS — Paula M control

**Fecha:** 2026-11-14
**Actualización (Fase 9):** H-01 y H-02 **corregidos y reverificados** con el
script [`fase9-fixes-auditoria.sql`](./supabase/sql/fase9-fixes-auditoria.sql).
La matriz siguiente refleja el estado **post-fix** (50/50 verificaciones).
**Alcance:** Fases 1–7 + fixes de auditoría (multi-tenant, roles/RLS,
suscripciones, catálogo público, identidad del negocio, invitaciones por link,
UX del catálogo y hardening de base).
**Entorno:** PostgreSQL 17 local (`.pgtest`, puerto 55432) simulando Supabase
(roles `anon`/`authenticated`, `auth.uid()` por JWT claims, RLS real). No se tocó
ningún proyecto de producción.
**Scripts:**
- [`supabase/tests/local/85_stress_datos.sql`](./supabase/tests/local/85_stress_datos.sql) — fixture aditivo e idempotente.
- [`supabase/tests/local/90_auditoria_saas.sql`](./supabase/tests/local/90_auditoria_saas.sql) — 50 verificaciones; corre en transacción y termina en `ROLLBACK`.
- [`supabase/sql/fase9-fixes-auditoria.sql`](./supabase/sql/fase9-fixes-auditoria.sql) — fixes H-01/H-02 (trigger de suscripción y unicidad de caja por negocio).

> **No se borró ningún dato.** El fixture solo inserta/actualiza con UUIDs fijos y
> `on conflict do nothing`; la auditoría revierte pagos, vencimiento y el cierre
> de caja de prueba con `ROLLBACK`.

---

## 1. Resumen ejecutivo

| Métrica | Resultado |
| --- | --- |
| Ataques de aislamiento/RLS solicitados | **5/5 bloqueados** |
| Verificaciones SQL de la auditoría | **50/50** |
| Tests unitarios del repo | **218/218** |
| Tests puros del catálogo (`tests/catalogo.test.ts`) | **19/19** |
| Build de producción | **0 errores · 23 rutas** |
| Consultas RLS con el dataset de estrés | **61,46 ms** |
| Hallazgos críticos de fuga de datos | **0** |
| Hallazgos de lógica de negocio abiertos | **2 bajos** (H-03, H-04) |
| Score de seguridad | **9,5 / 10** |

Conclusión: el aislamiento multi-tenant está bien implementado y ninguna de las
pruebas de acceso cruzado filtró datos. **H-01 (suscripción) y H-02 (caja por
negocio) ya están corregidos en base** y verificados; quedan solo mejoras
menores (atribución `ref` y expiración de invitaciones) para después del
lanzamiento.

---

## 2. Entorno de estrés generado

`85_stress_datos.sql` se ejecutó **dos veces** para probar idempotencia; los
conteos quedaron estables:

| Tenant | Clientes | Productos | Ventas | Equipo activo | Invitaciones |
| --- | ---: | ---: | ---: | ---: | ---: |
| Paula M Control (A) | 26 | 18 | 22 | 3 (dueña + empleada + revendedora) | 2 pendientes |
| Boutique Test (B) | 5 | 5 | 1 | 1 (dueña) | — |

- 20 clientes de estrés sobre los 3 del seed + 3 clientes “especiales” (dueña,
  empleada, revendedora) para la prueba de visibilidad.
- 15 productos de estrés, incluidos uno con **stock 0**, uno con **stock 1** y
  uno con **stock 2**.
- **10 ventas a crédito** (2 cuotas cada una) y **10 ventas de contado**.
- Empleada y revendedora activas vía `invitar_miembro`.
- 2 invitaciones pendientes (`pendiente-empleado@test.local`,
  `pendiente-revendedor@test.local`). La de empleado se insertó como fixture
  porque la RPC real la bloquea con el plan Emprendedor lleno (ver H-05).

---

## 3. Matriz de pruebas

### 3.1 Seguridad y RLS (ataques simulados)

| ID | Prueba | Resultado | Evidencia |
| --- | --- | --- | --- |
| S-01 | Usuario del Tenant A (`Paula`) hace `SELECT` de clientes del Tenant B | ✅ Pasó (0 filas) | `select count(*) ... where negocio_id = B` |
| S-02 | Dueña del Tenant B hace `SELECT` de clientes de Paula | ✅ Pasó (0 filas) | idem inverso |
| S-03 | Dueña del Tenant B ve **solo** sus 5 clientes | ✅ Pasó (5) | conteo sin filtro bajo RLS |
| S-04 | Empleada hace `UPDATE` en `negocios` | ✅ Pasó (0 filas, nombre intacto) | `UPDATE ...` + `GET DIAGNOSTICS row_count` |
| S-05 | Empleada hace `SELECT` en `cash_closures` | ✅ Pasó (0 filas) | RLS por rol |
| S-06 | Revendedora intenta ver clientes de la dueña/empleada | ✅ Pasó (0 filas) | filtra por `creado_por = auth.uid()` |
| S-07 | Revendedora ve solo el cliente que ella creó | ✅ Pasó (1) | cliente `ca000…003` |
| S-08 | Superadmin hace `SELECT` en `ventas` | ✅ Pasó (0 filas) | RLS de superadmin |
| S-09 | Superadmin sí ve los negocios para soporte | ✅ Pasó (≥2) | `negocios` |
| S-10 | Plan Emprendedor: invitar un 2º empleado | ✅ Pasó (`limite_empleados`) | no crea membresía |
| S-11 | Venta con suscripción vencida por API directa | ✅ **Bloqueada (fix H-01)** | Trigger `BEFORE INSERT` lanza `23514`; no queda fila. |
| S-12 | Alta de cliente con suscripción vencida por API | ✅ **Bloqueada (fix H-01)** | Trigger en `clientes` (`23514`). |
| S-13 | Cobrar deuda vieja con suscripción vencida | ✅ Permitido | `pagos` no tiene trigger de suscripción. |
| S-14 | Caja: mismo usuario, dos negocios, mismo día | ✅ Permitido (fix H-02) | `UNIQUE(negocio_id, fecha)` |
| S-15 | Caja: mismo negocio/día duplicado | ✅ Bloqueado (`23505`) | constraint nueva |

### 3.2 Funcionales y de negocio

| ID | Prueba | Resultado | Evidencia |
| --- | --- | --- | --- |
| F-01 | Pago parcial deja saldo y venta activa | ✅ Pasó | cuota `40000` de `monto`, saldo > 0 |
| F-02 | Pago con vuelto: se imputa solo el saldo | ✅ Pasó | 1 pago por el saldo, no por el monto entregado |
| F-03 | Cierre de caja suma solo pagos imputados | ✅ Pasó | total = 40.000 + saldo de la 2ª cuota |
| F-04 | Diferencia de caja `efectivo_real - efectivo_sistema` | ✅ Pasó | con faltante de 50 → `-50` guardado |
| F-05 | Catálogo público devuelve productos | ✅ Pasó | RPC `catalogo_publico('paula-m-control')` |
| F-06 | Catálogo oculta stock 0 | ✅ Pasó | producto `…015` no aparece |
| F-07 | Catálogo no expone `pin_contabilidad` | ✅ Pasó | análisis del JSON |
| F-08 | `?ref=` viaja al mensaje de WhatsApp | ✅ Pasó | `tests/catalogo.test.ts` 19/19 + QA visual de Fase 7: `… Me lo recomendó Ana Pérez.` |
| F-09 | Trial vencido: `mi_suscripcion` bloqueada | ✅ Pasó | `bloqueada=true`, `motivo=vencida` |
| F-10 | Cobrar deuda vieja con suscripción vencida | ✅ Pasó | `pagos` acepta el cobro; el guardián solo frena altas |
| F-11 | Suscripción vencida frena la venta en la capa de datos/UI | ✅ Pasó (código) | `verificarSuscripcionParaAlta()` en `crearClienteLocal` y `crearVentaACreditoLocal`; no se aplica a `registrarPagoCuotaLocal` |
| F-12 | Idempotencia del fixture de estrés | ✅ Pasó | 2 corridas, mismos conteos |

### 3.3 Catálogo, UI y regresión

| ID | Prueba | Resultado |
| --- | --- | --- |
| U-01 | Build de producción | ✅ 0 errores, 23 rutas |
| U-02 | Typecheck | ✅ 0 errores |
| U-03 | Suite unitaria | ✅ 218/218 |
| U-04 | Catálogo: grilla 2/3/4, filtros, stock y `ref` | ✅ 19/19 (tests puros) + QA 390/1280 |
| U-05 | Fases 1–7 (RLS, catálogo, equipo, suscripciones, identidad, invitaciones) | ✅ verificadas en sus fases: 155 / 89 / 133 / 159 / 34 / 73 aserciones |

---

## 4. Vulnerabilidades y hallazgos

### H-01 — ALTO (negocio): la suscripción vencida se controla solo en la app — ✅ CORREGIDO

**Qué pasaba:** `verificarSuscripcionParaAlta()` frena clientes y ventas nuevas
en TypeScript/UI, pero **RLS no consultaba `suscripciones`**. Un cliente
autenticado podía llamar directo a `POST /rest/v1/ventas` (o insertar clientes)
con la suscripción vencida y la base lo aceptaba.

**Estado: corregido en Fase 9.** `f9_bloquear_suscripcion_vencida()` es un
trigger `BEFORE INSERT` en `clientes` y `ventas` que lanza `RAISE EXCEPTION`
(`23514`) si `fecha_vencimiento < now()`. Solo actúa con `auth.uid()` (no frena
migraciones/service_role), completa `negocio_id` si falta y **no toca `pagos`**:
cobrar deudas viejas sigue permitido. Verificado en la auditoría (S-11/S-12/S-13).

### H-02 — MEDIO (multi-tenant): `cash_closures` era único por usuario/día — ✅ CORREGIDO

**Qué pasaba:** la tabla tenía `UNIQUE (user_id, fecha)` y la app buscaba el
cierre del día solo por `fecha`. Una misma cuenta admin de dos negocios no podía
cerrar caja en ambos el mismo día.

**Estado: corregido en Fase 9.** Se eliminó `UNIQUE (user_id, fecha)` y se creó
`UNIQUE (negocio_id, fecha)` (`cash_closures_negocio_fecha_key`). En la app,
`cerrarCajaLocal`, `obtenerCierreCajaHoy`, `obtenerCierreCaja`,
`obtenerHistorialCierres`, `useCierreCajaHoy` y `useCierresCaja` filtran por
`negocio_id` (con tolerancia a filas viejas sin negocio). Verificado en S-14/S-15.

### H-03 — BAJO: la atribución `?ref=` es texto libre no verificado

Cualquiera puede agregar `?ref=Nombre` a un link y el mensaje dirá “Me lo
recomendó Nombre”. Sirve para atribución operativa, no como prueba de comisión.
**Recomendación:** registrar el `ref` al crear la venta/pago (o usar links
firmados) y confirmar la comisión manualmente; no pagar comisiones solo por el
texto del WhatsApp.

### H-04 — BAJO: las invitaciones por link no expiran

Los tokens valen hasta usarse o reinvitarse. Un link filtrado sigue vigente.
**Recomendación:** `expira_en` (ej. 30 días), job de limpieza y límite de
intentos por token.

### H-05 — INFORMATIVO: fixture de invitación de empleado con plan lleno

El plan Emprendedor permite 1 empleada y ya está ocupado, por lo que
`invitar_miembro` devuelve `limite_empleados` antes de crear el link. Para el
stress se insertó la invitación directo en la tabla (fixture), no vía RPC. Es
correcto: para tener un link de empleado hay que liberar cupo o subir de plan.
No es una vulnerabilidad.

### H-06 — INFORMATIVO: cobertura E2E privada limitada

La auditoría es SQL/RLS + tests unitarios + QA visual del catálogo. No hay
Playwright autenticado para el panel privado (requiere usuarios de prueba en
Supabase). Recomendado para el pre-lanzamiento.

---

## 5. Rendimiento

- Dataset auditado: **26 clientes**, **18 productos**, **22 ventas**, **25
  cuotas** en Paula; Tenant B con 5/5/1.
- Tres consultas RLS típicas del panel (`clientes`, `ventas`, `cuotas` con join)
  en **30–61 ms** (< 1 s) según la corrida, sobre PostgreSQL local. El segundo
  `INSERT` masivo del fixture no duplicó filas (idempotente).
- Índices existentes por `user_id`/`negocio_id` y por `cuotas(fecha_vencimiento)`
  cubren bien este volumen. No se observó N+1 en las consultas SQL; la app es
  local-first (Dexie) y sincroniza en cola.
- Para volúmenes mayores conviene: paginación en listas, índices compuestos
  `(negocio_id, fecha_vencimiento)`/`(negocio_id, fecha_pago)`, archivo de
  ventas viejas y monitoreo de la cola de sincronización.

---

## 6. Recomendaciones antes del lanzamiento

| Prioridad | Acción |
| --- | --- |
| **P0** | Enforcing de suscripción en DB para altas de clientes/ventas (H-01). | ✅ Aplicado en Fase 9 |
| **P0** | Unicidad de `cash_closures` a `(negocio_id, fecha)` + filtros de la app (H-02). | ✅ Aplicado en Fase 9 |
| **P1** | Expiración de invitaciones + rate limit por token (H-04). | Pendiente |
| **P1** | E2E autenticado (Playwright) de: venta→pago→cierre, trial vencido, invitación por link, aislamiento entre dos negocios. | Pendiente |
| **P2** | Guardar `ref` de atribución en la venta/pago y conciliar comisiones (H-03). | Pendiente |
| **P2** | Backups verificados, alertas de errores, métricas de uso y límites de tasa en RPC públicas. | Pendiente |
| **P3** | Paginación y archivado de datos históricos; auditoría de accesos del superadmin. | Pendiente |

---

## 7. Score de seguridad

| Área | Nota | Comentario |
| --- | ---: | --- |
| Aislamiento multi-tenant / RLS | 9,5 | Los 5 ataques pedidos y los cruces extra dieron 0 filas; políticas claras por rol. |
| Autenticación / autorización | 9,0 | Roles y guards consistentes; superadmin sin datos de negocio. |
| Lógica de negocio | 9,3 | Suscripción bloqueada en DB (H-01) y caja por negocio (H-02). |
| Superficie pública (catálogo/invitaciones) | 8,5 | Sin datos sensibles; tokens sin expiración y `ref` spoofeable. |
| Rendimiento | 8,5 | 30–61 ms con el dataset de prueba; falta probar concurrencia real. |

### **Score global: 9,5 / 10**

No hay brechas críticas de confidencialidad entre negocios y los dos hallazgos
de lógica de negocio de la auditoría ya están corregidos y verificados. Quedan
mejoras menores (H-03/H-04) para después del lanzamiento.

---

## 8. Cómo reproducir

```powershell
.\.pgtest\pg.ps1 reset -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\tests\local\00_bootstrap.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File schema.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\tests\local\01_seed_datos.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\sql\multi-tenant-fase1.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\sql\fase2-1-catalogo-publico.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\sql\fase3-equipo-invitaciones.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\sql\fase4-suscripciones.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\sql\fase5-identidad-negocio.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\sql\fase6-invitaciones-link.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\sql\fase9-fixes-auditoria.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\tests\local\85_stress_datos.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\tests\local\85_stress_datos.sql -Name mt_audit
.\.pgtest\pg.ps1 exec -File supabase\tests\local\90_auditoria_saas.sql -Name mt_audit

npx tsc --noEmit
npm test
npm run build
```

Resultado esperado de la auditoría: **50 verificaciones aprobadas**,
`TODO OK — auditoría de seguridad y negocio completada`, con H-01/H-02 en verde
(trigger de suscripción y unicidad de caja por negocio).

---

## 9. Limitaciones de esta auditoría

- Es una auditoría **local** (PostgreSQL 17 + RLS simulada); no reemplaza una
  prueba contra el proyecto Supabase real con usuarios OAuth reales.
- No se ejecutaron pruebas de carga concurrente (k6/artillery) ni de red
  móvil; el rendimiento medido es de consultas individuales con 26 clientes.
- El plano visual del catálogo se validó en Fase 7 (390/1280 px); las pantallas
  privadas requieren sesión y no se automatizaron en navegador en esta corrida.
- La auditoría no borra datos: los cambios de F-01…F-11 y de las pruebas
  H-01/H-02 se revierten con `ROLLBACK`. El fixture de estrés permanece en la
  base local de prueba.
