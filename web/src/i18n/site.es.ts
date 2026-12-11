// Public page (/, /precios) and school sign-in placeholder (/escuela). Spanish only, like the admin panel.
// The page follows design/Public.dc.html (desktop) and design/PublicMobile.dc.html (phone).
import { LOGO_PRICE_LABEL, LOGO_PRICE_USD, REFUND_DAYS } from '@/site/config'

export const siteEs = {
  'meta.title': 'DondeTurno · Agenda de clases para gimnasios y escuelas',
  'meta.description':
    'DondeTurno es la agenda de clases para gimnasios y escuelas deportivas: tus estudiantes reservan desde el celular. Gratis para siempre, para escuelas de Uruguay y Argentina.',

  'meta.pricingTitle': 'Precios · DondeTurno',
  'meta.pricingDescription': `DondeTurno es gratis para siempre. Lo único pago, y opcional, es mostrar el logo de tu escuela: ${LOGO_PRICE_LABEL.es}, estudiantes ilimitados.`,

  'nav.student': 'Soy estudiante',
  'nav.signIn': 'Entrar a mi escuela',
  'nav.signInShort': 'Entrar',
  'nav.register': 'Registrar mi escuela',
  'nav.home': 'DondeTurno, inicio',

  'hero.badge': 'Gratis para siempre',
  'hero.title': 'Tus estudiantes reservan su clase desde el celular.',
  'hero.text.lead':
    'DondeTurno es la agenda de clases para gimnasios y escuelas deportivas. Cargás tus horarios, das de alta a tus estudiantes y cada uno se anota solo',
  'hero.text.more': ', sin llamadas ni planillas',
  'hero.cta': 'Registrar mi escuela gratis',
  'hero.student': 'Soy estudiante: ingresar',
  'hero.trust.1': 'Sin tarjeta',
  'hero.trust.2': 'Sin período de prueba',
  'hero.trust.3': 'Uruguay y Argentina',
  'phone.label': 'La app de estudiantes',

  'how.title': 'Cómo funciona',
  'how.1.title': 'Registrás tu escuela',
  'how.1.text': 'Entrás con Google o con tu correo y elegís el nombre y el link. Te lleva un minuto.',
  'how.2.title': 'Cargás actividades y horarios',
  'how.2.text': 'Armás la grilla semanal con los cupos de cada clase. Se repite sola todas las semanas.',
  'how.3.title': 'Tus estudiantes reservan',
  'how.3.text': 'Los das de alta con su celular. Les llega un link por SMS y se anotan desde el teléfono, sin contraseñas.',

  'free.title': 'Gratis para siempre. Sin letra chica.',
  'free.text': 'No es un plan básico ni un período de prueba. Lo que ves es todo DondeTurno, y no cuesta nada.',
  'free.name': 'Todo DondeTurno',
  'free.price': 'USD 0',
  'free.forever': 'para siempre',
  'free.noCard': 'Sin tarjeta. Sin fecha de vencimiento.',
  'free.f1': 'Horarios y clases que se repiten cada semana',
  'free.f2': 'Reservas con cupo y lista de anotados',
  'free.f3': 'Estudiantes con ingreso por SMS, sin contraseñas',
  'free.f4': 'Pausa para quien no tiene la cuota al día',
  'free.f5': 'Equipo: otros admins y profes',
  'free.f6': 'App para estudiantes en español e inglés',
  'free.cta': 'Registrar mi escuela',

  'logo.label': 'Lo único pago',
  'logo.optional': 'Opcional',
  'logo.title': 'El logo de tu escuela',
  'logo.price': `USD ${LOGO_PRICE_USD}`,
  'logo.perYear': '/ año + IVA',
  'logo.example': 'Ejemplo de logo',
  'logo.text': 'Tus estudiantes ven un ícono con las iniciales de tu escuela. Si querés, podés mostrar tu logo en su lugar.',
  'logo.tax': 'Estudiantes ilimitados. El precio no incluye impuestos: Paddle suma el que corresponda en tu país al pagar y te lo muestra antes de confirmar.',
  'logo.fact.cosmetic': 'Es solo estético: no agrega funciones.',
  'logo.fact.support': 'No incluye soporte.',
  'logo.fact.renewal': 'Suscripción anual: se renueva sola cada año hasta que la canceles.',
  'logo.fact.refund': `Podés pedir el reembolso completo dentro de los ${REFUND_DAYS} días de cada pago.`,
  'logo.fact.lapse': 'Si no lo renovás, vuelven las iniciales y todo sigue gratis.',

  'final.title': 'Registrá tu escuela en un minuto',
  'final.text': 'Entrás con Google o con tu correo. Por ahora, para escuelas de Uruguay y Argentina.',

  'footer.copy': '© 2026 DondeTurno · Uruguay y Argentina',
  'footer.pricing': 'Precios',
  'footer.terms': 'Términos',
  'footer.privacy': 'Privacidad',
  'footer.refunds': 'Reembolsos',
  'footer.student': 'Soy estudiante',
  'footer.signIn': 'Entrar a mi escuela',
  'footer.nav': 'Información legal y contacto',

  'soon.meta': 'Tu escuela · DondeTurno',
  'soon.title': 'Pronto vas a poder registrar tu escuela',
  'soon.text': 'Estamos terminando el registro de escuelas y todavía no está abierto. Si te interesa, escribinos.',
  'soon.mail': 'Escribirnos',
  'soon.home': 'Volver al inicio',
  'soon.student': 'Soy estudiante: ingresar',
}

export type SiteMessages = typeof siteEs
