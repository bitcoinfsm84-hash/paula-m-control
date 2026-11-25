"use client";

import { useState, useCallback } from "react";
import {
  Plus,
  X,
  Trash2,
  Edit,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { useAcceso } from "@/components/auth/AccesoProvider";
import { useSuperadminDemo } from "./demo";
import { DemoProductModal } from "./DemoProductModal";
import { type DemoProductoForm } from "./DemoProductForm";
import { getSupabaseSessionConTiempo } from "@/lib/supabase/client";

interface DemoProducto {
  id: string;
  slug: string;
  nombre: string;
  categoria: string;
  codigo: string;
  descripcion: string;
  precio: number;
  stock: number;
  imagen: string;
  etiquetas: string[];
  precioOferta?: number | null;
  precioCuotas?: number | null;
  cantidadCuotas?: number | null;
  imagenes?: string[];
  foto_estado?: "verde" | "amarillo" | "rojo" | null;
  foto_actualizada_en?: string | null;
  modoCuotas?: "contado" | "cuotas";
  montoCuota?: number | null;
}

export function DemoEditor() {
  const { esSuperadmin, userId } = useAcceso();
  const { toast } = useToast();
  const { isEditorOpen, openEditor, closeEditor } = useSuperadminDemo();

  if (!esSuperadmin) return null;

  const [activeTab, setActiveTab] = useState("productos");
  const [searchTerm, setSearchTerm] = useState("");
  const [productoModalOpen, setProductoModalOpen] = useState(false);
  const [productoModal, setProductoModal] = useState<DemoProducto | null>(null);
  const [guardando, setGuardando] = useState(false);

  const [editor, setEditor] = useState<{
    version: number;
    publicada: boolean;
    negocio: any;
    vendedora: any;
    duena: any;
    promo: any;
    productos: DemoProducto[];
    ventas: any[];
    caja: any;
  }>({
    version: 1,
    publicada: false,
    negocio: {},
    vendedora: {},
    duena: {},
    promo: {},
    productos: [],
    ventas: [],
    caja: {},
  });

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const sesion = await getSupabaseSessionConTiempo(5000);
    if (!sesion?.access_token) return {};
    return { Authorization: `Bearer ${sesion.access_token}` };
  }, []);

  const loadDemo = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/superadmin/demo", { headers });
      if (!response.ok) throw new Error("Error al cargar demo");
      const data = await response.json();
      if (data) {
        setEditor({
          version: data.version || 1,
          publicada: data.publicada || false,
          negocio: data.negocio || {},
          vendedora: data.vendedora || {},
          duena: data.duena || {},
          promo: data.promo || {},
          productos: (data.productos || []).map((p: any) => ({
            ...p,
            imagen: p.imagen_url ?? p.imagenes?.[0] ?? p.imagen ?? "",
          })),
          ventas: data.ventas || [],
          caja: data.caja || {},
        });
      }
    } catch (error) {
      toast({ title: "Error", description: "No se pudo cargar la demo", tone: "error" });
    }
  }, [toast, getAuthHeaders]);

  const handleOpenChange = useCallback((open: boolean) => {
    if (open) {
      openEditor();
      if (!localStorage.getItem("pm.sa.demoEditorLoaded")) {
        loadDemo();
        localStorage.setItem("pm.sa.demoEditorLoaded", "1");
      }
    } else {
      closeEditor();
    }
  }, [loadDemo, openEditor, closeEditor]);

  const publish = useCallback(async () => {
    if (!userId) return;
    try {
      const response = await fetch("/api/superadmin/demo/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actualizada_por: userId }),
      });
      if (!response.ok) throw new Error("Error al publicar");
      const data = await response.json();
      setEditor(prev => ({ ...prev, ...data, publicada: true }));
      toast({ title: "Demo publicada", tone: "success" });
    } catch (error) {
      toast({ title: "Error", description: "No se pudo publicar", tone: "error" });
    }
  }, [userId, toast]);

  const saveDemo = useCallback(async () => {
    if (!userId) return;
    setGuardando(true);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/superadmin/demo", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          version: editor.version,
          negocio: editor.negocio,
          vendedora: editor.vendedora,
          duena: editor.duena,
          promo: editor.promo,
          productos: editor.productos,
          ventas: editor.ventas,
          caja: editor.caja,
        }),
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Error al guardar");
      }
      const data = await response.json();
      setEditor({ ...editor, ...data });
      toast({ title: "Cambios guardados", tone: "success" });
    } catch (error) {
      toast({ title: "Error", description: error instanceof Error ? error.message : "No se pudo guardar", tone: "error" });
    } finally {
      setGuardando(false);
    }
  }, [editor, userId, getAuthHeaders, toast]);

  const addProducto = () => {
    setProductoModal(null);
    setProductoModalOpen(true);
  };

  const updateProducto = (id: string, field: string, value: any) => {
    setEditor(prev => ({
      ...prev,
      productos: prev.productos.map(p =>
        p.id === id ? { ...p, [field]: value } : p
      ),
    }));
  };

  const deleteProducto = (id: string) => {
    setEditor(prev => ({
      ...prev,
      productos: prev.productos.filter(p => p.id !== id),
    }));
  };

  const openProductoModal = (producto?: DemoProducto) => {
    setProductoModal(producto ?? null);
    setProductoModalOpen(true);
  };

  const handleSaveProducto = useCallback((productoGuardado: DemoProductoForm) => {
    setEditor(prev => ({
      ...prev,
      productos: prev.productos.some(p => p.id === productoGuardado.id)
        ? prev.productos.map(p => p.id === productoGuardado.id ? { ...p, ...productoGuardado } as DemoProducto : p)
        : [...prev.productos, productoGuardado as DemoProducto],
    }));
    setProductoModalOpen(false);
  }, []);

  const filteredProductos = editor.productos.filter(p =>
    p.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.codigo.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.categoria.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <>
      {isEditorOpen && (
        <div className="fixed inset-0 z-50 bg-ink/50 flex items-end sm:items-center sm:justify-center">
          <div className="relative w-full max-w-2xl bg-surface rounded-t-xl sm:rounded-xl border border-line shadow-lg max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-line p-4 sm:p-5">
              <div>
                <h2 className="font-display text-lg text-ink">Editor de Catálogo Demo</h2>
                <p className="text-sm text-ink-2 mt-1">Gestiona productos, negocio y promos</p>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                className="flex h-8 w-8 items-center justify-center rounded-md text-ink-3 hover:bg-surface-2"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex overflow-x-auto border-b border-line px-1">
              {["productos", "negocio", "promo", "publicar"].map(tab => (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={activeTab === tab}
                  onClick={() => setActiveTab(tab)}
                  className={cn(
                    "flex-1 min-w-0 rounded-t-lg border-b-2 px-4 py-2.5 text-xs font-semibold transition",
                    activeTab === tab
                      ? "border-ink bg-ink text-paper"
                      : "border-transparent text-ink-2 hover:bg-surface-2 hover:text-ink"
                  )}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {activeTab === "productos" && (
                <>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <Input
                      placeholder="Buscar producto..."
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      className="max-w-xs"
                    />
                    <Button type="button" variant="outline" size="sm" onClick={addProducto}>
                      <Plus className="h-4 w-4" /> Nuevo
                    </Button>
                  </div>
                  
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-surface-2">
                        <tr>
                          <th className="px-3 py-2 font-medium">Imagen</th>
                          <th className="px-3 py-2 font-medium">Nombre</th>
                          <th className="px-3 py-2 font-medium">Precio</th>
                          <th className="px-3 py-2 font-medium">Stock</th>
                          <th className="px-3 py-2 font-medium">Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredProductos.map(producto => (
                          <tr key={producto.id} className="border-t border-line/70">
                            <td className="px-3 py-2">
                              {producto.imagen ? (
                                <img src={producto.imagen} alt="" className="h-10 w-10 object-cover rounded" />
                              ) : (
                                <div className="h-10 w-10 bg-surface-2 rounded flex items-center justify-center text-ink-3">
                                  {producto.nombre?.slice(0, 1)}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2">
                              <Input
                                value={producto.nombre || ""}
                                onChange={e => updateProducto(producto.id, "nombre", e.target.value)}
                                className="h-8 text-sm"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <Input
                                type="number"
                                value={producto.precio || 0}
                                onChange={e => updateProducto(producto.id, "precio", parseFloat(e.target.value) || 0)}
                                className="h-8 w-20 text-sm"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <Input
                                type="number"
                                value={producto.stock || 0}
                                onChange={e => updateProducto(producto.id, "stock", parseInt(e.target.value) || 0)}
                                className="h-8 w-16 text-sm"
                              />
                            </td>
                            <td className="px-3 py-2 flex items-center gap-1">
                              <Button variant="ghost" size="icon" onClick={() => openProductoModal(producto)} className="text-ink-2" title="Editar">
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" size="icon" onClick={() => deleteProducto(producto.id)} className="text-danger">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {activeTab === "negocio" && (
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-medium text-ink-2">Nombre del negocio</label>
                    <Input 
                      value={editor.negocio?.nombre_negocio || ""} 
                      onChange={e => setEditor(p => ({ ...p, negocio: { ...p.negocio, nombre_negocio: e.target.value } }))} 
                      placeholder="Ej. Couture Boutique"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-ink-2">Teléfono</label>
                    <Input 
                      value={editor.negocio?.telefono || ""} 
                      onChange={e => setEditor(p => ({ ...p, negocio: { ...p.negocio, telefono: e.target.value } }))} 
                      placeholder="Ej. 11 5555-0101"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-ink-2">Slug</label>
                    <Input 
                      value={editor.negocio?.slug || ""} 
                      onChange={e => setEditor(p => ({ ...p, negocio: { ...p.negocio, slug: e.target.value } }))} 
                      placeholder="slug-del-negocio"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-ink-2">Instagram</label>
                    <Input 
                      value={editor.negocio?.instagram_url || ""} 
                      onChange={e => setEditor(p => ({ ...p, negocio: { ...p.negocio, instagram_url: e.target.value } }))} 
                      placeholder="https://instagram.com/ejemplo"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-ink-2">Envíos</label>
                    <Textarea 
                      value={editor.negocio?.envios_texto || ""} 
                      onChange={e => setEditor(p => ({ ...p, negocio: { ...p.negocio, envios_texto: e.target.value } }))} 
                      rows={2}
                    />
                  </div>
                </div>
              )}

              {activeTab === "promo" && (
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-medium text-ink-2">Producto ID</label>
                    <Input 
                      value={editor.promo?.productoId || ""} 
                      onChange={e => setEditor(p => ({ ...p, promo: { ...p.promo, productoId: e.target.value } }))} 
                      placeholder="UUID del producto en promo"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-ink-2">Descuento %</label>
                    <Input 
                      type="number" 
                      min="0" 
                      max="90" 
                      value={editor.promo?.descuentoPorcentaje || 0} 
                      onChange={e => setEditor(p => ({ ...p, promo: { ...p.promo, descuentoPorcentaje: parseInt(e.target.value) || 0 } }))} 
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-ink-2">Duración (días)</label>
                    <Input 
                      type="number" 
                      value={editor.promo?.duracionDias || 2} 
                      onChange={e => setEditor(p => ({ ...p, promo: { ...p.promo, duracionDias: parseInt(e.target.value) || 2 } }))} 
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-ink-2">Mensaje</label>
                    <Textarea 
                      value={editor.promo?.mensaje || ""} 
                      onChange={e => setEditor(p => ({ ...p, promo: { ...p.promo, mensaje: e.target.value } }))} 
                      rows={3}
                    />
                  </div>
                </div>
              )}

              {activeTab === "publicar" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-semibold text-lg">Publicar versión {editor.version}</h3>
                      <p className="text-sm text-ink-2">
                        La demo pública usará esta versión. Incrementa el número de versión.
                      </p>
                    </div>
                    <Badge tone={editor.publicada ? "accent" : "outline"}>
                      {editor.publicada ? "Publicada" : "Borrador"}
                    </Badge>
                  </div>
                  
                  <div className="flex items-center gap-4">
                    <label className="text-xs font-medium text-ink-2">Versión</label>
                    <Input
                      type="number"
                      min="1"
                      value={editor.version}
                      onChange={e => setEditor(p => ({ ...p, version: parseInt(e.target.value) || 1 }))}
                      className="w-24"
                    />
                    <Button
                      onClick={publish}
                      variant="primary"
                    >
                      Publicar versión
                    </Button>
                    <Button
                      onClick={saveDemo}
                      disabled={guardando}
                      variant="outline"
                    >
                      {guardando ? "Guardando..." : "Guardar cambios"}
                    </Button>
                  </div>
                  
                  <p className="text-xs text-ink-3">
                    Publicar crea una nueva versión publicada. La demo pública (/demo) leerá estos datos.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal edición producto */}
      {productoModalOpen && (
        <DemoProductModal
          open={productoModalOpen}
          onClose={() => setProductoModalOpen(false)}
          producto={productoModal}
          negocioId={editor.negocio?.id ?? "demo"}
          onSave={handleSaveProducto}
        />
      )}
    </>
  );
}