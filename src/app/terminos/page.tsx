import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { LEGAL_ACTUALIZADO, TERMINOS_VERSION, TITULAR } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Términos y condiciones — Paula M control",
  description:
    "Condiciones de uso de Paula M control: cuentas por teléfono, datos, comprobantes, responsabilidad y baja del servicio.",
};

export default function TerminosPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      titulo="Términos y condiciones"
      actualizado={LEGAL_ACTUALIZADO}
      intro={
        <>
          <p>
            Estos términos regulan el uso de <strong>{TITULAR.producto}</strong> (en
            adelante, «la App»), operada por {TITULAR.nombre}. Al crear una cuenta o
            usar la App aceptás estas condiciones.
          </p>
          <p className="text-xs text-ink-3">Versión de los términos: {TERMINOS_VERSION}.</p>
        </>
      }
      secciones={[
        {
          titulo: "Aceptación",
          parrafos: [
            "Al registrarte, ingresar o utilizar la App aceptás estos Términos y el Aviso legal y de privacidad. Si no estás de acuerdo, no uses el servicio.",
            "Si usás la App en nombre de un comercio, declarás tener facultades para aceptar estas condiciones por ese comercio.",
          ],
        },
        {
          titulo: "Descripción del servicio",
          parrafos: [
            "La App es una libreta digital para registrar clientes, productos, ventas a crédito, cuotas, pagos, cierres de caja y comprobantes, y para enviarlos por WhatsApp.",
            "La App funciona sin conexión y sincroniza con la nube cuando hay internet. Los comprobantes son informativos y no reemplazan comprobantes fiscales ni la documentación exigida por la normativa aplicable.",
          ],
        },
        {
          titulo: "Registro y cuenta",
          parrafos: [
            "La cuenta se identifica con un número de teléfono y una contraseña. Debés usar un número propio y brindar datos veraces.",
            "Sos responsable de mantener la confidencialidad de tu contraseña y de toda actividad realizada con tu cuenta. Avisanos de inmediato si detectás un uso no autorizado.",
            "Cada cuenta accede únicamente a sus propios datos. No está permitido intentar acceder a datos de otras cuentas.",
          ],
        },
        {
          titulo: "Uso permitido",
          parrafos: [
            "Te comprometés a usar la App conforme a la ley y a no utilizarla para actividades ilícitas, fraudulentas, de acoso o que vulneren derechos de terceros.",
            "No está permitido intentar vulnerar la seguridad, interferir con el servicio, extraer datos de otras cuentas ni automatizar accesos no autorizados.",
          ],
        },
        {
          titulo: "Tus datos y respaldo",
          parrafos: [
            "Los datos que cargás (clientes, ventas, pagos, productos) son tuyos. La App los guarda en el almacenamiento local del dispositivo y, si hay sesión, los sincroniza con la nube asociados a tu cuenta.",
            "Cada cuenta utiliza un espacio local separado. Aun así, si compartís el dispositivo, cerrá sesión al terminar para proteger tu información.",
            "Sos responsable de la exactitud de los datos y de contar con base legal para tratar los datos de tus clientes. Te recomendamos mantener respaldos y revisar la sincronización.",
          ],
        },
        {
          titulo: "Comprobantes y comunicaciones",
          parrafos: [
            "Los comprobantes se generan con la información que cargás. Verificá los importes antes de enviarlos.",
            "El envío por WhatsApp se realiza mediante la aplicación de mensajería; su disponibilidad y condiciones dependen de ese servicio, ajeno a la App.",
          ],
        },
        {
          titulo: "Disponibilidad y cambios",
          parrafos: [
            "La App se ofrece «tal como está». Podemos actualizar funciones, corregir errores o interrumpir el servicio por mantenimiento.",
            "Podemos modificar estos términos. Los cambios relevantes se informarán en la App y la versión vigente quedará publicada en esta página.",
          ],
        },
        {
          titulo: "Propiedad intelectual",
          parrafos: [
            "El software, la marca, los textos y el diseño de la App pertenecen a su titular o se usan con licencia. No se concede ningún derecho sobre ellos más allá del uso normal del servicio.",
            "Los datos que cargás siguen siendo tuyos; solo otorgás el permiso técnico necesario para almacenarlos y sincronizarlos.",
          ],
        },
        {
          titulo: "Limitación de responsabilidad",
          parrafos: [
            "La App es una herramienta de gestión. No brinda asesoramiento financiero, contable, fiscal ni legal.",
            "En la máxima medida permitida por la ley, el titular no responde por daños indirectos, lucro cesante o pérdida de datos derivados de un uso indebido, de fallas de internet, del dispositivo o de servicios de terceros.",
            "Nada en estos términos limita derechos que la ley reconozca de forma imperativa a los consumidores.",
          ],
        },
        {
          titulo: "Baja y cancelación",
          parrafos: [
            "Podés dejar de usar la App en cualquier momento y solicitar la eliminación de tu cuenta y datos escribiendo al contacto indicado.",
            "Podemos suspender cuentas que incumplan estos términos o que representen un riesgo para el servicio o para terceros.",
          ],
        },
        {
          titulo: "Ley aplicable y jurisdicción",
          parrafos: [
            `Estos términos se rigen por las leyes de ${TITULAR.pais}. Cualquier controversia se someterá a los tribunales competentes de ${TITULAR.jurisdiccion}, sin perjuicio de las normas de protección al consumidor aplicables.`,
          ],
        },
        {
          titulo: "Contacto",
          parrafos: [
            <>
              Consultas sobre estos términos:{" "}
              <a className="font-medium text-accent hover:underline" href={`mailto:${TITULAR.email}`}>
                {TITULAR.email}
              </a>
              .
            </>,
            `Titular: ${TITULAR.nombre} — ${TITULAR.domicilio} — ${TITULAR.cuit}.`,
          ],
        },
      ]}
    />
  );
}
