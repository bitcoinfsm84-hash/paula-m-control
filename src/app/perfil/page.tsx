"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { Camera, Check, Mail, MapPin, Phone, Store, UserRound } from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import {
  ThemeColorPicker,
  useTheme,
  type TemaPreferencia,
} from "@/components/ui/theme-toggle";
import { useSettings } from "@/hooks/useData";
import { comprimirFoto } from "@/lib/imagen";
import { initials } from "@/lib/format";

const MODOS_APARIENCIA: Array<{ value: string; label: string }> = [
  { value: "light", label: "Día" },
  { value: "dark", label: "Noche" },
  { value: "system", label: "Sistema" },
];

interface FormularioPerfil {
  perfilNombre: string;
  perfilEmail: string;
  perfilDireccion: string;
  negocioNombre: string;
  negocioTelefono: string;
  perfilFoto: string;
}

const VACIO: FormularioPerfil = {
  perfilNombre: "",
  perfilEmail: "",
  perfilDireccion: "",
  negocioNombre: "",
  negocioTelefono: "",
  perfilFoto: "",
};

export default function PerfilPage() {
  const { toast } = useToast();
  const { settings, updateSettings, isLoading } = useSettings();
  const { theme, setTheme } = useTheme();
  const [form, setForm] = useState<FormularioPerfil>(VACIO);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const inputFoto = useRef<HTMLInputElement>(null);
  const inicializado = useRef(false);

  // Carga inicial única: no pisa lo que la persona está escribiendo.
  useEffect(() => {
    if (isLoading || inicializado.current) return;
    inicializado.current = true;
    setForm({
      perfilNombre: settings.perfilNombre,
      perfilEmail: settings.perfilEmail,
      perfilDireccion: settings.perfilDireccion,
      negocioNombre: settings.negocioNombre,
      negocioTelefono: settings.negocioTelefono,
      perfilFoto: settings.perfilFoto,
    });
  }, [isLoading, settings]);

  const cambiar = (campo: keyof FormularioPerfil, valor: string) => {
    setForm((actual) => ({ ...actual, [campo]: valor }));
  };

  const elegirFoto = async (evento: ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0];
    evento.target.value = "";
    if (!archivo) return;

    if (!archivo.type.startsWith("image/")) {
      setError("Elegí un archivo de imagen (JPG, PNG o WebP).");
      return;
    }
    if (archivo.size > 8 * 1024 * 1024) {
      setError("La foto es muy grande: usá una imagen de hasta 8 MB.");
      return;
    }

    try {
      setError("");
      const dataUrl = await comprimirFoto(archivo);
      cambiar("perfilFoto", dataUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos procesar la foto.");
    }
  };

  const guardar = async () => {
    setError("");
    if (form.perfilEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.perfilEmail.trim())) {
      setError("Revisá el email: no parece válido.");
      return;
    }

    setGuardando(true);
    try {
      await updateSettings({
        perfilNombre: form.perfilNombre.trim(),
        perfilEmail: form.perfilEmail.trim(),
        perfilDireccion: form.perfilDireccion.trim(),
        negocioNombre: form.negocioNombre.trim() || "Paula M control",
        negocioTelefono: form.negocioTelefono.trim(),
        perfilFoto: form.perfilFoto,
      });
      toast({
        title: "Perfil guardado",
        description: "Tus datos y tu foto van a aparecer en los comprobantes.",
        tone: "success",
      });
    } catch {
      setError("No pudimos guardar el perfil. Probá de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  const nombreVisible = form.perfilNombre || form.negocioNombre || "Tu perfil";

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 pb-8">
      <PageHeader
        eyebrow="Cuenta"
        title="Mi perfil"
        subtitle="Tu foto y tus datos se usan en las tarjetas de ventas y cobros."
        backHref="/"
      />

      <Card>
        <div className="space-y-5 p-4 md:p-5">
          {/* Foto */}
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => inputFoto.current?.click()}
              className="focus-ring group relative h-24 w-24 shrink-0 overflow-hidden rounded-full border border-line bg-surface-2"
              aria-label="Cambiar foto de perfil"
            >
              {form.perfilFoto ? (
                <img
                  src={form.perfilFoto}
                  alt={`Foto de ${nombreVisible}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center font-display text-2xl font-semibold text-ink-2">
                  {initials(nombreVisible) || <UserRound className="h-8 w-8" />}
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-ink/60 py-1 text-[10px] font-semibold text-surface opacity-0 transition-opacity group-hover:opacity-100">
                <Camera className="h-3 w-3" aria-hidden="true" /> Cambiar
              </span>
            </button>

            <div className="min-w-0 flex-1 text-center sm:text-left">
              <p className="font-display text-title text-ink">{nombreVisible}</p>
              <p className="text-sm text-ink-3">
                Se muestra en el encabezado de cada comprobante.
              </p>
              <div className="mt-2 flex flex-wrap justify-center gap-2 sm:justify-start">
                <Button variant="outline" size="sm" onClick={() => inputFoto.current?.click()}>
                  <Camera className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Subir foto
                </Button>
                {form.perfilFoto ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => cambiar("perfilFoto", "")}
                  >
                    Quitar
                  </Button>
                ) : null}
              </div>
              <input
                ref={inputFoto}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={elegirFoto}
              />
            </div>
          </div>

          <hr className="rule" />

          {/* Datos personales */}
          <div className="space-y-4">
            <h2 className="text-h3 text-ink">Datos personales</h2>

            <Field label="Nombre y apellido" htmlFor="perfil-nombre">
              <div className="relative">
                <UserRound
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                  aria-hidden="true"
                />
                <Input
                  id="perfil-nombre"
                  className="pl-9"
                  autoComplete="name"
                  value={form.perfilNombre}
                  onChange={(e) => cambiar("perfilNombre", e.target.value)}
                  placeholder="Ej. Paula Gómez"
                />
              </div>
            </Field>

            <Field label="Email de contacto (opcional)" htmlFor="perfil-email">
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                  aria-hidden="true"
                />
                <Input
                  id="perfil-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  className="pl-9"
                  value={form.perfilEmail}
                  onChange={(e) => cambiar("perfilEmail", e.target.value)}
                  placeholder="Ej. paula@negocio.com"
                />
              </div>
            </Field>

            <Field label="Dirección (opcional)" htmlFor="perfil-direccion">
              <div className="relative">
                <MapPin
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                  aria-hidden="true"
                />
                <Input
                  id="perfil-direccion"
                  autoComplete="street-address"
                  className="pl-9"
                  value={form.perfilDireccion}
                  onChange={(e) => cambiar("perfilDireccion", e.target.value)}
                  placeholder="Ej. Av. San Martín 1240"
                />
              </div>
            </Field>
          </div>

          <hr className="rule" />

          {/* Negocio */}
          <div className="space-y-4">
            <h2 className="text-h3 text-ink">Negocio</h2>

            <Field label="Nombre del negocio" htmlFor="perfil-negocio">
              <div className="relative">
                <Store
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                  aria-hidden="true"
                />
                <Input
                  id="perfil-negocio"
                  className="pl-9"
                  value={form.negocioNombre}
                  onChange={(e) => cambiar("negocioNombre", e.target.value)}
                  placeholder="Ej. Paula M control"
                />
              </div>
            </Field>

            <Field label="Teléfono de contacto" htmlFor="perfil-telefono">
              <div className="relative">
                <Phone
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                  aria-hidden="true"
                />
                <Input
                  id="perfil-telefono"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  className="pl-9"
                  value={form.negocioTelefono}
                  onChange={(e) => cambiar("negocioTelefono", e.target.value)}
                  placeholder="Ej. 11 5555-4444"
                />
              </div>
            </Field>
            <p className="text-xs text-ink-3">
              Este teléfono y el email se imprimen en el pie de los comprobantes.
            </p>
          </div>

          {error ? (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="primary"
              onClick={guardar}
              loading={guardando}
              disabled={guardando}
              iconLeft={<Check className="h-4 w-4" aria-hidden="true" />}
              className="min-h-12 sm:min-h-11"
            >
              Guardar perfil
            </Button>
          </div>

          <hr className="rule" />

          <div id="apariencia" className="scroll-mt-24 space-y-4">
            <div>
              <h2 className="text-h3 text-ink">Apariencia</h2>
              <p className="mt-1 text-sm text-ink-2">
                Elegí el tema de la app y de los comprobantes. Cada estilo tiene
                su versión día y noche.
              </p>
            </div>

            <Segmented
              value={theme}
              onChange={(valor) => setTheme(valor as TemaPreferencia)}
              options={MODOS_APARIENCIA}
              ariaLabel="Modo día o noche"
            />

            <div className="space-y-2">
              <p className="text-sm font-medium text-ink">Tema de la libreta</p>
              <ThemeColorPicker />
            </div>

            <p className="text-xs text-ink-3">
              Los comprobantes nuevos usan el tema activo de la app.
            </p>
          </div>
        </div>
      </Card>

      <p className="text-center text-xs text-ink-3">
        La foto y los datos se guardan en este dispositivo, dentro de tu cuenta.{" "}
        <Link href="/terminos" className="underline">
          Términos
        </Link>{" "}
        ·{" "}
        <Link href="/aviso-legal" className="underline">
          Privacidad
        </Link>
      </p>
    </div>
  );
}
