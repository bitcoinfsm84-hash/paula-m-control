# Tests locales del SQL multi-tenant

Estos archivos **NO se ejecutan en Supabase**: son para verificar el SQL contra un
PostgreSQL 17 aislado (puerto 55432) que administra el harness `.pgtest\pg.ps1`.
No tocan el PostgreSQL del usuario ni la base real.

## Requisitos

- Windows + PowerShell (5.1 o superior).
- PostgreSQL 17 instalado en `C:\Program Files\PostgreSQL\17\bin`.
- Correr **desde la raíz del proyecto** (`...\app de deudas`).

## Secuencia canónica (base `mt`, 2 negocios: Paula + Otra Dueña)

```powershell
.\.pgtest\pg.ps1 reset -Name mt
.\.pgtest\pg.ps1 exec -File supabase\tests\local\00_bootstrap.sql -Name mt
.\.pgtest\pg.ps1 exec -File schema.sql -Name mt
.\.pgtest\pg.ps1 exec -File supabase\tests\local\01_seed_datos.sql -Name mt
.\.pgtest\pg.ps1 exec -File supabase\sql\multi-tenant-fase1.sql -Name mt   # 1ª
.\.pgtest\pg.ps1 exec -File supabase\sql\multi-tenant-fase1.sql -Name mt   # 2ª = idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\20_rls_verificacion.sql -Name mt
.\.pgtest\pg.ps1 exec -File supabase\sql\verificar-multitenant.sql -Name mt
```

Resultado esperado: **exit code 0** en cada paso. La matriz RLS imprime
`TODO OK — matriz RLS multi-tenant verificada (155 aserciones)`.

## Archivos

| Archivo | Para qué sirve |
| --- | --- |
| `00_bootstrap.sql` | Simula auth/storage de Supabase + 6 cuentas de prueba con UUID fijos. No modificar. |
| `01_seed_datos.sql` | Estado "producción actual": datos de Paula y de la Otra Dueña, SIN multi-tenant. |
| `20_rls_verificacion.sql` | Matriz de RLS con impersonación (`set local role authenticated`). Falla con `RAISE EXCEPTION`; termina en "TODO OK". |
| `30_backfill_modos.ps1` | Evidencia de los 3 modos de backfill (ver abajo). |
| `240_founders_lifetime.sql` | Fase A: licencias Founder/Lifetime (trazabilidad, auditoría, sin tope de equipo, MRR limpio y resguardo de saldo). |
| `250_precio_cuotas.sql` | Fases 41 + 42: `precio_cuotas` + `cantidad_cuotas` (plan `N x $M`) y catálogo público con 15 claves, sin exponer el costo. |
| `260_gastos_proveedores.sql` | Fase 47: `public.gastos` (pagos a proveedores), CHECKs, RLS sólo admin, empleada rechazada (42501) y soft delete. |
| `265_negocio_envios.sql` | Fase 52: `negocios.envios_texto` (texto de envíos configurable), default en la RPC, CHECK de longitud y permisos de `anon`. |
| `270_catalogo_vendedor.sql` | Fase 54: `catalogo_vendedor_json` devuelve `{nombre, telefono, rol}` sólo para miembros activos; roles admin/empleado/revendedor y casos nulos. |
| `275_ventas_origen_ref.sql` | Fase 55: `ventas.origen_ref` (atribución interna por link), trigger que exige miembro activo del negocio y regresión de comisiones (empleada ≠ revendedora). |
| `280_productos_ocultos.sql` | Fase 56: `productos.oculto` / `oculto_hasta`, filtro en las 3 RPC públicas, vencimiento automático y stock intacto. |
| `285_perfil_telefono.sql` | Fase 57: `profiles.telefono_personal`, regla `perfil_completo` y `equipo_negocio` con teléfono y estado del perfil (sólo la dueña). |
| `290_combos.sql` | Fase 58: tablas `combos`/`combo_items`, slug, constraints y RPC públicas que filtran ocultos/sin stock y combos con menos de 2 ítems. |
| `295_auditoria_rpc_comisiones.sql` | Fase 59: privacidad de teléfono/nombre en RPC públicas (empleadas) y comisión de revendedora por `creado_por` **o** `origen_ref`. |
| `300_favoritos_publicos.sql` | Fase 60: favoritos agregados anónimos, freno de 3 s, top público con umbral y ranking sólo para la dueña. |
| `310_radar_demanda.sql` | Fase 61: búsquedas sin resultado (freno 10 min), radar y stock quieto sólo admin. |
| `320_galeria_productos.sql` | Fase 62: columna `imagenes`, galería en RPC públicas y tope de 10. |
| `330_semaforo_fotos.sql` | Fase 63: columnas del semáforo de fotos, constraint y no exposición pública. |
| `340_guardar_combo_sondeos.sql` | Fase 64: `guardar_combo` atómico y sondeos (crear/votar/cerrar). |
| `350_moneda_ars_saas.sql` | Fase 65: planes, saldos y movimientos SaaS convertidos a ARS (idempotente). |
| `360_gestion_duenia.sql` | Fase 66: proveedores, presupuestos con seña y pagos parciales; permisos. |
| `370_soporte_seguridad.sql` | Fase 67: sin lectura directa de `solicitudes_soporte`; sólo RPCs. |
| `380_seguridad_antiabuso.sql` | Fase 68: RLS de inversiones, intentos de soporte y dedupe de votos. |
| `390_testeo_productos.sql` | Fase 69: testeo privado, reacciones, mensajes 140, anti-abuso y métricas por negocio. |
| `400_modo_catalogo.sql` | Fase 70: modo día/noche por defecto del catálogo y cambio noche→día. |
| `410_reprogramacion_cuotas.sql` | Fase 71: fecha reprogramada, nota e historial; límites de nota y JSON. |
| `420_propuestas_combo.sql` | Fase 72: propuesta pública oculta, dedupe, stock y publicación sólo dueña. |
## Fase A — Founders / Lifetime (`240_founders_lifetime.sql`)

