import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import {
  LEGAL_ACTUALIZADO,
  PROVEEDORES,
  TERMINOS_VERSION,
  TITULAR,
} from "@/lib/legal";

export const metadata: Metadata = {
  title: "Términos y condiciones — GADU Control",
  description:
    "Condiciones de uso de GADU Control: cuenta de Google, roles, catálogo, suscripción, soporte, datos y baja del servicio.",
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
            Estos términos regulan el uso de <strong>{TITULAR.producto}</strong>,
            nombre comercial de la plataforma operada por {TITULAR.nombre}. Al
            ingresar con Google, crear una cuenta o usar la App aceptás estas
            condiciones, el Aviso de Privacidad y la Política de Cookies y
            Almacenamiento Local.
          </p>
          <p className="text-xs text-ink-3">
            Versión de los términos: {TERMINOS_VERSION}.
          </p>
        </>
      }
      secciones={[
        {
          titulo: "Aceptación",
          parrafos: [
            "Al registrarte, ingresar o utilizar la App aceptás estos Términos, el Aviso de Privacidad y la Política de Cookies y Almacenamiento Local. Si no estás de acuerdo, no uses el servicio.",
            "Si usás la App en nombre de un comercio, declarás tener facultades para aceptar estas condiciones por ese comercio.",
          ],
        },
        {
          titulo: "Descripción del servicio",
          parrafos: [
            "La App es una libreta digital y vidriera para registrar clientes, productos, ventas a crédito, cuotas, pagos, cierres de caja, comprobantes, combos, catálogo público, sondeos y testeos de productos. También permite compartir información por WhatsApp.",
            "La App funciona de forma local-first y sincroniza con la nube cuando hay internet. No otorga créditos, no intermedia préstamos, no procesa pagos con tarjeta y no es una entidad financiera. Los comprobantes y estados de cuenta son informativos y no reemplazan comprobantes fiscales ni asesoramiento contable, impositivo o legal.",
            `La plataforma se apoya en ${PROVEEDORES.supabase} para autenticación, base de datos, almacenamiento y funciones, y en ${PROVEEDORES.vercel} para el alojamiento del sitio.`,
          ],
        },
        {
          titulo: "Ingreso, cuenta y equipo",
          parrafos: [
            "El ingreso se realiza con una cuenta de Google mediante Supabase Auth. No se crean contraseñas propias en la App. Debés usar una cuenta propia y brindar datos veraces.",
            "La dueña del negocio es responsable de invitar y dar de baja a empleadas y revendedoras, de asignar permisos y de revisar el uso que se hace de la cuenta del negocio.",
            "Sos responsable de mantener la seguridad de tu cuenta de Google, de tu dispositivo y de toda actividad realizada con tu cuenta. Avisanos de inmediato si detectás un uso no autorizado.",
          ],
        },
        {
          titulo: "Roles y soporte",
          parrafos: [
            "La dueña administra el negocio. Empleadas y revendedoras acceden según el rol que les asigne la dueña. El superadmin no navega de forma permanente los datos de un negocio.",
            "El acceso de soporte es excepcional: requiere una solicitud aprobada por la dueña, un código de un solo uso y una sesión temporal de hasta 15 minutos. Puede ser de lectura o de escritura y queda registrado en la auditoría visible para la dueña en “Registro de Accesos”.",
          ],
        },
        {
          titulo: "Planes, prueba y saldo",
          parrafos: [
            "El período de prueba es de 15 días. Al finalizar, si no se contrata un plan, la cuenta queda en modo lectura: podés ver tus datos pero no registrar clientes, ventas ni cobros hasta regularizar la suscripción. Los planes Emprendedor, Equipo y Mayorista tienen límites de equipo y un precio mensual en pesos argentinos que se muestra en “Mi suscripción”.",
            "El modelo freemium incluye un Plan Gratis ($0/mes) con un máximo de 30 productos activos y la landing del comercio en modo vista previa. El Plan Pro (precio publicado en la App, entre $25.000 y $30.000 ARS/mes) habilita la publicación pública de la landing en /<slug>, elimina el tope de productos y amplía el sistema de revendedoras. La activación del Plan Pro se coordina con el titular y puede activarse o desactivarse desde la administración de la plataforma.",
            "El saldo prepago se carga por transferencia y se acredita contra comprobante. No hay débito automático ni cobro con tarjeta dentro de la App. La falta de saldo o el vencimiento pueden bloquear el uso, sin perjuicio de los derechos que correspondan.",
            "Los precios, límites y condiciones pueden actualizarse. La versión vigente y el detalle aplicable se muestran en la App antes de contratar o recargar.",
          ],
        },
        {
          titulo: "Comercios, revendedoras y deslinde de responsabilidad",
          parrafos: [
            "GADU Control es exclusivamente un proveedor de software. No vende productos, no intermedia operaciones comerciales, no fija precios, no cobra comisiones y no participa en la relación entre el comercio y sus clientas o revendedoras.",
            "Los enlaces de venta con referencia (?ref=) y el sistema de revendedoras son herramientas técnicas que el comercio configura y usa bajo su exclusiva responsabilidad. Cualquier vínculo comercial, laboral, de representación, de difusión, de comisión o de pago entre el comercio y sus revendedoras —y entre cualquiera de ellos y sus clientas— es ajeno a GADU Control y queda bajo la exclusiva responsabilidad de las partes intervinientes.",
            "GADU Control no verifica la identidad, solvencia, condiciones ni el cumplimiento de las obligaciones de comercios, revendedoras o clientas, y no responde por reclamos, daños, incumplimientos, diferencias de precios, comisiones, entregas o devoluciones derivados de esas relaciones.",
          ],
        },
        {
          titulo: "Datos del negocio y de clientes",
          parrafos: [
            "Los datos que cargás (clientes, ventas, pagos, productos y demás información del negocio) son tuyos. La App los guarda en el almacenamiento local del dispositivo y, si hay sesión, los sincroniza con la nube asociados a tu cuenta.",
            "Vos decidís qué datos de tus clientes cargar y sos responsable de informarles y de contar con base legal para tratarlos. La App los almacena y procesa por tu cuenta e instrucción, como proveedor técnico.",
            "No cargues datos sensibles innecesarios ni datos de terceros sin autorización. Cada cuenta utiliza un espacio local separado; si compartís el dispositivo, cerrá sesión y borrá los datos locales al terminar.",
          ],
        },
        {
          titulo: "Catálogo público y contenido",
          parrafos: [
            "El catálogo puede abrirse sin cuenta. Permite ver productos y combos, armar una consulta, guardar favoritos, registrar intereses, votar sondeos y reaccionar o dejar mensajes privados en un testeo. No se realiza una venta ni un cobro dentro del catálogo.",
            "Si publicás catálogo, combos, ofertas, sondeos o testeos, sos responsable de que la información sea exacta y lícita. No se permite publicar contenido ilegal, engañoso, discriminatorio, violento, spam, datos personales de terceros sin base legal, ni intentar vulnerar la seguridad, extraer datos o automatizar accesos.",
            "Los mensajes de testeo son privados para la dueña del negocio y el soporte autorizado. No envíes datos sensibles por ese canal.",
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
          titulo: "Disponibilidad y responsabilidad",
          parrafos: [
            "La App se ofrece “tal como está”. Podemos actualizar funciones, corregir errores o interrumpir el servicio por mantenimiento. No garantizamos disponibilidad ininterrumpida ni recuperación total de datos.",
            "La App es una herramienta de gestión. No brinda asesoramiento financiero, contable, fiscal ni legal. En la máxima medida permitida por la ley, el titular no responde por daños indirectos, lucro cesante o pérdida de datos derivados de un uso indebido, de fallas de internet, del dispositivo o de servicios de terceros.",
            "Nada en estos términos limita derechos que la ley reconozca de forma imperativa a los consumidores.",
          ],
        },
        {
          titulo: "Propiedad intelectual",
          parrafos: [
            "El software, la marca, los textos y el diseño de la App pertenecen a su titular o se usan con licencia. No se concede ningún derecho sobre ellos más allá del uso normal del servicio.",
            "Los datos que cargás siguen siendo tuyos; sólo otorgás el permiso técnico necesario para almacenarlos y sincronizarlos.",
          ],
        },
        {
          titulo: "Baja y eliminación",
          parrafos: [
            `Podés dejar de usar la App y solicitar la baja y eliminación de tu cuenta escribiendo a ${TITULAR.email}.`,
            "La baja no borra automáticamente la copia local del dispositivo. Para eliminarla, usá “Borrar datos del dispositivo” en Administración o limpiá los datos del sitio en el navegador. Esa acción puede eliminar información que no se haya sincronizado.",
            "Podemos conservar información durante el plazo necesario para obligaciones legales, respaldos y resolución de controversias, y suspender cuentas que incumplan estos términos o representen un riesgo.",
          ],
        },
        {
          titulo: "Cambios",
          parrafos: [
            "Podemos modificar estos términos para reflejar cambios legales o técnicos. La versión vigente quedará publicada en esta página con su fecha. El uso posterior a un cambio relevante implica aceptación de la nueva versión.",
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
              <a
                className="font-medium text-accent hover:underline"
                href={`mailto:${TITULAR.email}`}
              >
                {TITULAR.email}
              </a>
              .
            </>,
            `Titular: ${TITULAR.nombre} — ${TITULAR.domicilio} — CUIL ${TITULAR.cuil}. Instagram: ${TITULAR.instagram}.`,
          ],
        },
      ]}
    />
  );
}
