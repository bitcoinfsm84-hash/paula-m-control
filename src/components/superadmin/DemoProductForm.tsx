"use client";

import { useMemo, useState, type ChangeEvent, useRef } from "react";
import { Camera, LoaderCircle, X, Image, Plus, Trash2, CheckCheck, Edit } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

import { useToast } from "@/components/ui/toast";
import { validarArchivoImagen, MAX_IMAGEN_BYTES } from "@/lib/imagenes";
import { comprimirFoto } from "@/lib/imagen";
import { subirImagenProducto } from "@/lib/storageProductos";

export interface DemoProductoForm {
  id?: string;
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
  /** Modo de venta: solo contado o con plan de cuotas */
  modoCuotas?: "contado" | "cuotas";
  montoCuota?: number | null;
}

const ETIQUETAS_DISPONIBLES = [
  "Oferta", "Nuevo", "Más vendido", "Temporada",
  "ocasion:navidad", "ocasion:dia-madre", "ocasion:reyes"
];

const OCASIONES_INTERNAS = [
  { id: "ocasion:navidad", label: "Navidad", icon: "🎄" },
  { id: "ocasion:dia-madre", label: "Día de la Madre", icon: "💐" },
  { id: "ocasion:reyes", label: "Reyes Magos", icon: "👑" },
] as const;

interface DemoProductFormProps {
  producto?: DemoProductoForm;
  negocioId?: string | null;
  onClose: () => void;
  onSave: (producto: DemoProductoForm) => void;
}