Requiere la Fase 24 (`fase24-tools-saas.sql`) aplicada antes. Secuencia completa:

```powershell
.\.pgtest\pg.ps1 reset -Name ft
.\.pgtest\pg.ps1 exec -File supabase\tests\local\00_bootstrap.sql -Name ft
.\.pgtest\pg.ps1 exec -File schema.sql -Name ft
.\.pgtest\pg.ps1 exec -File supabase\tests\local\01_seed_datos.sql -Name ft
.\.pgtest\pg.ps1 exec -File supabase\sql\multi-tenant-fase1.sql -Name ft
.\.pgtest\pg.ps1 exec -File supabase\sql\fase2-1-catalogo-publico.sql -Name ft
.\.pgtest\pg.ps1 exec -File supabase\sql\fase3-equipo-invitaciones.sql -Name ft
.\.pgtest\pg.ps1 exec -File supabase\sql\fase4-suscripciones.sql -Name ft
.\.pgtest\pg.ps1 exec -File supabase\sql\fase6-invitaciones-link.sql -Name ft
.\.pgtest\pg.ps1 exec -File supabase\sql\fase12-metricas-saas.sql -Name ft
.\.pgtest\pg.ps1 exec -File supabase\sql\fase24-tools-saas.sql -Name ft
.\.pgtest\pg.ps1 exec -File supabase\sql\fase40-founders-lifetime.sql -Name ft
.\.pgtest\pg.ps1 exec -File supabase\sql\fase40-founders-lifetime.sql -Name ft   # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\240_founders_lifetime.sql -Name ft
```

Resultado esperado: **exit code 0** en cada paso y, al final,
`TODO OK — Fase A (Founders/Lifetime) verificada`.

## Fases 41 + 42 — Precio en cuotas `N x $M` (`250_precio_cuotas.sql`)

