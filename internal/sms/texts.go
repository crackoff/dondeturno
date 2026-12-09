package sms

// Texts of the SMS messages. Invites are Spanish (the gym sends them); login links follow the user's locale.

// InviteText is the student invite ("Náutico Ribera te dio de alta en DondeTurno…").
func InviteText(gymName, link string) string {
	return gymName + " te dio de alta en DondeTurno. Entrá para reservar tus clases: " + link
}

// StaffInviteText invites an admin or teacher to the admin panel. role: "admin" or "teacher".
func StaffInviteText(gymName, role, link string) string {
	what := "admin"
	if role == "teacher" {
		what = "profe"
	}
	return gymName + " te sumó como " + what + " en DondeTurno. Entrá al panel: " + link
}

// LoginText is the sign-in link in "es" (default) or "en".
func LoginText(locale, link string) string {
	if locale == "en" {
		return "Your DondeTurno sign-in link: " + link + " It expires in 15 minutes."
	}
	return "Tu link para entrar a DondeTurno: " + link + " Vence en 15 minutos."
}
