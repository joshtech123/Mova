MOVA Admin Earnings and Username Referral Update

Changes in this release:
- Admin overview now separates approved wallet earnings into Sales Earnings, Welcome Bonuses, and Task Earnings.
- The earnings figures are calculated from approved positive wallet-ledger credits. Withdrawal debits, pending entries, and withdrawal refunds are excluded.
- Member records show each member's total referral registrations.
- Every withdrawal request shows the requesting member's referral count and username.
- Referral relationships show the referrer's username.
- Member referral page now reads actual referral registrations and commission records from Supabase. The old simulated referral sale controls have been removed.
- Referral links use the member's username as the referral code.
- Registration reads the `ref` query parameter into the referral field automatically.

Database deployment:
1. Back up the Supabase database.
2. Run `supabase/migrations/20261129_username_referrals_and_admin_earnings.sql` in the Supabase SQL Editor.
3. Deploy the updated application and API files.
4. Test with a new test account using a unique username and a referral link. Confirm the new profile's `referral_code` equals its `username`, and confirm the referrer's `referred_by` points to the correct profile.
5. Test admin figures against approved records in `wallet_ledger`.

Important:
- Existing member referral codes are rebased to the username currently stored in each profile. Historical original signup text cannot be reconstructed if an older profile username was automatically suffixed by the previous signup trigger.
- Usernames must be unique. A duplicate username will not be accepted by the database.
- The admin earnings figures are gross approved credits by earning category, not net profit or available wallet balances.
