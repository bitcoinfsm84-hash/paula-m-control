# Suscripciones y billetera prepaga (Fase 4)

La app pasa a comercializarse: cada negocio tiene un **plan**, una **prueba
gratis de 45 días**, **límites de equipo** según el plan y un **saldo prepago**
que administra el superadmin. Cuando la suscripción vence (o una cuenta activa
se queda sin saldo), se bloquean las altas de clientes y ventas hasta cargar
saldo.

| Pieza | Archivo |
| --- | --- |
| SQL aditivo | [`supabase/sql/fase4-suscripciones.sql`](./supabase/sql/fase4-suscripciones.sql) |
| Migración formal (idéntica) | [`supabase/migrations/20261118000000_suscripciones.sql`](./supabase/migrations/20261118000000_suscripciones.sql) |
| Verificación SQL | [`supabase/tests/local/60_suscripciones.sql`](./supabase/tests/local/60_suscripciones.sql) |
| Pantalla cliente | [`src/app/suscripcion/page.tsx`](./src/app/suscripcion/page.tsx) |
| Contexto / guardián | [`SuscripcionProvider.tsx`](./src/components/auth/SuscripcionProvider.tsx) · [`suscripcionActual.ts`](./src/lib/suscripcionActual.ts) |
| Reglas puras | [`src/lib/suscripcion.ts`](./src/lib/suscripcion.ts) |
| Datos de cobro | [`src/lib/pagosInfo.ts`](./src/lib/pagosInfo.ts) |
| Superadmin | [`src/components/superadmin/`](./src/components/superadmin) |
| Recibo (captura/share) | [`src/lib/captura.ts`](./src/lib/captura.ts) |

---

## 1. Aplicar el SQL

Supabase → SQL Editor → pegar `fase4-suscripciones.sql` → Run. Es **aditivo e
idempotente**. Requiere Fases 1, 2.1 y 3 aplicadas.

Crea:

| Objeto | Detalle |
| --- | --- |
| `planes` | `nombre`, `precio_usd`, `limite_empleados`, `limite_revendedores`, `dias_duracion` (30), `activo`. |
| `suscripciones` | Una por negocio: `plan_id`, `estado` (`trial`/`activo`/`vencido`), `fecha_inicio`, `fecha_vencimiento`, `saldo_disponible`. |
| `billetera_movimientos` | `monto`, `tipo` (`recarga`/`descuento_mensual`), `comprobante_url`, `creado_por` (superadmin). |
| Trigger trial | Al crear un negocio se le asigna **trial de 45 días** con el plan base y saldo 0. |
| Backfill | Los negocios existentes reciben un trial de 45 días desde la migración (así producción no queda bloqueada). |
| `invitar_miembro` | Se reemplaza la de Fase 3 para validar los **límites del plan**. |
| `mi_suscripcion()` | RPC para la app: plan, estado, días, saldo, uso y límites. |
| `cargar_saldo_negocio(...)` | RPC de superadmin: suma saldo, pasa a `activo` y extiende el vencimiento. |
| `admin_negocios()` | RPC de superadmin: todos los negocios con dueño, plan, saldo y uso. |

### Planes base

| Plan | Precio | Empleadas | Revendedoras | Duración |
| --- | --- | --- | --- | --- |
| Emprendedor | US$ 7 | 1 | 2 | 30 días |
| Equipo | US$ 15 | 3 | 8 | 30 días |
| Mayorista | US$ 30 | 10 | 25 | 30 días |

Se pueden editar desde el panel de superadmin (precio, límites, días, pausar).

---

## 2. Reglas de la suscripción

- **Trial (45 días):** gratis. Aunque el saldo sea 0, **no se bloquea** la app;
  es la ventana para probar el producto.
- **Activa:** se bloquea si el saldo llega a 0 (`motivo: sin_saldo`).
- **Vencida:** se bloquea siempre (`motivo: vencida`), aunque quede saldo.
- **Cargar saldo:** suma el monto, marca `activo` y extiende el vencimiento
  `dias_duracion` días (30) contando desde el mayor entre hoy y el vencimiento
  actual. Si estaba vencida, vuelve a operar.
- Sin conexión se usa el último estado cacheado; al reconectar se refresca.
- Si el SQL de la Fase 4 no está aplicado, la app **no bloquea** (modo
  degradado) y muestra un aviso para aplicar el script.

El proveedor calcula `bloqueo` en el cliente con la fecha real, así un cache de
ayer no puede decir "al día".

## 3. Límites de equipo

`invitar_miembro` cuenta los miembros **activos** del negocio por rol (los
`admin` no cuentan; los inactivos tampoco) y compara con el plan:

- Si ya es miembro con el mismo rol, reinvitar no falla.
- Si cambia de rol o es nuevo, se valida el límite del rol destino (sin contar
  a la propia persona).
- Al superarlo devuelve `motivo: "limite_empleados"` o `"limite_revendedores"`,
  la UI lo explica y ofrece pasar a `/suscripcion`.
