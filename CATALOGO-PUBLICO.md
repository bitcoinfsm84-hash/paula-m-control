# Catálogo Público (Fase 2.1)

Un link para mandar por WhatsApp. La clienta lo abre **sin cuenta** y ve la
vidriera del negocio; cada producto tiene un botón para consultarte por
WhatsApp con el mensaje ya escrito.

- Catálogo: `/catalogo/<slug>` (ej. `/catalogo/couture-boutique`)
- Ficha: `/catalogo/<slug>/<producto_id>`

| Pieza | Archivo |
| --- | --- |
| SQL aditivo | [`supabase/sql/fase2-1-catalogo-publico.sql`](./supabase/sql/fase2-1-catalogo-publico.sql) |
| Migración formal (idéntica) | [`supabase/migrations/20261116000000_catalogo_publico.sql`](./supabase/migrations/20261116000000_catalogo_publico.sql) |
| Rutas públicas | [`src/app/catalogo/`](./src/app/catalogo) |
| Componentes de la vidriera | [`src/components/catalogo/`](./src/components/catalogo) |
| Links/mensajes de WhatsApp (puros) | [`src/lib/catalogo.ts`](./src/lib/catalogo.ts) |
| Lectura pública (RPC) | [`src/lib/catalogoNube.ts`](./src/lib/catalogoNube.ts) |
| Verificación SQL (89 aserciones) | [`supabase/tests/local/40_catalogo_publico.sql`](./supabase/tests/local/40_catalogo_publico.sql) |

---

## 1. Aplicar el SQL

Supabase → SQL Editor → pegar **todo** `fase2-1-catalogo-publico.sql` → Run.
Es idempotente y **aditivo** (no borra ni pisa datos). Requiere que la Fase 1
multi-tenant ya esté aplicada.

Qué agrega:

| Cambio | Detalle |
| --- | --- |
| `negocios.slug` | texto único, URL-safe (`couture-boutique`), generado del nombre por trigger. |
| `negocios.telefono` | teléfono que usan los botones de WhatsApp del catálogo. |
| `productos.descripcion` | texto libre para la ficha pública (opcional). |
| `public.slugify(text)` | minúsculas, sin acentos, guiones; máx. 60; nunca vacío. |
| `trg_negocios_slug` | completa el slug al crear el negocio y resuelve colisiones (`-2`, `-3`, …). |
| `catalogo_publico(p_slug)` | RPC pública: negocio + productos visibles (JSON). |
| `catalogo_producto_publico(p_slug, p_producto_id)` | RPC pública: ficha de un producto (JSON). |

Después de correrlo, el resultado muestra los slugs generados, que no queda
ningún negocio sin slug y cuántos productos publica cada uno.

### Slug: cómo se genera y cómo cambiarlo

Se genera solo desde `nombre_negocio` (el nombre comercial que ya usa la app).
Es **estable**: renombrar el negocio o tocar el PIN no lo cambia, así los links
compartidos no se rompen. Para fijar uno a mano (una sola vez), desde el SQL
Editor:

```sql
update public.negocios
   set slug = 'couture-boutique'
 where dueno_id = (select id from auth.users where lower(email) = lower('paula@gmail.com'));
-- El trigger lo normaliza (minúsculas, sin acentos) y, si ya existe, agrega -2.
```

### Teléfono: de dónde sale

La RPC usa `coalesce(negocios.telefono, profiles.telefono, usuarios.telefono)`.
El backfill inicial lo completa desde el perfil, y la app lo vuelve a empujar a
`negocios.telefono` cada vez que la dueña guarda el teléfono en Ajustes →
Datos del negocio (`/admin`) o en `/cuenta`. Si **no hay teléfono**, el catálogo
se ve igual pero **no se muestra ningún botón de WhatsApp** (para no ofrecer una
acción rota).

### Qué se publica

- Solo productos **activos y con stock** (`activo = true AND stock_actual > 0`),
  ordenados por categoría y nombre, máximo 200. Los agotados y los dados de baja
  no aparecen (si alguien entra a su ficha por un link viejo, ve el 404).
- Campos públicos de producto: nombre, categoría, descripción, precio de venta,
  stock y foto. **Nunca** costo, margen, `user_id` ni datos de clientes.
- Logo del negocio: la foto de perfil que ya se sube a `profiles.foto_url`. Si
  no hay, se muestran las iniciales en un cuadrado bordeado.

---

## 2. Seguridad

- Las tablas siguen cerradas para `anon` por RLS (0 filas en `negocios`,
  `productos`, `clientes`, etc.).
- El único acceso público son las dos RPC `SECURITY DEFINER`, con `search_path`
  fijo, revocadas de `PUBLIC` y otorgadas a `anon`/`authenticated`. Los helpers
  internos (`slugify`, backfill, armado de JSON) **no** son ejecutables por
  `anon` (devuelven 42501).
- Las RPC no exponen `pin_contabilidad`, `dueno_id`, `user_id`, costos ni
  clientes.
- El link es público para quien lo tenga: no hay contraseña. No lo compartas en
  redes abiertas si no querés que circule.

---

## 3. Cómo usarlo desde la app

- **`/cuenta` → Catálogo público**: botones “Ver mi catálogo público” y “Copiar
  link del catálogo” (copia la URL absoluta). También aparece en
  **`/admin` → Cuenta**.
