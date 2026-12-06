# Digital Heroes — final setup and deployment

## 1. Environment
```bash
npm ci
cp .env.example .env.local
```
Fill the new Supabase project URL, anon key and service-role key. Add Razorpay test keys only after confirming the configured GBP currency is supported by the merchant account. Keep `.env.local` private.

## 2. Database and storage
Run the full `supabase/schema.sql` in the new Supabase SQL Editor. It creates the profile/order/proof/design/event/catalogue tables, RLS policies, private `artwork` bucket, proof activity log and admin reporting view. Verify the bucket is private and that customers can access only their own object folder; admins can upload/read proof objects in customer folders.

Create the first admin manually:
```sql
update public.profiles set role = 'admin' where id = 'YOUR_AUTH_USER_UUID';
```
Use the UUID from Supabase Authentication → Users. Never expose the service-role key in client code.

## 3. Email and payments
Optional email: configure `RESEND_API_KEY` and a verified `EMAIL_FROM`. Order, status and proof-ready email delivery is best-effort and does not roll back database changes if the provider is unavailable.

Payment routes currently use Razorpay and GBP. Verify the merchant account supports the currency before checkout tests. Use test credentials only. Do not enable live payments until the complete amount, currency, signature and webhook checks have passed.

## 4. Build and deploy
```bash
npm run build
npm run start
```
Deploy from a NEW Vercel account connected to the NEW Supabase project, as the assignment requires. Configure all environment variables in Vercel and redeploy. Set Supabase Auth Site URL and Redirect URLs to the deployed URL.

## 5. Mandatory acceptance tests
1. Register a customer and promote a separate account to admin.
2. Verify public visitor catalogue and all six configurable product divisions.
3. Test dimensions, material, quantity and volume discount boundaries (49/50/99/100/499/500/999/1000).
4. Place an order and verify the server-calculated amount.
5. Upload proof v1, request changes, upload v2, approve v2 and confirm production output is blocked until approval.
6. Generate PDF output from PDF/PNG/JPG proof files and inspect dimensions, trim and bleed with the print provider.
7. Generate CSV variable-data output and inspect every row, text fitting, encoding and artwork background.
8. Test invoice, reorder, saved design, admin product CRUD, search/filter, status pipeline and reporting.
9. Verify customer A cannot access customer B's orders, proofs or storage objects.
10. Verify emails, test payments, mobile and desktop layouts.

A source ZIP cannot include your live account credentials or deploy the app into accounts that you have not created. Live URL, account setup, real pricing, printer calibration and final acceptance remain owner-side tasks.
