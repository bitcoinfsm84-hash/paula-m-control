# Identidad del negocio (Fase 5)

Cada negocio tiene **una sola identidad visual**: nombre, teléfono y logo. La
cabecera de la app y **todos** los comprobantes (venta, pago y estado de cuenta)
la usan, sin importar si quien inició sesión es la dueña, una empleada o una
revendedora.

Antes el logo salía de `profiles.foto_url`: la empleada veía su propia foto en
los tickets y en la cabecera, o ninguna. La Fase 5 lo centraliza en
`negocios.logo_url` y bloquea la edición a la dueña.

| Pieza | Archivo |
| --- | --- |
| SQL aditivo | [`supabase/sql/fase5-identidad-negocio.sql`](./supabase/sql/fase5-identidad-negocio.sql) |
| Migración formal (idéntica) | [`supabase/migrations/20261119000000_identidad_negocio.sql`](./supabase/migrations/20261119000000_identidad_negocio.sql) |
| Verificación SQL | [`supabase/tests/local/70_identidad_negocio.sql`](./supabase/tests/local/70_identidad_negocio.sql) |
| Contexto de acceso | [`src/lib/accesoNube.ts`](./src/lib/accesoNube.ts) · [`AccesoProvider.tsx`](./src/components/auth/AccesoProvider.tsx) |
| Reglas puras | [`src/lib/identidadNegocio.ts`](./src/lib/identidadNegocio.ts) |
| Guardado del negocio | [`src/lib/negocioNube.ts`](./src/lib/negocioNube.ts) (`actualizarNegocio`) |
| Cabecera / riel | [`app-header.tsx`](./src/components/layout/app-header.tsx) · [`rail-nav.tsx`](./src/components/layout/rail-nav.tsx) · [`negocio-avatar.tsx`](./src/components/layout/negocio-avatar.tsx) |
| Comprobantes | [`receiptGenerator.ts`](./src/lib/receiptGenerator.ts) · [`ReciboPreviewModal.tsx`](./src/components/receipt/ReciboPreviewModal.tsx) |
| Ajustes | [`/perfil`](./src/app/perfil/page.tsx) · [`/admin`](./src/app/admin/page.tsx) |

---

## 1. Aplicar el SQL

Supabase → SQL Editor → `supabase/sql/fase5-identidad-negocio.sql` → Run.
Es **aditivo e idempotente**. Requiere Fases 1, 2.1, 3 y 4 aplicadas.

Hace tres cosas:

1. `alter table public.negocios add column if not exists logo_url text;`
   (data URL comprimida o URL de Storage).
2. **Backfill** idempotente: copia `profiles.foto_url` del **dueño** a
   `negocios.logo_url` donde falte. Se puede repetir con
   `select public.f5_backfill_logos();` (función interna, sin permiso de API).
3. **Catálogo público**: `catalogo_negocio_json` usa
   `coalesce(negocios.logo_url, profiles.foto_url del dueño)`, así la vidriera
   sigue funcionando aunque el negocio todavía no tenga logo propio.

No agrega ni afloja políticas: la política de Fase 1
`mt_negocios_update_admin` (`USING`/`WITH CHECK` = `es_admin_negocio(id)`) es la
que impide que empleadas y revendedoras editen el negocio. El script **verifica**
que exista y aborta si no.

---

## 2. Datos centralizados en el contexto

Al resolver el acceso, la app consulta:

```sql
select id, negocio_id, rol, activo,
       negocios(nombre_negocio, slug, telefono, logo_url)
  from miembros_negocio
 where usuario_id = <uid> and activo
```

Si la columna todavía no existe (Fase 5 sin aplicar), reintenta sin `logo_url`
y, si hace falta, sin `slug/telefono`: la app nunca se rompe por una migración
pendiente.

`useAcceso()` expone:

```ts
const { negocio } = useAcceso();
// negocio = { id, nombre, telefono, slug, logoUrl }
```

y mantiene los atajos viejos (`negocio.nombreNegocio` → `negocioId`,
`nombreNegocio`, `telefono`, `slug`). El último acceso bueno se cachea con
`logoUrl`, así la cabecera también se ve bien offline.

---

## 3. Cómo se aplica la identidad

### Cabecera y riel

- Móvil (`AppHeader`) y escritorio (`RailNav`) muestran **`negocio.nombre`** y
  `NegocioAvatar`: si hay `logoUrl`, la imagen; si no, las iniciales del negocio
  (`PM`, `BN`, …). El subtítulo del riel sigue mostrando negocio · rol.
- El botón de perfil usa el avatar del negocio (nunca la foto personal).
- En el panel de soporte (superadmin, sin negocio) se muestra "Panel de soporte".

### Comprobantes