Requiere las Fases 5, 10, 13, 17, 18 y 34 aplicadas antes (son las que crean las
columnas que usan las RPC del catálogo). Resultado esperado:
`TODO OK — Fase 41 (precio en cuotas) verificada` (incluye las aserciones de la
Fase 42 sobre `cantidad_cuotas` y las 15 claves del catálogo).

```powershell
.\.pgtest\pg.ps1 reset -Name pr
.\.pgtest\pg.ps1 exec -File supabase\tests\local\00_bootstrap.sql -Name pr
.\.pgtest\pg.ps1 exec -File schema.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\tests\local\01_seed_datos.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\multi-tenant-fase1.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase2-1-catalogo-publico.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase3-equipo-invitaciones.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase4-suscripciones.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase5-identidad-negocio.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase6-invitaciones-link.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase10-consolidada.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase12-metricas-saas.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase13-slugs-productos.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase17-variantes-producto.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase18-tema-catalogo.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase24-tools-saas.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase34-catalogo-autovendible.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase40-founders-lifetime.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase41-precio-cuotas.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase42-cantidad-cuotas.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase41-precio-cuotas.sql -Name pr   # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\sql\fase42-cantidad-cuotas.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\250_precio_cuotas.sql -Name pr
```

> Los tests `40_catalogo_publico.sql`, `100_catalogo_ecommerce.sql` y
> `120_slugs_productos.sql` están anclados a sus cadenas históricas (esperan 10
> claves). No se actualizan desde acá: el contrato vigente post-Fase 34/42 se
> verifica en `250_precio_cuotas.sql`.

## Fase 47 — Proveedores y egresos (`260_gastos_proveedores.sql`)

Requiere la misma cadena que la Fase 42, más `fase47-gastos-proveedores.sql`
(dos veces, para comprobar idempotencia). Resultado esperado:
`GASTOS / PROVEEDORES (FASE 47): 21 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase42 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase47-gastos-proveedores.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase47-gastos-proveedores.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\260_gastos_proveedores.sql -Name pr
```

## Fase 52 — Texto de envíos del catálogo (`265_negocio_envios.sql`)

Requiere la cadena hasta la Fase 47, más `fase52-negocio-envios.sql` (dos veces,
para comprobar idempotencia). Resultado esperado:
`TEXTO DE ENVÍOS (FASE 52): 10 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase47 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase52-negocio-envios.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase52-negocio-envios.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\265_negocio_envios.sql -Name pr
```

## Fase 54 — Rol del vendedor de un link (`270_catalogo_vendedor.sql`)

Requiere la cadena hasta la Fase 52, más `fase54-vendedor-rol.sql` (dos veces,
para comprobar idempotencia). Resultado esperado:
`ROL DEL VENDEDOR (FASE 54): 11 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase52 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase54-vendedor-rol.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase54-vendedor-rol.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\270_catalogo_vendedor.sql -Name pr
```

## Fase 55 — Ventas por link (`275_ventas_origen_ref.sql`)

Requiere la cadena hasta la Fase 54, más las Fases 35 y 36 (para la regresión de
comisiones), más `fase55-ventas-origen-ref.sql` (dos veces, para comprobar
idempotencia). Resultado esperado:
`VENTAS POR LINK (FASE 55): 11 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase34 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase35-referidos.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase36-comisiones.sql -Name pr
# ... fase40 a fase54 como arriba ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase55-ventas-origen-ref.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase55-ventas-origen-ref.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\275_ventas_origen_ref.sql -Name pr
```

## Fase 56 — Productos ocultos (`280_productos_ocultos.sql`)

Requiere la cadena hasta la Fase 55, más `fase56-productos-ocultos.sql` (dos
veces, para comprobar idempotencia). Resultado esperado:
`PRODUCTOS OCULTOS (FASE 56): 14 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase55 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase56-productos-ocultos.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase56-productos-ocultos.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\280_productos_ocultos.sql -Name pr
```

## Fase 57 — Perfil completo (`285_perfil_telefono.sql`)

