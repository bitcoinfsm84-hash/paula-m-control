"use client";

import { useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  Search,
} from "lucide-react";

import { TablaPermisos } from "./secciones";

const SECCIONES = [
  { id: "primeros-pasos", titulo: "1. Primeros pasos", icono: "🚀" },
  { id: "roles-permisos", titulo: "2. Mapa de roles, permisos y candados", icono: "🔐" },
  { id: "duena", titulo: "3. Guía para Paula (Dueña/Admin)", icono: "👑" },
  { id: "empleada", titulo: "4. Guía para la Empleada", icono: "👩\u200d💼" },
  { id: "revendedora", titulo: "5. Guía para la Revendedora", icono: "👩\u200d🏪" },
  { id: "catalogo-publico", titulo: "6. Catálogo público", icono: "📋" },
  { id: "seguridad-respaldo", titulo: "7. Sincronización, respaldo y seguridad", icono: "🛡️" },
] as const;

interface ContenidoSeccion {
  titulo: string;
  items: Array<{ tipo: "texto"; contenido: string } | { tipo: "lista"; items: string[] }>;
}

/* eslint-disable @typescript-eslint/no-explicit-any */

const CONTENIDO: Record<typeof SECCIONES[number]["id"], ContenidoSeccion> = {
  "primeros-pasos": {
    titulo: "Primeros pasos",
    items: [
      {
        tipo: "texto",
        contenido: "La app se conecta con tu cuenta de Google. Cada sesión pertenece a un solo negocio. No se comparten favoritos ni carritos entre sesiones.",
      },
      {
        tipo: "texto",
        contenido: "Los enlaces de invitación son únicos y no se reutilizan. Una vez usado, el token caduca automáticamente.",
      },
      {
        tipo: "texto",
        contenido: "Los enlaces de invitación son únicos y no se reutilizan. Una vez usado, el token caduca automáticamente.",
      },
      {
        tipo: "texto",
        contenido: "Los enlaces de invitación son únicos y no se reutilizan. Una vez usado, el token caduca automáticamente.",
      },
    ],
  },
  "roles-permisos": {
    titulo: "Roles y permisos",
    items: [
      {
        tipo: "lista",
        items: [
          "Dueña (Paula) - Admin completo: catálogo, costos/márgenes, combos, promos, equipo, arqueo, Bóveda",
          "Empleada: catálogo, precios contado/cuotas, clientes, ventas, compartir a nombre del negocio",
          "Revendedora: catálogo solo lectura, compartir con ?ref=, sus ventas, Mi Rendimiento",
        ],
      },
      {
        tipo: "texto",
        contenido: "SKU automático: al duplicar un producto, se asigna un SKU correlativo sin colisión. Los SKU son únicos por negocio.",
      },
    ],
  },
  duena: {
    titulo: "Guía para Paula (Dueña/Admin)",
    items: [
      { tipo: "texto", contenido: "Radar del Día: widgets de ventas, consultas pendientes, stock bajo, mensaje del día" },
      { tipo: "texto", contenido: "Cierre de Caja: botón en Radar, PIN/biometría requerida" },
      { tipo: "texto", contenido: "Bóveda: PIN de 6 dígitos, biometría, bloqueo automático 5 min inactividad" },
    ],
  },
  empleada: {
    titulo: "Guía para la Empleada",
    items: [
      { tipo: "lista", items: ["1. Completar nombre y WhatsApp", "2. Subir foto (opcional)", "3. Guardar"] },
      { tipo: "lista", items: ["Revisar catálogo diariamente", "Notificar stock bajo (< 3 unidades)", "Actualizar fotos"] },
      { tipo: "lista", items: ["Copiar link de catálogo", "Usar ?ref= para crédito", "Sin comisión automática"] },
    ],
  },
  revendedora: {
    titulo: "Guía para la Revendedora",
    items: [
      { tipo: "texto", contenido: "Activación obligatoria: completar nombre y WhatsApp válido desbloquea el compartir." },
      { tipo: "lista", items: ["Compartir catálogo con ?ref=", "Atender consultas WhatsApp", "Cargar propias ventas", "Mi Rendimiento (sin costos)"] },
    ],
  },
  "catalogo-publico": {
    titulo: "Catálogo público",
    items: [
      { tipo: "texto", contenido: "Navegación sin registro: landing, carrusel, fotos con zoom" },
      { tipo: "lista", items: ["1. Seleccionar cantidades", "2. Elegir Contado o En cuotas", "3. Ver comparativa", "4. Agregar a consulta", "5. Envío por WhatsApp"] },
      { tipo: "lista", items: ["Historias: 1080×1920", "Feed: 1080×1080", "Botón Descargar"] },
    ],
  },
  "seguridad-respaldo": {
    titulo: "Sincronización, respaldo y seguridad",
    items: [
      { tipo: "lista", items: ["Verde: sincronizado", "Naranja: en proceso", "Rojo: error (reintentar)"] },
      { tipo: "lista", items: ["Antes de cerrar: esperar ícono verde", "Carga fotos: JPG/PNG, max 5MB", "Importar CSV desde /admin"] },
    ],
  },
}

