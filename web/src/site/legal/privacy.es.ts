// Política de privacidad (texto que rige). La traducción al inglés está en privacy.en.ts: mismas secciones, mismos ids.
import { CONTACT_EMAIL, DELETION_DAYS, SELLER } from '../config'
import type { LegalContent } from './types'

export const privacyEs: LegalContent = {
  summary: [
    'Guardamos solo lo necesario para que las reservas funcionen: teléfonos, nombres, fotos de perfil y reservas.',
    'Cada escuela es la responsable de los datos de sus estudiantes; DondeTurno es su encargado y los usa solo para prestar el servicio.',
    'No vendemos datos ni mostramos publicidad. Usamos proveedores para SMS, alojamiento y pagos: Twilio, Cloudflare y Paddle.',
  ],
  sections: [
    {
      id: 'responsables',
      title: 'Quién es responsable de los datos',
      body: [
        'Esta política explica cómo se tratan los datos personales en DondeTurno (dondeturno.app), conforme a la Ley 18.331 de Protección de Datos Personales de Uruguay y, para las escuelas y personas de Argentina, a la Ley 25.326.',
        'Hay dos papeles distintos:',
        [
          '**La escuela es la responsable** de los datos de sus estudiantes y de su equipo: es quien decide a quién da de alta y para qué. Se trata del teléfono, el nombre, la foto de perfil y las reservas de cada persona.',
          `**DondeTurno es el encargado** de esos datos: los guarda y los usa solo para prestar el servicio a la escuela y según sus instrucciones. DondeTurno lo ofrece ${SELLER.es}.`,
          '**DondeTurno es el responsable** de los datos de la cuenta de quien administra una escuela (por ejemplo, su correo o su cuenta de Google cuando esté disponible el registro), de los datos del sitio web y de la relación de pago por el logo.',
        ],
      ],
    },
    {
      id: 'datos',
      title: 'Qué datos guardamos',
      body: [
        'Guardamos estos datos:',
        [
          '**Estudiantes:** número de teléfono, nombre (como lo cargó la escuela), foto de perfil si la sumás, idioma elegido, estado (activo o en pausa) y sus reservas de clases.',
          '**Equipo de la escuela (administradores y profes):** teléfono y nombre; y, cuando esté disponible el registro de escuelas, el correo electrónico y los datos básicos de la cuenta de Google (nombre y correo) si se entra con Google.',
          '**La escuela:** nombre, link, país, zona horaria, color y, si paga por mostrarlo, su logo.',
          '**Seguridad y funcionamiento:** los links de ingreso y las sesiones abiertas (en la base de datos guardamos solo una huella del código, no el código; de las sesiones, además, el navegador y la fecha de último uso), la bandeja de salida de SMS (el texto de cada mensaje que enviamos, que incluye el link de ingreso, junto con el número de destino y el estado de la entrega), un registro de ciertas acciones de administración, y la dirección IP de las solicitudes, que usamos para frenar abusos.',
          '**Pagos:** el pago del logo lo procesa Paddle. Nosotros no vemos ni guardamos el número de tu tarjeta; recibimos de Paddle el estado de la suscripción y los datos mínimos para asociarla a tu escuela.',
        ],
        'No pedimos datos de salud, documentos de identidad, ubicación ni contactos de tu teléfono.',
      ],
    },
    {
      id: 'uso',
      title: 'Para qué los usamos',
      body: [
        [
          'Prestar el servicio: enviar el SMS con el link para entrar, mostrar el calendario, permitir reservar y cancelar clases y mostrarle a la escuela quién se anotó.',
          'Cuidar la seguridad: prevenir accesos indebidos y abusos, por ejemplo con límites de SMS e intentos de ingreso.',
          'Cobrar el logo y cumplir obligaciones legales e impositivas.',
          'Responder tus consultas.',
        ],
        'No vendemos datos personales, no los usamos para publicidad y no armamos perfiles con ellos.',
      ],
    },
    {
      id: 'terceros',
      title: 'Con quién los compartimos',
      body: [
        'Los datos de los estudiantes los ve su escuela: los administradores ven los teléfonos completos; los demás estudiantes no ven datos de otras personas.',
        'Para prestar el servicio usamos estos proveedores (subencargados), que tratan datos solo para ello:',
        [
          '**Twilio** — envío de SMS (recibe el número de teléfono y el texto del mensaje).',
          '**Cloudflare** — alojamiento, red de entrega del sitio y almacenamiento de archivos (fotos de perfil y copias de seguridad).',
          '**Paddle** — cobro del logo. Paddle es el vendedor registrado (Merchant of Record) y trata los datos de pago como responsable propio, según su [aviso de privacidad](https://www.paddle.com/legal/privacy).',
          '**Google** y un **proveedor de envío de correo** — para entrar con Google y para enviar links de ingreso por correo. Se usarán cuando esté disponible el registro de escuelas.',
        ],
        'Algunos de estos proveedores tratan datos fuera de Uruguay y de Argentina, por ejemplo en Estados Unidos. Solo compartimos lo necesario para cada función. También podemos entregar datos si una autoridad competente lo exige conforme a la ley.',
      ],
    },
    {
      id: 'plazos',
      title: 'Cuánto tiempo los guardamos',
      body: [
        'Guardamos los datos mientras la escuela use DondeTurno. Algunos datos técnicos se borran antes:',
        [
          'los links de ingreso, cuando vencen o a las 24 horas de usados;',
          'las sesiones, cuando vencen (tras 180 días sin uso);',
          'la bandeja de salida de SMS, con el texto de cada mensaje y su link de ingreso: a los 30 días de enviado, o a los 90 días si el envío falló. El link en sí deja de funcionar a los 15 minutos (a los 7 días, si es una invitación) o cuando se usa;',
        ],
        `Si una escuela pide dar de baja su cuenta, o una persona pide que se borren sus datos, los borramos o anonimizamos en un máximo de ${DELETION_DAYS} días, salvo lo que la ley nos obligue a conservar (por ejemplo, registros de pagos). Las copias de seguridad se eliminan solas a los ${DELETION_DAYS} días.`,
      ],
    },
    {
      id: 'derechos',
      title: 'Tus derechos',
      body: [
        'Tenés derecho a saber qué datos tuyos se tratan y a acceder a ellos, a corregirlos o actualizarlos, y a pedir que se eliminen, y a oponerte a su uso, en los términos de la ley.',
        'Si sos estudiante, tu escuela es la responsable de tus datos: pedile a ella que atienda tu pedido, o escribinos y se lo hacemos llegar y la ayudamos a resolverlo. Si sos quien administra una escuela, escribinos directamente.',
        `Para ejercer tus derechos, o ante cualquier duda, escribinos a [${CONTACT_EMAIL}](mailto:${CONTACT_EMAIL}). Si no estás conforme con la respuesta, podés presentar un reclamo ante la autoridad de control: la Unidad Reguladora y de Control de Datos Personales (URCDP) en Uruguay o la Agencia de Acceso a la Información Pública (AAIP) en Argentina.`,
      ],
    },
    {
      id: 'seguridad',
      title: 'Seguridad',
      body: [
        'Usamos conexiones cifradas (HTTPS). De las sesiones y de los códigos de ingreso de nuestros registros de autenticación guardamos solo una huella (hash), no el código. En cambio, el texto de los SMS, que incluye el link de ingreso, queda en nuestra bandeja de salida hasta que se borra (ver «Cuánto tiempo los guardamos»); ese link se usa una sola vez y vence a los 15 minutos (a los 7 días, si es una invitación). Los servidores solo aceptan tráfico que pasa por Cloudflare. Las fotos de perfil se vuelven a procesar y se les quitan los datos ocultos. Ningún sistema es infalible; si hubiera un incidente que afecte tus datos, avisamos a quienes corresponda según la ley.',
      ],
    },
    {
      id: 'menores',
      title: 'Menores de edad',
      body: [
        'Una escuela puede dar de alta a estudiantes menores de edad. En ese caso, la escuela es responsable de contar con la autorización de sus madres, padres o tutores y de cargar un teléfono de contacto que corresponda. Si sos madre, padre o tutor y querés ejercer los derechos de tu hijo o hija, contactá a la escuela o escribinos.',
      ],
    },
    {
      id: 'cookies',
      title: 'Cookies',
      body: [
        'Usamos solo lo necesario para que el sitio funcione:',
        [
          'una cookie de sesión (`dt_session`) que te mantiene con la sesión abierta; no sirve para seguirte ni para publicidad;',
          'el almacenamiento local de tu navegador, para recordar tu idioma y tu país en la pantalla de ingreso;',
          'cookies técnicas de seguridad que pueda usar Cloudflare para proteger el sitio.',
        ],
        'No usamos cookies de publicidad ni de análisis. Al pagar, Paddle puede usar sus propias cookies en su ventana de pago.',
      ],
    },
    {
      id: 'cambios',
      title: 'Cambios en esta política',
      body: [
        'Si cambiamos esta política de forma importante, avisamos en la app o por correo antes de que rija. La fecha de la última actualización figura al comienzo de esta página.',
      ],
    },
    {
      id: 'contacto',
      title: 'Contacto',
      body: [`Escribinos a [${CONTACT_EMAIL}](mailto:${CONTACT_EMAIL}).`],
    },
  ],
}
