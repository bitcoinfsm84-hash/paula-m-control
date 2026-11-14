# Auditoría técnica — Paula M control

**Fecha:** 14 nov 2026
**Alcance:** comprobantes, multiusuario, perfil, catálogo/pagos y legal.
**Estado:** compilación combinada OK (sesión paralela). Typecheck limpio.

---

## 1. Generación de comprobantes (causa raíz corregida)

El generador fallaba porque `crearHTML` devolvía un documento completo
(`<!DOCTYPE html><html><head>…`) y se inyectaba con `innerHTML`. El navegador
deja `<meta>` y `<style>` como hermanos del `<div>` visible, así que
`firstElementChild` era un `<meta>` invisible (0×0 px) y html2canvas generaba
un PNG vacío.

**Solución:** se captura el nodo por `id` (`#pm-receipt`), nunca por
`firstElementChild`; se valida que el canvas mida más de 2×2 px; se esperan las
imágenes (foto de perfil) antes de capturar.

Verificado: 4 tipos a 1500 px de ancho, 195–261 KB.

## 2. Temas de comprobante

Tres diseños seleccionables en el modal, persistidos en `localStorage`
(`pm-recibo-tema`):

| Tema | Paleta | Tipografía |
|------|--------|------------|
| Elegante | crema, blanco y dorado | serif |
| Noir | verde profundo y oro | serif |
| Tinta | papel, blanco y verde | sans |

Definidos en `TEMAS_RECIBO` (`src/lib/receiptGenerator.ts`). Evidencia:
`auditoria/temas-comprobante.png`.

## 3. Multiusuario

Cada cuenta usa su propia base IndexedDB:

| Situación | Base | `user_id` |
|-----------|------|-----------|
| Sin sesión | `CrediControlDB` | `local-user` |
| Con sesión | `CrediControlDB_<uid>` | uid de Supabase |

- `src/lib/session.ts`: cuenta activa, nombre de base y reclamo del modo invitado.
- `src/db/dexie.ts`: conexión por cuenta; `crearConexionDb()` para migrar.
- `src/components/auth/SessionGuard.tsx`: alinea sesión/base, recarga al cambiar
  de cuenta, escucha otras pestañas y sincroniza una vez por pestaña.
- `src/lib/migracionLocal.ts`: la primera cuenta importa los datos invitados y
  vacía esa base para que otra cuenta no los vea.

Prueba de aislamiento (cambio de cuenta en el navegador):

| Paso | Base | Clientes |
|------|------|----------|
| Invitado | `CrediControlDB` | 1 |
| Cuenta A | `CrediControlDB_test-a` | 0 → 1 |
| Cuenta B | `CrediControlDB_test-b` | **0** |
| Cuenta A | `CrediControlDB_test-a` | 1 |
| Invitado | `CrediControlDB` | 1 (intacto) |

## 4. Acceso: solo con Google

Por decisión de producto, **todas las cuentas entran con Google**.

- `/login`: único acceso (Google OAuth).
- `/registro`: redirige a `/login` (se conserva por enlaces viejos).
- `middleware.ts` + `AuthGate` + `authRoutes.ts`: rutas privadas exigen sesión.
- El registro por teléfono quedó deshabilitado. Los helpers
  `src/lib/supabase/authTelefono.ts` y `src/lib/telefono.ts` fueron eliminados.

## 5. Perfil con foto y datos

- `/perfil`: foto (JPEG 360 px comprimido), nombre, email, dirección, negocio y
  teléfono de contacto.
- Acceso desde el avatar de la cabecera y el riel de escritorio.
- Guardado en la configuración local de cada cuenta (base por usuario).
- **Sincronización en la nube:** al guardar se sube a `profiles` y al iniciar
  sesión en otro equipo se baja la copia más nueva (`contacto_email`,
  `perfil_direccion`, `foto_url`). Requiere correr
  `supabase/migrations/20261114010000_perfil_nube.sql` (o el bloque de
  `schema.sql`). Si el SQL no está aplicado, la app sigue funcionando en local.
- Los comprobantes muestran la **foto** en el círculo superior y, en el pie,
  negocio, vendedor/a, teléfono, email y dirección.
- `ReciboPreviewModal` y `RegistrarPagoModal` inyectan estos datos en todos los
  comprobantes.

## 6. Botones agregados

- **Productos disponibles:** “Compartir catálogo” en `/productos` genera una
  tarjeta con los productos activos, precio y stock.
- **Estado de cuenta por cliente:** botón existente en la ficha.
- **Pagos realizados:** “Enviar pagos” en el historial del cliente genera un
  resumen con fecha, monto, método y cuota.
- **Editar clientes:** botón “Editar” en la ficha + modal con nombre, teléfono,
  dirección y notas (`actualizarClienteLocal`).
- **Editar productos:** ya existía en el catálogo.

## 7. Legal

- `/terminos` y `/aviso-legal` con versión `2026-11-14`.
- Checkbox de aceptación en el alta y links en el pie de todas las pantallas.
- `src/lib/legal.ts`: **completar domicilio, CUIT y correo real** antes de
  publicar. Son borradores; conviene revisión profesional.

## 8. Responsive y PWA

Probado a 320 px y 374 px: `/`, `/clientes`, `/clientes/[id]`, `/ventas`,
`/ventas/nueva`, `/admin` y el modal de comprobante **sin scroll horizontal**.
Bottom nav de 56 px, safe areas y `viewportFit: cover`.

Hallazgo menor: a 320 px los tabs de filtro requieren swipe (scroll interno, no
overflow del documento). Mejora opcional: degradado/`scroll-snap`.

## 9. Verificación

- `npm run typecheck` ✅.
- Build combinado ✅ (compilado por la sesión paralela; no se corrió otro build
  para no pisar `.next`).
- Aislamiento multiusuario probado con cambio de cuenta (tabla de arriba).
- Producción sirve `/terminos`, `/aviso-legal` y el acceso Google.

## 10. Pendientes

1. **SQL del perfil:** correr `supabase/migrations/20261114010000_perfil_nube.sql`
   en Supabase para habilitar la sincronización de foto/datos. Sin eso, el
   perfil sigue guardándose solo en el dispositivo.
2. **Legal:** completar domicilio, CUIT y correo real en `src/lib/legal.ts`.
3. **Commit:** los cambios nuevos ya están en el árbol local; commitear/pushear.
4. **Hecho:** helpers de teléfono eliminados; perfil con sincronización en la nube
   implementado.