Requiere la cadena hasta la Fase 56, más `fase57-perfil-telefono-personal.sql`
(dos veces, para comprobar idempotencia). Resultado esperado:
`PERFIL COMPLETO (FASE 57): 14 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase57 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase58-combos-catalogo.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase58-combos-catalogo.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\290_combos.sql -Name pr
```

## Fase 59 — Auditoría A–Z (`295_auditoria_rpc_comisiones.sql`)

Requiere la cadena hasta la Fase 58, más `fase59-auditoria-rpc-comisiones.sql`
(dos veces, para comprobar idempotencia). Resultado esperado:
`AUDITORÍA A–Z (FASE 59): 11 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase58 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase59-auditoria-rpc-comisiones.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase59-auditoria-rpc-comisiones.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\295_auditoria_rpc_comisiones.sql -Name pr
```

## Fase 60 — Favoritos públicos (`300_favoritos_publicos.sql`)

Requiere la cadena hasta la Fase 59, más `fase60-favoritos-publicos.sql` (dos
veces, para comprobar idempotencia). Resultado esperado:
`FAVORITOS PÚBLICOS (FASE 60): 14 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase59 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase60-favoritos-publicos.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase60-favoritos-publicos.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\300_favoritos_publicos.sql -Name pr
```

## Fase 61 — Radar de demanda (`310_radar_demanda.sql`)

Requiere la cadena hasta la Fase 60, más `fase61-radar-demanda.sql` (dos veces,
para comprobar idempotencia). Resultado esperado:
`RADAR DE DEMANDA (FASE 61): 19 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase60 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase61-radar-demanda.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase61-radar-demanda.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\310_radar_demanda.sql -Name pr
```

## Fase 62 — Galería de productos (`320_galeria_productos.sql`)

Requiere la cadena hasta la Fase 61, más `fase62-galeria-productos.sql` (dos
veces, para comprobar idempotencia). Resultado esperado:
`GALERÍA DE PRODUCTOS (FASE 62): 5 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase61 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase62-galeria-productos.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase62-galeria-productos.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\320_galeria_productos.sql -Name pr
```

## Fase 63 — Semáforo de fotos (`330_semaforo_fotos.sql`)

Requiere la cadena hasta la Fase 62, más `fase63-semaforo-fotos.sql` (dos
veces, para comprobar idempotencia). Resultado esperado:
`SEMÁFORO DE FOTOS (FASE 63): 4 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase62 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase63-semaforo-fotos.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase63-semaforo-fotos.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\330_semaforo_fotos.sql -Name pr
```

## Fase 64 — Combos atómicos + sondeos (`340_guardar_combo_sondeos.sql`)

Requiere la cadena hasta la Fase 63, más `fase64-guardar-combo-sondeos.sql`
(dos veces, para comprobar idempotencia). Resultado esperado:
`COMBOS ATÓMICOS + SONDEOS (FASE 64): 11 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase63 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase64-guardar-combo-sondeos.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase64-guardar-combo-sondeos.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\340_guardar_combo_sondeos.sql -Name pr
```

## Fase 65 — Moneda ARS en SaaS (`350_moneda_ars_saas.sql`)

Requiere la cadena hasta la Fase 64, más `fase65-moneda-ars-saas.sql` (dos
veces, para comprobar idempotencia). Resultado esperado:
`MONEDA ARS EN SAAS (FASE 65): 3 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase64 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase65-moneda-ars-saas.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase65-moneda-ars-saas.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\350_moneda_ars_saas.sql -Name pr
```

## Fase 66 — Gestión de la dueña (`360_gestion_duenia.sql`)

Requiere la cadena hasta la Fase 65, más `fase66-gestion-duenia.sql` (dos
veces, para comprobar idempotencia). Resultado esperado:
`GESTIÓN DE LA DUEÑA (FASE 66): 13 verificaciones, TODO OK`.

