import { inicialesNegocio, type NegocioCatalogo } from "@/lib/catalogo";
import { cn } from "@/lib/utils";
import { urlImagenVisible } from "./helpers";
import { ImagenConRespaldo } from "./imagen-con-respaldo";

export interface LogoNegocioProps {
  negocio: NegocioCatalogo;
  tamano?: number;
  className?: string;
}

/**
 * Logo del negocio para el encabezado público.
 *
 * Si hay foto se muestra recortada; si no, las iniciales en un cuadrado con
 * borde hairline, igual que los monogramas del panel privado. Nunca se inventa
 * una imagen.
 */
export function LogoNegocio({
  negocio,
  tamano = 52,
  className,
}: LogoNegocioProps) {
  const logo = urlImagenVisible(negocio.logo_url);
  const marco = cn(
    "relative flex shrink-0 select-none items-center justify-center overflow-hidden rounded-sm border border-line bg-surface-2",
    className,
  );

  if (logo) {
    return (
      <span className={marco} style={{ width: tamano, height: tamano }}>
        <ImagenConRespaldo
          src={logo}
          alt={`Logo de ${negocio.nombre_negocio}`}
          respaldo={inicialesNegocio(negocio.nombre_negocio)}
          loading="eager"
          className="h-full w-full object-cover"
          respaldoClassName="font-display font-semibold leading-none text-ink-2"
        />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(marco, "font-display font-semibold leading-none text-ink-2")}
      style={{
        width: tamano,
        height: tamano,
        fontSize: Math.round(tamano * 0.34),
      }}
    >
      {inicialesNegocio(negocio.nombre_negocio)}
    </span>
  );
}
