import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { LEGAL_ACTUALIZADO, TITULAR } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Aviso legal y privacidad — Paula M control",
  description:
    "Titular, propiedad intelectual, tratamiento de datos personales, almacenamiento local y seguridad de Paula M control.",
};

export default function AvisoLegalPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      titulo="Aviso legal y privacidad"
      actualizado={LEGAL_ACTUALIZADO}
      intro={
        <p>
          Este aviso identifica al titular de <strong>{TITULAR.producto}</strong> y
          explica cómo se tratan los datos personales y la información almacenada por
          la App.
        </p>
      }
      secciones={[
        {
          titulo: "Titular del servicio",
          parrafos: [
            `Titular: ${TITULAR.nombre}. Domicilio: ${TITULAR.domicilio}. CUIT: ${TITULAR.cuit}. País: ${TITULAR.pais}.`,
            <>
              Contacto:{" "}
              <a className="font-medium text-accent hover:underline" href={`mailto:${TITULAR.email}`}>
                {TITULAR.email}
              </a>
              .
            </>,
          ],
        },
        {
          titulo: "Objeto",
          parrafos: [
            "Este aviso aplica al sitio y a la aplicación web progresiva (PWA) de Paula M control, incluida su versión instalable y su funcionamiento sin conexión.",
          ],
        },
        {
          titulo: "Datos que se tratan",
          parrafos: [
            "Datos de la cuenta: número de teléfono, nombre, nombre del negocio, contraseña (almacenada de forma cifrada por el proveedor de autenticación) y fecha de aceptación de los términos.",
            "Datos operativos que carga el usuario: clientes (nombre, teléfono, dirección, notas), productos, ventas, cuotas, pagos y cierres de caja. Estos datos pertenecen al usuario que los carga y se aíslan por cuenta.",
            "Datos técnicos mínimos: estado de sincronización y registros de error necesarios para que la App funcione.",
          ],
        },
        {
          titulo: "Finalidad y base legal",
          parrafos: [
            "Los datos se usan para prestar el servicio: registrar la operación del comercio, calcular saldos y cuotas, generar comprobantes y sincronizar la información entre dispositivos del mismo usuario.",
            "La base legal es la ejecución del contrato de uso y, para los datos de clientes cargados por el usuario, la base legal que ese usuario invoque como responsable de su propio tratamiento.",
          ],
        },
        {
          titulo: "Almacenamiento local y cookies",
          parrafos: [
            "La App usa IndexedDB del navegador para funcionar sin conexión y guardar los datos de cada cuenta en un espacio separado. También usa almacenamiento local para recordar preferencias (tema, último diseño de comprobante y cuenta activa).",
            "No se usan cookies publicitarias ni se rastrean usuarios con fines de marketing. Si borrás los datos del navegador, se pierde la copia local; la copia en la nube, si existe, se recupera al iniciar sesión.",
          ],
        },
        {
          titulo: "Proveedores y transferencias",
          parrafos: [
            "La autenticación y la sincronización en la nube se apoyan en Supabase, que actúa como proveedor de infraestructura. Los datos pueden almacenarse en servidores fuera de la Argentina.",
            "El envío de comprobantes usa WhatsApp; al compartir un comprobante, se aplican las condiciones y políticas de ese servicio.",
          ],
        },
        {
          titulo: "Datos de terceros (clientes del usuario)",
          parrafos: [
            "El usuario que carga datos de sus clientes es responsable de informarles y de contar con la base legal correspondiente. La App solo los almacena y procesa por cuenta e instrucción de ese usuario.",
            "Se recomienda cargar únicamente los datos necesarios y mantener la confidencialidad del dispositivo y de la cuenta.",
          ],
        },
        {
          titulo: "Seguridad",
          parrafos: [
            "Se aplican medidas técnicas razonables: autenticación, aislamiento de datos por cuenta y reglas de acceso en la nube. Ningún sistema es infalible; si detectás un incidente, escribinos de inmediato.",
          ],
        },
        {
          titulo: "Derechos de las personas",
          parrafos: [
            "Conforme a la Ley 25.326 de Protección de los Datos Personales, podés solicitar acceso, rectificación, actualización o supresión de tus datos personales escribiendo al contacto indicado.",
            "Si cargaste datos de tus clientes y ellos ejercen sus derechos, deberás atender la solicitud como responsable de ese tratamiento.",
          ],
        },
        {
          titulo: "Enlaces externos",
          parrafos: [
            "La App puede abrir enlaces a sitios o servicios de terceros (por ejemplo, WhatsApp). No controlamos su contenido ni sus políticas.",
          ],
        },
        {
          titulo: "Cambios del aviso",
          parrafos: [
            "Podemos actualizar este aviso para reflejar cambios legales o técnicos. La versión vigente quedará publicada en esta página con su fecha.",
          ],
        },
        {
          titulo: "Jurisdicción",
          parrafos: [
            `Este aviso se rige por las leyes de ${TITULAR.pais}. Las controversias se someten a los tribunales competentes de ${TITULAR.jurisdiccion}, sin perjuicio de las normas de protección al consumidor.`,
          ],
        },
      ]}
    />
  );
}