export function DemoProductForm({
  producto,
  negocioId,
  onClose,
  onSave,
}: DemoProductFormProps) {
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>(producto?.imagen ?? "");
  const [galeria, setGaleria] = useState<string[]>([
    producto?.imagen ?? "",
  ]);
  const [fotoPrincipalIdx, setFotoPrincipalIdx] = useState(0);
  const [conCuotas, setConCuotas] = useState(producto?.modoCuotas === "cuotas");
  const [fotoEstado, setFotoEstado] = useState<"verde" | "amarillo" | "rojo" | null>(
    (producto as DemoProductoForm)?.foto_estado ?? (producto?.imagen ? "verde" : null)
  );
  
  const [formData, setFormData] = useState<DemoProductoForm>({
    id: producto?.id ?? crypto.randomUUID(),
    slug: producto?.slug ?? "",
    nombre: producto?.nombre ?? "",
    categoria: producto?.categoria ?? "Ropa",
    codigo: producto?.codigo ?? "",
    descripcion: producto?.descripcion ?? "",
    precio: producto?.precio ?? 0,
    stock: producto?.stock ?? 0,
    imagen: galeria[0] ?? "",
    etiquetas: producto?.etiquetas ?? [],
    precioOferta: producto?.precioOferta ?? null,
    precioCuotas: producto?.precioCuotas ?? null,
    cantidadCuotas: producto?.cantidadCuotas ?? null,
    modoCuotas: conCuotas ? "cuotas" : "contado",
    montoCuota: producto?.precioCuotas ?? null,
    imagenes: (producto as DemoProductoForm)?.imagenes ?? [],
    foto_estado: (producto as DemoProductoForm)?.foto_estado ?? null,
    foto_actualizada_en: (producto as DemoProductoForm)?.foto_actualizada_en ?? null,
  });

  const generarSlug = (nombre: string) => {
    return nombre
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "producto";
  };

  const handleInputChange = (field: keyof DemoProductoForm, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const agregarEtiqueta = (etiqueta: string) => {
    if (!formData.etiquetas.includes(etiqueta)) {
      setFormData(prev => ({
        ...prev,
        etiquetas: [...prev.etiquetas, etiqueta],
      }));
    }
  };

  const eliminarEtiqueta = (etiqueta: string) => {
    setFormData(prev => ({
      ...prev,
      etiquetas: prev.etiquetas.filter(e => e !== etiqueta),
    }));
  };

  const handleCuotasChange = (field: "precioCuotas" | "cantidadCuotas", value: any) => {
    if (field === "precioCuotas") {
      const monto = value ? parseInt(value) : null;
      setFormData(prev => ({ ...prev, precioCuotas: monto, montoCuota: monto }));
    } else {
      const cantidad = value ? parseInt(value) : null;
      setFormData(prev => ({ ...prev, cantidadCuotas: cantidad }));
    }
  };

  const totalCuotas = useMemo(() => {
    if (!formData.cantidadCuotas || !formData.precioCuotas) return null;
    return formData.cantidadCuotas * formData.precioCuotas;
  }, [formData.cantidadCuotas, formData.precioCuotas]);

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    
    if (!archivo.type.startsWith("image/")) {
      toast({ title: "Error", description: "Elegí una imagen JPG, PNG o WebP", tone: "error" });
      return;
    }
    if (archivo.size > MAX_IMAGEN_BYTES) {
      toast({ title: "Error", description: "La imagen es muy grande (máx. 5 MB)", tone: "error" });
      return;
    }
    if (galeria.length >= 5) {
      toast({ title: "Error", description: "Máximo 5 fotos por producto", tone: "error" });
      return;
    }
    
    setSubiendo(true);
    try {
      const dataUrl = await comprimirFoto(archivo, 1080, 0.76);
      setGaleria(prev => [...prev, dataUrl]);
      setFormData(prev => ({ ...prev, imagen: dataUrl }));
      toast({ title: "Foto agregada", tone: "success" });
    } catch (error) {
      toast({ title: "Error", description: "No pudimos cargar la imagen", tone: "error" });
    } finally {
      setSubiendo(false);
      e.target.value = "";
    }
  };

  const quitarFoto = (idx: number) => {
    if (galeria.length <= 1) return;
    setGaleria(prev => prev.filter((_, i) => i !== idx));
    if (fotoPrincipalIdx === idx) {
      setFotoPrincipalIdx(0);
    }
  };

  const setPrincipal = (idx: number) => {
    setFotoPrincipalIdx(idx);
    setGaleria(prev => {
      const nueva = [...prev];
      [nueva[0], nueva[idx]] = [nueva[idx], nueva[0]];
      return nueva;
    });
  };

  const handleSave = () => {
    if (!formData.nombre.trim()) {
      toast({ title: "Error", description: "El nombre es obligatorio", tone: "error" });
      return;
    }
    if (!formData.slug.trim()) {
      toast({ title: "Error", description: "El slug es obligatorio", tone: "error" });
      return;
    }
    if (formData.precio <= 0) {
      toast({ title: "Error", description: "El precio debe ser mayor a 0", tone: "error" });
      return;
    }
    if (conCuotas) {
      if (!formData.cantidadCuotas || formData.cantidadCuotas <= 0) {
        toast({ title: "Error", description: "Indicá la cantidad de cuotas", tone: "error" });
        return;
      }
      if (!formData.precioCuotas || formData.precioCuotas <= 0) {
        toast({ title: "Error", description: "Indicá el monto por cuota", tone: "error" });
        return;
      }
    }

    const payload: DemoProductoForm = {
      ...formData,
      imagen: galeria[0] ?? "",
      imagenes: galeria.length > 1 ? galeria : undefined,
      modoCuotas: conCuotas ? ("cuotas" as const) : ("contado" as const),
      montoCuota: conCuotas ? formData.precioCuotas ?? null : null,
      foto_estado: fotoEstado,
      foto_actualizada_en: fotoEstado ? new Date().toISOString() : undefined,
    };
    onSave(payload);
    onClose();
  };

  const renderFotoPreview = () => (
    <div className="flex flex-wrap gap-2 mb-3">
      {galeria.filter(Boolean).map((url, i) => (
        <div key={i} className={`relative w-20 h-20 rounded-lg border border-line bg-surface-2 overflow-hidden ${i === fotoPrincipalIdx ? "ring-2 ring-primary" : ""}`}>
          <img src={url} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
          {galeria.length > 1 && (
            <>
              {i !== 0 && (
                <button
                  type="button"
                  onClick={() => setPrincipal(i)}
                  className="absolute top-1 left-1 p-1 bg-black/50 text-white rounded-full hover:bg-black/70"
                  title="Hacer principal"
                >
                  <CheckCheck className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => quitarFoto(i)}
                className="absolute top-1 right-1 p-1 bg-red-500/80 text-white rounded-full hover:bg-red-600"
                title="Quitar foto"
              >
                <X className="h-3 w-3" />
              </button>
            </>
          )}
        </div>
      ))}
      {galeria.length < 5 && (
        <label className="w-20 h-20 rounded-lg border-2 border-dashed border-line bg-surface-2 flex items-center justify-center cursor-pointer">
          <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" ref={input} />
          <Camera className="h-6 w-6 text-ink-3" />
        </label>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-semibold">
          {producto?.id ? "Editar producto" : "Nuevo producto"}
        </h3>
        <button
          onClick={onClose}
          className="text-ink-3 hover:text-ink"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {renderFotoPreview()}
         
      <div className="space-y-3">
        <div>
          <label className="text-xs font-medium text-ink-2">Nombre</label>
          <Input
            value={formData.nombre}
            onChange={e => {
              const nombre = e.target.value;
              handleInputChange("nombre", nombre);
              if (!formData.slug) {
                handleInputChange("slug", generarSlug(nombre));
              }
            }}
            placeholder="Nombre del producto"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-ink-2">Slug</label>
          <Input
            value={formData.slug}
            onChange={e => handleInputChange("slug", e.target.value)}
            placeholder="slug-del-producto"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-ink-2">Categoría</label>
          <select
            className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm"
            value={formData.categoria}
            onChange={e => handleInputChange("categoria", e.target.value)}
          >
            <option value="Ropa">Ropa</option>
            <option value="Accesorios">Accesorios</option>
            <option value="Perfumes">Perfumes</option>
            <option value="Calzado">Calzado</option>
            <option value="Hogar">Hogar</option>
          </select>
        </div>

        <div>
          <label className="text-xs font-medium text-ink-2">Código</label>
          <Input
            value={formData.codigo}
            onChange={e => handleInputChange("codigo", e.target.value)}
            placeholder="Código de barras"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-ink-2">Descripción</label>
          <Textarea
            value={formData.descripcion || ""}
            onChange={e => handleInputChange("descripcion", e.target.value)}
            placeholder="Descripción del producto"
            rows={2}
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-xs font-medium text-ink-2">Precio</label>
            <Input
              type="number"
              value={formData.precio}
              onChange={e => handleInputChange("precio", parseInt(e.target.value) || 0)}
              className="w-full"
              min="0"
              step="100"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-2">Stock</label>
            <Input
              type="number"
              value={formData.stock}
              onChange={e => handleInputChange("stock", parseInt(e.target.value) || 0)}
              className="w-full"
              min="0"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-2">Precio de oferta</label>
            <Input
              type="number"
              value={formData.precioOferta || ""}
              onChange={e => handleInputChange("precioOferta", e.target.value ? parseInt(e.target.value) : null)}
              className="w-full"
              min="0"
              step="100"
              placeholder="Opcional"
            />
          </div>
        </div>

        {/* Selector Contado vs Cuotas */}
        <div className="space-y-3">
          <label className="text-xs font-medium text-ink-2">Modalidad de venta</label>
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={conCuotas}
                onChange={e => setConCuotas(e.target.checked)}
                className="w-4 h-4 rounded border-line text-primary focus:ring-2 focus:ring-primary/20"
              />
              <span className="text-sm">
                {conCuotas ? "💳 Cuotas + monto" : "💵 Solo de contado"}
              </span>
            </label>
          </div>
          {conCuotas && (
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div>
                <label className="text-xs font-medium text-ink-2">Monto por cuota</label>
                <Input
                  type="number"
                  value={formData.precioCuotas || ""}
                  onChange={e => handleCuotasChange("precioCuotas", e.target.value)}
                  placeholder="Ej: 15000"
                  min="1"
                  step="100"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-ink-2">Cantidad de cuotas</label>
                <Input
                  type="number"
                  value={formData.cantidadCuotas || ""}
                  onChange={e => handleCuotasChange("cantidadCuotas", e.target.value)}
                  placeholder="Ej: 3"
                  min="1"
                  max="12"
                />
              </div>
              <div className="col-span-2">
                <label className="text-xs font-medium text-ink-2">Total en cuotas</label>
                <div className="rounded-md border border-line bg-surface px-3 py-2 text-sm font-mono">
                  {totalCuotas && formData.precioCuotas ? `${formData.cantidadCuotas} x $${formData.precioCuotas.toLocaleString()} = $${totalCuotas.toLocaleString()}` : "Completá monto y cuotas"}
                </div>
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="text-xs font-medium text-ink-2">Etiquetas (coma separada)</label>
          <Input
            value={formData.etiquetas.join(", ")}
            onChange={e => handleInputChange("etiquetas", e.target.value.split(",").map(e => e.trim()).filter(e => e))}
            placeholder="Oferta, Nuevo, ocasion:navidad"
          />
          
          {formData.etiquetas.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {formData.etiquetas.map(etiqueta => (
                <Badge key={etiqueta} tone="neutral" className="cursor-pointer" onClick={() => eliminarEtiqueta(etiqueta)}>
                  {etiqueta} <X className="h-3 w-3 ml-1" />
                </Badge>
              ))}
            </div>
          )}
          
          <div className="mt-2 flex flex-wrap gap-1">
            {/* Etiquetas comerciales */}
            {["Oferta", "Nuevo", "Más vendido", "Temporada"].filter(e => !formData.etiquetas.includes(e)).map(etiqueta => (
              <button
                key={etiqueta}
                type="button"
                className="text-xs rounded-full px-2 py-0.5 bg-surface-2 hover:bg-surface-3"
                onClick={() => agregarEtiqueta(etiqueta)}
              >
                +{etiqueta}
              </button>
            ))}
            
            {/* Ocasiones internas */}
            <div className="flex flex-wrap gap-1 border-t border-line pt-2 mt-2">
              <span className="text-xs text-ink-3 w-full">Ocasiones:</span>
              {OCASIONES_INTERNAS.map(oc => {
                const tiene = formData.etiquetas.includes(oc.id);
                return (
                  <button
                    key={oc.id}
                    type="button"
                    className={`text-xs rounded-full px-2 py-0.5 ${tiene ? "bg-primary/20 text-primary" : "bg-surface-2 hover:bg-surface-3"}`}
                    onClick={() => {
                      if (tiene) eliminarEtiqueta(oc.id);
                      else agregarEtiqueta(oc.id);
                    }}
                  >
                    {tiene ? "✓ " : "+"} {oc.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

      </div>

      <div className="flex justify-end gap-2 pt-4">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={handleSave}>
          Guardar
        </Button>
      </div>
    </div>
  );
}