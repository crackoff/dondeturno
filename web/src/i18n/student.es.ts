// Student app texts. Owner: phase-2 student session. Source catalog (Rioplatense Spanish);
// student.en.ts must have the same keys. Dates and times come from src/i18n/format.ts, not from here.
export const studentEs = {
  'nav.aria': 'Vista',
  'nav.classes': 'Clases',
  'nav.bookings': 'Turnos',
  'nav.account': 'Cuenta',
  'nav.bookingsAria': ({ n }: { n: number }) => (n ? `Turnos · ${n} ${n === 1 ? 'reservado' : 'reservados'}` : 'Turnos'),
  'nav.accountAria': ({ name }: { name: string }) => `Cuenta · ${name}`,

  'week.prev': 'Semana anterior',
  'week.next': 'Semana siguiente',

  'hold.title': 'Tu cuenta está en pausa',
  'hold.text': 'Podés ver las clases, pero no anotarte. Escribile al club para reactivarla.',

  'class.book': 'Anotarme',
  'class.booked': 'Reservado',
  'class.bookedAria': 'Reservado. Tocá para cancelar el turno',
  'class.full': 'Agotado',
  'class.spotsLeft': ({ n }: { n: number }) => (n === 1 ? 'queda 1 lugar' : `quedan ${n} lugares`),
  'class.noSpots': 'sin lugares',
  'class.overlap': ({ name }: { name: string }) => `Se superpone con ${name}`,
  'class.clashAria': ({ name, from, to }: { name: string; from: string; to: string }) =>
    `No disponible: se superpone con ${name} de ${from} a ${to}`,

  'bookings.empty1': 'Todavía no tenés turnos reservados.',
  'bookings.empty2': 'Elegí una clase en «Clases».',

  'menu.close': 'Cerrar menú',
  'menu.photo': 'Agregar o cambiar foto',
  'menu.language': 'Idioma',
  'menu.schools': 'Tus escuelas',
  'menu.logout': 'Salir',
  'school.bookings': ({ n }: { n: number }) =>
    n === 0 ? 'Sin turnos' : n === 1 ? '1 turno reservado' : `${n} turnos reservados`,

  'noGyms.title': 'No tenés escuelas activas',
  'noGyms.text': 'Cuando un club te dé de alta, vas a ver sus clases acá.',
  'placeholder.title': 'Calendario de clases',
  'placeholder.text': 'Muy pronto vas a poder ver y reservar las clases acá.',
}

export type StudentMessages = typeof studentEs
