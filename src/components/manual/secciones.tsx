/* -------------------------------------------------------------------------- */
/* Secciones del Manual Operativo                                             */
/* -------------------------------------------------------------------------- */

export function Seccion({
  titulo,
  id,
  children,
}: {
  titulo: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="font-display text-2xl font-semibold text-ink mb-6">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

export function GrillaRoles() {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] caption-bottom text-sm">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className="px-4 py-2 text-left font-semibold text-ink">
              Acción/Sección
            </th>
            <th
              scope="col"
              className="px-4 py-2 text-center font-semibold text-ink"
            >
              Dueña (Paula)
            </th>
            <th
              scope="col"
              className="px-4 py-2 text-center font-semibold text-ink"
            >
              Empleada
            </th>
            <th
              scope="col"
              className="px-4 py-2 text-center font-semibold text-ink"
            >
              Revendedora
            </th>
            <th
              scope="col"
              className="px-4 py-2 text-center font-semibold text-ink"
            >
              Cliente
            </th>
          </tr>
        </thead>
        <tbody>
          {ROL_ROWS.map((fila) => (
            <tr key={fila.accion} className="border-b border-line/50 last:border-b-0">
              <td className="px-4 py-2 font-medium text-ink">{fila.accion}</td>
              <td className="px-4 py-2 text-center">
                {fila.duena ? "✅" : "❌"}
              </td>
              <td className="px-4 py-2 text-center">
                {fila.empleada ? "✅" : "❌"}
              </td>
              <td className="px-4 py-2 text-center">
                {fila.revendedora ? "✅" : "❌"}
              </td>
              <td className="px-4 py-2 text-center">
                {fila.cliente ? "✅" : "❌"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const ROL_ROWS = [
  { accion: "Ver catálogo completo", duena: true, empleada: true, revendedora: false, cliente: false },
  { accion: "Editar productos", duena: true, empleada: true, revendedora: false, cliente: false },
  { accion: "Ver precio de costo", duena: true, empleada: false, revendedora: false, cliente: false },
  { accion: "Crear/duplicar productos", duena: true, empleada: true, revendedora: false, cliente: false },
  { accion: "Ocultar productos", duena: true, empleada: true, revendedora: false, cliente: false },
  { accion: "Crear combos", duena: true, empleada: true, revendedora: false, cliente: false },
  { accion: "Crear promociones relámpago", duena: true, empleada: false, revendedora: false, cliente: false },
  { accion: "Ver equipo/usuarios", duena: true, empleada: false, revendedora: false, cliente: false },
  { accion: "Ver Mi Rendimiento", duena: true, empleada: true, revendedora: true, cliente: false },
  { accion: "Compartir enlaces ?ref=", duena: true, empleada: true, revendedora: true, cliente: false },
  { accion: "Cargar ventas delegadas", duena: true, empleada: true, revendedora: true, cliente: false },
  { accion: "Cobros de cuotas/devoluciones", duena: true, empleada: true, revendedora: true, cliente: false },
  { accion: "Cierre de Caja (Arqueo)", duena: true, empleada: false, revendedora: false, cliente: false },
  { accion: "Bóveda (PIN/biometría)", duena: true, empleada: true, revendedora: true, cliente: false },
  { accion: "Duplicar producto (SKU auto)", duena: true, empleada: true, revendedora: false, cliente: false },
  { accion: "Perfil con candado activo", duena: false, empleada: true, revendedora: true, cliente: false },
];

export function TablaPermisos() {
  return (
    <div className="bg-surface border border-line rounded-xl shadow-paper p-6">
      <h3 className="font-display text-lg font-semibold text-ink mb-4">
        Mapa de roles y permisos
      </h3>
      <GrillaRoles />
    </div>
  );
}

export function IconoCandado({ activo = false }: { activo?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${
        activo
          ? "bg-accent-soft/30 text-accent-ink border border-accent/40"
          : "bg-surface-2/50 text-ink-3"
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        className="h-3 w-3"
        aria-hidden="true"
      >
        <path
          d="M12 2a5 5 0 0 1 5 5v3h2v3h-2v5H9v-5H7v-3h2V7a3 3 0 0 1 3-3z"
          fill="currentColor"
        />
      </svg>
      {activo ? "Obligatorio" : "Opcional"}
    </span>
  );
}