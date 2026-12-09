// Student app texts in English. Owner: phase-2 student session.
import type { MessagesLike } from './core'
import type { StudentMessages } from './student.es'

export const studentEn: MessagesLike<StudentMessages> = {
  'nav.aria': 'View',
  'nav.classes': 'Classes',
  'nav.bookings': 'Bookings',
  'nav.account': 'Account',
  'nav.bookingsAria': ({ n }: { n: number }) => (n ? `Bookings · ${n}` : 'Bookings'),
  'nav.accountAria': ({ name }: { name: string }) => `Account · ${name}`,

  'week.prev': 'Previous week',
  'week.next': 'Next week',

  'hold.title': 'Your account is on hold',
  'hold.text': "You can see the classes but can't book. Contact your club to reactivate it.",

  'class.book': 'Book',
  'class.booked': 'Booked',
  'class.bookedAria': 'Booked. Tap to cancel',
  'class.full': 'Full',
  'class.spotsLeft': ({ n }: { n: number }) => (n === 1 ? '1 spot left' : `${n} spots left`),
  'class.noSpots': 'no spots left',
  'class.overlap': ({ name }: { name: string }) => `Overlaps with ${name}`,
  'class.clashAria': ({ name, from, to }: { name: string; from: string; to: string }) =>
    `Unavailable: overlaps with ${name} from ${from} to ${to}`,

  'bookings.empty1': "You don't have any bookings yet.",
  'bookings.empty2': 'Pick a class in “Classes”.',

  'menu.close': 'Close menu',
  'menu.photo': 'Add or change photo',
  'menu.language': 'Language',
  'menu.schools': 'Your schools',
  'menu.logout': 'Log out',
  'school.bookings': ({ n }: { n: number }) => (n === 0 ? 'No bookings' : n === 1 ? '1 booking' : `${n} bookings`),

  'noGyms.title': 'You have no active schools',
  'noGyms.text': 'When a club adds you, you will see its classes here.',
  'placeholder.title': 'Class calendar',
  'placeholder.text': 'Soon you will see and book classes here.',
}
