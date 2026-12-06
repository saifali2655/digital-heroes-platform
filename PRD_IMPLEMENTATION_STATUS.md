# Digital Heroes PRD — implementation and verification status

This status file is intentionally conservative. “Implemented in source” means code is present; it does not mean the feature has passed live acceptance testing on the new Supabase/Vercel accounts or with the print business' production equipment.

## PRD requirement matrix

| PRD area | Source status | Notes / verification still required |
|---|---|---|
| Six print divisions and catalogue | Implemented | Six seeded divisions; verify product specs and catalogue CRUD in a fresh database. |
| Parameter-driven configuration | Partial | Dimensions/material/quantity are configurable; division-specific fields, orientation and full placeholder fitting rules need print-business specifications. |
| Live pricing and volume discounts | Implemented as demo logic | Server recalculates price; base rates, VAT/tax jurisdiction, material multipliers and discount thresholds require commercial approval. |
| Customer signup/login and role separation | Implemented | Verify fresh-project auth redirects and customer-to-customer isolation. Admin role is manually assigned in SQL. |
| Browser designer and real-time proof | Partial | Text/logo preview and positioning controls exist; this is not a full vector editor. Print-zone locking, rotation/scale boundaries, template support and full font handling need further work. |
| Artwork upload | Partial | Upload UI and private storage paths exist. PDF/PNG/JPG are production-supported; SVG/AI conversion to press-ready output is not implemented. Validate file signatures, malware scanning and size limits. |
| Proof versioning and approval | Implemented in source | Version rows, latest-version approval gate and append-only proof activity log are included. Test v1/change request/v2/approval on live RLS. |
| Production PDF | Partial | Admin-only route requires the latest approved proof and creates PDF from PDF/PNG/JPG artwork. Printer-specific bleed, colour profile, crop marks, exact DPI and output validation are not certified. |
| CSV variable-data merge | Improved / partial | Server parses quoted CSV, caps at 5,000 rows, merges `{{column}}` placeholders and preserves approved PDF/PNG/JPG template artwork as background. Unicode font embedding, per-product template coordinates and print-shop validation remain. |
| Customer dashboard and reorder | Implemented in source | Order history, proof review, saved designs, invoices and reorder are present. Validate complete flow and invoice details. |
| Admin production queue | Implemented in source | Status pipeline, proof upload, production downloads, search/filter and summary reporting are present. Verify all permissions and edge cases. |
| Email notifications | Partial | Optional Resend order confirmation, status update and proof-ready notifications are wired. Configure a verified sender and test delivery; email is best-effort. |
| Payment gateway | Partial / external config | Razorpay integration and signature/webhook checks exist. Code uses GBP; verify the merchant account supports the configured currency before testing. Use test keys only. |
| Accounting / Xero-ready export | Not implemented | A formal accounting export/API integration remains outside this source build. |
| Deployment | Not performed | Must be deployed by the project owner to a NEW Vercel account and connected to a NEW Supabase project, as required by the brief. |

## Code improvements included in this package
- Added `.env.example` containing all environment variable names used by the code (placeholder values only).
- Added admin-only server endpoint for order status changes; the endpoint triggers customer status emails when Resend is configured.
- Added admin-only proof-ready notification endpoint and wired it into the admin proof-upload flow.
- Updated Supabase schema to allow admins to upload proofs into customer-owned folders without opening those folders to other customers.
- Added append-only `proof_approval_logs` with upload/approval/change-request activity.
- Tightened customer proof review so only the latest pending proof version can be reviewed.
- Improved CSV production to use the latest approved proof as its background artwork and overlay each CSV row using `{{column_name}}` placeholders, rather than generating a generic text-only page.
- Updated setup, security, deployment and acceptance-test documentation.

## Required environment variables
See `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` must remain server-only. Never include `.env.local` or real secrets in the submission archive.

## Mandatory manual acceptance tests
1. Apply the full `supabase/schema.sql` to a fresh Supabase project; verify all policies and the private `artwork` bucket.
2. Register two customers and one admin. Verify neither customer can read the other's orders, proofs, designs or storage files.
3. Admin catalogue CRUD: create draft, publish, edit, unpublish and delete; confirm public users only see published products.
4. Test each of the six divisions and price boundaries (49/50/99/100/499/500/999/1000). Confirm commercial pricing and tax with the business.
5. Place an order and verify server-side totals; run Razorpay test checkout only after currency support is confirmed.
6. Upload proof v1, request changes, upload v2, approve v2; verify only the latest approved version unlocks production.
7. Generate production PDF from PDF, PNG and JPG proof files. Check actual physical dimensions, bleed, resolution, font rendering and colour output with the printer.
8. Generate CSV output with quoted cells, commas, escaped quotes, multiline cells, blank fields, long values, Unicode and the 5,000-row boundary. Verify each page is correct.
9. Verify invoices, reorder, saved designs, admin status pipeline, archive/retrieval and reports.
10. Configure Resend and verify order, proof-ready and status emails.
11. Run `npm ci` and `npm run build`, then deploy from the required new Vercel account and test the public URL on mobile and desktop.

## Honest submission status
The source archive is an improved assignment implementation, not proof of full PRD acceptance. Live deployment, account credentials, commercial pricing, payment currency confirmation, printer calibration, Unicode font handling and final end-to-end acceptance must be completed and demonstrated before claiming the assignment is fully complete.
