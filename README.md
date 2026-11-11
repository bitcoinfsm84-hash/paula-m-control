# 📱 CrediControl - PWA Mobile-First de Créditos y Cobranzas

CrediControl es una **Progressive Web App (PWA)** mobile-first y offline-first diseñada para reemplazar por completo el cuaderno físico de cobranzas y ventas a crédito (ropa, cosméticos, calzado, etc.). Permite gestionar clientes, catálogo de productos con control de stock, planes de cuotas flexibles, tablero de cobranzas del día (**"Radar del Día"**) y recibos digitales para WhatsApp.

---

## 🛠️ Stack Tecnológico

- **Frontend:** Next.js 15+ (App Router), React 19, TypeScript.
- **Estilos & UI:** Tailwind CSS, Shadcn UI, Lucide Icons.
- **Backend & Base de Datos:** [Supabase](https://supabase.com) (PostgreSQL 15+, Auth JWT, Storage para fotos).
- **Seguridad:** Row Level Security (RLS) habilitada en el 100% de las tablas (`auth.uid() = user_id`).
- **Persistencia Offline:** IndexedDB con **Dexie.js** (sincronización en segundo plano, UI zero-blocking).
- **PWA:** Manifest.json y Service Worker para instalación en pantalla de inicio.
- **Despliegue:** [Vercel](https://vercel.com) conectado a GitHub.

---

## 📂 Estructura del Proyecto

```plaintext
app-de-deudas/
├── schema.sql                       # Script SQL completo para el SQL Editor de Supabase
├── .env.example                     # Plantilla de variables de entorno
├── next.config.mjs                  # Configuración de Next.js y permisos de Storage
├── tailwind.config.ts               # Paleta de colores e identidades visuales
├── public/
│   └── manifest.json                # Configuración de PWA (instalable en móviles)
├── supabase/
│   └── migrations/
│       └── 20261111000000_initial_schema.sql # Migración inicial con RLS y Storage
└── src/
    ├── app/
    │   ├── layout.tsx               # Layout raíz mobile-first con PWA Head
    │   ├── page.tsx                 # "Radar del Día" (Cobranzas de hoy y métricas)
    │   ├── clientes/
    │   │   ├── page.tsx             # Directorio de clientas con saldo deudor
    │   │   └── [id]/page.tsx        # Ficha de clienta e historial de cuotas
    │   ├── productos/
    │   │   └── page.tsx             # Catálogo de productos e inventario
    │   ├── ventas/
    │   │   ├── page.tsx             # Listado de ventas a crédito
    │   │   └── nueva/page.tsx       # Simulador y alta de venta a crédito
    │   └── login/
    │       └── page.tsx             # Pantalla de acceso para la dueña
    ├── components/
    │   ├── layout/
    │   │   ├── AppHeader.tsx        # Cabecera mobile con estado de conexión
    │   │   ├── BottomNav.tsx        # Barra de navegación ergonómica inferior
    │   │   └── MobileContainer.tsx  # Contenedor centrado para móviles
    │   └── ui/                      # Componentes base (Button, Card, Badge, Input)
    ├── lib/
    │   └── utils.ts                 # Formateo de moneda y fechas
    └── types/
        └── models.ts                # Interfaces TypeScript del dominio
```

---

## 🚀 Guía de Configuración Paso a Paso

### 1. Requisitos Previos
- Node.js versión 18+ o superior (probado en Node v24).
- Cuenta gratuita en [Supabase](https://supabase.com).
- Cuenta en [GitHub](https://github.com) y [Vercel](https://vercel.com).

---

### 2. Configurar la Base de Datos en Supabase

1. Inicia sesión en [Supabase Dashboard](https://supabase.com/dashboard) y presiona **"New Project"**.
2. Asigna un nombre (ej. `credicontrol-db`) y una contraseña segura para la base de datos.
3. Ve a la pestaña **SQL Editor** en el menú lateral izquierdo.
4. Haz clic en **"New query"**, copia todo el contenido del archivo [`schema.sql`](./schema.sql) y pégalo allí.
5. Presiona **"Run"** (o presiona `Ctrl + Enter`).
   - Esto creará automáticamente:
     - Tabla `profiles` con trigger al registrarse.
     - Tablas `clientes`, `productos`, `ventas`, `venta_items`, `cuotas`, `pagos`.
     - Índices de alto rendimiento para el Radar del Día.
     - Row Level Security (RLS) en todas las tablas con políticas `auth.uid() = user_id`.
     - Bucket público en Supabase Storage llamado `productos` para las fotos.
6. Ve a **Project Settings -> API** y copia:
   - **Project URL**
   - **Project API Keys -> `anon` / `public`**

---

### 3. Configuración del Entorno Local

1. En la raíz del proyecto, copia el archivo de plantilla:
   ```bash
   cp .env.example .env.local
   ```
2. Abre `.env.local` y coloca las credenciales de tu proyecto de Supabase:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=tu-anon-key-aqui
   NEXT_PUBLIC_APP_NAME="CrediControl"
   NEXT_PUBLIC_DEFAULT_CURRENCY="ARS"
   ```
3. Instala las dependencias del proyecto:
   ```bash
   npm install
   ```
4. Inicia el servidor de desarrollo:
   ```bash
   npm run dev
   ```
5. Abre en tu navegador móvil o en la consola de desarrollador (modo dispositivo responsive):
   ```
   http://localhost:3000
   ```

---

### 4. Instalación como PWA en el Teléfono

Una vez desplegada (o en red local con HTTPS):
- **Android (Chrome):** Toca los tres puntos arriba a la derecha `⋮` y selecciona **"Instalar aplicación"** o **"Agregar a la pantalla principal"**.
- **iOS (Safari):** Toca el botón de Compartir `⎋` en la barra inferior y selecciona **"Agregar al inicio"** (`+`).

La aplicación se abrirá a pantalla completa sin barra de navegación del navegador, como una app nativa.

---

### 5. Despliegue en Vercel (Producción)

1. Sube tu código a un repositorio en **GitHub**:
   ```bash
   git init
   git add .
   git commit -m "feat: estructura base PWA mobile-first"
   git branch -M main
   git remote add origin https://github.com/TU-USUARIO/app-de-deudas.git
   git push -u origin main
   ```
2. Entra a [Vercel](https://vercel.com) y presiona **"Add New Project"** -> **"Import Git Repository"**.
3. Selecciona tu repositorio `app-de-deudas`.
4. En la sección **Environment Variables**, agrega:
   - `NEXT_PUBLIC_SUPABASE_URL` = (Tu URL de Supabase)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = (Tu Anon Key de Supabase)
5. Presiona **"Deploy"**. En 1 o 2 minutos tendrás tu PWA en una URL HTTPS pública (ej. `https://credicontrol.vercel.app`).

---

## 🔒 Seguridad (RLS)

Todas las tablas están protegidas con **Row Level Security (RLS)** a nivel de base de datos PostgreSQL. Aunque múltiples usuarias se registren en la plataforma en el futuro, los datos están aislados criptográficamente mediante el token de sesión JWT del usuario:
```sql
CREATE POLICY "clientes_select_own" ON public.clientes
  FOR SELECT USING (auth.uid() = user_id);
```
Ningún usuario puede ver, editar o cobrar cuotas de otro comercio.
