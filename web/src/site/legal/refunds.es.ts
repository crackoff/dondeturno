// Política de reembolsos (texto que rige). La traducción al inglés está en refunds.en.ts: mismas secciones, mismos ids.
import { CONTACT_EMAIL, LOGO_PRICE_LABEL, REFUND_DAYS } from '../config'
import type { LegalContent } from './types'

export const refundsEs: LegalContent = {
  summary: [
    `Lo único que se paga en DondeTurno es el logo de tu escuela: ${LOGO_PRICE_LABEL.es}. Todo lo demás es gratis.`,
    `Podés pedir el reembolso completo de un cobro dentro de los ${REFUND_DAYS} días de haberlo pagado.`,
    'Los reembolsos los gestiona Paddle, que es quien vende y factura.',
  ],
  sections: [
    {
      id: 'alcance',
      title: 'A qué se aplica',
      body: [
        `Esta política se aplica al único pago de DondeTurno: la suscripción anual para mostrar el logo de tu escuela (${LOGO_PRICE_LABEL.es}). El precio no incluye impuestos: Paddle suma el impuesto que corresponda en el país del comprador al pagar y lo muestra antes de que confirmes la compra. Todo lo demás en DondeTurno es gratuito y no tiene nada para reembolsar.`,
        'El pago, la facturación y los reembolsos los hace Paddle.com, que es el Merchant of Record (vendedor registrado) de nuestros pedidos.',
      ],
    },
    {
      id: 'plazo',
      title: `Reembolso dentro de ${REFUND_DAYS} días`,
      body: [
        `Podés pedir el reembolso completo de un cobro dentro de los ${REFUND_DAYS} días contados desde la fecha en que se hizo, ya sea el primer pago o una renovación.`,
        'Cuando se reembolsa un cobro, el logo deja de mostrarse y vuelven las iniciales de tu escuela. La imagen que subiste se conserva y todo lo demás sigue funcionando y siendo gratis.',
        'Pasado ese plazo, el cobro no se reembolsa, salvo que la ley te dé derecho a ello.',
      ],
    },
    {
      id: 'como',
      title: 'Cómo pedir un reembolso',
      body: [
        'Pedilo a Paddle en [paddle.net](https://paddle.net), con el correo con el que compraste y el número de pedido del recibo. También podés escribirnos a la dirección de contacto y te ayudamos a hacer el pedido.',
        'Si se aprueba, Paddle devuelve el importe al mismo medio de pago con el que pagaste. Según Paddle, puede demorar hasta 14 días desde que se aprueba; el plazo en que lo ves en tu cuenta depende también de tu banco o tarjeta.',
      ],
    },
    {
      id: 'renovacion',
      title: 'Renovación automática y cancelación',
      body: [
        'La suscripción se renueva sola cada año hasta que la canceles. Podés cancelarla cuando quieras con Paddle, desde los correos de tu compra, o escribiéndonos. Cancelar evita el cobro siguiente; el logo sigue visible hasta que termina el año ya pagado.',
        `Si una renovación se cobró y no querías continuar, pedí el reembolso dentro de los ${REFUND_DAYS} días de ese cobro.`,
      ],
    },
    {
      id: 'ley',
      title: 'Derechos que la ley te reconoce',
      body: [
        'Nada de esta política limita los derechos que la ley te reconoce y que no se pueden excluir, como un derecho de arrepentimiento o de reembolso del consumidor que exista en tu país. Si la ley te da un derecho más amplio que esta política, se aplica ese derecho.',
      ],
    },
    {
      id: 'contacto',
      title: 'Contacto',
      body: [`Escribinos a [${CONTACT_EMAIL}](mailto:${CONTACT_EMAIL}) por cualquier duda sobre un cobro o un reembolso.`],
    },
  ],
}
