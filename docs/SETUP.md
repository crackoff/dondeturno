# DondeTurno — your setup steps

Everything else (code, server setup, deploys) is scripted. Secrets go only into your local `run.sh` copy, never into chat or the repo.

Keep secret files in one folder outside the repo, e.g. `~/secrets/dondeturno/`.

## 1. Cloudflare — zone `dondeturno.app` — DONE 2026-12-08

Done: A `@` → server IPv4, proxied; Full (strict); Always Use HTTPS; Origin certificate (until 2041-12-05) from a CSR made locally — `~/secrets/dondeturno/origin.pem` + `origin-key.pem` (key never left the Mac); Authenticated Origin Pulls (Global); rate-limit rule "Login link requests"; cache rules "Static assets 1 year" and "API bypass".

1. DNS → Records → Add: `A`, name `@`, IPv4 = server IP (from your hosting provider), Proxy **on**.
2. SSL/TLS → Overview → **Full (strict)**.
3. SSL/TLS → Edge Certificates → Always Use HTTPS: **On**.
4. SSL/TLS → Origin Server → Create Certificate: RSA 2048, hostnames `dondeturno.app`, `*.dondeturno.app`, 15 years → save as `origin.pem` and `origin-key.pem` (the key is shown only once).
5. SSL/TLS → Origin Server → Authenticated Origin Pulls: **On**.
6. Security → WAF → Rate limiting rules → Create: URI Path equals `/api/v1/auth/request-link`, 20 requests / 10 s per IP → Block.
7. Caching → Cache Rules:
   - URI Path starts with `/assets/` → Eligible for cache, Edge TTL 1 year.
   - URI Path starts with `/api/` → Bypass cache.

## 2. Cloudflare R2 — account level — DONE 2026-12-08

Done: R2 on; buckets `dondeturno-media` (custom domain `media.dondeturno.app`) and `dondeturno-backups` (delete after 30 days); Account API token `dondeturno-app` (Object Read & Write, these two buckets only). Account ID is already in `~/secrets/dondeturno/run.sh`; the Access Key ID and Secret Access Key must be pasted there by you.

1. R2 → enable (asks for a payment method; usage stays in the free tier).
2. Create bucket `dondeturno-media` → Settings → Custom Domains → Connect `media.dondeturno.app`.
3. Create bucket `dondeturno-backups` (private) → Settings → Object lifecycle rules → delete after 30 days.
4. R2 → Manage API tokens → Create: Object Read & Write, only these two buckets → copy **Account ID**, **Access Key ID**, **Secret Access Key**.

## 3. Twilio — DONE 2026-12-08 (test SMS to UY/AR/BR after go-live)

1. Sign up, then **upgrade** (add payment and balance). A trial account only sends to verified numbers.
2. Messaging → Settings → Geo permissions: enable **Uruguay, Argentina, Brazil**.
3. Phone Numbers → Buy a number with SMS capability.
4. Messaging → Services → Create → add that number to the Sender Pool → copy the **Messaging Service SID** (`MG…`).
5. Account → API keys & tokens → copy **Account SID** and **Auth Token**.
6. Billing → set auto-recharge or a low-balance alert.
7. Before launch: test one SMS each to a UY, an AR and a BR phone (delivery differs by country).

## 4. Hosting provider firewall

- Only if a provider-level firewall is attached to the server: allow TCP 443 from anywhere. (ufw is handled by the setup script.)

## 5. Fill `run.sh` — DONE 2026-12-08

```bash
cp deploy/run.sh.example ~/secrets/dondeturno/run.sh
```

Fill in Twilio (Account SID, Auth Token, `MG…` as `DT_TWILIO_FROM`) and R2 (Account ID, keys). Leave the DB password placeholder: setup generates it.

## 6. Go-live

```bash
scripts/server-setup.sh ~/secrets/dondeturno/origin.pem ~/secrets/dondeturno/origin-key.pem ~/secrets/dondeturno/run.sh
```

```bash
scripts/deploy.sh
```

```bash
scripts/grant-owner.sh UY <your phone>
```

Then open `https://dondeturno.app/login`, log in with your phone, go to Platform, create the first gym with its admin's phone.

## 7. School sign-in (Google, email, Turnstile) — to open school self-registration

Production starts without these keys, with the matching school feature off (one startup warning per unset key): no Resend = no email sign-in, no Turnstile = no registration and no email links, no Google = no Google button.

1. Google Cloud → APIs & Services → OAuth consent screen: External, app name DondeTurno, scopes `openid`, `email`, `profile` → Publish.
2. Credentials → Create OAuth client ID → Web application → Authorized redirect URI `https://dondeturno.app/api/v1/auth/oauth/google/callback` → copy Client ID and Client secret into `DT_GOOGLE_CLIENT_ID` / `DT_GOOGLE_CLIENT_SECRET`.
3. Resend → Domains → Add `dondeturno.app` → add the DNS records it shows (SPF `TXT` and `MX` on the `send` subdomain, DKIM `TXT` `resend._domainkey`) in Cloudflare DNS, proxy off → Verify. Add a DMARC record `TXT _dmarc` = `v=DMARC1; p=none;` if none exists.
4. Resend → API Keys → Create (Sending access, domain `dondeturno.app`) → `DT_RESEND_API_KEY`. `DT_EMAIL_FROM` stays `DondeTurno <no-responder@dondeturno.app>`.
5. Cloudflare → Turnstile → Add widget: hostname `dondeturno.app`, mode Managed → `DT_TURNSTILE_SITE_KEY` / `DT_TURNSTILE_SECRET`.
6. Put the six values into `run.sh` on the server, then deploy.

## Optional

- External uptime check on `https://dondeturno.app/` (e.g. UptimeRobot).
