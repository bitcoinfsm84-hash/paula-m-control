# Reporte de QA en producción — Paula M control

- **URL:** https://paula-m-control-app.vercel.app
- **Fecha:** 12/11/2026, ~06:50–07:10 (America/Buenos_Aires)
- **Navegador:** navegador integrado (Chromium headless), viewport 1280×800
- **Rol simulado:** dueña del negocio / clienta nueva
- **Datos creados:** 2 productos, 1 clienta, 1 venta de 3 cuotas, 1 cobro
- **Supabase:** el proyecto está configurado (la app muestra “Supabase configurado” y “Con conexión”), pero **no pude completar el login** (ver bloqueante de registro). Por eso los datos de negocio de esta prueba quedaron **solo en IndexedDB local**, no en Supabase.

---

## Resumen ejecutivo

La app **abre, calcula y cobra correctamente** en el flujo principal. La creación de productos, clienta, venta a crédito, cobro y recibo funciona; el stock y la deuda se actualizan bien. Las validaciones de **sobrepago** y **venta por encima del stock** también funcionan.

El problema más importante es de **onboarding/producto**: el registro exige confirmar el correo, no hay botón para reenviar el correo y, tras varios intentos, Supabase aplicó un rate limit con un mensaje que dice “esperá un minuto”, pero seguía bloqueado después de 70 segundos. No pude entrar a una cuenta real para validar la sincronización con la nube.

Además, después de registrar una venta, **el Radar del Día queda vacío** porque la primera cuota se programa a 7 días. La usuaria que espera “cobrar la primera cuota desde el Radar” no la encuentra; hay que ir a la ficha de la clienta. Es una fricción de flujo, no un error de cálculo.

---

## 1. Registro y onboarding

### Lo que probé

1. Abrí `/login`, pestaña **Crear cuenta**.
2. Intenté registrarme con `paula_test@correo.com / Test1234`.
3. La app respondió: “Cuenta creada. Te enviamos un correo para confirmarla… Después volvé acá para ingresar.”
4. Como no tengo acceso a ese correo, intenté con un buzón temporal propio (Guerrilla Mail). La app volvió a pedir confirmación.
5. Tras varios intentos, apareció: **“Hubo demasiados intentos seguidos. Esperá un minuto y probá otra vez.”**
6. Esperé 70 segundos y el error seguía; no hay contador ni botón de reenvío.
7. No pude iniciar sesión ni llegar a una cuenta autenticada.

### Resultado

- La protección de **confirmar email** es correcta desde seguridad.
- Pero para producción es **fricción crítica**:
  - no hay **“Reenviar correo”**;
  - no hay **recuperar contraseña**;
  - el mensaje de rate limit no dice cuánto falta ni cómo destrabar;
  - el usuario queda en la pantalla de login sin un camino claro.
- Para la dueña real conviene:
  - crear su usuario desde **Supabase → Authentication → Users → Add user** con **Auto Confirm User**;
  - o configurar SMTP propio y desactivar el registro público;
  - agregar “Reenviar confirmación” y “Olvidé mi contraseña” en la app.

### Onboarding después del login (no verificado)

No pude comprobar si después de autenticarse la app lleva al Radar en $0. **Sin login**, el Radar abre en $0 y muestra un estado vacío correcto (“Día cerrado”, 0 cuotas). No hay demo precargada.

---

## 2. Flujo de negocio

### Creación de productos

| Producto | Precio | Stock inicial | Resultado |
|---|---:|---:|---|
| Cartera Cuero | $15.000 | 3 | OK |
| Pantalón Jean | $20.000 | 2 | OK |

- El formulario calcula margen y ganancia por unidad.
- La lista actualiza y marca “stock bajo” para ambos (umbral actual: 3 o menos). Para un negocio chico puede ser ruidoso, pero no es un error.
- La categoría quedó en “Ropa” porque no la cambié; no probé el selector.

### Creación de clienta

- **Marta Test**, teléfono `11 5555 0101`, dirección `Calle Falsa 123`.
- Se guardó y apareció en la libreta con deuda $0.
- Los links de WhatsApp se generaron como `https://wa.me/5491155550101`, es decir, **la normalización a 549 funciona** en producción.
- El teléfono se muestra como `11 5555-0101`; el `tel:` también usa `5491155550101`.

### Venta a crédito

- Clienta: Marta Test.
- Producto: 1 × Cartera Cuero ($15.000).
- Plan: 3 cuotas semanales, sin recargo.
- Resultado: **3 cuotas de $5.000**, primera con vencimiento **19/11** (7 días después).
- La venta aparece en `/ventas` con saldo $15.000 y estado “En cobro”.
- El stock pasó de **3 → 2**.
- La deuda de Marta pasó de **$0 → $15.000**.

