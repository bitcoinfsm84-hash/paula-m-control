import type { SimboloFestivo as TipoSimboloFestivo } from "@/lib/calendarioEstacional";

const ROJO = "#b54a42";
const ROJO_OSCURO = "#8f3530";
const VERDE = "#2f6b4f";
const VERDE_CLARO = "#4f8a68";
const ORO = "#e3b956";
const ORO_OSCURO = "#c49a35";
const CREMA = "#fff8e8";
const TINTA = "#4a342d";
const PIEL = "#f6dcc3";

function Estrella({
  x,
  y,
  tamano,
  color = ORO,
}: {
  x: number;
  y: number;
  tamano: number;
  color?: string;
}) {
  const puntos: string[] = [];
  for (let punto = 0; punto < 10; punto += 1) {
    const radio = punto % 2 === 0 ? tamano / 2 : tamano / 4.5;
    const angulo = -Math.PI / 2 + (punto * Math.PI) / 5;
    puntos.push(
      `${x + Math.cos(angulo) * radio},${y + Math.sin(angulo) * radio}`,
    );
  }
  return <polygon points={puntos.join(" ")} fill={color} />;
}

/**
 * Colección de símbolos festivos dibujados a mano en SVG.
 * Son piezas independientes: no usan imágenes externas ni marcas de agua.
 */
