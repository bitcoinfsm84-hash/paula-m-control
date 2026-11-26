import { unstable_cache } from "next/cache";

import {
  PLANES_LANDING_REVALIDATE_SECONDS,
  VIDEOS_LANDING_REVALIDATE_SECONDS,
} from "./landingCacheConfig";
import { leerVideosLandingPublico } from "./contenidoLandingPublico";
import { leerPlanesPublicos } from "./planesPublicosNube";

/**
 * Cache server-side de los datos públicos de `/inicio` (M3).
 *
 * La página sigue siendo dinámica, pero los planes se leen como máximo una vez
 * cada 5 minutos y los videos cada 10. No hay datos de usuario: son lecturas
 * anónimas y globales, seguras para compartir entre visitas.
 *
 * No se usa `revalidateTag`: el TTL acotado alcanza y evita sumar una ruta de
 * invalidación. Un cambio de precio puede tardar hasta 5 minutos en la landing.
 */

export const cargarPlanesLanding = unstable_cache(
  leerPlanesPublicos,
  ["landing-planes"],
  {
    revalidate: PLANES_LANDING_REVALIDATE_SECONDS,
    tags: ["landing-planes"],
  },
);

export const cargarVideosLanding = unstable_cache(
  leerVideosLandingPublico,
  ["landing-videos"],
  {
    revalidate: VIDEOS_LANDING_REVALIDATE_SECONDS,
    tags: ["landing-videos"],
  },
);
