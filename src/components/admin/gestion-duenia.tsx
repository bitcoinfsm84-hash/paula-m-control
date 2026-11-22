"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Wallet } from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatMoney, todayISO } from "@/lib/format";
import { normalizarNombreProveedor } from "@/lib/gestionDuenia";
import {
  eliminarPresupuesto,
  eliminarProveedor,
  guardarPresupuesto,
  guardarProveedor,
  listarGestion,
  registrarPagoPresupuesto,
  type PresupuestoGestion,
  type ProveedorGestion,
} from "@/lib/gestionDueniaNube";

const FORM_VACIO = {
  nombre: "",
  monto: "",
  sena: "",
  proveedorId: "",
  deposito: "",
  descripcion: "",
};

/**
 * Fase 66: gestión de la dueña.
 *
 * Presupuestos de inversión con seña opcional y pagos por avance, proveedores
 * y depósito. No toca gastos, caja, balance ni el motor de sync.
 */
export function GestionDuenia() {
  const { negocio } = useAcceso();
  const { toast } = useToast();
  const [proveedores, setProveedores] = useState<ProveedorGestion[]>([]);
  const [presupuestos, setPresupuestos] = useState<PresupuestoGestion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState(FORM_VACIO);
  const [guardando, setGuardando] = useState(false);

  const [proveedorForm, setProveedorForm] = useState({
    nombre: "",
    telefono: "",
    notas: "",
  });
  const [guardandoProveedor, setGuardandoProveedor] = useState(false);

  const [pagoAbierto, setPagoAbierto] = useState<string | null>(null);
  const [pagoForm, setPagoForm] = useState({
    monto: "",
    tipo: "avance" as "avance" | "sena",
    fecha: todayISO(),
    nota: "",
  });
  const [guardandoPago, setGuardandoPago] = useState(false);

  const cargar = async () => {
    if (!negocio?.id) return;
    setCargando(true);
    const resultado = await listarGestion(negocio.id);
    setCargando(false);
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos cargar la gestión.");
      return;
    }
    setError("");
    setProveedores(resultado.proveedores);
    setPresupuestos(resultado.presupuestos);
  };

  useEffect(() => {
    void cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [negocio?.id]);

  const totales = useMemo(() => {
    return presupuestos.reduce(
      (suma, fila) => ({
        total: suma.total + fila.resumen.total,
        pagado: suma.pagado + fila.resumen.pagado,
        saldo: suma.saldo + fila.resumen.saldo,
      }),
      { total: 0, pagado: 0, saldo: 0 },
    );
  }, [presupuestos]);

  const crearPresupuesto = async () => {
    if (!negocio?.id) return;
    const monto = Number(form.monto.replace(",", "."));
    const sena = Number(form.sena.replace(",", ".")) || 0;
    if (form.nombre.trim().length < 2) {
      setError("Escribí el nombre del proyecto.");
      return;
    }
    if (!Number.isFinite(monto) || monto <= 0) {
      setError("El monto total debe ser mayor a 0.");
      return;
    }
    if (sena < 0 || sena > monto) {
      setError("La seña no puede superar el monto total.");
      return;
    }

    setGuardando(true);
    const resultado = await guardarPresupuesto({
      negocioId: negocio.id,
      nombre: form.nombre.trim(),
      descripcion: form.descripcion.trim() || null,
      montoTotal: monto,
      sena,
      proveedorId: form.proveedorId || null,
      deposito: form.deposito.trim() || null,
      estado: "activo",
    });
    setGuardando(false);

    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos guardar el presupuesto.");
      return;
    }
    setForm(FORM_VACIO);
    toast({ title: "Presupuesto creado", tone: "success" });
    void cargar();
  };

  const registrarPago = async (presupuesto: PresupuestoGestion) => {
    const monto = Number(pagoForm.monto.replace(",", "."));
    if (!Number.isFinite(monto) || monto <= 0) {
      setError("El monto del pago debe ser mayor a 0.");
      return;
    }
    setGuardandoPago(true);
    const resultado = await registrarPagoPresupuesto({
      presupuestoId: presupuesto.id,
      monto,
      tipo: pagoForm.tipo,
      fecha: pagoForm.fecha || todayISO(),
      nota: pagoForm.nota.trim() || null,
    });
    setGuardandoPago(false);

    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos registrar el pago.");
      return;
    }
    setError("");
    setPagoForm({ monto: "", tipo: "avance", fecha: todayISO(), nota: "" });
    setPagoAbierto(null);
    toast({ title: "Pago registrado", tone: "success" });
    void cargar();
  };

  const agregarProveedor = async () => {
    if (!negocio?.id) return;
    const nombre = normalizarNombreProveedor(proveedorForm.nombre);
    if (nombre.length < 2) {
      setError("Escribí el nombre del proveedor.");
      return;
    }
    setGuardandoProveedor(true);
    const resultado = await guardarProveedor({
      negocioId: negocio.id,
      nombre,
      telefono: proveedorForm.telefono.trim() || null,
      notas: proveedorForm.notas.trim() || null,
    });
    setGuardandoProveedor(false);
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos guardar el proveedor.");
      return;
    }
    setProveedorForm({ nombre: "", telefono: "", notas: "" });
    toast({ title: "Proveedor guardado", tone: "success" });
    void cargar();
  };

  const borrarPresupuesto = async (fila: PresupuestoGestion) => {
    if (!negocio?.id) return;
    if (!window.confirm(`¿Eliminar “${fila.nombre}” y sus pagos?`)) return;
    const resultado = await eliminarPresupuesto(fila.id, negocio.id);
    if (!resultado.ok) {
      toast({ title: "No pudimos eliminarlo", description: resultado.error, tone: "error" });
      return;
    }
    toast({ title: "Presupuesto eliminado", tone: "success" });
    void cargar();
  };

  const marcarCompletado = async (fila: PresupuestoGestion) => {
    if (!negocio?.id) return;
    const resultado = await guardarPresupuesto({
      id: fila.id,
      negocioId: negocio.id,
      nombre: fila.nombre,
      descripcion: fila.descripcion,
      montoTotal: fila.montoTotal,
      proveedorId: fila.proveedorId,
      deposito: fila.deposito,
      estado: "completado",
    });
    if (!resultado.ok) {
      toast({ title: "No pudimos cerrarlo", description: resultado.error, tone: "error" });
      return;
    }
    toast({ title: "Proyecto completado", tone: "success" });
    void cargar();
  };

  const borrarProveedor = async (proveedor: ProveedorGestion) => {
    if (!negocio?.id) return;
    if (!window.confirm(`¿Eliminar al proveedor “${proveedor.nombre}”?`)) return;
    const resultado = await eliminarProveedor(proveedor.id, negocio.id);
    if (!resultado.ok) {
      toast({ title: "No pudimos eliminarlo", description: resultado.error, tone: "error" });
      return;
    }
    toast({ title: "Proveedor eliminado", tone: "success" });
    void cargar();
  };

  if (!negocio?.id) {
    return <p className="text-sm text-ink-3">Cargando gestión…</p>;
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-h3 text-ink">Gestión de la dueña</h2>
        <p className="mt-1 text-sm text-ink-2">
          Inversiones, señas y avances por proyecto. No descuenta caja, gastos
          ni balance.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Presupuestado", totales.total],
          ["Pagado (señas + avances)", totales.pagado],
          ["Saldo restante", totales.saldo],
        ].map(([etiqueta, valor]) => (
          <Card key={String(etiqueta)}>
            <div className="p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">
                {String(etiqueta)}
              </p>
              <p className="amount mt-1 text-2xl font-semibold text-ink tabular">
                {formatMoney(Number(valor))}
              </p>
            </div>
          </Card>
        ))}
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft/40 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <Card>
        <div className="space-y-3 p-4">
          <h3 className="font-semibold text-ink">Nuevo presupuesto de inversión</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Proyecto" htmlFor="pres-nombre">
              <Input
                id="pres-nombre"
                value={form.nombre}
                onChange={(evento) => setForm((actual) => ({ ...actual, nombre: evento.target.value }))}
                placeholder="Ej. Departamento Caballito"
                maxLength={120}
              />
            </Field>
            <Field label="Monto total (ARS)" htmlFor="pres-monto">
              <Input
                id="pres-monto"
                inputMode="decimal"
                value={form.monto}
                onChange={(evento) => setForm((actual) => ({ ...actual, monto: evento.target.value }))}
                placeholder="Ej. 15000000"
              />
            </Field>
            <Field label="Seña / adelanto (ARS, opcional)" htmlFor="pres-sena">
              <Input
                id="pres-sena"
                inputMode="decimal"
                value={form.sena}
                onChange={(evento) => setForm((actual) => ({ ...actual, sena: evento.target.value }))}
                placeholder="Ej. 1500000"
              />
            </Field>
            <Field label="Proveedor (opcional)" htmlFor="pres-proveedor">
              <select
                id="pres-proveedor"
                value={form.proveedorId}
                onChange={(evento) => setForm((actual) => ({ ...actual, proveedorId: evento.target.value }))}
                className="focus-ring h-11 w-full rounded-md border border-line bg-surface px-3 text-body text-ink"
              >
                <option value="">Sin proveedor</option>
                {proveedores.map((proveedor) => (
                  <option key={proveedor.id} value={proveedor.id}>
                    {proveedor.nombre}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Depósito / lugar (opcional)" htmlFor="pres-deposito">
              <Input
                id="pres-deposito"
                value={form.deposito}
                onChange={(evento) => setForm((actual) => ({ ...actual, deposito: evento.target.value }))}
                placeholder="Ej. Depósito propio"
                maxLength={120}
              />
            </Field>
          </div>
          <Field label="Notas (opcional)" htmlFor="pres-descripcion">
            <Textarea
              id="pres-descripcion"
              value={form.descripcion}
              onChange={(evento) => setForm((actual) => ({ ...actual, descripcion: evento.target.value }))}
              rows={2}
              placeholder="Detalle del proyecto, materiales, etc."
            />
          </Field>
          <Button onClick={() => void crearPresupuesto()} loading={guardando}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Crear presupuesto
          </Button>
        </div>
      </Card>

      <div className="space-y-3">
        <h3 className="font-semibold text-ink">Proyectos ({presupuestos.length})</h3>
        {cargando ? (
          <p className="text-sm text-ink-3">Cargando presupuestos…</p>
        ) : presupuestos.length === 0 ? (
          <p className="rounded-md border border-dashed border-line px-3 py-4 text-sm text-ink-3">
            Todavía no hay presupuestos de inversión.
          </p>
        ) : (
          <div className="space-y-3">
            {presupuestos.map((fila) => (
              <Card key={fila.id}>
                <div className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">{fila.nombre}</p>
                      <p className="text-xs text-ink-3">
                        {fila.proveedorNombre ?? "Sin proveedor"}
                        {fila.deposito ? ` · ${fila.deposito}` : ""}
                        {fila.estado !== "activo" ? ` · ${fila.estado}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {fila.estado === "activo" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void marcarCompletado(fila)}
                        >
                          Completar
                        </Button>
                      ) : null}
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => void borrarPresupuesto(fila)}
                        aria-label={`Eliminar ${fila.nombre}`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-ink-2">
                      <span>Pagado {formatMoney(fila.resumen.pagado)}</span>
                      <span>{fila.resumen.porcentaje}%</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${fila.resumen.porcentaje}%` }}
                      />
                    </div>
                    <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-ink-3 tabular">
                      <span>Total {formatMoney(fila.resumen.total)}</span>
                      <span>Seña {formatMoney(fila.resumen.sena)}</span>
                      <span>Avances {formatMoney(fila.resumen.avances)}</span>
                      <span className="font-semibold text-ink">
                        Saldo {formatMoney(fila.resumen.saldo)}
                      </span>
                    </div>
                  </div>

                  {fila.pagos.length > 0 ? (
                    <ul className="space-y-1 border-t border-line pt-2 text-xs text-ink-2">
                      {fila.pagos.map((pago, indice) => (
                        <li key={pago.id ?? indice} className="flex justify-between gap-2">
                          <span>
                            {pago.tipo === "sena" ? "Seña" : "Avance"} · {pago.fecha}
                            {pago.nota ? ` · ${pago.nota}` : ""}
                          </span>
                          <span className="shrink-0 tabular">{formatMoney(pago.monto)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {fila.estado === "activo" ? (
                    pagoAbierto === fila.id ? (
                      <div className="space-y-2 rounded-md border border-line bg-surface-2/40 p-3">
                        <div className="grid gap-2 sm:grid-cols-4">
                          <Field label="Monto (ARS)" htmlFor={`pago-monto-${fila.id}`}>
                            <Input
                              id={`pago-monto-${fila.id}`}
                              inputMode="decimal"
                              value={pagoForm.monto}
                              onChange={(evento) => setPagoForm((actual) => ({ ...actual, monto: evento.target.value }))}
                            />
                          </Field>
                          <Field label="Tipo" htmlFor={`pago-tipo-${fila.id}`}>
                            <select
                              id={`pago-tipo-${fila.id}`}
                              value={pagoForm.tipo}
                              onChange={(evento) =>
                                setPagoForm((actual) => ({
                                  ...actual,
                                  tipo: evento.target.value === "sena" ? "sena" : "avance",
                                }))
                              }
                              className="focus-ring h-11 w-full rounded-md border border-line bg-surface px-3 text-body text-ink"
                            >
                              <option value="avance">Avance</option>
                              <option value="sena">Seña</option>
                            </select>
                          </Field>
                          <Field label="Fecha" htmlFor={`pago-fecha-${fila.id}`}>
                            <Input
                              id={`pago-fecha-${fila.id}`}
                              type="date"
                              value={pagoForm.fecha}
                              onChange={(evento) => setPagoForm((actual) => ({ ...actual, fecha: evento.target.value }))}
                            />
                          </Field>
                          <Field label="Nota" htmlFor={`pago-nota-${fila.id}`}>
                            <Input
                              id={`pago-nota-${fila.id}`}
                              value={pagoForm.nota}
                              onChange={(evento) => setPagoForm((actual) => ({ ...actual, nota: evento.target.value }))}
                              maxLength={120}
                            />
                          </Field>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={() => void registrarPago(fila)}
                            loading={guardandoPago}
                          >
                            Registrar pago
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setPagoAbierto(null)}
                          >
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPagoAbierto(fila.id)}
                        iconLeft={<Wallet className="h-4 w-4" aria-hidden="true" />}
                      >
                        Registrar seña / avance
                      </Button>
                    )
                  ) : null}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Card>
        <div className="space-y-3 p-4">
          <h3 className="font-semibold text-ink">Proveedores y depósito</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="Nombre" htmlFor="prov-nombre">
              <Input
                id="prov-nombre"
                value={proveedorForm.nombre}
                onChange={(evento) => setProveedorForm((actual) => ({ ...actual, nombre: evento.target.value }))}
                placeholder="Ej. Corralón Norte"
                maxLength={120}
              />
            </Field>
            <Field label="Teléfono (opcional)" htmlFor="prov-telefono">
              <Input
                id="prov-telefono"
                value={proveedorForm.telefono}
                onChange={(evento) => setProveedorForm((actual) => ({ ...actual, telefono: evento.target.value }))}
              />
            </Field>
            <Field label="Notas (opcional)" htmlFor="prov-notas">
              <Input
                id="prov-notas"
                value={proveedorForm.notas}
                onChange={(evento) => setProveedorForm((actual) => ({ ...actual, notas: evento.target.value }))}
              />
            </Field>
          </div>
          <Button onClick={() => void agregarProveedor()} loading={guardandoProveedor} size="sm">
            <Plus className="h-4 w-4" aria-hidden="true" /> Agregar proveedor
          </Button>
          <ul className="divide-y divide-line/60">
            {proveedores.length === 0 ? (
              <li className="py-2 text-sm text-ink-3">Sin proveedores cargados.</li>
            ) : (
              proveedores.map((proveedor) => (
                <li key={proveedor.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-ink">{proveedor.nombre}</span>
                    <span className="block truncate text-xs text-ink-3">
                      {proveedor.telefono ?? "Sin teléfono"}
                      {proveedor.notas ? ` · ${proveedor.notas}` : ""}
                    </span>
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => void borrarProveedor(proveedor)}
                    aria-label={`Eliminar ${proveedor.nombre}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </li>
              ))
            )}
          </ul>
        </div>
      </Card>
    </div>
  );
}
