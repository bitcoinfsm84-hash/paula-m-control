# Entitlement GADU Control → GADU Turnos (Paso 1)

Documento de contrato, matriz y reglas del beneficio **Plan Pro** que GADU
Control expone a GADU Turnos.

> Estado: **Paso 1, solo contrato y tests puros**. No hay todavía SQL, route,
> fetch, UI ni cambio de comportamiento en ninguna de las dos apps.

## 1. Decisión de producto

| Tema | Decisión del Paso 1 |
|---|---|
| Prueba Pro de 15 días | **Cruza a Turnos** como `plan: "pro"`, `trial: true`, `source: "trial"` y `valid_until` exacto. |
| Cupos / precio | La prueba **no** consume `pro_cupos`, **no** toca `precio_pactado_ars` y **no** genera pago. |
| Identidad principal | `auth.users.id` compartido. Misma cuenta Google/Auth en Control y Turnos. |
| Fallback de identidad | Cuentas separadas con vinculación verificada y entitlement firmado. Nunca `?origen=turnos` ni emails de URL. |
| Fuente de verdad | GADU Control. Turnos solo consume el beneficio; no cambia planes ni cobra. |

## 2. Identidad

### Camino principal: `auth.users.id` compartido

- Control y Turnos comparten la misma cuenta de Google/Auth, o al menos el
  mismo UUID de `auth.users`.
- El campo `subject` del contrato es ese UUID.
- No se usa el email como autorización.
- No se usa `?origen=turnos`, `?negocio=`, `?tel=`, `localStorage` ni una
  membresía de negocio como prueba de Plan Pro.
- La resolución del plan sigue siendo la de Control:
  `suscripciones`, `plan_efectivo_negocio`, `es_prueba_pro_activa` y
  `es_lifetime`.

### Fallback: cuentas separadas con vinculación verificada

Solo si Turnos no puede compartir Auth:

1. La persona vincula una vez su cuenta de Turnos con su cuenta de Control.
2. La vinculación exige email verificado o Google; se guarda
   `control_user_id ↔ turnos_user_id`.
3. En runtime se usa el ID mapeado, no el email crudo.
4. Control emite un entitlement **firmado** (JWT corto con `iss`, `aud`,
   `kid`, `exp`).
5. Turnos verifica la firma y cachea hasta `exp`.

Verificación explícita para el fallback:

- No confiar en `?origen=turnos`.
- No confiar en un email enviado por query string.
- No leer `suscripciones`, `pro_cupos` ni `suscripcion_pagos` desde el
  navegador de Turnos.
- No usar service role en el cliente.
- Si no hay vinculación, `ok:false` y Turnos no habilita Pro.

## 3. Contrato

Respuesta exitosa:

```json
{
  "ok": true,
  "version": 1,
  "subject": "11111111-1111-4111-8111-111111111111",
  "negocio_id": "22222222-2222-4222-8222-222222222222",
  "plan": "pro",
  "pro": true,
  "trial": false,
  "source": "paid",
  "valid_until": "2027-01-10T12:00:00.000Z",
  "trial_hasta": null,
  "features": {
    "turnos_pro": true
  },
  "issued_at": "2026-12-11T12:00:00.000Z"
}
```

Campos:

| Campo | Tipo | Regla |
|---|---|---|
| `ok` | boolean | `false` con `motivo` si no hay sesión/negocio/SQL. |
| `version` | `1` | Versión del contrato. |
| `subject` | UUID | `auth.users.id` de la cuenta. |
| `negocio_id` | UUID o `null` | Negocio de Control; no se usa para datos de clientes. |
| `plan` | `founder`/`premium`/`pro`/`freemium` | Plan **efectivo**, ya normalizado. |
| `pro` | boolean | Beneficio Turnos Pro habilitado ahora. |
| `trial` | boolean | Solo prueba de 15 días vigente. |
| `source` | `paid`/`trial`/`founder`/`manual`/`freemium` | Origen del beneficio. |
| `valid_until` | ISO o `null` | Fin exacto; `null` solo Founder. |
| `trial_hasta` | ISO o `null` | Eco exacto de la prueba; `null` fuera de trial. |
| `features.turnos_pro` | boolean | Derivado de la matriz; Turnos no lo inventa. |
| `issued_at` | ISO | Momento de emisión. |

