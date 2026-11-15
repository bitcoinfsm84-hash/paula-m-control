# Reporte — Seed de catálogo y buscador

**Fecha:** 2026-11-14
**Alcance:** Fase 10 (catálogo e-commerce) + seed local de 20 productos y buscador.
**Entorno:** PostgreSQL 17 local (`.pgtest`) y build de Next.js. Los tests no se
ejecutan en producción.

---

## 1. Seed generado

📄 [`supabase/tests/local/86_seed_productos_catalogo.sql`](./supabase/tests/local/86_seed_productos_catalogo.sql)

| Métrica | Valor |
| --- | ---: |
| Productos insertados | **21** |
| Productos visibles (stock > 0) | **20** |
| Producto agotado (stock 0) | **1** |
| Categorías | **5** |
| SKU únicos (`COU-*`) | **21** |
| Fotos | 21 URLs Unsplash verticales `800×1000` (4:5) |

Distribución por categoría (productos del seed):

| Categoría | Productos | Stock |
| --- | ---: | --- |
| Ropa | 5 (incluye el agotado) | 0, 2, 3, 5, 8 |
| Accesorios | 4 | 1, 6, 7, 12 |
| Perfumes | 4 | 2, 4, 9, 15 |
| Calzado | 4 | 1, 4, 6, 10 |
| Hogar | 4 | 2, 3, 5, 14 |

- Precios entre $18.500 y $124.000, costos cargados para margen.
- SKU: `COU-ROP-001`, `COU-ACC-001`, `COU-PER-001`, `COU-CAL-001`, `COU-HOG-001`, etc.
- El producto agotado es `COU-ROP-005` / `e0000000-…-021`.
- Idempotente (`on conflict (id) do nothing`); no borra datos.

### Verificación SQL

`102_seed_catalogo.sql` — **11/11 aserciones**:

- 21 productos, 20 con stock > 0, 1 con stock 0.
- 5 categorías, 21 SKU únicos.
- Las 21 imágenes son de `https://images.unsplash.com/photo-*` con `auto=format&fit=crop&w=800&h=1000&q=80`.
- Como `anon`, `catalogo_publico('paula-m-control')` devuelve los **20 visibles**.
- El producto agotado **no aparece** en el JSON.
- Un producto conserva su `codigo` y categoría en la RPC.
- Ningún producto del catálogo devuelve `stock_actual <= 0`.

> En el mismo negocio conviven los productos del seed base (Heladera, Licuadora,
> etc.). Para una demo limpia, usar una base local/staging recién migrada.

---

## 2. Buscador y filtros

[`src/components/catalogo/vidriera-catalogo.tsx`](./src/components/catalogo/vidriera-catalogo.tsx)
+ helpers puros en [`src/lib/catalogo.ts`](./src/lib/catalogo.ts):

- Barra de búsqueda **siempre visible**: filtra por **nombre, SKU (`codigo`) o categoría**.
- Case-insensitive y **sin acentos** (`Ámbar` se encuentra buscando `ambar`).
- Se combina con la píldora de categoría: buscar `aros` dentro de `Accesorios`.
- Botón de limpiar (X), `aria-label`, input `type=search`, 44 px.
- Contador accesible (`aria-live`) y estado “No encontramos productos con esa búsqueda”.
- La grilla mantiene 2 columnas en móvil, 3/4 en desktop, foto 4:5 `object-cover`,
  nombre a una línea, precio grande y SKU visible.

### Pruebas automáticas

| Test | Resultado |
| --- | --- |
| `buscarProductos` por nombre, SKU y categoría, con acentos | ✅ |
| `filtrarCatalogo` combinando búsqueda + categoría | ✅ |
| Filtro no muestra productos de otra categoría | ✅ |
| Vacío / sin coincidencias | ✅ |
| Seed: cantidades, categorías, fotos y SKU | ✅ |

Ejemplo esperado con 20 visibles:

- `?` + **Todas** → 20 productos.
- **Accesorios** → 4 productos.
- **Accesorios** + buscar `cartera` → `Cartera de cuero cognac` (1).
- Buscar `COU-PER` → 4 perfumes.
- Buscar `ambar` → `Perfume Ámbar 50 ml` (el filtro es nombre/SKU/categoría, no descripción).
- Buscar `vestido` + **Ropa** → vestido midi (y el agotado no aparece).

> El filtro no busca en la descripción; sí en nombre, SKU y categoría, como se pidió.

---

## 3. Links individuales y mensaje de WhatsApp

Para el vestido midi (seed):

```
https://TU-APP/catalogo/couture-boutique/e0000000-0000-4000-8000-000000000001
```

Mensaje de “Comprar por WhatsApp”:

```
¡Hola! Vi este producto en tu catálogo y me interesa: Vestido midi de satén (COU-ROP-001). Precio: $ 88.900. Link: https://TU-APP/catalogo/couture-boutique/e0000000-0000-4000-8000-000000000001
```

Con `?ref=Ana` agrega al final: `Me lo recomendó Ana.`

- El link del mensaje es la URL canónica (sin `ref`); el `ref` viaja en el texto y
  en el link de vuelta al catálogo.
- Probado con `tests/catalogo.test.ts` (mensaje exacto con/sin SKU y con `ref`) y
  smoke con el mock local para el href.

## 4. Open Graph

`generateMetadata` de la ficha produce:

- `og:title` con nombre + precio.
- `og:description` con precio + `Código <SKU>` + descripción.
- `og:image` con la foto del producto (en el seed, URLs Unsplash absolutas y
  accesibles), fallback al logo del negocio.
- `twitter:card`, canonical sin `?ref`.

Como las fotos del seed son `https://images.unsplash.com/...`, WhatsApp puede descargar
la imagen para la vista previa (requiere internet en el dispositivo que previsualiza).

---

## 5. Verificación técnica

| Chequeo | Resultado |
| --- | --- |
| `102_seed_catalogo.sql` | ✅ **11/11** |
| Tests unitarios (incluye seed y buscador) | ✅ **231/231** |
| `npx tsc --noEmit` | ✅ 0 errores |
| `npm run build` | ✅ 0 errores · 23 rutas |
| Catálogo público RPC (stock 0 oculto) | ✅ verificado |

---

## 6. Notas / límites

- El seed es para **local/staging**, no producción. Usa Unsplash; sin internet las
  fotos no cargan, pero el monograma de respaldo sigue funcionando.
- Si ya existen productos con los mismos SKU `COU-*`, el seed puede fallar por el
  índice único; usar una base limpia o cambiar los códigos.
- El buscador es del lado del cliente sobre el catálogo ya cargado (máximo 200 de
  la RPC); no consulta la base por tecla.
- Falta un E2E autenticado del panel; el catálogo público se probó con mock y
  tests puros.

## 7. Fix posterior de imágenes externas

Las fotos de Picsum pueden estar bloqueadas en algunas redes/hotlinks. El seed
ahora usa **Unsplash**; además se agregó una cadena de tres intentos en `ImagenConRespaldo`:

1. `next/image` con el optimizador de Vercel (remotePatterns para
   `picsum.photos`, `fastly.picsum.photos` e `images.unsplash.com`).
2. `<img>` nativo con `referrerPolicy="no-referrer"`.
3. Proxy same-origin `/api/imagen-remota?url=...` (solo esos hosts).
4. Monograma como último recurso.

`next.config.mjs` declara los dominios y el proxy valida protocolo HTTPS + host
permitido (sin SSRF a URLs arbitrarias). El seed y la demo usan Unsplash; si una
red bloquea el CDN, el proxy de Vercel descarga la foto server-side.

## 8. Cómo correr

```powershell
.\.pgtest\pg.ps1 reset -Name mt_seed
# bootstrap → schema → seed base → fases 1..10.1 → seed de 20 productos
.\.pgtest\pg.ps1 exec -File supabase\tests\local\86_seed_productos_catalogo.sql -Name mt_seed
.\.pgtest\pg.ps1 exec -File supabase\tests\local\102_seed_catalogo.sql -Name mt_seed

npx tsc --noEmit
npm test
npm run build
```
