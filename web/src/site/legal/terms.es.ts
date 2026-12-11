// Términos y condiciones (texto que rige). La traducción al inglés está en terms.en.ts: mismas secciones, mismos ids.
import { CONTACT_EMAIL, DELETION_DAYS, LOGO_PRICE_LABEL, REFUND_DAYS, SELLER, SHUTDOWN_NOTICE_DAYS, SMS_PER_NUMBER_PER_DAY, TERMS_NOTICE_DAYS } from '../config'
import type { LegalContent } from './types'

export const termsEs: LegalContent = {
  summary: [
    'DondeTurno es gratis para siempre, para las escuelas y para sus estudiantes.',
    `Lo único pago es mostrar el logo de tu escuela: ${LOGO_PRICE_LABEL.es}, es opcional y no incluye soporte. Podés pedir el reembolso de cada pago dentro de los ${REFUND_DAYS} días, según la [política de reembolsos](/reembolsos).`,
    'El pago del logo se hace con Paddle, que es quien vende y factura.',
  ],
  sections: [
    {
      id: 'servicio',
      title: 'Qué es DondeTurno',
      body: [
        'DondeTurno es una agenda de clases en línea para gimnasios y escuelas deportivas: la escuela carga sus actividades y horarios, da de alta a sus estudiantes y cada estudiante reserva su clase desde el celular. Funciona en dondeturno.app (el «Servicio»).',
        `El Servicio lo ofrece y lo opera ${SELLER.es} («nosotros»).`,
        'Estos términos se aplican a quienes registran o administran una escuela y, en lo que corresponda, a sus estudiantes. Al usar el Servicio los aceptás. Si no estás de acuerdo, no lo uses.',
      ],
    },
    {
      id: 'quien',
      title: 'Quién puede registrar una escuela',
      body: [
        'Puede registrar una escuela una persona mayor de edad y con capacidad legal para contratar, que actúe por un gimnasio o una escuela deportiva (o por su cuenta, si es la titular). Por ahora el Servicio está pensado para escuelas de Uruguay y de Argentina.',
        'Al registrarla confirmás que tenés autoridad para hacerlo y que los datos que cargás son verdaderos y están al día.',
        'Los estudiantes no se registran: entran con el teléfono con el que su escuela los dio de alta.',
      ],
    },
    {
      id: 'cuenta',
      title: 'Tu cuenta y tu escuela',
      body: [
        'No hay contraseñas. Se entra con un link de un solo uso que mandamos por SMS al teléfono de la persona y, cuando esté disponible el registro de escuelas, también con una cuenta de Google o con un link por correo electrónico.',
        'Sos responsable de lo que se haga con tu cuenta y con la de las personas que sumes a tu equipo (administradores y profes), de cuidar el acceso a tu teléfono y a tu correo, y de quitar del equipo a quien ya no deba tener acceso.',
        'Podemos pedirte que cambies el nombre o el link de una escuela que sea engañoso o que infrinja derechos de otras personas.',
      ],
    },
    {
      id: 'gratis',
      title: 'El servicio es gratuito',
      body: [
        'Todas las funciones de DondeTurno son gratuitas, para las escuelas y para sus estudiantes: horarios y clases que se repiten, reservas con cupo, listas de anotados, alta de estudiantes, pausa de estudiantes, equipo de administradores y profes, ingreso por SMS y la app para estudiantes. No hay período de prueba ni plan básico: lo que ves es todo el Servicio, y no vamos a cobrar por estas funciones.',
        '«Gratis para siempre» quiere decir que no cobramos por usar el Servicio. No quiere decir que no tenga límites ni que vaya a existir para siempre. Nos reservamos estos dos derechos:',
        [
          `**Límite de SMS.** Enviar SMS tiene un costo para nosotros. Para cuidarlo y evitar abusos, limitamos la cantidad de SMS que se envían a cada número de teléfono: hoy, ${SMS_PER_NUMBER_PER_DAY} en cualquier período de 24 horas. Pasado el límite, no se envían más SMS a ese número hasta que se libere. Podemos cambiar el límite.`,
          `**Cierre del Servicio.** Podemos dejar de ofrecer el Servicio, avisando con anticipación y dando a las escuelas la posibilidad de exportar sus datos, como se explica en la sección «Suspensión y baja».`,
        ],
      ],
    },
    {
      id: 'logo',
      title: 'Logo de la escuela: pago opcional',
      body: [
        `Lo único que se paga es mostrar el logo propio de tu escuela en la app de tus estudiantes. Cuesta ${LOGO_PRICE_LABEL.es}, para una escuela, con estudiantes ilimitados. El precio no incluye impuestos. El precio de lista es el mismo en Uruguay y en Argentina. Es opcional: sin el logo, tus estudiantes ven un ícono con las iniciales de tu escuela y todo lo demás funciona igual.`,
        'Es solo estético: no agrega funciones, no incluye soporte, ni atención prioritaria, ni niveles de servicio.',
        'Es una suscripción anual con renovación automática: se cobra por adelantado una vez al año y se renueva sola cada año, al mismo precio de lista vigente, hasta que la canceles. Podés cancelarla cuando quieras con Paddle, desde los correos de tu compra, o escribiéndonos; la cancelación evita la renovación siguiente y el logo sigue visible hasta que termina el año ya pagado. Si cambiamos el precio, avisamos con anticipación y el nuevo precio rige desde la renovación siguiente.',
        'Si el pago vence o se cancela, el logo deja de mostrarse y vuelven las iniciales. La imagen que subiste se conserva, así que si volvés a pagar se muestra de nuevo. Todo lo demás sigue siendo gratis.',
        'La venta, el cobro y la facturación los hace Paddle. Nuestro proceso de pedido lo realiza nuestro revendedor en línea Paddle.com. Paddle.com es el Merchant of Record (vendedor registrado) de todos nuestros pedidos. Paddle atiende todas las consultas de los clientes sobre pagos y se ocupa de las devoluciones. Al comprar también aceptás los [términos para compradores de Paddle](https://www.paddle.com/legal/checkout-buyer-terms).',
        'El precio no incluye impuestos. Al pagar, Paddle suma el impuesto que corresponda en el país del comprador (por ejemplo, el IVA) y muestra el importe final, con el impuesto incluido, antes de que confirmes la compra.',
        `Podés pedir el reembolso completo de cada pago, el primero o una renovación, dentro de los ${REFUND_DAYS} días de haberlo hecho, a través de Paddle. Los reembolsos se rigen por la [política de reembolsos](/reembolsos).`,
      ],
    },
    {
      id: 'uso',
      title: 'Uso aceptable',
      body: [
        'Usá el Servicio solo para organizar las clases de tu escuela. No podés:',
        [
          'usarlo para algo ilegal, ni para enviar mensajes no deseados o engañosos a nadie;',
          'cargar datos de personas sin tener una razón válida para hacerlo, o sin avisarles;',
          'subir como logo o foto imágenes que no tengas derecho a usar, o que sean ilegales, ofensivas o engañosas;',
          'intentar entrar a cuentas o datos de otras escuelas, probar o saltar las medidas de seguridad, ni sobrecargar el Servicio;',
          'copiar el Servicio con programas automáticos ni revenderlo.',
        ],
        'Si no se cumple esto, podemos quitar el contenido, limitar o suspender la cuenta, como se explica más abajo.',
      ],
    },
    {
      id: 'datos',
      title: 'Datos de tus estudiantes',
      body: [
        'Los datos de los estudiantes (teléfono, nombre, foto de perfil, reservas) son de la escuela. Para la ley de protección de datos personales, la escuela es la responsable del tratamiento y nosotros somos su encargado: tratamos esos datos solo para prestar el Servicio y según las instrucciones de la escuela.',
        'La escuela se compromete a tener una base legal para cargar esos datos, a informar a sus estudiantes (o a sus madres, padres o tutores, si son menores de edad) y a atender sus pedidos sobre sus datos.',
        'El detalle de qué datos tratamos, con quién los compartimos y cómo se ejercen los derechos está en la [política de privacidad](/privacidad).',
      ],
    },
    {
      id: 'baja',
      title: 'Suspensión y baja',
      body: [
        `**Por tu decisión.** Podés dejar de usar el Servicio cuando quieras y pedir que se borren los datos de tu escuela, escribiendo a [${CONTACT_EMAIL}](mailto:${CONTACT_EMAIL}). Los borramos en un máximo de ${DELETION_DAYS} días, salvo lo que la ley nos obligue a conservar.`,
        '**Por incumplimiento.** Si una escuela infringe estos términos, podemos quitar contenido, limitar o suspender su cuenta, o darla de baja. Cuando sea posible, avisamos antes y damos la oportunidad de corregir el problema; si hay riesgo para otras personas o para el Servicio, podemos actuar de inmediato.',
        `**Cierre del Servicio.** Podemos cerrar DondeTurno, en forma total o parcial. Si lo hacemos, avisamos a las escuelas con al menos ${SHUTDOWN_NOTICE_DAYS} días de anticipación, y durante ese plazo cada escuela puede exportar sus datos (estudiantes, actividades y horarios) en un formato común, como una planilla. Pasado el plazo, los datos se borran.`,
        'Mientras una cuenta está suspendida, los datos se conservan; no se puede reservar ni administrar clases.',
      ],
    },
    {
      id: 'responsabilidad',
      title: 'Responsabilidad',
      body: [
        'El Servicio se ofrece «tal cual», sin garantías de ningún tipo. No prometemos que esté siempre disponible ni que funcione sin errores, no hay un nivel de servicio acordado (SLA) y no tenemos obligación de dar soporte. No garantizamos que los SMS se entreguen: dependen de las empresas de telefonía.',
        'DondeTurno es solo una herramienta de reservas. Las clases, los cupos, las cuotas, las instalaciones y la seguridad de las personas son responsabilidad de cada escuela, que es quien se relaciona con sus estudiantes. No somos parte de esa relación.',
        'Nuestra responsabilidad total frente a una escuela por cualquier reclamo relacionado con el Servicio está limitada a lo que esa escuela nos haya pagado en los últimos 12 meses (cero, para las escuelas que no pagaron nada), en la máxima medida que permita la ley de Uruguay.',
        'Nada de esto excluye ni limita lo que la ley no permite excluir ni limitar: la responsabilidad por dolo o culpa grave, los derechos que la ley de defensa del consumidor (Ley 17.250) reconoce a los consumidores, ni las obligaciones de protección de datos personales (Ley 18.331).',
      ],
    },
    {
      id: 'cambios',
      title: 'Cambios en estos términos',
      body: [
        `Podemos actualizar estos términos. Cuando el cambio sea importante, avisamos en la app o por correo con al menos ${TERMS_NOTICE_DAYS} días de anticipación. Si seguís usando el Servicio después de esa fecha, aceptás los nuevos términos; si no estás de acuerdo, podés dejar de usarlo y pedir que se borren tus datos. Un cambio nunca convierte en pagas las funciones gratuitas.`,
        'La fecha de la última actualización figura al comienzo de esta página.',
      ],
    },
    {
      id: 'ley',
      title: 'Ley aplicable y jurisdicción',
      body: [
        'Estos términos se rigen por las leyes de la República Oriental del Uruguay. Para cualquier diferencia, serán competentes los tribunales de Montevideo, sin perjuicio de los derechos que la ley reconozca a los consumidores.',
      ],
    },
    {
      id: 'idioma',
      title: 'Idioma',
      body: [
        'Estos términos están en español y en inglés. La versión en español es la que rige: si hay diferencias con la traducción al inglés, prevalece el texto en español.',
      ],
    },
    {
      id: 'contacto',
      title: 'Contacto',
      body: [
        `Escribinos a [${CONTACT_EMAIL}](mailto:${CONTACT_EMAIL}) por cualquier duda sobre estos términos o sobre el Servicio.`,
        `DondeTurno es ofrecido por ${SELLER.es}.`,
      ],
    },
  ],
}
