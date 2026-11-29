MOVA Premium-Activation Referral Commission Update

Rule:
- A referred user's registration creates only a referral relationship.
- Registration does not create a referral_commissions row and does not credit the referrer's wallet.
- Commission is generated only when an admin confirms the referred user's Premium payment.
- The confirmed payment, Premium activation, referral commission records and wallet credits are handled in one database transaction.
- Current displayed rates: Tier 1 ₦9,000, Tier 2 ₦300, Tier 3 ₦100.
- Tier 2 and Tier 3 are paid to the next two referrers in the referral chain when those accounts exist.
- Unique referral commission constraints and wallet idempotency keys prevent duplicate credits.

Deployment:
1. Back up the Supabase project.
2. Run `supabase/migrations/20261129_premium_activation_referral_commissions.sql` in the Supabase SQL Editor.
3. Deploy the updated application.
4. Test with three test accounts in a referral chain. Register all three, verify no referral commission rows or credits are created, then confirm a Premium payment for the lowest-level account. Verify that the correct referrers receive only their applicable tier credits.
5. Also test a member with no referrer and a member with only one referrer.

Existing Premium activations that were confirmed before this migration are not automatically paid retroactively.
