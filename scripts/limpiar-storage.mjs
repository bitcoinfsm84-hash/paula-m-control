/**
 * Vacía un bucket de Supabase Storage (por defecto `productos`).
 *
 * Por qué existe: Supabase bloquea el DELETE directo sobre `storage.objects`
 * (trigger `storage.protect_delete`), así que la limpieza de imágenes no se
 * puede hacer desde el SQL Editor. Este script usa la Storage API con la
 * service role key, que es la vía oficial.
 *
 * SEGURIDAD
 * - La service role key SALTA RLS. No la commitees ni la compartas.
 * - No se lee `.env.local` a propósito: la key no queda guardada en disco.
 * - Por defecto el script NO borra: hace un listado (dry-run).
 *   Para borrar hay que pedirlo explícitamente:
 *       node scripts/limpiar-storage.mjs --bucket=productos
 *   y escribir el nombre del bucket cuando lo pida.
 *   En modo no interactivo (CI) se exige además `--yes` y `--bucket`.
 * - `--prefix=carpeta` limita el borrado a una carpeta (p. ej. un negocio).
 *
 * Uso (Windows PowerShell, desde la raíz del proyecto):
 *
 *   $env:NEXT_PUBLIC_SUPABASE_URL="https://<ref>.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY="sb_secret_..."
 *
 *   # 1) Ver qué se borraría (no borra nada)
 *   node scripts/limpiar-storage.mjs --bucket=productos
 *
 *   # 2) Borrar solo una carpeta (interactivo, pide confirmación)
 *   node scripts/limpiar-storage.mjs --bucket=productos --prefix=<uuid-negocio>
 *
 *   # 3) Borrar todo el bucket sin interacción (CI/automatización)
 *   node scripts/limpiar-storage.mjs --bucket=productos --yes
 *
 *   # 4) Dry-run explícito
 *   node scripts/limpiar-storage.mjs --bucket=productos --dry-run
 */

import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

import { createClient } from "@supabase/supabase-js";

const TAMANO_LOTE = 100;
const MAX_MUESTRA = 20;
const BUCKET_POR_DEFECTO = "productos";

class ErrorOperacion extends Error {}

/* -------------------------------------------------------------------------- */
/* Argumentos                                                                  */
/* -------------------------------------------------------------------------- */

function leerArgumentos(argv) {
  const limpios = argv.filter((valor) => typeof valor === "string");
  const valorDe = (nombre) => {
    const prefijo = `--${nombre}=`;
    const encontrado = limpios.find((arg) => arg.startsWith(prefijo));
    return encontrado ? encontrado.slice(prefijo.length) : null;
  };
  const bandera = (nombre) => limpios.includes(`--${nombre}`);

  const primerPosicional = limpios.find(
    (arg) => !arg.startsWith("--") && arg.trim() !== "",
  );

  const bucketExplicito = Boolean(valorDe("bucket") ?? primerPosicional);
  const bucket = (valorDe("bucket") ?? primerPosicional ?? BUCKET_POR_DEFECTO)
    .trim()
    .toLowerCase();

  const prefix = (valorDe("prefix") ?? "")
    .trim()
    .replace(/^\/+|\/+$/g, "");

  return {
    ayuda: bandera("help") || bandera("h"),
    dryRun: bandera("dry-run") || bandera("dryrun"),
    yes: bandera("yes"),
    bucket,
    bucketExplicito,
    prefix,
  };
}

function mostrarAyuda() {
  console.log(
    [
      "Uso: node scripts/limpiar-storage.mjs [opciones]",
      "",
      "Opciones:",
      "  --bucket=<nombre>   Bucket a limpiar (por defecto: productos).",
      "  --prefix=<carpeta>  Limita el borrado a esa carpeta.",
      "  --dry-run           Solo lista lo que se borraría (no borra).",
      "  --yes               Sin confirmación interactiva (exige --bucket).",
      "  --help              Muestra esta ayuda.",
      "",
      "Sin --dry-run, el modo interactivo pide escribir el nombre del bucket.",
    ].join("\n"),
  );
}

/* -------------------------------------------------------------------------- */
/* Configuración                                                               */
/* -------------------------------------------------------------------------- */

function leerConfiguracion() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

  if (!url || !key) {
    throw new ErrorOperacion(
      "Faltan variables de entorno.\n" +
        "  NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co\n" +
        "  SUPABASE_SERVICE_ROLE_KEY=sb_secret_...",
    );
  }

  let parseada;
  try {
    parseada = new URL(url);
  } catch {
    throw new ErrorOperacion("NEXT_PUBLIC_SUPABASE_URL no es una URL válida.");
  }

  const esLocal =
    parseada.hostname === "localhost" || parseada.hostname === "127.0.0.1";
  const esSupabase = parseada.hostname.endsWith(".supabase.co");

  if (parseada.protocol !== "https:" && !(esLocal && parseada.protocol === "http:")) {
    throw new ErrorOperacion(
      "La URL de Supabase debe usar https (o http solo para localhost).",
    );
  }

  if (!esSupabase && !esLocal) {
    throw new ErrorOperacion(
      `Host no reconocido: ${parseada.hostname}. Se espera *.supabase.co o localhost.`,
    );
  }

  const pareceServiceRole =
    key.startsWith("sb_secret_") || key.startsWith("eyJhbGciOi");
  if (!pareceServiceRole || key.length < 20) {
    throw new ErrorOperacion(
      "SUPABASE_SERVICE_ROLE_KEY no parece una service role key válida (sb_secret_… o JWT).",
    );
  }

  // Si es un JWT, verificamos (sin validar la firma) que el rol sea
  // service_role. Asi una anon key no pasa como service role por error.
  if (key.startsWith("eyJhbGciOi")) {
    try {
      const payload = key.split(".")[1];
      const datos = JSON.parse(
        Buffer.from(payload, "base64url").toString("utf8"),
      );
      if (datos?.role !== "service_role") {
        throw new ErrorOperacion(
          "La clave JWT no es de tipo service_role. No uses la anon key para limpiar Storage.",
        );
      }
    } catch (error) {
      if (error instanceof ErrorOperacion) throw error;
      throw new ErrorOperacion(
        "No se pudo leer la clave JWT de Supabase. Revisá SUPABASE_SERVICE_ROLE_KEY.",
      );
    }
  }

  return {
    url,
    key,
    proyecto: parseada.hostname,
    esLocal,
  };
}

