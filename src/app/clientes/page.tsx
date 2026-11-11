"use client";

import React, { useState } from "react";
import Link from "next/link";
import { 
  Users, 
  Search, 
  Plus, 
  Phone, 
  MessageCircle, 
  MapPin, 
  ChevronRight,
  UserPlus
} from "lucide-react";
import { MobileContainer } from "@/components/layout/MobileContainer";
import { AppHeader } from "@/components/layout/AppHeader";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import { useClientes } from "@/hooks/useData";
import { NuevoClienteModal } from "@/components/clientes/NuevoClienteModal";

export default function ClientesPage() {
  const { clientes, isLoading } = useClientes();
  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);

  const filteredClientes = clientes.filter((c) =>
    c.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (c.telefono && c.telefono.includes(searchTerm))
  );

  return (
    <MobileContainer>
      <AppHeader
        title="Directorio de Clientas"
        subtitle={`${clientes.length} registradas`}
        action={
          <Button 
            size="sm" 
            onClick={() => setIsModalOpen(true)}
            className="h-9 gap-1 font-semibold"
          >
            <Plus className="w-4 h-4" />
            Nueva
          </Button>
        }
      />

      <div className="p-4 space-y-3">
        {/* Buscador táctil */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por nombre o teléfono..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 h-11 bg-slate-50 dark:bg-slate-900 border-border"
          />
        </div>

        {/* Resumen rápido */}
        <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
          <span>Clienta y Deuda Actual</span>
          <span>Acciones</span>
        </div>

        {/* Lista de clientas */}
        {filteredClientes.length === 0 ? (
          <Card className="p-8 text-center border-dashed">
            <Users className="w-10 h-10 text-muted-foreground mx-auto mb-2 opacity-40" />
            <h4 className="font-bold text-sm text-foreground">
              {searchTerm ? "Sin resultados" : "Aún no tienes clientas"}
            </h4>
            <p className="text-xs text-muted-foreground mt-1 mb-4">
              {searchTerm ? "Prueba buscando con otro término." : "Agrega tu primera clienta para comenzar."}
            </p>
            <Button 
              size="sm" 
              onClick={() => setIsModalOpen(true)}
              className="gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              Agregar Clienta
            </Button>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {filteredClientes.map((cliente) => (
              <Card
                key={cliente.id}
                className="border-border hover:border-primary/50 transition-all duration-150"
              >
                <div className="p-3.5">
                  <div className="flex items-start justify-between">
                    <Link href={`/clientes/${cliente.id}`} className="flex-1 pr-2">
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-sm text-foreground hover:text-primary transition-colors">
                          {cliente.nombre}
                        </h4>
                        {(cliente.cuotas_atrasadas || 0) > 0 && (
                          <Badge variant="destructive" className="text-[10px] py-0 px-1.5 h-4">
                            Atrasada ({cliente.cuotas_atrasadas})
                          </Badge>
                        )}
                      </div>

                      {cliente.direccion && (
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1">
                          <MapPin className="w-3 h-3 flex-shrink-0" />
                          <span className="truncate">{cliente.direccion}</span>
                        </div>
                      )}

                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          Debe: {formatCurrency(cliente.total_deuda || 0)}
                        </span>
                      </div>
                    </Link>

                    {/* Acciones directas de comunicación */}
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex items-center gap-1">
                        {cliente.telefono && (
                          <>
                            <a
                              href={`https://wa.me/${cliente.telefono.replace(/[^0-9]/g, "")}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 active:scale-95 transition-all"
                              title="WhatsApp"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                            <a
                              href={`tel:${cliente.telefono}`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 active:scale-95 transition-all"
                              title="Llamar"
                            >
                              <Phone className="w-4 h-4" />
                            </a>
                          </>
                        )}
                      </div>
                      <Link
                        href={`/clientes/${cliente.id}`}
                        className="text-primary text-xs font-semibold flex items-center gap-0.5 hover:underline"
                      >
                        Ver ficha <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <NuevoClienteModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </MobileContainer>
  );
}
