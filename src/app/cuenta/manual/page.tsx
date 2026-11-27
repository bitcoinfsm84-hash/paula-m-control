import { Suspense } from "react";

import { ManualOperativo } from "@/components/manual/ManualOperativo";

export const metadata = {
  title: "Manual operativo — Paula M Control",
  description: "Guía completa para usar el catálogo, ventas y gestión",
};

export default function ManualPage() {
  return (
    <Suspense fallback={null}>
      <div className="py-8">
        <ManualOperativo />
      </div>
    </Suspense>
  );
}