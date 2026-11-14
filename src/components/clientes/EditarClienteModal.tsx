"use client";

import { useEffect, useState, type FormEvent } from "react";

import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { actualizarClienteLocal } from "@/hooks/useData";
import type { Cliente } from "@/types/models";

interface EditarClienteModalProps {
  cliente: Cliente | null;
  onClose: () => void;
}

export function EditarClienteModal({ cliente, onClose }: EditarClienteModalProps) {
  const { toast } = useToast();
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [notas, setNotas] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!cliente) return;
    setNombre(cliente.nombre ?? "");
    setTelefono(cliente.telefono ?? "");
    setDireccion(cliente.direccion ?? "");
    setNotas(cliente.notas ?? "");
    setError("");
  }, [cliente]);

  if (!cliente) return null;

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (nombre.trim().length < 2) {
      setError("Escribí el nombre del cliente.");
      return;
    }

    setGuardando(true);
    setError("");
    try {
      await actualizarClienteLocal(cliente.id, {
        nombre,
        telefono,
        direccion,
        notas,
      });
      toast({
        title: "Cliente actualizado",
        description: "Los cambios se ven en la ficha y en los comprobantes.",
        tone: "success",
      });
      onClose();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No pudimos guardar los cambios.",
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Editar cliente"
      description="Actualizá los datos de contacto y las notas."
      size="md"
    >
      <form onSubmit={guardar} className="space-y-4" noValidate>
        <Field label="Nombre y apellido" htmlFor="editar-cliente-nombre">
          <Input
            id="editar-cliente-nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoComplete="name"
            required
          />
        </Field>

        <Field label="Teléfono" htmlFor="editar-cliente-telefono">
          <Input
            id="editar-cliente-telefono"
            type="tel"
            inputMode="tel"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            placeholder="11 5555-4444"
            autoComplete="tel"
          />
        </Field>

        <Field label="Dirección" htmlFor="editar-cliente-direccion">
          <Input
            id="editar-cliente-direccion"
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            placeholder="Calle, número, barrio"
            autoComplete="street-address"
          />
        </Field>

        <Field label="Notas" htmlFor="editar-cliente-notas">
          <Textarea
            id="editar-cliente-notas"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            placeholder="Preferencias de pago, horarios, observaciones…"
          />
        </Field>

        {error ? (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={onClose} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={guardando} className="min-h-12 sm:min-h-11">
            Guardar cambios
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
