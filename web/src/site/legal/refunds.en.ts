// Refund Policy, English translation of refunds.es.ts (the Spanish text is the one that governs).
// Same sections, same ids, same order and same kind of blocks as the Spanish file.
import { CONTACT_EMAIL, LOGO_PRICE_LABEL, REFUND_DAYS } from '../config'
import type { LegalContent } from './types'

export const refundsEn: LegalContent = {
  summary: [
    `The only paid thing in DondeTurno is your school’s logo: ${LOGO_PRICE_LABEL.en}. Everything else is free.`,
    `You can ask for a full refund of a charge within ${REFUND_DAYS} days of paying it.`,
    'Refunds are handled by Paddle, which sells and invoices the logo.',
  ],
  sections: [
    {
      id: 'alcance',
      title: 'What this covers',
      body: [
        `This policy applies to the only payment in DondeTurno: the annual subscription to show your school’s logo (${LOGO_PRICE_LABEL.en}). The price does not include taxes: Paddle adds the tax due in the buyer’s country at checkout and shows it before you confirm the purchase. Everything else in DondeTurno is free and has nothing to refund.`,
        'Payment, invoicing and refunds are handled by Paddle.com, which is the Merchant of Record for our orders.',
      ],
    },
    {
      id: 'plazo',
      title: `Refund within ${REFUND_DAYS} days`,
      body: [
        `You can ask for a full refund of a charge within ${REFUND_DAYS} days counted from the date it was made, whether it is the first payment or a renewal.`,
        'When a charge is refunded, the logo stops being shown and your school’s initials come back. The image you uploaded is kept, and everything else keeps working and stays free.',
        'After that period the charge is not refunded, unless the law gives you the right to one.',
      ],
    },
    {
      id: 'como',
      title: 'How to ask for a refund',
      body: [
        'Ask Paddle at [paddle.net](https://paddle.net), with the email you bought with and the order number on your receipt. You can also write to us at the contact address and we will help you make the request.',
        'If it is approved, Paddle returns the amount to the same payment method you paid with. According to Paddle, it can take up to 14 days from approval; when you see it in your account also depends on your bank or card.',
      ],
    },
    {
      id: 'renovacion',
      title: 'Automatic renewal and cancellation',
      body: [
        'The subscription renews by itself every year until you cancel it. You can cancel it at any time with Paddle, from the emails of your purchase, or by writing to us. Cancelling stops the next charge; the logo stays visible until the end of the year already paid.',
        `If a renewal was charged and you did not want to continue, ask for the refund within ${REFUND_DAYS} days of that charge.`,
      ],
    },
    {
      id: 'ley',
      title: 'Rights the law gives you',
      body: [
        'Nothing in this policy limits the rights that the law gives you and that cannot be excluded, such as a consumer right of withdrawal or refund that exists in your country. If the law gives you a wider right than this policy, that right applies.',
      ],
    },
    {
      id: 'contacto',
      title: 'Contact',
      body: [`Write to us at [${CONTACT_EMAIL}](mailto:${CONTACT_EMAIL}) with any question about a charge or a refund.`],
    },
  ],
}