Errores:

```json
{
  "ok": false,
  "motivo": "sin_sesion",
  "error": "Detalle opcional"
}
```

Motivos:

- `sin_sesion`
- `sin_negocio`
- `sin_sql`
- `no_superadmin`
- `contrato_invalido`
- `plan_invalido`
- `fecha_invalida`
- `error`

## 4. Matriz `plan → features.turnos_pro`

| Plan efectivo | `features.turnos_pro` | Condición |
|---|---:|---|
| `founder` | `true` | Licencia vitalicia. |
| `premium` | `true` | Vigente hasta `valid_until`. |
| `pro` | `true` | Vigente hasta `valid_until`. |
| `pro` + `trial` | `true` | Hasta `pro_trial_hasta` exacto. |
| `freemium` | `false` | Sin beneficio. |
| Plan vencido | `false` | Se normaliza a `freemium`. |

La prueba se representa como `pro` + `trial`; no es un quinto plan.

## 5. Reglas de la prueba

- `plan: "pro"`
- `trial: true`
- `source: "trial"`
- `valid_until` = `pro_trial_hasta` exacto.
- `trial_hasta` = el mismo instante.
- Sin `pro_cupos`, sin `precio_pactado_ars`, sin pago.
- Si la fecha ya pasó: `plan: "freemium"`, `pro: false`, `trial: false`.
- Una sola prueba por negocio; eso lo garantiza Control, no Turnos.
- Turnos no debe mostrar “pago” ni “suscripción paga” durante la prueba.

## 6. Parser

`src/lib/entitlementTurnos.ts` implementa:

- `parseEntitlementTurnos(valor, ahora)`:
  - acepta snake_case y camelCase;
  - acepta `ok:false`;
  - rechaza versiones desconocidas;
  - valida UUID, plan, source y fechas;
  - **recalcula** `pro`, `features.turnos_pro`, `trial` y plan efectivo;
  - descarta `precio_pactado_ars`, `cupo_numero`, pagos, clientes, CBU y
    cualquier campo que no esté en el contrato.
- `construirEntitlementTurnos(entrada, ahora)`:
  - construye el contrato desde un plan efectivo ya resuelto;
  - sirve para tests y para el Paso 2.
- `MATRIZ_TURNOS_PRO`:
  - única tabla `plan → turnos_pro`.
- `featuresTurnosParaPlan(plan)`:
  - deriva `features.turnos_pro`.

### Normalización de vencidos

Si un plan `pro`, `premium` o `trial` tiene `valid_until <= ahora`:

- `plan` → `freemium`
- `pro` → `false`
- `trial` → `false`
- `features.turnos_pro` → `false`
- `valid_until` se conserva para auditoría.
- `source` se conserva para saber de dónde venía.

Founder no vence y devuelve `valid_until: null`.

## 7. Seguridad

- Turnos no debe leer tablas privadas de Control.
- El contrato no incluye precios, cupos, CBU, comprobantes ni clientes.
- El fallback firmado debe ser de vida corta (5–15 min) y verificar
  `iss`, `aud`, `exp` y `kid`.
- El endpoint server-to-server del fallback nunca usa service role en cliente.
- Si Control no responde, Turnos usa el último entitlement firmado hasta su
  `exp`; después deniega Pro.
- El cache de Turnos debe ser corto (5–15 min) y no eterno.

## 8. Fuera de alcance del Paso 1

- No se creó SQL, RPC, route, endpoint, tabla ni migración.
- No hay fetch ni Supabase en `entitlementTurnos.ts`.
- No se modificó el comportamiento de Control ni de Turnos.
- No se tocaron `gastos`, `caja`, `balance`, `syncEngine`, `/productos` ni
  `NuevoProductoModal`.
- No se ejecutó nada contra Supabase remoto.

## 9. Próximo paso (Paso 2)

1. RPC `mi_entitlement_turnos()` en Control, read-only, `security definer`,
   con `auth.uid()` y grants mínimos.
2. Espejo SQL para el SQL Editor.
3. Test local de la matriz.
4. Wrapper TS del RPC.
5. Recién después, integración de Turnos detrás de feature flag.