export function SimboloFestivo({
  simbolo,
  className = "h-full w-full",
}: {
  simbolo: TipoSimboloFestivo;
  className?: string;
}) {
  const props = {
    viewBox: "0 0 32 32",
    className,
    "aria-hidden": true as const,
    focusable: "false" as const,
    shapeRendering: "geometricPrecision" as const,
  };

  switch (simbolo) {
    case "arbol":
      return (
        <svg {...props}>
          <rect x="14.5" y="25" width="3" height="5" fill={TINTA} />
          <path d="M16 3 7 15h5l-5 7h7l-3 4h10l-3-4h7l-5-7h5L16 3Z" fill={VERDE} />
          <path d="M16 3 11.5 10h9L16 3Z" fill={VERDE_CLARO} />
          <Estrella x={16} y={3} tamano={5} />
          <circle cx="12" cy="17" r="1" fill={ORO} />
          <circle cx="20" cy="20" r="1" fill={ROJO} />
        </svg>
      );

    case "papa-noel":
      return (
        <svg {...props}>
          <path d="M7 15c0-7 4-10 9-10s9 3 9 10H7Z" fill={ROJO} />
          <rect x="6" y="13.5" width="20" height="4" rx="2" fill={CREMA} />
          <circle cx="25" cy="9" r="3" fill={CREMA} />
          <circle cx="16" cy="21" r="7" fill={PIEL} />
          <path d="M10 22c0 5 3 7 6 7s6-2 6-7c-2 2-4 3-6 3s-4-1-6-3Z" fill={CREMA} />
          <circle cx="13" cy="20" r="1" fill={TINTA} />
          <circle cx="19" cy="20" r="1" fill={TINTA} />
          <path d="M15.5 23h1c0 1-1 1-1 0Z" fill={ROJO} />
          <circle cx="20.5" cy="22.5" r="1.5" fill="#e8a99c" />
        </svg>
      );

    case "gorro":
      return (
        <svg {...props}>
          <path d="M5 24c2-11 8-17 15-16 3 1 4 5 2 9-2 4-5 6-5 9 0 2-2 3-4 2-2-1-3-3-8-4Z" fill={ROJO} />
          <path d="M4 24c5 1 9 2 13 0 2-1 3-4 4-7" stroke={CREMA} strokeWidth="4" fill="none" strokeLinecap="round" />
          <circle cx="26" cy="10" r="4" fill={CREMA} />
          <circle cx="8" cy="25" r="3" fill={CREMA} />
        </svg>
      );

    case "regalo":
      return (
        <svg {...props}>
          <ellipse cx="11" cy="8" rx="5" ry="3" transform="rotate(-24 11 8)" fill={VERDE} />
          <ellipse cx="21" cy="8" rx="5" ry="3" transform="rotate(24 21 8)" fill={VERDE} />
          <rect x="4" y="13" width="24" height="16" rx="2.5" fill={ROJO} />
          <rect x="3" y="9" width="26" height="6" rx="2" fill={ROJO_OSCURO} />
          <rect x="14" y="9" width="4" height="20" fill={ORO} />
          <rect x="4" y="18.5" width="24" height="2.2" fill={ORO} />
          <circle cx="16" cy="9" r="2.2" fill={ORO} />
        </svg>
      );

    case "muneco-nieve":
      return (
        <svg {...props}>
          <circle cx="16" cy="23" r="7" fill="#f7f3e8" stroke="#d8cdbb" strokeWidth="1" />
          <circle cx="16" cy="12" r="5.5" fill="#f7f3e8" stroke="#d8cdbb" strokeWidth="1" />
          <path d="M7 7h18l-2 4H9L7 7Z" fill={TINTA} />
          <rect x="6" y="10" width="20" height="2.5" rx="1" fill={VERDE} />
          <path d="M16 14 9 17l7 2Z" fill={ROJO} />
          <circle cx="13" cy="11" r="0.9" fill={TINTA} />
          <circle cx="19" cy="11" r="0.9" fill={TINTA} />
          <circle cx="16" cy="22" r="1" fill={TINTA} />
          <circle cx="16" cy="26" r="1" fill={TINTA} />
          <path d="M8 20c3-2 5-1 8 0M18 20c3-1 5-2 8 0" stroke={VERDE} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case "copo":
      return (
        <svg {...props}>
          <g stroke={VERDE_CLARO} strokeWidth="2" strokeLinecap="round">
            <path d="M16 3v26M5 9l22 14M27 9 5 23" />
            <path d="m11 5 5 4 5-4M11 27l5-4 5 4M4 14l6 1 2-5M28 18l-6-1-2 5M28 14l-6 1-2-5M4 18l6-1 2 5" />
          </g>
          <circle cx="16" cy="16" r="2" fill={ORO} />
        </svg>
      );

    case "caramelo":
      return (
        <svg {...props}>
          <path
            d="M11 28c-5-7 0-15 6-16 4-1 7 2 7 6 0 3-2 5-5 5-2 0-4-1-4-4"
            stroke={ROJO}
            strokeWidth="7"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M11 28c-5-7 0-15 6-16 4-1 7 2 7 6 0 3-2 5-5 5-2 0-4-1-4-4"
            stroke={CREMA}
            strokeWidth="2"
            fill="none"
            strokeDasharray="3 4"
            strokeLinecap="round"
          />
          <path d="M20.5 8c2-2 4-2 5 0 1 2-1 4-3 4" stroke={CREMA} strokeWidth="2" fill="none" />
        </svg>
      );

    case "bota":
      return (
        <svg {...props}>
          <path d="M10 4h10v17c0 3 3 5 7 6 2 .5 2 3-1 3H9c-2 0-3-1-3-3V8c0-2 1-3 4-3Z" fill={ROJO} />
          <rect x="8" y="3" width="14" height="6" rx="3" fill={CREMA} />
          <path d="M10 24c4 2 9 1 13-1" stroke={CREMA} strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M12 10c2 2 5 3 8 2" stroke={VERDE} strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );

    case "corona":
      return (
        <svg {...props}>
          <circle cx="16" cy="15" r="10" fill="none" stroke={VERDE} strokeWidth="5" />
          <path d="M8 10c2-3 5-4 8-4s6 1 8 4" stroke={VERDE_CLARO} strokeWidth="2" fill="none" />
          <path d="M13 25c1 3 5 4 8 1l-3-2Z" fill={ROJO} />
          <circle cx="10" cy="10" r="1.8" fill={ROJO} />
          <circle cx="22" cy="10" r="1.8" fill={ROJO} />
          <circle cx="16" cy="6" r="1.5" fill={ROJO} />
          <circle cx="16" cy="15" r="2" fill={ORO} />
        </svg>
      );

    case "esfera":
      return (
        <svg {...props}>
          <path d="M14 3h4v4h-4z" fill={ORO} />
          <path d="M13 6c-1 1-1 3 0 4" stroke={ORO} strokeWidth="1.5" fill="none" />
          <circle cx="16" cy="18" r="10" fill={ROJO} />
          <path d="M7 15c5-3 13-3 18 0M8 21c4 3 12 3 16 0" stroke={CREMA} strokeWidth="2" fill="none" />
          <path d="M10 12c2-2 4-3 6-4" stroke={ORO} strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="16" cy="18" r="1.5" fill={ORO} />
        </svg>
      );

    case "campana":
      return (
        <svg {...props}>
          <path d="M7 24h18c-2-3-3-7-3-11 0-4-2-7-6-7s-6 3-6 7c0 4-1 8-3 11Z" fill={ORO} />
          <path d="M5 24h22" stroke={ORO_OSCURO} strokeWidth="2" strokeLinecap="round" />
          <circle cx="16" cy="28" r="2.5" fill={ORO_OSCURO} />
          <path d="M13 7c1-3 5-3 6 0" stroke={ROJO} strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M14 5c-2-1-4 0-4 2s3 2 4 1M18 5c2-1 4 0 4 2s-3 2-4 1" fill={ROJO} />
        </svg>
      );

    case "guirnalda":
      return (
        <svg {...props}>
          <path d="M3 9c6 8 20 8 26 0" stroke={VERDE} strokeWidth="1.8" fill="none" />
          <path d="M8 12v3M14 15v3M20 15v3M26 12v3" stroke={ORO_OSCURO} strokeWidth="1" />
          <circle cx="8" cy="17" r="2.4" fill={ROJO} />
          <circle cx="14" cy="20" r="2.4" fill={ORO} />
          <circle cx="20" cy="20" r="2.4" fill={VERDE_CLARO} />
          <circle cx="26" cy="17" r="2.4" fill={ROJO} />
          <circle cx="8" cy="16" r="0.8" fill={CREMA} />
          <circle cx="14" cy="19" r="0.8" fill={CREMA} />
          <circle cx="20" cy="19" r="0.8" fill={CREMA} />
          <circle cx="26" cy="16" r="0.8" fill={CREMA} />
        </svg>
      );

    case "corazon":
      return (
        <svg {...props}>
          <path d="M16 28C9 22 3 17 3 11.5 3 7 6.4 4 10.2 4c2.6 0 4.6 1.3 5.8 3.1C17.2 5.3 19.2 4 21.8 4 25.6 4 29 7 29 11.5 29 17 23 22 16 28Z" fill={ROJO} />
          <path d="M10 11.5c0-1.5 1.2-2.7 2.7-2.7.9 0 1.7.4 2.1 1.1" stroke={CREMA} strokeWidth="1.5" strokeLinecap="round" fill="none" />
          <circle cx="23" cy="9" r="2.8" fill={ORO} />
        </svg>
      );

    case "flor":
      return (
        <svg {...props}>
          <g fill="#d98294">
            <circle cx="16" cy="7" r="4" />
            <circle cx="10" cy="13" r="4" />
            <circle cx="22" cy="13" r="4" />
            <circle cx="12" cy="21" r="4" />
            <circle cx="20" cy="21" r="4" />
          </g>
          <circle cx="16" cy="15" r="4" fill={ORO} />
          <path d="M16 22v6M16 26c-3-1-4-3-4-5M16 27c3-1 4-2 5-4" stroke={VERDE} strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );

    case "herramienta":
      return (
        <svg {...props}>
          <circle cx="16" cy="16" r="13" fill={VERDE} />
          <path d="m9 23 8.7-8.7m0 0-2-2 4.5-4.5 2.8 2.8-4.5 4.5-2-2m-.8 5.9c-2.5 2.5-6.4 2.5-8.9 0" stroke={ORO} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <circle cx="24" cy="24" r="2.2" fill={ROJO} />
        </svg>
      );

    case "fiesta":
      return (
        <svg {...props}>
          <path d="M16 3 26 23H6L16 3Z" fill={ROJO} />
          <path d="M16 3 20 12H11L16 3Z" fill={ORO} />
          <path d="M6 23h20l-2 4H8l-2-4Z" fill={VERDE} />
          <circle cx="16" cy="3" r="2.2" fill={ORO} />
          <Estrella x={25} y={8} tamano={6} />
          <circle cx="7" cy="8" r="1.5" fill={ORO} />
        </svg>
      );

    default:
      return (
        <svg {...props}>
          <Estrella x={16} y={16} tamano={28} />
          <circle cx="16" cy="16" r="3.2" fill={CREMA} />
        </svg>
      );
  }
}
