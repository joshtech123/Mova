# MOVA pricing and Premium activation fix

This release contains the following targeted corrections:

1. Premium activation fee is fixed at ₦10,000 in the app settings, including when an older browser-local settings snapshot exists.
2. Minimum withdrawal is fixed at ₦12,000 in the app settings, and the existing server-side withdrawal RPC enforces ₦12,000 (1,200,000 kobo).
3. The withdrawal wallet label is shown as **Sales Earnings** while retaining the existing internal referral wallet identifier so stored ledger data is not broken.
4. Admin Premium confirmation updates `profiles.membership_status` to `premium` and sets `premium_activated_at` in the database transaction. The API verifies that state after the review action and repairs it server-side if the database function did not apply it.
5. Signed-in member apps refresh the server-owned membership status on tab focus and every 30 seconds while visible, so Premium-only sections unlock after admin confirmation without requiring sign-out/sign-in.

## Required Supabase step

Run the complete file below once in Supabase SQL Editor, then click Run:

`supabase/migrations/20261129_pricing_and_sales_withdrawal_corrections.sql`

The migration is transactional and uses `CREATE OR REPLACE FUNCTION` for the Premium approval and withdrawal routines. It preserves historical payment rows and also repairs profiles for members whose payment was already marked `confirmed` but whose membership stayed standard.

## Deploy

Commit and push the contents of `Mova-main` to the same GitHub branch connected to Vercel. Wait for the production deployment to show **Ready**. No secret keys are included in this ZIP.

## After deployment test

- Upgrade page should show ₦10,000 in both the heading copy and fee card.
- Withdrawal page should show Min. ₦12,000 and the Sales Earnings label.
- Submit a test Premium transfer proof, confirm the payment in Admin Dashboard, and verify that the member's profile shows `membership_status = premium` in Supabase.
- Return to the member tab or wait up to 30 seconds. Global Chat, Referral, Talking Stage and Loans should unlock.
