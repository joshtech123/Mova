# MOVA admin membership downgrade

This release adds a **Downgrade** action beside Premium members in Admin Dashboard > Members.

- Only an authenticated administrator can request the action.
- The admin must confirm the action and enter a reason. The reason is saved in the audit log.
- The member's `membership_status` changes from `premium` to `unactivated`, and `premium_activated_at` is cleared.
- The member loses access to Premium-gated features after their app refreshes/reloads membership data.
- Confirmed Premium payment records and wallet/financial history are preserved. This action does not issue a refund or erase a payment.
- Administrator accounts cannot be downgraded through this control.

## Supabase migration

Run `supabase/migrations/20261129_admin_member_downgrade.sql` in Supabase SQL Editor once. The API action calls this database function using the server-side service role key. Do not expose that key in frontend code.
