MOVA Homepage and Premium Promotion Update

Homepage:
- Removed the referrals/rewards statistic tile from the homepage.
- Removed referral/affiliate terminology from homepage copy.
- Replaced the old homepage FAQ wording with a Sales Commission explanation: registration records the invitation only; commission is earned only after a referred member's Premium payment is verified.
- Updated Premium benefit wording to Sales Commission.
- Added the user-provided CAC registration flyer in a dedicated business-registration section after the introduction.
- Added the user-provided Study Support flyer in a separate promotional section after the core activities grid.
- The two flyers are intentionally placed in different homepage sections.

Product terminology:
- Changed visible Referral labels to Sales Commission / invitation wording across the relevant member and admin interfaces.
- Internal database fields, API action names, and route identifiers remain unchanged so existing records and integrations continue to work.

Premium pricing:
- Standard one-time Premium fee: ₦20,000.
- Current promotional fee: ₦10,000 (50% off).
- Payment instructions and submitted payment amount match the displayed price.
- Countdown is implemented and updates every second when a real end date is configured.
- Set the same exact ISO-8601 timestamp in `VITE_PREMIUM_PROMO_ENDS_AT` and `PREMIUM_PROMO_ENDS_AT` in Vercel.
- If the promotion expires, the frontend displays ₦20,000 and the server records new submissions at ₦20,000.
- No artificial deadline is hardcoded. Until a real deadline is configured, the page explains that the timer will appear once the end date is set.

Files added:
- `public/assets/mova/mova-cac-registration-flyer.webp`
- `public/assets/mova/mova-study-support-flyer.webp`
- `MOVA-PREMIUM-PROMOTION-SETUP.md`


Countdown update: a fixed 15-hour deadline is configured at 2026-12-06T22:53:19Z (UTC). Frontend and backend use the same deadline. The promotional price is ₦10,000 until expiry; after expiry the standard ₦20,000 price applies to new submissions.


Pricing clarification: the countdown has been removed. The original ₦20,000 remains crossed out, the payable price remains ₦10,000, and the backend continues accepting ₦10,000 with no expiry-based price change.