```powershell
# ... misma cadena que arriba hasta fase65 ...
.\.pgtest\pg.ps1 exec -File supabase\sql\fase66-gestion-duenia.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\sql\fase66-gestion-duenia.sql -Name pr # idempotencia
.\.pgtest\pg.ps1 exec -File supabase\tests\local\360_gestion_duenia.sql -Name pr
```

## Fase 67 — Seguridad de soporte (`370_soporte_seguridad.sql`)

Requiere la cadena hasta la Fase 66, más `fase67-soporte-seguridad.sql`.
Resultado esperado: `SEGURIDAD DE SOPORTE (FASE 67): 7 verificaciones, TODO OK`.

```powershell
.\.pgtest\pg.ps1 exec -File supabase\sql\fase67-soporte-seguridad.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\tests\local\370_soporte_seguridad.sql -Name pr
```

## Fase 68 — Seguridad y anti-abuso (`380_seguridad_antiabuso.sql`)

Requiere la cadena hasta la Fase 67, más `fase68-seguridad-antiabuso.sql`.
Resultado esperado:
`SEGURIDAD Y ANTI-ABUSO (FASE 68): 8 verificaciones, TODO OK`.

```powershell
.\.pgtest\pg.ps1 exec -File supabase\sql\fase68-seguridad-antiabuso.sql -Name pr
.\.pgtest\pg.ps1 exec -File supabase\tests\local\380_seguridad_antiabuso.sql -Name pr
```

## Los 3 modos del backfill (script automático)

```powershell
.\supabase\tests\local\30_backfill_modos.ps1
```

Crea y verifica **tres bases separadas** en el mismo harness (no toca `mt`):

| Modo | Base | Configuración | Resultado esperado |
| --- | --- | --- | --- |
| A | `mt_auto` | `v_email_dueno = ''` (default) + **solo Paula tiene datos** | 1 negocio (Paula) con TODOS los datos de la base |
| B | `mt_b` | `v_email_dueno = ''` (default) + **dos cuentas con datos** | 2 negocios separados y aislados (uno por cuenta) |
| C | `mt_consol` | `v_email_dueno = 'paula@test.local'` (modo consolidado) | 1 negocio (Paula) con TODOS los datos; la Otra Dueña queda `admin` activa |

Termina con `MODOS DE BACKFILL: TODO OK`.

Notas:

- El modo A simula la instalación real de Paula (una sola cuenta con datos).
- El modo B es el de la base de prueba: sirve para verificar el aislamiento.
- El modo C es el que pidió el usuario ("asignar el negocio de Paula a TODOS los
  datos existentes"). El script NO modifica el archivo entregable: copia la
  migración a un temporal y cambia **solamente** la línea `v_email_dueno`.
- En el modo C no se corre `20_rls_verificacion.sql` completo porque la matriz
  asume 2 negocios (el aislamiento deja de aplicar cuando se consolida todo).
  El propio script corre consultas de verificación (1 negocio, 0 filas nulas,
  todas las filas en ese negocio, Otra Dueña `admin` activa).

## Comando manual para el modo consolidado (sin el script)

```powershell
.\.pgtest\pg.ps1 reset -Name mt_consol
.\.pgtest\pg.ps1 exec -File supabase\tests\local\00_bootstrap.sql -Name mt_consol
.\.pgtest\pg.ps1 exec -File schema.sql -Name mt_consol
.\.pgtest\pg.ps1 exec -File supabase\tests\local\01_seed_datos.sql -Name mt_consol
# Antes de la migración, poner el email de Paula en v_email_dueno (bloque 6)
# del archivo supabase\sql\multi-tenant-fase1.sql, o usar el script de arriba.
.\.pgtest\pg.ps1 exec -File supabase\sql\multi-tenant-fase1.sql -Name mt_consol
.\.pgtest\pg.ps1 exec -File supabase\sql\verificar-multitenant.sql -Name mt_consol
# Esperado: 1 negocio, "OK: todos los datos quedaron en un solo negocio".
```

## Limpieza

El cluster queda arriba en `127.0.0.1:55432`. Para apagarlo:

```powershell
.\.pgtest\pg.ps1 stop
```