### Radar del Día y cobro

- El Radar muestra **$0 a cobrar hoy** y **0 cuotas**, porque la primera cuota vence en 7 días.
- No se puede cobrar la primera cuota desde el Radar en este escenario. **Fricción de flujo**: la venta se registra hoy, pero el primer cobro no aparece hasta la próxima semana.
- Cobré la cuota 1 desde la ficha de la clienta:
  - modal con saldo $5.000 y monto precargado;
  - validación de sobrepago (ver pruebas de estrés);
  - cobro registrado;
  - recibo: pagado $5.000, saldo de cuota $0, deuda del crédito $10.000;
  - historial de pagos con opción “Anular”.
- **Recibo:** el modal se genera correctamente con los importes y datos. El botón “Descargar comprobante” no produjo un archivo visible en la carpeta de descargas del entorno headless; no pude verificar el PNG final. “Enviar por WhatsApp” no se probó para no abrir una conversación externa.

### Verificación posterior

| Comprobación | Resultado |
|---|---|
| Stock de Cartera Cuero | 3 → 2 ✅ |
| Deuda de Marta | $15.000 → $10.000 ✅ |
| Cuota 1 | Pagada / cobrada ✅ |
| Progreso venta | 1 de 3 ✅ |
| Historial | 1 pago, anulable ✅ |
| Balance / Admin | Cobrado hoy $5.000; cartera $10.000 ✅ |

---

## 3. Pruebas de estrés y bordes

### 3.1 Cobrar más que el saldo

- Abrí el cobro de la cuota de $5.000.
- Ingresé **$6.000**.
- Resultado: input marcado inválido, mensaje **“El saldo de la cuota es $5.000.”** y botón **“Registrar cobro de $6.000” deshabilitado**.
- **✅ Funciona.** No permite sobrepagar.

### 3.2 Venta sin stock

- Con Cartera Cuero en stock 2, agregué 2 unidades a una nueva venta.
- Al intentar agregar una tercera, el botón quedó deshabilitado con **“No queda más stock de Cartera Cuero”**.
- **✅ Funciona.** La UI impide superar el stock disponible. No llegué a confirmar una venta sin stock; el guardado se bloquea antes.

### 3.3 Otros bordes observados

- **Badge de sincronización sin sesión:** mientras no hay login, el header muestra **“2 por enviar”, “8 por enviar”, “10 por enviar”**. Son operaciones locales en cola, pero la app está configurada con Supabase y **no hay sesión**; el texto sugiere que se están enviando a la nube cuando en realidad no pueden subir. Debería decir “Local / Sin sesión” o pedir login.
- **“Sin conexión” transitorio:** en la primera carga de `/login`, el estado mostró “Sin conexión” y después “Con conexión”. Parece un estado inicial/hidratación, no una caída real. Es un parpadeo menor.
- **Rate limit de registro:** el mensaje “esperá un minuto” no se cumplió; después de 70 s seguía bloqueado. Es un problema de UX de Supabase/registro.
- **Cierre de caja:** no existe. No hay pantalla ni tabla de cierre/arqueo; el Balance es informativo.
- **Gastos:** la app no tiene tabla ni módulo de gastos.

---

## 4. Errores de consola

**No pude inspeccionar la consola del navegador** con el navegador integrado: no expone DevTools/console y el Chromium headless usa `--remote-debugging-pipe`, no un puerto CDP accesible.

Lo que sí observé:

- No apareció ningún overlay de error de Next.js.
- No hubo pantallas rotas ni errores visibles de Supabase.
- El único error mostrado por la UI fue el rate limit del registro.
- No vi errores de hidratación visibles; el parpadeo “Sin conexión” podría ser un estado inicial, no un hydration error confirmado.

**Recomendación:** agregar Sentry (o similar) y ejecutar una pasada con DevTools/Playwright capturando `console.error` y `pageerror`; no se puede afirmar “cero errores de consola” sin esa medición.

---

## 5. Velocidad de carga y sincronización

### Velocidad

- La app abre con un skeleton breve y luego muestra los datos.
- En las pantallas ya cargadas, las operaciones locales (crear producto, clienta, venta, cobro) se sienten instantáneas.
- La primera carga de `/login` mostró un estado de conexión incorrecto por un instante, luego se corrigió.
- No medí Lighthouse ni Core Web Vitals; no puedo afirmar que sea “óptima” sin números.

### Sincronización con la nube

- **No verificada end-to-end** por el bloqueo de registro.
- El código de sync fue revisado en la sesión anterior y se corrigieron disparadores automáticos, reintentos y recuperación de cola; pero en esta prueba **no hubo sesión**, así que los 10 “por enviar” son solo locales.
- La sincronización real (login, push, pull, segundo dispositivo, offline→online) queda pendiente de una cuenta autenticada.
- El badge “por enviar” sin sesión es un bug de comunicación que puede confundir a la dueña.