function validarBucket(bucket) {
  if (!/^[a-z0-9][a-z0-9._-]{1,62}$/.test(bucket)) {
    throw new ErrorOperacion(
      `Nombre de bucket inválido: "${bucket}". Debe ser minúsculas, números, punto, guion o guion bajo.`,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Listado                                                                     */
/* -------------------------------------------------------------------------- */

async function listarRutas(supabase, bucket, prefijo = "") {
  const { data, error } = await supabase.storage
    .from(bucket)
    .list(prefijo, { limit: 1000 });

  if (error) throw new ErrorOperacion(error.message);

  const rutas = [];

  for (const item of data ?? []) {
    const ruta = prefijo ? `${prefijo}/${item.name}` : item.name;

    if (item.id === null) {
      rutas.push(...(await listarRutas(supabase, bucket, ruta)));
    } else {
      rutas.push(ruta);
    }
  }

  return rutas;
}

/* -------------------------------------------------------------------------- */
/* Confirmación                                                                */
/* -------------------------------------------------------------------------- */

async function confirmarBorrado(bucket) {
  if (!input.isTTY) {
    throw new ErrorOperacion(
      "Sin terminal interactiva. Para borrar sin confirmación usá --yes junto con --bucket=<nombre>.",
    );
  }

  const rl = createInterface({ input, output });

  try {
    console.log("");
    console.log("Esta acción borra archivos del bucket de forma IRREVERSIBLE.");
    console.log(`Bucket: ${bucket}`);
    const respuesta = await rl.question(
      `Escribí el nombre del bucket ("${bucket}") para confirmar el borrado: `,
    );

    if (respuesta.trim().toLowerCase() !== bucket) {
      throw new ErrorOperacion("Confirmación incorrecta. No se borró nada.");
    }
  } finally {
    rl.close();
  }
}

/* -------------------------------------------------------------------------- */
/* Principal                                                                   */
/* -------------------------------------------------------------------------- */

async function principal() {
  const opciones = leerArgumentos(process.argv.slice(2));

  if (opciones.ayuda) {
    mostrarAyuda();
    return;
  }

  const config = leerConfiguracion();
  validarBucket(opciones.bucket);

  const configurado = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Validar que el bucket exista y sea accesible con la key.
  const { data: bucketInfo, error: bucketError } = await configurado.storage.getBucket(
    opciones.bucket,
  );

  if (bucketError || !bucketInfo) {
    throw new ErrorOperacion(
      `No se pudo leer el bucket "${opciones.bucket}": ${
        bucketError?.message ?? "no existe o la key no tiene permisos"
      }`,
    );
  }

  console.log(`Proyecto: ${config.proyecto}${config.esLocal ? " (local)" : ""}`);
  console.log(`Bucket: ${opciones.bucket} (público: ${bucketInfo.public === true})`);
  if (opciones.prefix) console.log(`Prefijo: ${opciones.prefix}`);

  const rutas = await listarRutas(
    configurado,
    opciones.bucket,
    opciones.prefix,
  );

  console.log(`Objetos encontrados: ${rutas.length}`);

  if (rutas.length === 0) {
    console.log("No hay nada para borrar.");
    return;
  }

  for (const ruta of rutas.slice(0, MAX_MUESTRA)) {
    console.log(`  - ${ruta}`);
  }
  if (rutas.length > MAX_MUESTRA) {
    console.log(`  … y ${rutas.length - MAX_MUESTRA} más`);
  }

  if (opciones.dryRun) {
    console.log("");
    console.log("DRY-RUN: no se borró nada. Quitá --dry-run para ejecutar.");
    return;
  }

  if (!opciones.yes) {
    await confirmarBorrado(opciones.bucket);
  } else if (!opciones.bucketExplicito) {
    // Evita el borrado accidental del bucket por defecto sin confirmar.
    throw new ErrorOperacion(
      "Para borrar sin confirmación interactiva hay que indicar el bucket explícitamente: --bucket=<nombre> --yes.",
    );
  }

  let borrados = 0;

  for (let i = 0; i < rutas.length; i += TAMANO_LOTE) {
    const lote = rutas.slice(i, i + TAMANO_LOTE);
    const { error } = await configurado.storage
      .from(opciones.bucket)
      .remove(lote);

    if (error) throw new ErrorOperacion(error.message);

    borrados += lote.length;
    console.log(`Borrados ${borrados}/${rutas.length}`);
  }

  console.log("Listo: los archivos seleccionados fueron eliminados.");
}

try {
  await principal();
} catch (error) {
  console.error(
    `No se pudo completar: ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
  process.exit(1);
}
