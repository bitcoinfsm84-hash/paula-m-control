"use client";

import React, { useState } from "react";
import { X, UserPlus, Phone, MapPin, FileText, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { crearClienteLocal } from "@/hooks/useData";

interface NuevoClienteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (nuevoCliente: any) => void;
}

export function NuevoClienteModal({
  isOpen,
  onClose,
  onSuccess,
}: NuevoClienteModalProps) {
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [notas, setNotas] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) return;

    try {
      setIsSubmitting(true);
      const clienteCreado = await crearClienteLocal({
        nombre: nombre.trim(),
        telefono: telefono.trim() || null,
        direccion: direccion.trim() || null,
        notas: notas.trim() || null,
      });

      // Limpiar formulario
      setNombre("");
      setTelefono("");
      setDireccion("");
      setNotas("");

      if (onSuccess) onSuccess(clienteCreado);
      onClose();
    } catch (err) {
      console.error("Error al crear cliente:", err);
      alert("No se pudo guardar la clienta.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-background rounded-t-3xl sm:rounded-3xl border border-border shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-2 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-sm text-foreground">
              Nueva Clienta
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-muted-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground">
              Nombre Completo *
            </label>
            <Input
              required
              placeholder="Ej. María Pérez"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="h-11"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1">
              <Phone className="w-3.5 h-3.5 text-muted-foreground" />
              Teléfono (WhatsApp)
            </label>
            <Input
              type="tel"
              placeholder="Ej. 11 2345 6789"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              className="h-11"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
              Dirección
            </label>
            <Input
              placeholder="Ej. Av. San Martín 450"
              value={direccion}
              onChange={(e) => setDireccion(e.target.value)}
              className="h-11"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-muted-foreground" />
              Notas de Cobranza
            </label>
            <Input
              placeholder="Ej. Cobrar martes por la mañana"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              className="h-11"
            />
          </div>

          <div className="pt-2">
            <Button
              type="submit"
              disabled={isSubmitting || !nombre.trim()}
              className="w-full h-11 text-sm font-bold bg-primary hover:bg-primary/90 shadow-sm gap-1.5"
            >
              <Check className="w-4 h-4" />
              {isSubmitting ? "Guardando..." : "Guardar Clienta"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
