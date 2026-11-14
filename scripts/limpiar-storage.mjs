/**
 * Vacía el bucket `productos` de Supabase Storage.
 *
 * Por qué existe: Supabase bloquea el DELETE directo sobre `storage.objects`
 * (trigger `storage.protect_delete`), así que la limpieza de imágenes no se
 * puede hacer desde el SQL Editor. Este script usa la Storage API con la
 * service role key, que es la vía oficial.
 *
 * Uso (Windows PowerShell, desde la raíz del proyecto):
 *
 *   $env:NEXT_PUBLIC_SUPABASE_URL="https://<ref>.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY="sb_secret_..."
 *   node scripts/limpiar-storage.mjs
 *
 * OJO:
 * - La service role key SALTA RLS. No la commitees ni la compartas.
 * - No se lee `.env.local` a propósito: así la key no queda guardada en disco.
 * - Si querés borrar otro bucket, pasalo como argumento: `node scripts/limpiar-storage.mjs fotos`.
 */

import { createClient } from "@supabase/supabase-js";

const BUCKET_POR_DEFECTO = "productos";
const TAMANO_LOTE = 100;

const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
const bucket = (process.argv[2] ?? BUCKET_POR_DEFECTO).trim();

if (!url || !key) {
  console.error(
    "Faltan variables de entorno.\n" +
      "  NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co\n" +
      "  SUPABASE_SERVICE_ROLE_KEY=sb_secret_...",
  );
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/**
 * Lista todas las rutas del bucket, entrando en las carpetas.
 * En supabase-js v2 las carpetas vienen como entradas con `id === null`.
 */
async function listarRutas(prefijo = "") {
  const { data, error } = await supabase.storage
    .from(bucket)
    .list(prefijo, { limit: 1000 });

  if (error) throw new Error(error.message);

  const rutas = [];

  for (const item of data ?? []) {
    const ruta = prefijo ? `${prefijo}/${item.name}` : item.name;

    if (item.id === null) {
      rutas.push(...(await listarRutas(ruta)));
    } else {
      rutas.push(ruta);
    }
  }

  return rutas;
}

try {
  console.log(`Bucket: ${bucket}`);

  const rutas = await listarRutas();
  console.log(`Objetos encontrados: ${rutas.length}`);

  if (rutas.length === 0) {
    console.log("No hay nada para borrar.");
    process.exit(0);
  }

  let borrados = 0;

  for (let i = 0; i < rutas.length; i += TAMANO_LOTE) {
    const lote = rutas.slice(i, i + TAMANO_LOTE);
    const { error } = await supabase.storage.from(bucket).remove(lote);

    if (error) throw new Error(error.message);

    borrados += lote.length;
    console.log(`Borrados ${borrados}/${rutas.length}`);
  }

  console.log("Listo: el bucket quedó vacío.");
} catch (error) {
  console.error(
    `No pudimos vaciar el bucket: ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
  process.exit(1);
}