- En `/admin/equipo` se ve "Empleadas: X/límite · Revendedoras: Y/límite" y se
  deshabilita el alta cuando el plan está completo.

---

## 4. App de la dueña

### `/suscripcion` (Mi suscripción)

- Plan actual (precio USD/mes y límites), estado, **días restantes** y saldo a
  favor (USD).
- Uso del equipo vs límites.
- **Cargar Saldo**: muestra **Alias y CBU/CVU** y un botón de WhatsApp para
  mandar el comprobante de la transferencia. Los datos salen de variables de
  entorno:

```env
NEXT_PUBLIC_ALIAS_COBRO=paula.boutique
NEXT_PUBLIC_CBU_COBRO=0000003100010000000001
NEXT_PUBLIC_WHATSAPP_COBRO=5491155550101
```

Si faltan, la pantalla muestra la guía de configuración.

### Guardián de altas

Cuando la suscripción está bloqueada, los botones "Nuevo cliente" y "Nueva
venta" muestran el modal **"Tu suscripción venció. Cargá saldo para seguir"**
(con CTA a `/suscripción`) y `/ventas/nueva` no monta el formulario. La capa de
datos también rechaza las altas como última barrera (por ejemplo, un formulario
que ya estaba abierto). Cobrar deudas existentes y ver datos sigue permitido.

---

## 5. Panel de superadmin

En `/superadmin` hay un bloque **"Suscripciones y billetera"**:

1. **Planes:** editar precio/límites/días, crear planes y pausarlos.
2. **Negocios:** buscador por negocio o email del dueño; plan, estado, días,
   saldo, uso y motivo de bloqueo.
3. **Cargar Saldo:** monto en USD (> 0) y comprobante opcional. Al confirmar:
   - se registra el movimiento (`recarga`, con el superadmin como `creado_por`),
   - se suma el saldo y se extiende el vencimiento 30 días,
   - se genera un **recibo de pago** que se puede **compartir por WhatsApp** al
     dueño (imagen PNG capturada con html2canvas, igual que los comprobantes de
     ventas; en móvil usa Web Share, si no descarga la imagen y abre `wa.me`).
4. Si falta el SQL, el panel lo avisa en vez de romperse.

---

## 6. Probar localmente

```powershell
# SQL (PostgreSQL 17 aislado del harness)
.\.pgtest\pg.ps1 reset -Name mt_sus
.\.pgtest\pg.ps1 exec -File supabase\tests\local\00_bootstrap.sql -Name mt_sus
.\.pgtest\pg.ps1 exec -File schema.sql -Name mt_sus
.\.pgtest\pg.ps1 exec -File supabase\tests\local\01_seed_datos.sql -Name mt_sus
.\.pgtest\pg.ps1 exec -File supabase\sql\multi-tenant-fase1.sql -Name mt_sus
.\.pgtest\pg.ps1 exec -File supabase\sql\fase2-1-catalogo-publico.sql -Name mt_sus
.\.pgtest\pg.ps1 exec -File supabase\sql\fase3-equipo-invitaciones.sql -Name mt_sus
.\.pgtest\pg.ps1 exec -File supabase\sql\fase4-suscripciones.sql -Name mt_sus
.\.pgtest\pg.ps1 exec -File supabase\tests\local\60_suscripciones.sql -Name mt_sus

# Código
npm run typecheck
npm test
npm run build
```

---

## 7. Límites conocidos (Fase 4.1)

- No hay cobro automático (Mercado Pago/Stripe): la transferencia y el recibo
  son manuales desde el panel. El tipo `descuento_mensual` ya está previsto en
  la billetera para automatizarlo después.
- No se descuenta saldo automáticamente cada mes todavía: se extiende al cargar.
- El saldo y los planes están en **USD**; la transferencia real la recibe la
  plataforma por fuera de la app.
- No hay email automático de vencimiento; el bloqueo y la pantalla lo avisan.
- El recibo se comparte como imagen; WhatsApp no permite adjuntar desde un link
  web, por eso se usa Web Share cuando el dispositivo lo soporta y si no se
  descarga + abre el chat.
- Editar/borrar un plan con suscripciones activas está protegido por la FK
  (`on delete restrict`): se pausa (`activo=false`) en vez de borrarlo.

## 8. Revertir (entorno de prueba)

```sql
drop function if exists public.admin_negocios();
drop function if exists public.cargar_saldo_negocio(uuid, numeric, text);
drop function if exists public.mi_suscripcion();
drop trigger if exists trg_f4_trial_negocio on public.negocios;
drop function if exists public.f4_asegurar_suscripcion(uuid);
drop function if exists public.f4_plan_base();
drop table if exists public.billetera_movimientos;
drop table if exists public.suscripciones;
drop table if exists public.planes;
```

> Ojo: restaurar `invitar_miembro` requiere volver a correr el SQL de la Fase 3.
> En producción, restaurar el backup previo.