---

## 6. Bugs y fricciones (priorizados)

### P1 — Antes de entregar

1. **Onboarding bloqueado por confirmación de email sin reenvío.**
   - No hay “Reenviar correo”.
   - No hay “Recuperar contraseña”.
   - El rate limit no da un camino claro.
   - Para producción: usuario dueña auto-confirmado o SMTP propio; agregar reenvío y recuperación.

2. **El Radar queda vacío después de una venta.**
   - La primera cuota se programa a 7 días (semanal).
   - La usuaria no puede “cobrar la primera cuota desde el Radar” el mismo día.
   - Opciones: permitir elegir la fecha de la primera cuota, permitir “cobrar hoy” al confirmar la venta, o explicar claramente “la primera cuota vence el 19/11”.

3. **Badge “N por enviar” sin sesión.**
   - Con Supabase configurado pero sin login, muestra operaciones pendientes como si fueran a subir.
   - Debería mostrar “Local / Sin sesión” y un CTA para ingresar.

4. **Cierre de caja no implementado.**
   - Si la clienta final espera un cierre diario/arqueo, falta.
   - El Balance muestra cobrado hoy/mes, pero no un cierre bloqueado.

### P2 — Mejoras

5. **Flash “Sin conexión” al abrir login.**
6. **“Stock bajo” con stock 2/3**: puede ser demasiado sensible; revisar umbral.
7. **Descarga de recibo no verificada** en headless; agregar feedback visible (“Comprobante descargado”) y probar en móvil real.
8. **No hay acción “reintentar” visible** para el rate limit de registro.
9. **No hay roles/PIN** para empleadas; un solo dueño.

---

## 7. Lo que funcionó perfecto

- La app abre y muestra el **Radar en $0** sin datos demo.
- Crear clienta con validaciones y normalización de teléfono.
- Crear productos con stock, costo, precio y margen.
- Calcular una venta en 3 cuotas semanales sin recargo.
- Descontar stock al confirmar.
- Actualizar deuda y progreso de la venta.
- Cobrar una cuota y generar el recibo con los saldos correctos.
- Impedir sobrepagos.
- Impedir agregar más unidades que el stock.
- Links de WhatsApp con `549`.
- Diseño visual consistente, buen contraste y jerarquía; el modal de recibo se ve claro.

---

## 8. Recomendaciones críticas antes de la entrega

1. **Resolver el onboarding real**:
   - Crear la cuenta de la dueña auto-confirmada en Supabase.
   - Configurar SMTP propio o desactivar registro público.
   - Agregar “Reenviar confirmación” y “Olvidé mi contraseña”.
2. **Definir la regla de la primera cuota** y hacerla visible en el paso 3 de la venta.
3. **Corregir el badge de sincronización sin sesión** para no prometer subida a la nube.
4. **Implementar Cierre de caja** si es requisito del negocio.
5. **Hacer el QA autenticado real**: login, push/pull, segundo dispositivo, offline→online.
6. **Probar en móvil real** (390–430 px) y con teclado abierto.
7. **Agregar monitoreo de errores** (Sentry/LogRocket) y capturar `console.error`/`pageerror` en E2E.
8. **Limpiar los usuarios de prueba** de Supabase Auth (ver abajo).

---

## 9. Datos de prueba y limpieza

### Datos de negocio

Esta prueba **no llegó a autenticarse**, por lo que **no se subieron clientes/ventas/pagos a Supabase**. Los datos (Marta Test, Cartera Cuero, Pantalón Jean, venta, pago) están **solo en el IndexedDB del navegador de QA**.

- No es necesario truncar tablas de negocio por esta prueba en particular.
- Igual conviene correr [`supabase/sql/limpiar_datos.sql`](supabase/sql/limpiar_datos.sql) si hay demo/datos viejos.
- Para limpiar el navegador de QA: borrar datos del sitio; no afecta tu navegador personal.

### Usuarios de Auth creados/intentados

Intenté registrar estas cuentas; pueden existir como **usuarios no confirmados** en Supabase Auth:

- `paula_test@correo.com`
- `paula.qa.1794477241@fldubai.com`
- `paula.qa.1794477267@fldubai.com`
- `xviyphyi@guerrillamailblock.com` (puede no haberse creado por rate limit)

**Acción manual:** Supabase → Authentication → Users → eliminar esos usuarios de prueba. El SQL de limpieza **no borra auth.users**.

---

## 10. Evidencia

- Recibo en pantalla: [`docs/qa-recibo-produccion.png`](docs/qa-recibo-produccion.png).
- No se adjuntan capturas de consola porque no fue posible acceder a ella con el navegador integrado.