- **`/productos`**: botón de WhatsApp en cada tarjeta que comparte
  `/catalogo/<slug>/<producto>` con un mensaje listo (`wa.me` sin destinatario:
  elegís la clienta). El botón “Catálogo público” del encabezado abre la
  vidriera. Agotados y sin slug no ofrecen compartir.
- **Descripción**: en “Nuevo/Editar producto” hay un campo *Descripción para el
  catálogo*. Si está vacío, la ficha usa un texto de respaldo (“Un producto de
  <categoría>…”) para no quedar en blanco.
- La empleada y la revendedora pueden compartir el mismo catálogo del negocio;
  no pueden editar el catálogo (siguen las reglas de la Fase 1).

---

## 4. Comportamiento en la vidriera

| Situación | Qué ve la clienta |
| --- | --- |
| Slug inexistente o negocio sin catálogo | 404 elegante con “Volver” (sin CTA al área privada, `noindex`). |
| Negocio existe pero no tiene productos visibles | “La vidriera está vacía por ahora” + WhatsApp si hay teléfono. |
| Producto sin foto | Monograma con iniciales sobre papel. |
| Foto rota / red lenta | Se cae al monograma en vez de dejar un hueco gris. |
| Stock 1–3 / 0 | Sello “Última unidad” / “Últimas N unidades” / “Agotado”. |
| Sin teléfono | Se ocultan todos los botones de WhatsApp. |
| Ficha de producto agotado, inactivo o de otro negocio | 404 elegante. |

También tiene metadata social: al pegar el link en WhatsApp, el preview muestra
nombre del negocio, descripción y la primera foto disponible (o el logo). El
404 no se indexa.

---

## 5. Probar sin tocar producción

SQL (PostgreSQL 17 local, cluster aislado del harness):

```powershell
.\.pgtest\pg.ps1 reset -Name mt_cat
.\.pgtest\pg.ps1 exec -File supabase\tests\local\00_bootstrap.sql -Name mt_cat
.\.pgtest\pg.ps1 exec -File schema.sql -Name mt_cat
.\.pgtest\pg.ps1 exec -File supabase\tests\local\01_seed_datos.sql -Name mt_cat
.\.pgtest\pg.ps1 exec -File supabase\sql\multi-tenant-fase1.sql -Name mt_cat
.\.pgtest\pg.ps1 exec -File supabase\sql\fase2-1-catalogo-publico.sql -Name mt_cat   # 2 veces
.\.pgtest\pg.ps1 exec -File supabase\tests\local\40_catalogo_publico.sql -Name mt_cat
```

Código:

```powershell
npm run typecheck
npm test
npm run build
```

---

## 6. Límites conocidos (Fase 2.2)

- No hay carrito, pedidos ni reservas de stock: la conversión es por WhatsApp.
- El slug se edita por SQL (no hay campo en Ajustes todavía).
- Si la RPC falla por un problema de red/Supabase, hoy se muestra el 404; una
  versión futura puede distinguir “no existe” de “no se pudo cargar” con reintento.
- Las fotos se sirven tal cual desde Storage (`<img>`); no hay optimización
  `next/image` porque el dominio de cada proyecto Supabase cambia por instalación.
- El catálogo no está en un sitemap ni tiene buscador/filtros.
- No hay analítica de visitas ni “productos vistos”.

## 7. Revertir (entorno de prueba)

```sql
drop function if exists public.catalogo_producto_publico(text, uuid);
drop function if exists public.catalogo_publico(text);
drop trigger if exists trg_negocios_slug on public.negocios;
drop function if exists public.f2_backfill_telefono_negocios();
drop function if exists public.slugify(text);
drop index if exists public.idx_negocios_slug;
alter table public.negocios drop column if exists slug;
alter table public.negocios drop column if exists telefono;
alter table public.productos drop column if exists descripcion;
```

En producción, lo correcto es restaurar el backup previo.

## 8. Fase 7 — grilla tipo Instagram, filtros y atribución

- **Grilla:** 2 columnas en celular, 3 en tablet y 4 en escritorio. Foto 4:5
  (`object-cover`, `loading=lazy`), nombre a **una línea** (truncado) y precio
  en negrita/grande. Los productos con `stock_actual = 0` no se muestran (la RPC
  ya los filtra y la grilla lo refuerza).
- **Stock:** con 1 unidad se muestra "¡Última unidad!" y con 2 "¡Últimas 2
  unidades!" en etiqueta roja/terracota. Con 3 o más no se muestra nada.
- **Filtros:** barra horizontal scrolleable arriba de la grilla ("Todas" +
  categorías cargadas). Filtra al instante en el cliente, sin recargar ni pedir
  la RPC de nuevo (`categoriasCatalogo`, `filtrarProductosPorCategoria`).
- **Ficha:** imagen grande con zoom a pantalla completa (click, X o Escape),
  botón gigante **"Comprar por WhatsApp"** y descripción.
- **Atribución:** si la URL trae `?ref=<nombre>`, el nombre viaja a los links de
  cada producto y al mensaje de WhatsApp ("Me lo recomendó …"), para que la
  dueña sepa a quién pagarle la comisión. Se limpia y limita a 60 caracteres.