- `ReciboPreviewModal` completa el comprobante con `negocio.nombre`,
  `negocio.telefono` y `negocio.logoUrl`.
- `generarImagenRecibo` vuelve a aplicar la identidad del negocio como última
  barrera: aunque una pantalla pase la foto de la empleada, el ticket sale con
  el logo del negocio. Sin logo, usa el **monograma con las iniciales del
  negocio**, no la foto de nadie.
- El texto que se comparte por WhatsApp también se firma con el nombre del
  negocio (`mensajeReciboTexto`).

### Edición (seguridad)

- `/perfil`: la sección **Identidad del negocio** tiene nombre, teléfono y logo.
  - `admin`/dueña: campos editables, puede subir/quitar logo y guardar. Se
    escribe en `negocios` con `actualizarNegocio` y luego se refresca el acceso.
  - `empleado`/`revendedor`: los mismos datos en **solo lectura** y el texto
    "Solo la dueña puede editar…". No hay botón de logo.
- `/admin` (solo dueña): "Datos del negocio" también guarda en `negocios`.
- Si alguien sin permiso llama igual a la API, RLS devuelve **0 filas**;
  `actualizarNegocio` lo traduce a `motivo: "sin_permiso"` con mensaje claro.
  Nunca se simula un guardado exitoso.

La identidad personal (foto, email, dirección) sigue siendo de cada persona,
pero **no** se imprime en los comprobantes.

---

## 4. Probar

```powershell
# SQL (PostgreSQL 17 aislado)
.\.pgtest\pg.ps1 reset -Name mt_id
.\.pgtest\pg.ps1 exec -File supabase\tests\local\00_bootstrap.sql -Name mt_id
.\.pgtest\pg.ps1 exec -File schema.sql -Name mt_id
.\.pgtest\pg.ps1 exec -File supabase\tests\local\01_seed_datos.sql -Name mt_id
.\.pgtest\pg.ps1 exec -File supabase\sql\multi-tenant-fase1.sql -Name mt_id
.\.pgtest\pg.ps1 exec -File supabase\sql\fase2-1-catalogo-publico.sql -Name mt_id
.\.pgtest\pg.ps1 exec -File supabase\sql\fase3-equipo-invitaciones.sql -Name mt_id
.\.pgtest\pg.ps1 exec -File supabase\sql\fase4-suscripciones.sql -Name mt_id
.\.pgtest\pg.ps1 exec -File supabase\sql\fase5-identidad-negocio.sql -Name mt_id
.\.pgtest\pg.ps1 exec -File supabase\sql\fase5-identidad-negocio.sql -Name mt_id
.\.pgtest\pg.ps1 exec -File supabase\tests\local\70_identidad_negocio.sql -Name mt_id

# Código
npx tsc --noEmit
npm test
npm run build
```

El test 70 (34 aserciones) simula **admin, empleada, revendedora, superadmin y
anon** y comprueba:

- logo del negocio > foto del dueño > null (nunca la de la empleada);
- la dueña actualiza nombre/teléfono/logo (1 fila);
- empleada y revendedora obtienen **0 filas** y nada cambia, tampoco `dueno_id`;
- la empleada **sí lee** el negocio y su logo (cabecera);
- anon no lee `negocios` pero el catálogo público devuelve el logo;
- el superadmin lee para soporte pero no edita la identidad;
- el catálogo no expone `pin_contabilidad` ni `user_id`.

En la app, para probar "como revendedora": iniciá sesión con la cuenta invitada,
abrí `/perfil` → la identidad se ve en solo lectura; generá un cobro y verificá
que el ticket muestra el logo y el teléfono de Paula. En DevTools, un
`PATCH /rest/v1/negocios` con la sesión de la revendedora devuelve 0 filas.

---

## 5. Límites conocidos (Fase 5.1)

- El logo se guarda como **data URL comprimida** en `negocios.logo_url`
  (la app ya comprime a ~unos cientos de KB). Para muchos negocios conviene
  moverlo a Supabase Storage y guardar solo la URL pública.
- El **slug** del catálogo no se edita desde esta pantalla (solo nombre,
  teléfono y logo).
- Cambiar el nombre no reescribe comprobantes ya generados/descargados: son
  imágenes estáticas.
- Si la Fase 5 no está aplicada, todo sigue funcionando en modo degradado: el
  logo cae al perfil del dueño en el catálogo y no se puede guardar el logo
  nuevo desde la app.
- Los negocios existentes reciben el logo del dueño en el backfill; si el dueño
  no tenía foto, queda sin logo hasta que suba uno.

## 6. Revertir (entorno de prueba)

```sql
drop function if exists public.f5_backfill_logos();
alter table public.negocios drop column if exists logo_url;
-- Restaurar catalogo_negocio_json de la Fase 2.1.
```

> En producción, restaurar el backup previo.
