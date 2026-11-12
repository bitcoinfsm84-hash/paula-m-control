"use client";

import React, { useState } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { crearClienteLocal } from "@/hooks/useData";

interface NuevoClienteModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Se llama con la clienta recién guardada. */
  onSuccess?: (cliente: { id: string; nombre: string }) => void;
}

type Errores = {
  nombre?: string;
  telefono?: string;
};

const FORM_ID = "nueva-clienta-form";

export function NuevoClienteModal({
  isOpen,
  onClose,
  onSuccess,
}: NuevoClienteModalProps) {
  const { toast } = useToast();
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [notas, setNotas] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const limpiar = () => {
    setNombre("");
    setTelefono("");
    setDireccion("");
    setNotas("");
    setErrores({});
  };

  const cerrar = () => {
    limpiar();
    onClose();
  };

  const validar = (): boolean => {
    const siguientes: Errores = {};
    if (nombre.trim().length < 2) {
      siguientes.nombre = "Escribí el nombre completo de la clienta.";
    }
    const digitos = telefono.replace(/[^0-9]/g, "");
    if (telefono.trim() && digitos.length < 6) {
      siguientes.telefono =
        "Revisá el teléfono: tiene que tener al menos 6 dígitos.";
    }
    setErrores(siguientes);
    return Object.keys(siguientes).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting || !validar()) return;

    try {
      setIsSubmitting(true);
      const creada = await crearClienteLocal({
        nombre: nombre.trim(),
        telefono: telefono.trim() || null,
        direccion: direccion.trim() || null,
        notas: notas.trim() || null,
      });

      toast({
        title: "Clienta agregada",
        description: `${creada.nombre} ya está en tu libreta.`,
        tone: "success",
      });

      onSuccess?.({ id: creada.id, nombre: creada.nombre });
      cerrar();
    } catch (error) {
      toast({
        title: "No pudimos guardar la clienta",
        description:
          error instanceof Error && error.message
            ? error.message
            : "Probá de nuevo en unos segundos.",
        tone: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Sheet
      open={isOpen}
      onClose={cerrar}
      title="Nueva clienta"
      description="Queda guardada en tu libreta, sin conexión."
      size="md"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={cerrar}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form={FORM_ID}
            variant="primary"
            loading={isSubmitting}
            iconLeft={<UserPlus className="h-4 w-4" aria-hidden="true" />}
          >
            {isSubmitting ? "Guardando" : "Guardar clienta"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Field
          label="Nombre y apellido"
          htmlFor="clienta-nombre"
          required
          error={errores.nombre}
        >
          <Input
            id="clienta-nombre"
            name="nombre"
            autoComplete="name"
            placeholder="Ej. Marta Gómez"
            data-sheet-autofocus
            value={nombre}
            onChange={(event) => {
              setNombre(event.target.value);
              if (errores.nombre) {
                setErrores((prev) => ({ ...prev, nombre: undefined }));
              }
            }}
            aria-invalid={Boolean(errores.nombre)}
            className="min-h-11"
            autoFocus
          />
        </Field>

        <Field
          label="Teléfono (WhatsApp)"
          htmlFor="clienta-telefono"
          hint="Con código de área. Lo usamos para recordatorios."
          error={errores.telefono}
        >
          <Input
            id="clienta-telefono"
            name="telefono"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="Ej. 11 2345 6789"
            value={telefono}
            onChange={(event) => {
              setTelefono(event.target.value);
              if (errores.telefono) {
                setErrores((prev) => ({ ...prev, telefono: undefined }));
              }
            }}
            aria-invalid={Boolean(errores.telefono)}
            className="min-h-11"
          />
        </Field>

        <Field label="Dirección" htmlFor="clienta-direccion">
          <Input
            id="clienta-direccion"
            name="direccion"
            autoComplete="street-address"
            placeholder="Ej. Av. San Martín 450"
            value={direccion}
            onChange={(event) => setDireccion(event.target.value)}
            className="min-h-11"
          />
        </Field>

        <Field
          label="Notas de cobranza"
          htmlFor="clienta-notas"
          hint="Opcional: cuándo paga, cómo avisarle."
        >
          <Textarea
            id="clienta-notas"
            name="notas"
            rows={3}
            placeholder="Ej. Cobrar los martes por la mañana."
            value={notas}
            onChange={(event) => setNotas(event.target.value)}
            className="min-h-11"
          />
        </Field>
      </form>
    </Sheet>
  );
}
