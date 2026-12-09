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
  'week.days': 'Días de la semana',
  'day.today': 'Hoy',
  'day.tomorrow': 'Mañana',

  'hold.title': 'Tu cuenta está en pausa',
  'hold.text': 'Podés ver las clases, pero no anotarte. Escribile al club para reactivarla.',

  'class.book': 'Anotarme',
  'class.bookAria': ({ name, time }: { name: string; time: string }) => `Anotarme en ${name}, ${time}`,
  'class.booked': 'Reservado',
  'class.bookedAria': 'Reservado. Tocá para cancelar el turno',
  'class.bookedPastAria': 'Reservado. La clase ya empezó',
  'class.full': 'Agotado',
  'class.closedAria': 'No disponible: la clase ya empezó o no admite reservas',
  'class.holdAria': 'No disponible: tu cuenta está en pausa',
  'class.spotsLeft': ({ n }: { n: number }) => (n === 1 ? 'queda 1 lugar' : `quedan ${n} lugares`),
  'class.noSpots': 'sin lugares',
  'class.overlap': ({ name }: { name: string }) => `Se superpone con ${name}`,
  'class.clashAria': ({ name, from, to }: { name: string; from: string; to: string }) =>
    `No disponible: se superpone con ${name} de ${from} a ${to}`,
  'class.cancelledByGym': 'Clase cancelada por el club',

  'calendar.loading': 'Cargando clases…',
  'calendar.empty1': 'No hay clases para estos días.',
  'calendar.empty2': 'Probá con la semana siguiente.',
  'calendar.error': 'No pudimos cargar las clases.',
  'calendar.retry': 'Reintentar',

  'bookings.loading': 'Cargando turnos…',
  'bookings.empty1': 'Todavía no tenés turnos reservados.',
  'bookings.empty2': 'Elegí una clase en «Clases».',
  'bookings.error': 'No pudimos cargar tus turnos.',

  'cancel.title': '¿Cancelar el turno?',
  'cancel.text': ({ name, when }: { name: string; when: string }) => `${name}, ${when}. Tu lugar queda libre para otra persona.`,
  'cancel.confirm': 'Cancelar turno',
  'cancel.keep': 'Mantener',
  'cancel.close': 'Cerrar',
  'cancel.done': 'Cancelaste el turno.',

  'menu.close': 'Cerrar menú',
  'menu.photo': 'Agregar o cambiar foto',
  'menu.photoRemove': 'Quitar foto',
  'menu.language': 'Idioma',
  'menu.schools': 'Tus escuelas',
  'menu.manage': 'Administración',
  'menu.adminPanel': ({ gym }: { gym: string }) => `Panel de ${gym}`,
  'menu.platform': 'Plataforma DondeTurno',
  'menu.logout': 'Salir',
  'school.bookings': ({ n }: { n: number }) =>
    n === 0 ? 'Sin turnos' : n === 1 ? '1 turno reservado' : `${n} turnos reservados`,
  'school.suspended': 'Suspendido',
  'school.onHold': 'Cuenta en pausa',

  'photo.uploading': 'Subiendo foto…',
  'photo.saved': 'Listo, actualizamos tu foto.',
  'photo.removed': 'Quitamos tu foto.',

  'noGyms.title': 'No tenés escuelas activas',
  'noGyms.text': 'Cuando un club te dé de alta, vas a ver sus clases acá.',

  'error.session_not_found': 'Esta clase ya no existe.',
  'error.session_closed': 'Esta clase ya empezó o fue cancelada.',
  'error.session_full': 'No quedan lugares en esta clase.',
  'error.already_booked': 'Ya tenés un turno en esta clase.',
  'error.booking_overlap': 'Ya tenés otra clase a esa hora.',
  'error.booking_overlap_with': ({ name }: { name: string }) => `Ya tenés ${name} a esa hora.`,
  'error.membership_on_hold': 'Tu cuenta está en pausa: no podés anotarte.',
  'error.no_schedule_access': 'No tenés acceso a este horario.',
  'error.booking_not_found': 'Este turno ya no está reservado.',
  'error.session_started': 'La clase ya empezó: no se puede cancelar.',
  'error.date_range_invalid': 'Las fechas no son válidas.',
  'error.photo_invalid': 'No pudimos leer esta imagen. Probá con otra foto.',
  'error.photo_too_large': 'La foto es muy grande. Probá con otra.',
  'error.not_implemented': 'Esto todavía no está disponible.',
}

export type StudentMessages = typeof studentEs
