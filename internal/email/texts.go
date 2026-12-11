package email

import (
	"bytes"
	"html/template"
	"strings"
)

// Texts of the emails (design/EmailSignIn). Spanish: only school staff get email.

// SignInSubject is the subject of the sign-in email.
const SignInSubject = "Tu link para entrar a DondeTurno"

// SignIn builds the sign-in email: the link (publicURL/l/CODE) lasts 15 minutes and works once.
// publicURL is the site (https://dondeturno.app), used for the icon and the legal links.
func SignIn(to, link, publicURL string) Message {
	publicURL = strings.TrimRight(publicURL, "/")
	text := strings.Join([]string{
		"Tu link para entrar",
		"",
		"Pediste entrar a DondeTurno con " + to + ". Abrí este link y listo: no hace falta contraseña.",
		"",
		link,
		"",
		"El link vence en 15 minutos y sirve una sola vez.",
		"",
		"Si no pediste este correo, ignoralo. Nadie puede entrar sin este link.",
		"",
		"Te lo enviamos a " + to + " porque alguien pidió entrar con ese correo.",
		"DondeTurno · Términos: " + publicURL + "/terminos · Privacidad: " + publicURL + "/privacidad",
	}, "\n")
	var b bytes.Buffer
	if err := signInHTML.Execute(&b, map[string]string{"To": to, "Link": link, "Site": publicURL}); err != nil {
		// The template is static and its data are strings: this cannot fail at run time.
		panic(err)
	}
	return Message{To: to, Subject: SignInSubject, Text: text, HTML: b.String()}
}

// signInHTML follows design/EmailSignIn: light colors inline (every client), dark ones for clients that honor
// prefers-color-scheme. No web fonts, no SVG (Gmail drops both): the app icon is the PNG from the site.
var signInHTML = template.Must(template.New("signin").Parse(`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>Tu link para entrar a DondeTurno</title>
<style>
@media (prefers-color-scheme: dark) {
  .bg { background: #1B252F !important; }
  .card { background: #131B23 !important; border-color: #27333E !important; }
  .tx { color: #E7EDF2 !important; }
  .tx2 { color: #B1BDC8 !important; }
  .tx3 { color: #8A99A8 !important; }
  .btn { background: #2BB5AC !important; color: #04211F !important; }
  .note { background: #123331 !important; color: #E7EDF2 !important; }
  .rule { background: #27333E !important; }
  .code { background: #0B1117 !important; border-color: #27333E !important; color: #2BB5AC !important; }
}
</style>
</head>
<body style="margin:0;padding:0">
<div style="display:none;max-height:0;overflow:hidden">Vence en 15 minutos y sirve una sola vez.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg" style="background:#EDF1F4">
<tr><td align="center" style="padding:32px 16px 28px;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" style="max-width:560px;background:#FFFFFF;border:1px solid #DFE5EA;border-radius:16px">
<tr><td style="padding:32px 36px">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="padding-right:10px"><img src="{{.Site}}/icon-192.png" width="32" height="32" alt="" style="display:block;border:0;border-radius:8px"></td>
    <td class="tx" style="font-size:17px;font-weight:700;color:#0F1A24">DondeTurno</td>
  </tr></table>
  <h1 class="tx" style="margin:28px 0 0;font-size:28px;line-height:1.15;font-weight:700;color:#0F1A24">Tu link para entrar</h1>
  <p class="tx2" style="margin:12px 0 0;font-size:16px;line-height:1.55;color:#44505C">Pediste entrar a DondeTurno con <strong class="tx" style="font-weight:600;color:#0F1A24">{{.To}}</strong>. Tocá el botón y listo: no hace falta contraseña.</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px"><tr>
    <td align="center" class="btn" style="background:#0A6E69;border-radius:14px">
      <a href="{{.Link}}" class="btn" style="display:block;padding:15px 20px;font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:14px">Entrar a DondeTurno</a>
    </td>
  </tr></table>
  <p class="note" style="margin:16px 0 0;padding:12px 14px;border-radius:12px;background:#E1F2F0;font-size:14px;line-height:1.45;color:#0F1A24">El link vence en <strong style="font-weight:600">15 minutos</strong> y sirve <strong style="font-weight:600">una sola vez</strong>.</p>
  <div class="rule" style="height:1px;margin:28px 0 0;background:#DFE5EA;line-height:1px;font-size:1px">&nbsp;</div>
  <p class="tx2" style="margin:20px 0 0;font-size:14px;line-height:1.5;color:#44505C">¿El botón no funciona? Copiá este link y pegalo en tu navegador:</p>
  <p class="code" style="margin:8px 0 0;padding:10px 12px;border:1px solid #DFE5EA;border-radius:10px;background:#F5F7F9;font-size:14px;line-height:1.4;color:#0A6E69;word-break:break-all"><a href="{{.Link}}" style="color:inherit;text-decoration:none">{{.Link}}</a></p>
  <p class="tx2" style="margin:20px 0 0;font-size:14px;line-height:1.5;color:#44505C">Si no pediste este correo, ignoralo. Nadie puede entrar sin este link.</p>
</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td align="center" class="tx3" style="padding:20px 12px 0;font-size:12px;line-height:1.6;color:#5F6B79">
  Te lo enviamos a {{.To}} porque alguien pidió entrar con ese correo.<br>
  DondeTurno · <a href="{{.Site}}/terminos" class="tx2" style="color:#44505C;font-weight:500;text-decoration:none">Términos</a> · <a href="{{.Site}}/privacidad" class="tx2" style="color:#44505C;font-weight:500;text-decoration:none">Privacidad</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`))
