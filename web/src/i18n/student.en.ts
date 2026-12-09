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
  'week.days': 'Days of the week',
  'day.today': 'Today',
  'day.tomorrow': 'Tomorrow',

  'hold.title': 'Your account is on hold',
  'hold.text': "You can see the classes but can't book. Contact your club to reactivate it.",

  'class.book': 'Book',
  'class.bookAria': ({ name, time }: { name: string; time: string }) => `Book ${name}, ${time}`,
  'class.booked': 'Booked',
  'class.bookedAria': 'Booked. Tap to cancel',
  'class.bookedPastAria': 'Booked. The class has started',
  'class.full': 'Full',
  'class.closedAria': 'Unavailable: the class has started or is not open for booking',
  'class.holdAria': 'Unavailable: your account is on hold',
  'class.spotsLeft': ({ n }: { n: number }) => (n === 1 ? '1 spot left' : `${n} spots left`),
  'class.noSpots': 'no spots left',
  'class.overlap': ({ name }: { name: string }) => `Overlaps with ${name}`,
  'class.clashAria': ({ name, from, to }: { name: string; from: string; to: string }) =>
    `Unavailable: overlaps with ${name} from ${from} to ${to}`,
  'class.cancelledByGym': 'Class cancelled by the club',

  'calendar.loading': 'Loading classes…',
  'calendar.empty1': 'No classes on these days.',
  'calendar.empty2': 'Try the next week.',
  'calendar.error': "We couldn't load the classes.",
  'calendar.retry': 'Try again',

  'bookings.loading': 'Loading bookings…',
  'bookings.empty1': "You don't have any bookings yet.",
  'bookings.empty2': 'Pick a class in “Classes”.',
  'bookings.error': "We couldn't load your bookings.",

  'cancel.title': 'Cancel this booking?',
  'cancel.text': ({ name, when }: { name: string; when: string }) => `${name}, ${when}. Your spot will be free for someone else.`,
  'cancel.confirm': 'Cancel booking',
  'cancel.keep': 'Keep it',
  'cancel.close': 'Close',
  'cancel.done': 'Booking cancelled.',

  'menu.close': 'Close menu',
  'menu.photo': 'Add or change photo',
  'menu.photoRemove': 'Remove photo',
  'menu.language': 'Language',
  'menu.schools': 'Your schools',
  'menu.manage': 'Management',
  'menu.adminPanel': ({ gym }: { gym: string }) => `${gym} panel`,
  'menu.platform': 'DondeTurno platform',
  'menu.logout': 'Log out',
  'school.bookings': ({ n }: { n: number }) => (n === 0 ? 'No bookings' : n === 1 ? '1 booking' : `${n} bookings`),
  'school.suspended': 'Suspended',
  'school.onHold': 'Account on hold',

  'photo.uploading': 'Uploading photo…',
  'photo.saved': 'Done, your photo is updated.',
  'photo.removed': 'Your photo was removed.',

  'noGyms.title': 'You have no active schools',
  'noGyms.text': 'When a club adds you, you will see its classes here.',

  'error.session_not_found': 'This class no longer exists.',
  'error.session_closed': 'This class has started or was cancelled.',
  'error.session_full': 'No spots left in this class.',
  'error.already_booked': 'You already booked this class.',
  'error.booking_overlap': 'You already have another class at that time.',
  'error.booking_overlap_with': ({ name }: { name: string }) => `You already have ${name} at that time.`,
  'error.membership_on_hold': "Your account is on hold: you can't book.",
  'error.no_schedule_access': "You don't have access to this schedule.",
  'error.booking_not_found': 'This booking no longer exists.',
  'error.session_started': "The class has started: it can't be cancelled.",
  'error.date_range_invalid': 'The dates are not valid.',
  'error.photo_invalid': "We couldn't read this image. Try another photo.",
  'error.photo_too_large': 'The photo is too large. Try another one.',
  'error.not_implemented': 'This is not available yet.',
}
