"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Save,
  Trash2,
  Youtube,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { VideoYouTube } from "@/components/contenido/video-youtube";
import {
  guardarContenidoLanding,
  leerContenidoLandingAdmin,
  type ContenidoLanding,
} from "@/lib/contenidoLandingNube";
import { analizarEnlaceYouTube } from "@/lib/youtube";

/**
 * Editor del video de la landing (Superadmin).
 *
 * Valida el link en el cliente, muestra una vista previa que solo monta el
 * iframe al hacer clic y guarda por RPC. Si la Fase 77 no está aplicada, el
 * formulario sigue sirviendo para validar/previsualizar pero no persiste.
 */
export function ContenidoLandingCard() {
  const { toast } = useToast();
  const [url, setUrl] = useState("");
  const [guardado, setGuardado] = useState<ContenidoLanding | null>(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [sinSql, setSinSql] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const analisis = analizarEnlaceYouTube(url);
  const vacio = url.trim().length === 0;
  const cambios = (guardado?.youtubeUrl ?? "") !== (analisis?.url ?? "");
  const ocupado = cargando || guardando;

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    const resultado = await leerContenidoLandingAdmin();
    setCargando(false);

    if (!resultado.ok) {
      setSinSql(Boolean(resultado.sinSql));
      if (!resultado.sinSql) {
        setError(resultado.error ?? "No pudimos leer el video.");
      }
      return;
    }

    setSinSql(false);
    setGuardado(resultado.contenido ?? null);
    setUrl(resultado.contenido?.youtubeUrl ?? "");
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const guardar = async () => {
    if (!vacio && !analisis) {
      setError("El link no parece un video válido de YouTube.");
      return;
    }

    setGuardando(true);
    setError(null);
    const resultado = await guardarContenidoLanding(vacio ? null : url);
    setGuardando(false);

    if (!resultado.ok) {
      setSinSql(Boolean(resultado.sinSql));
      if (!resultado.sinSql) {
        setError(resultado.error ?? "No pudimos guardar el video.");
      }
      toast({
        title: "No pudimos guardar el video",
        description: resultado.error,
        tone: "error",
      });
      return;
    }

    setSinSql(false);
    setGuardado(resultado.contenido ?? null);
    setUrl(resultado.contenido?.youtubeUrl ?? "");
    toast({
      title: vacio ? "Video quitado de la landing" : "Video actualizado",
      description: "La landing lo toma en la próxima visita, sin caché vieja.",
      tone: "success",
    });
  };

  const quitar = async () => {
    setGuardando(true);
    setError(null);
    const resultado = await guardarContenidoLanding(null);
    setGuardando(false);

    if (!resultado.ok) {
      setSinSql(Boolean(resultado.sinSql));
      if (!resultado.sinSql) {
        setError(resultado.error ?? "No pudimos quitar el video.");
      }
      return;
    }

    setSinSql(false);
    setGuardado(resultado.contenido ?? null);
    setUrl("");
    toast({
      title: "Video quitado de la landing",
      description: "El bloque de video deja de mostrarse.",
      tone: "success",
    });
  };

  return (
    <Card>
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Youtube aria-hidden="true" className="h-4 w-4 text-accent" />
              <h2 className="text-h2 text-ink">Video de la landing</h2>
              <Badge tone={guardado?.videoId ? "accent" : "outline"}>
                {guardado?.videoId ? "Publicado" : "Sin video"}
              </Badge>
            </div>
            <p className="mt-1 max-w-2xl text-sm text-ink-2">
              Pegá un link de YouTube para mostrarlo en{" "}
              <code className="rounded bg-surface-2 px-1 text-xs">/inicio</code>.
              El reproductor se carga solo cuando la persona hace clic.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void cargar()}
            loading={cargando}
            iconLeft={<RefreshCw className="h-4 w-4" />}
          >
            Recargar
          </Button>
        </div>

        {sinSql ? (
          <p className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-amber"
            />
            <span>
              Falta aplicar la Fase 77 (
              <code className="rounded bg-paper/60 px-1 text-xs">
                supabase/sql/fase77-contenido-landing.sql
              </code>
              ). Mientras tanto podés validar y previsualizar el link, pero no
              se guarda.
            </span>
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger-soft/50 px-3 py-2 text-sm text-danger"
          >
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            {error}
          </p>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start">
          <div className="space-y-3">
            <div className="flex w-full flex-col gap-1.5">
              <label
                htmlFor="landing-youtube"
                className="text-sm font-medium text-ink-2"
              >
                Link de YouTube
              </label>
              <input
                id="landing-youtube"
                type="url"
                value={url}
                onChange={(evento) => setUrl(evento.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                autoComplete="off"
                spellCheck={false}
                className="focus-ring h-11 w-full rounded-md border border-line bg-surface px-3 text-body text-ink transition-[border-color,background-color,color] duration-[var(--dur)] ease-paper placeholder:text-ink-3 hover:border-line-strong"
              />
            </div>

            <p className="text-xs text-ink-2">
              Acepta <code className="text-xs">watch</code>,{" "}
              <code className="text-xs">youtu.be</code>,{" "}
              <code className="text-xs">shorts</code> y{" "}
              <code className="text-xs">embed</code>. El video se publica sin
              exponer datos internos.
            </p>

            {!vacio && !analisis ? (
              <p role="alert" className="text-sm text-danger">
                No pudimos reconocer un video en ese link. Revisá que sea de
                YouTube y que tenga un ID de 11 caracteres.
              </p>
            ) : null}

            {analisis ? (
              <p className="flex items-start gap-2 rounded-md border border-accent/25 bg-accent-soft/40 px-3 py-2 text-sm text-accent">
                <CheckCircle2
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span>
                  Link válido · ID{" "}
                  <code className="text-xs">{analisis.videoId}</code>
                  {cambios ? " · cambios sin guardar" : " · guardado"}
                </span>
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => void guardar()}
                loading={guardando}
                disabled={ocupado || sinSql || (!vacio && !analisis) || !cambios}
                iconLeft={<Save className="h-4 w-4" />}
              >
                {vacio ? "Guardar sin video" : "Guardar en la landing"}
              </Button>
              <Button
                variant="ghost"
                onClick={() => void quitar()}
                disabled={ocupado || sinSql || !guardado?.videoId}
                iconLeft={<Trash2 className="h-4 w-4" />}
              >
                Quitar video
              </Button>
            </div>

            <p className="text-xs text-ink-2">
              La landing no usa caché estática para este bloque: el cambio se
              ve en la próxima visita. Hasta que la persona toque “Ver video”,
              no se carga el reproductor ni se envían cookies de YouTube.
            </p>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-ink-2">
              Vista previa
            </p>
            {analisis ? (
              <VideoYouTube
                videoId={analisis.videoId}
                titulo="Vista previa del video de la landing"
              />
            ) : (
              <div className="flex aspect-video items-center justify-center rounded-xl border border-dashed border-line bg-surface-2/40 px-4 text-center text-sm text-ink-2">
                Pegá un link válido para ver la miniatura y probar el
                reproductor.
              </div>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
