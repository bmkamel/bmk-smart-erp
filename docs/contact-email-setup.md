# BMK Nexus contact email setup

Code sends directly via `https://api.resend.com/emails` with server-only
`RESEND_API_KEY` (no Lovable gateway key required) to `info@bmknexus.com`,
from `BMK Nexus <info@bmknexus.com>` unless `RESEND_FROM_EMAIL` overrides.

## Required live steps (owner/browser)

1. Resend: add domain `bmknexus.com`, receiving disabled. Copy its DKIM TXT
   (`resend._domainkey`), SPF TXT and MX on the `send` subdomain exactly as
   Resend shows. In Cloudflare add only those records; never touch root Zoho
   MX (`mx/mx2/mx3.zoho.com`), Zoho SPF or verification TXT. Note: on
   2026-12-17 public DNS showed an empty DKIM `p=` and no `send` records, so
   the domain was not verified; replace the empty DKIM with Resend's value.
   DMARC is strict (`p=reject; adkim=s; aspf=s`), so DKIM must align.
2. Lovable project Secrets (server-only): `RESEND_API_KEY`,
   `RESEND_FROM_EMAIL=BMK Nexus <info@bmknexus.com>`,
   `CONTACT_NOTIFY_EMAIL=info@bmknexus.com`.
3. Publish free via Lovable Publish (zero edit credits), submit the footer
   contact form on bmknexus.com, and confirm arrival in the Zoho
   `info@bmknexus.com` inbox. A form success alone is not delivery proof.