function RenderItem({ item }: { item: { tipo: "texto"; contenido: string } | { tipo: "lista"; items: string[] } }) {
  if (item.tipo === "texto") {
    return <p className="mb-2 text-base text-ink-2">{item.contenido}</p>;
  }
  return (
    <ul className="mb-2 ml-4 space-y-1">
      {item.items.map((it, i) => (
        <li key={i} className="text-base text-ink-2">
          • {it}
        </li>
      ))}
    </ul>
  );
}

export function ManualOperativo() {
  const [busqueda, setBusqueda] = useState("");

  const seccionesFiltradas = useMemo(() => {
    if (!busqueda.trim()) return SECCIONES;
    const término = busqueda.toLowerCase().trim();
    return SECCIONES.filter(
      (s) =>
        s.titulo.toLowerCase().includes(término) ||
        CONTENIDO[s.id].titulo.toLowerCase().includes(término) ||
        CONTENIDO[s.id].items.some((it) =>
          it.tipo === "texto"
            ? it.contenido.toLowerCase().includes(término)
            : it.items.some((li) => li.toLowerCase().includes(término)),
        ),
    );
  }, [busqueda]);

  const handleImprimir = () => {
    window.print();
  };

  return (
    <article className="prose max-w-none text-base">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="font-display text-3xl font-bold text-ink">
          Manual Operativo
        </h1>
        <button
          type="button"
          onClick={handleImprimir}
          className="focus-ring inline-flex items-center gap-2 rounded-md border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink transition hover:bg-surface-2"
          aria-label="Guardar como PDF"
        >
          <Download className="h-4 w-4" />
          Guardar PDF
        </button>
      </header>

      {/* Búsqueda */}
      <div className="mb-8">
        <div className="relative">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-3"
            aria-hidden="true"
          />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar en el manual..."
            className="w-full rounded-md border border-line bg-surface px-4 py-2 pl-10 text-base text-ink placeholder:text-ink-3 focus:ring-2 focus:ring-accent focus:outline-none"
          />
        </div>
      </div>

      {/* Tabla de permisos */}
      <section id="roles-permisos" className="mb-12">
        <TablaPermisos />
      </section>

      {/* Lista de secciones */}
      <nav className="mb-8">
        <ul className="space-y-3">
          {seccionesFiltradas.map((seccion) => {
            const contenido = CONTENIDO[seccion.id];
            const colapsada = false;
            return (
              <li key={seccion.id}>
                <div className="rounded-md border border-line bg-surface p-4">
                  <h2 id={seccion.id} className="font-display text-xl font-semibold text-ink mb-3">
                    {seccion.titulo}
                  </h2>
                  <div className="text-base text-ink-2">
                    {contenido.items.map((item, i) => (
                      <div key={i} className="mb-2">
                        <RenderItem item={item} />
                      </div>
                    ))}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Nota de impresión */}
      <div className="rounded-md border border-line/50 bg-surface/50 p-4 text-center text-xs text-ink-3">
        <BookOpen className="mx-auto mb-2 h-5 w-5" />
        <p>
          Imprimí esta página o guardala como PDF para referencia rápida.
          El contenido se adapta automáticamente al modo día/noche de la app.
        </p>
      </div>
    </article>
  );
}