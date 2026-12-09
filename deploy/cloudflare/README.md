# Cloudflare Authenticated Origin Pulls CA

`origin-pull-ca.pem` is the Cloudflare-provided Authenticated Origin Pulls certificate. The app loads it as `DT_TLS_CLIENT_CA` and completes TLS only for clients presenting a certificate signed by it.

| | |
|---|---|
| Source | https://developers.cloudflare.com/ssl/static/authenticated_origin_pull_ca.pem (linked from https://developers.cloudflare.com/ssl/origin-configuration/authenticated-origin-pull/set-up/global/) |
| Fetched | 2026-12-08 |
| Subject | `CN=origin-pull.cloudflare.net, OU=Origin Pull, O=CloudFlare, Inc.` (self-signed) |
| Valid | 2019-10-10 → **2029-11-01 17:00 UTC** |
| SHA-256 | `9A:1A:C2:B4:BE:15:F9:F2:7E:EE:20:A7:34:CB:A4:E9:89:8F:61:00:1B:3B:D7:C8:4B:69:B5:6A:3E:25:A2:B9` |

## Which AOP level this is

Cloudflare's docs now name three independent AOP levels:

- **Global**: Cloudflare's own certificate (this file), shared by all Cloudflare accounts. Turned on in SSL/TLS → Origin Server → Authenticated Origin Pulls → **Global**. It proves the request came through Cloudflare, not that it came through *this* zone.
- **Zone-level** and **per-hostname**: a certificate you create and upload; Cloudflare no longer provides one for these.

This file matches the **Global** toggle. To make the origin accept only this zone, switch to zone-level AOP with your own client certificate and CA, and replace this file with that CA.

## Check / renew

```bash
openssl x509 -in deploy/cloudflare/origin-pull-ca.pem -noout -dates -fingerprint -sha256
```

Before 2029-11, download it again from the source URL, compare, then re-run `scripts/server-setup.sh`.
