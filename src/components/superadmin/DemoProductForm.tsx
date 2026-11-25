"use client";

import { useState, type ChangeEvent, useRef } from "react";
import { Camera, LoaderCircle, X } from "lucide-react";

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
}

const ETIQUETAS_DISPONIBLES = [
  "Oferta", "Nuevo", "Más vendido", "Temporada",
  "ocasion:navidad", "ocasion:dia-madre", "ocasion:reyes"
];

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
    imagen: producto?.imagen ?? "",
    etiquetas: producto?.etiquetas ?? [],
    precioOferta: producto?.precioOferta ?? null,
    precioCuotas: producto?.precioCuotas ?? null,
    cantidadCuotas: producto?.cantidadCuotas ?? null,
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

    setSubiendo(true);
    try {
      const previewReader = new FileReader();
      previewReader.onload = () => {
        setPreviewUrl(previewReader.result as string);
      };
      previewReader.readAsDataURL(archivo);
      
      // Modo demo/local: usar data URL comprimida
      const dataUrl = await comprimirFoto(archivo, 1080, 0.76);
      setPreviewUrl(dataUrl);
      setFormData(prev => ({ ...prev, imagen: dataUrl }));
      
      toast({ title: "Foto cargada", description: "La imagen se guardó correctamente", tone: "success" });
    } catch (error) {
      toast({ 
        title: "Error", 
        description: error instanceof Error ? error.message : "No pudimos cargar la imagen", 
        tone: "error" 
      });
    } finally {
      setSubiendo(false);
      e.target.value = "";
    }
  };

  const removeImage = () => {
    setPreviewUrl("");
    setFormData(prev => ({ ...prev, imagen: "" }));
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

    onSave(formData);
    onClose();
  };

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

      <div className="flex items-center gap-4">
        <div className="relative h-20 w-20 rounded-lg border border-line bg-surface-2 overflow-hidden">
          {previewUrl ? (
            <img src={previewUrl} alt="Vista previa" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-ink-3 text-xs">
              Sin imagen
            </div>
          )}
        </div>
        
        <div className="flex-1 space-y-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => input.current?.click()}
            loading={subiendo}
            disabled={subiendo}
          >
            {subiendo ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
            {subiendo ? " Subiendo..." : " Agregar/ Cambiar foto"}
          </Button>
          
          {previewUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={removeImage}
              className="text-danger"
            >
              Quitar
            </Button>
          )}
          
          <input
            ref={input}
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="hidden"
          />
        </div>
      </div>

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
            {ETIQUETAS_DISPONIBLES.filter(e => !formData.etiquetas.includes(e)).map(etiqueta => (
              <button
                key={etiqueta}
                type="button"
                className="text-xs rounded-full px-2 py-0.5 bg-surface-2 hover:bg-surface-3"
                onClick={() => agregarEtiqueta(etiqueta)}
              >
                +{etiqueta}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-ink-2">Precio en cuotas</label>
            <Input
              type="number"
              value={formData.precioCuotas || ""}
              onChange={e => handleInputChange("precioCuotas", e.target.value ? parseInt(e.target.value) : null)}
              placeholder="Opcional"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-2">Cuotas</label>
            <Input
              type="number"
              value={formData.cantidadCuotas || ""}
              onChange={e => handleInputChange("cantidadCuotas", e.target.value ? parseInt(e.target.value) : null)}
              placeholder="Opcional"
            />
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