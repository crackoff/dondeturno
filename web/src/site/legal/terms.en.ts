// Terms of Service, English translation of terms.es.ts (the Spanish text is the one that governs).
// Same sections, same ids, same order and same kind of blocks as the Spanish file.
import { CONTACT_EMAIL, DELETION_DAYS, LOGO_PRICE_LABEL, REFUND_DAYS, SELLER, SHUTDOWN_NOTICE_DAYS, SMS_PER_NUMBER_PER_DAY, TERMS_NOTICE_DAYS } from '../config'
import type { LegalContent } from './types'

export const termsEn: LegalContent = {
  summary: [
    'DondeTurno is free forever, for schools and for their students.',
    `The only paid thing is showing your school’s logo: ${LOGO_PRICE_LABEL.en}, optional, and it comes with no support. You can ask for a refund of each payment within ${REFUND_DAYS} days, under the [refund policy](/en/refunds).`,
    'The logo payment goes through Paddle, which sells and invoices it.',
  ],
  sections: [
    {
      id: 'servicio',
      title: 'What DondeTurno is',
      body: [
        'DondeTurno is an online class schedule for gyms and sports schools: the school adds its activities and timetable, registers its students, and each student books a class from their phone. It runs at dondeturno.app (the “Service”).',
        `The Service is offered and operated by ${SELLER.en} (“we”).`,
        'These terms apply to people who register or manage a school and, where relevant, to their students. By using the Service you accept them. If you do not agree, do not use it.',
      ],
    },
    {
      id: 'quien',
      title: 'Who can register a school',
      body: [
        'A school can be registered by an adult with legal capacity to enter into contracts, acting for a gym or sports school (or on their own behalf, if they own it). For now the Service is meant for schools in Uruguay and Argentina.',
        'By registering one you confirm that you have the authority to do so and that the information you enter is true and up to date.',
        'Students do not register: they sign in with the phone number their school registered them with.',
      ],
    },
    {
      id: 'cuenta',
      title: 'Your account and your school',
      body: [
        'There are no passwords. People sign in with a single-use link that we send by SMS to their phone and, once school registration is available, also with a Google account or a link sent by email.',
        'You are responsible for what is done with your account and with the accounts of the people you add to your team (admins and teachers), for keeping your phone and email secure, and for removing from the team anyone who should no longer have access.',
        'We may ask you to change the name or link of a school if it is misleading or infringes the rights of others.',
      ],
    },
    {
      id: 'gratis',
      title: 'The service is free',
      body: [
        'All DondeTurno features are free, for schools and for their students: schedules and weekly repeating classes, bookings with capacity, attendee lists, student registration, putting students on hold, a team of admins and teachers, sign-in by SMS, and the student app. There is no trial period and no limited basic plan: what you see is the whole Service, and we will not charge for these features.',
        '“Free forever” means that we do not charge for using the Service. It does not mean that it has no limits or that it will exist forever. We reserve these two rights:',
        [
          `**SMS limit.** Sending SMS costs us money. To keep that cost under control and prevent abuse, we limit the number of SMS sent to each phone number: today, ${SMS_PER_NUMBER_PER_DAY} in any 24-hour period. Once the limit is reached, no more SMS are sent to that number until it is freed up. We may change the limit.`,
          `**Closing the Service.** We may stop offering the Service, giving advance notice and letting schools export their data, as explained in the section “Suspension and closing”.`,
        ],
      ],
    },
    {
      id: 'logo',
      title: 'School logo: optional payment',
      body: [
        `The only thing that is paid for is showing your school’s own logo in your students’ app. It costs ${LOGO_PRICE_LABEL.en}, for one school, with unlimited students. The price does not include taxes. The list price is the same in Uruguay and Argentina. It is optional: without the logo, your students see an icon with your school’s initials and everything else works the same.`,
        'It is purely cosmetic: it adds no features and includes no support, no priority attention and no service levels.',
        'It is an annual subscription with automatic renewal: it is charged in advance once a year and renews by itself every year, at the list price in force, until you cancel it. You can cancel it at any time with Paddle, from the emails of your purchase, or by writing to us; cancelling stops the next renewal and the logo stays visible until the end of the year already paid. If we change the price, we give advance notice and the new price applies from the next renewal.',
        'If payment lapses or the subscription is cancelled, the logo stops being shown and the initials come back. The image you uploaded is kept, so if you pay again it is shown again. Everything else stays free.',
        'Paddle handles the sale, the payment and the invoicing. Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns. By buying you also accept [Paddle’s buyer terms](https://www.paddle.com/legal/checkout-buyer-terms).',
        'The price does not include taxes. At checkout, Paddle adds the tax due in the buyer’s country (for example, VAT) and shows the final amount, tax included, before you confirm the purchase.',
        `You can ask for a full refund of each payment, the first one or a renewal, within ${REFUND_DAYS} days of making it, through Paddle. Refunds are governed by the [refund policy](/en/refunds).`,
      ],
    },
    {
      id: 'uso',
      title: 'Acceptable use',
      body: [
        'Use the Service only to organize your school’s classes. You may not:',
        [
          'use it for anything unlawful, or to send unwanted or misleading messages to anyone;',
          'enter people’s data without a valid reason to do so, or without telling them;',
          'upload as a logo or photo images that you have no right to use, or that are unlawful, offensive or misleading;',
          'try to access other schools’ accounts or data, test or bypass security measures, or overload the Service;',
          'copy the Service with automated programs or resell it.',
        ],
        'If this is not respected, we may remove content and limit or suspend the account, as explained below.',
      ],
    },
    {
      id: 'datos',
      title: 'Your students’ data',
      body: [
        'Student data (phone number, name, profile photo, bookings) belongs to the school. Under the personal data protection law, the school is the controller (responsable) and we are its processor (encargado): we process that data only to provide the Service and following the school’s instructions.',
        'The school undertakes to have a legal basis for entering that data, to inform its students (or their parents or guardians, if they are minors), and to handle their requests about their data.',
        'The details of what data we process, who we share it with and how rights are exercised are in the [privacy policy](/en/privacy).',
      ],
    },
    {
      id: 'baja',
      title: 'Suspension and closing',
      body: [
        `**At your decision.** You can stop using the Service whenever you want and ask for your school’s data to be deleted by writing to [${CONTACT_EMAIL}](mailto:${CONTACT_EMAIL}). We delete it within ${DELETION_DAYS} days at most, except for what the law requires us to keep.`,
        '**For breach.** If a school breaches these terms, we may remove content, limit or suspend its account, or close it. Where possible, we give notice first and the chance to fix the problem; if there is a risk to other people or to the Service, we may act immediately.',
        `**Closing the Service.** We may close DondeTurno, in whole or in part. If we do, we give schools at least ${SHUTDOWN_NOTICE_DAYS} days’ notice, and during that period each school can export its data (students, activities and timetables) in a common format, such as a spreadsheet. After that period the data is deleted.`,
        'While an account is suspended, its data is kept; classes cannot be booked or managed.',
      ],
    },
    {
      id: 'responsabilidad',
      title: 'Liability',
      body: [
        'The Service is provided “as is”, without warranties of any kind. We do not promise that it will always be available or free of errors, there is no agreed service level (SLA), and we have no obligation to provide support. We do not guarantee that SMS are delivered: they depend on the phone carriers.',
        'DondeTurno is only a booking tool. The classes, capacity, fees, facilities and safety of people are the responsibility of each school, which is the one dealing with its students. We are not a party to that relationship.',
        'Our total liability to a school for any claim related to the Service is limited to what that school has paid us in the last 12 months (zero, for schools that paid nothing), to the maximum extent permitted by the law of Uruguay.',
        'None of this excludes or limits what the law does not allow to be excluded or limited: liability for wilful misconduct (dolo) or gross negligence (culpa grave), the rights that the consumer protection law (Law 17.250) gives to consumers, or the personal data protection obligations (Law 18.331).',
      ],
    },
    {
      id: 'cambios',
      title: 'Changes to these terms',
      body: [
        `We may update these terms. When a change is important, we give notice in the app or by email at least ${TERMS_NOTICE_DAYS} days in advance. If you keep using the Service after that date, you accept the new terms; if you do not agree, you can stop using it and ask for your data to be deleted. A change will never make the free features paid.`,
        'The date of the last update is shown at the top of this page.',
      ],
    },
    {
      id: 'ley',
      title: 'Governing law and jurisdiction',
      body: [
        'These terms are governed by the laws of the Oriental Republic of Uruguay. For any dispute, the courts of Montevideo will have jurisdiction, without prejudice to the rights that the law gives to consumers.',
      ],
    },
    {
      id: 'idioma',
      title: 'Language',
      body: [
        'These terms are in Spanish and in English. The Spanish version governs: if there are differences with the English translation, the Spanish text prevails.',
      ],
    },
    {
      id: 'contacto',
      title: 'Contact',
      body: [
        `Write to us at [${CONTACT_EMAIL}](mailto:${CONTACT_EMAIL}) with any question about these terms or about the Service.`,
        `DondeTurno is offered by ${SELLER.en}.`,
      ],
    },
  ],
}
