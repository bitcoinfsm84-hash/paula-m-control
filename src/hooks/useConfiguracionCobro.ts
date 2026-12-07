"use client";

import { useEffect, useState } from "react";

import {
  consultarConfiguracionCobro,
  type ConfiguracionCobro,
} from "@/lib/configuracionPlataformaNube";
import { datosDeCobro } from "@/lib/pagosInfo";

function inicial(): ConfiguracionCobro {
  return {
    ...datosDeCobro(),
    mensaje: null,
    fuente: "entorno",
  };
}

/**
 * Lee la configuración de cobro una vez por montaje. La caché compartida del
 * módulo hace que varios consumidores (modal, suscripción) no repitan la RPC.
 */
export function useConfiguracionCobro(): ConfiguracionCobro {
  const [config, setConfig] = useState<ConfiguracionCobro>(inicial);

  useEffect(() => {
    let activo = true;
    void consultarConfiguracionCobro().then((valor) => {
      if (activo) setConfig(valor);
    });
    return () => {
      activo = false;
    };
  }, []);

  return config;
}
