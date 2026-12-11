// Privacy Policy, English translation of privacy.es.ts (the Spanish text is the one that governs).
// Same sections, same ids, same order and same kind of blocks as the Spanish file.
import { CONTACT_EMAIL, DELETION_DAYS, SELLER } from '../config'
import type { LegalContent } from './types'

export const privacyEn: LegalContent = {
  summary: [
    'We keep only what is needed for bookings to work: phone numbers, names, profile photos and bookings.',
    'Each school is responsible for its students’ data; DondeTurno is its processor and uses the data only to provide the service.',
    'We do not sell data or show ads. We use providers for SMS, hosting and payments: Twilio, Cloudflare and Paddle.',
  ],
  sections: [
    {
      id: 'responsables',
      title: 'Who is responsible for the data',
      body: [
        'This policy explains how personal data is handled in DondeTurno (dondeturno.app), under Uruguay’s Personal Data Protection Law 18.331 and, for schools and people in Argentina, Law 25.326.',
        'There are two different roles:',
        [
          '**The school is the controller (responsable)** of the data of its students and its team: it decides whom it registers and for what. This covers each person’s phone number, name, profile photo and bookings.',
          `**DondeTurno is the processor (encargado)** of that data: it stores it and uses it only to provide the service to the school and following its instructions. DondeTurno is offered by ${SELLER.en}.`,
          '**DondeTurno is the controller** of the account data of the person who manages a school (for example, their email or their Google account once school registration is available), of the website data, and of the payment relationship for the logo.',
        ],
      ],
    },
    {
      id: 'datos',
      title: 'What data we keep',
      body: [
        'We keep this data:',
        [
          '**Students:** phone number, name (as entered by the school), profile photo if you add one, chosen language, status (active or on hold) and their class bookings.',
          '**School team (admins and teachers):** phone number and name; and, once school registration is available, the email address and basic Google account data (name and email) if they sign in with Google.',
          '**The school:** name, link, country, time zone, color and, if it pays to show it, its logo.',
          '**Security and operation:** sign-in links and open sessions (in the database we keep only a fingerprint of the code, not the code itself; for sessions, also the browser and the date of last use), the SMS outbox (the text of each message we send, which includes the sign-in link, together with the destination number and the delivery status), a record of certain admin actions, and the IP address of requests, which we use to stop abuse.',
          '**Payments:** Paddle processes the logo payment. We do not see or store your card number; we receive from Paddle the status of the subscription and the minimum data needed to link it to your school.',
        ],
        'We do not ask for health data, identity documents, location or the contacts on your phone.',
      ],
    },
    {
      id: 'uso',
      title: 'What we use it for',
      body: [
        [
          'To provide the service: send the SMS with the sign-in link, show the calendar, allow booking and cancelling classes, and show the school who signed up.',
          'To keep things secure: prevent improper access and abuse, for example with SMS and sign-in attempt limits.',
          'To charge for the logo and meet legal and tax obligations.',
          'To answer your questions.',
        ],
        'We do not sell personal data, we do not use it for advertising and we do not build profiles with it.',
      ],
    },
    {
      id: 'terceros',
      title: 'Who we share it with',
      body: [
        'A student’s data is seen by their school: admins see full phone numbers; other students do not see other people’s data.',
        'To provide the service we use these providers (sub-processors), which process data only for that purpose:',
        [
          '**Twilio** — sending SMS (receives the phone number and the text of the message).',
          '**Cloudflare** — hosting, the site’s delivery network and file storage (profile photos and backups).',
          '**Paddle** — payment for the logo. Paddle is the Merchant of Record and handles payment data as a controller in its own right, under its [privacy notice](https://www.paddle.com/legal/privacy).',
          '**Google** and an **email sending provider** — to sign in with Google and to send sign-in links by email. They will be used once school registration is available.',
        ],
        'Some of these providers process data outside Uruguay and Argentina, for example in the United States. We share only what is needed for each function. We may also hand over data if a competent authority requires it under the law.',
      ],
    },
    {
      id: 'plazos',
      title: 'How long we keep it',
      body: [
        'We keep the data while the school uses DondeTurno. Some technical data is deleted sooner:',
        [
          'sign-in links, when they expire or 24 hours after being used;',
          'sessions, when they expire (after 180 days without use);',
          'the SMS outbox, with the text of each message and its sign-in link: 30 days after it is sent, or 90 days if sending failed. The link itself stops working after 15 minutes (7 days for an invitation) or once it is used;',
        ],
        `If a school asks to close its account, or a person asks for their data to be deleted, we delete or anonymize it within ${DELETION_DAYS} days at most, except for what the law requires us to keep (for example, payment records). Backups delete themselves after ${DELETION_DAYS} days.`,
      ],
    },
    {
      id: 'derechos',
      title: 'Your rights',
      body: [
        'You have the right to know what data about you is processed and to access it, to correct or update it, to ask for it to be deleted, and to object to its use, under the terms of the law.',
        'If you are a student, your school is responsible for your data: ask it to handle your request, or write to us and we will pass it on and help the school resolve it. If you manage a school, write to us directly.',
        `To exercise your rights, or with any question, write to us at [${CONTACT_EMAIL}](mailto:${CONTACT_EMAIL}). If you are not satisfied with the answer, you can file a complaint with the supervisory authority: the Personal Data Regulatory and Control Unit (URCDP) in Uruguay or the Agency for Access to Public Information (AAIP) in Argentina.`,
      ],
    },
    {
      id: 'seguridad',
      title: 'Security',
      body: [
        'We use encrypted connections (HTTPS). Of sessions and of the sign-in codes in our authentication records we keep only a fingerprint (hash), not the code. The text of SMS messages, however, which includes the sign-in link, stays in our SMS outbox until it is deleted (see “How long we keep it”); that link is single-use and expires after 15 minutes (7 days for an invitation). The servers only accept traffic that goes through Cloudflare. Profile photos are re-processed and their hidden metadata is removed. No system is infallible; if an incident affecting your data occurs, we notify those concerned as the law requires.',
      ],
    },
    {
      id: 'menores',
      title: 'Minors',
      body: [
        'A school may register students who are minors. In that case, the school is responsible for having the authorization of their parents or guardians and for entering an appropriate contact phone number. If you are a parent or guardian and want to exercise your child’s rights, contact the school or write to us.',
      ],
    },
    {
      id: 'cookies',
      title: 'Cookies',
      body: [
        'We use only what is needed for the site to work:',
        [
          'a session cookie (`dt_session`) that keeps you signed in; it is not used to track you or for advertising;',
          'your browser’s local storage, to remember your language and your country on the sign-in screen;',
          'technical security cookies that Cloudflare may use to protect the site.',
        ],
        'We do not use advertising or analytics cookies. When you pay, Paddle may use its own cookies in its checkout window.',
      ],
    },
    {
      id: 'cambios',
      title: 'Changes to this policy',
      body: [
        'If we change this policy in an important way, we give notice in the app or by email before it takes effect. The date of the last update is shown at the top of this page.',
      ],
    },
    {
      id: 'contacto',
      title: 'Contact',
      body: [`Write to us at [${CONTACT_EMAIL}](mailto:${CONTACT_EMAIL}).`],
    },
  ],
}
