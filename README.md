# Digital Heroes — Web-to-Print Platform (Level 2)

A Next.js 14 + Supabase web-to-print assignment implementation based on the supplied Digital Heroes PRD (Edition 2026). The platform includes six print divisions, a parameter-driven product catalogue, live pricing and volume discounts, customer accounts, order capture, saved designs, proof review/versioning, an admin production queue, private artwork storage, invoices, production PDF output and CSV variable-data PDF generation.

## Stack
- Next.js 14, React 18, TypeScript
- Tailwind CSS
- Supabase Auth, PostgreSQL, Row Level Security and private Storage
- Server-side pricing and order APIs
- Razorpay checkout integration (current code configured for GBP; verify supported currency with the merchant account)
- Optional Resend transactional email
- `pdf-lib` for PDF and variable-data production files

## Requirements
- Node.js 20 LTS or newer
- A NEW Supabase project for this assignment
- A NEW Vercel account for deployment
- Test payment credentials and (optional) verified Resend sender

## Local setup
1. Copy `.env.example` to `.env.local` and fill in values from the new Supabase project. Keep `.env.local` private.
2. In Supabase SQL Editor, run the complete `supabase/schema.sql` file.
3. Confirm the private `artwork` bucket exists (the schema creates it) and verify Storage policies.
4. Install and run:

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`.

## Create an administrator
1. Register through `/login`.
2. In Supabase SQL Editor, use the real UUID from Authentication → Users:

```sql
update public.profiles set role = 'admin' where id = 'YOUR_AUTH_USER_UUID';
```

3. Sign out and sign in again, then open `/admin`.

Never expose the service-role key in browser code or commit `.env.local`.

## Main routes
- `/` — storefront and six print divisions
- `/products/[slug]` — product configuration, price calculator, designer preview, artwork upload and order capture
- `/login` — signup/sign-in
- `/dashboard` — customer order history, proofs, saved designs, invoices and reorder
- `/account` — customer profile
- `/admin` — product catalogue management, proof upload, production queue, reports and file downloads
- `POST /api/pricing` — server-side calculator
- `POST /api/orders` — authenticated order capture with server-side repricing
- `POST /api/admin/orders/status` — admin-only status update and customer email notification
- `POST /api/admin/orders/notify` — admin-only proof-ready notification
- `POST /api/production/pdf` — admin-only production PDF from latest approved proof
- `POST /api/production/csv` — admin-only variable-data PDF, one page per CSV row, using the latest approved proof as the artwork background

## Important production behaviour
- The latest approved proof is required before production PDF/CSV output is unlocked.
- CSV supports quoted cells, escaped quotes, commas, multiline values, unique headers and up to 5,000 data rows. Use `{{column_name}}` placeholders in the artwork text to merge fields.
- CSV output copies the first page of an approved PDF template or uses an approved PNG/JPG as a page background, then overlays each personalised record. The built-in PDF fonts are not universal Unicode fonts; non-Latin text needs an embedded Unicode font or outlined artwork.
- PDF output currently accepts approved PDF, PNG and JPG. SVG/AI files should be converted to PDF before proof approval; native AI conversion is not implemented.
- The designer is a constrained proof-preview editor, not a full commercial vector design suite. Print-area geometry, font fitting and artwork placement must be calibrated against the actual print equipment and approved templates.
- Bleed, resolution and colour profiles must be verified with the print provider. A generated PDF is not automatically a certified press-ready file.
- Pricing is a configurable demonstration model. Replace base prices, material multipliers, tax rules and volume tiers with business-approved values before accepting real payments.

## Payment and currency
The existing checkout code is configured for GBP. Razorpay account capabilities and settlement currency depend on the merchant account and country. Confirm GBP support with Razorpay before enabling checkout. If the merchant account cannot process GBP, use a supported PCI-compliant provider and update the checkout integration consistently. Do not use live payment keys during assignment testing.

## Deploy (required by the brief)
1. Push this source to a new Git repository.
2. Create a new Vercel account and import the repository.
3. Configure all required environment variables in Vercel (never upload `.env.local`).
4. Deploy and configure Supabase Auth Site URL and Redirect URLs for the deployed domain.
5. Test with separate customer and administrator accounts on mobile and desktop.

## Security and acceptance checklist
- Keep Supabase service-role key server-only.
- Confirm customer RLS isolation for orders, proofs, saved designs and private storage.
- Create the first admin manually in SQL; never allow public signup to choose an admin role.
- Test proof v1 → change request → proof v2 → approval; ensure only the latest approved version unlocks production.
- Test CSV edge cases: quotes, commas, Unicode, multiline cells, blank fields, long strings and the 5,000-row limit.
- Verify the production output against real print dimensions, bleed, DPI, fonts and colour requirements.
- Verify payment amount/currency/signature checks in test mode.
- Configure and test Resend before relying on customer notifications.
- Add malware scanning, rate limiting, monitoring, backups and retention policy before commercial launch.

See `PRD_IMPLEMENTATION_STATUS.md` for a requirement-by-requirement status and remaining external validation.

## Fresh install (Next.js 15)

This package targets Next.js 15.5.29. From the project directory run:

```bash
npm install
npm run build
```

The install command generates a new `package-lock.json` for your environment. PostCSS is pinned to a patched 8.5.x release, including transitive dependencies.
