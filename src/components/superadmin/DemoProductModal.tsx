"use client";

import { X } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { DemoProductForm, type DemoProductoForm } from "./DemoProductForm";

interface DemoProductModalProps {
  open: boolean;
  onClose: () => void;
  producto?: DemoProductoForm | null;
  negocioId?: string | null;
  onSave: (producto: DemoProductoForm) => void;
}

export function DemoProductModal({
  open,
  onClose,
  producto,
  negocioId,
  onSave,
}: DemoProductModalProps) {
  return (
    <Sheet open={open} onClose={onClose} title={producto?.id ? "Editar producto" : "Nuevo producto"} description="Completa los datos del producto. Las fotos se guardan localmente o en Supabase según esté configurado.">
      <DemoProductForm
        producto={producto || undefined}
        negocioId={negocioId}
        onClose={onClose}
        onSave={onSave}
      />
    </Sheet>
  );
}