# MOVA AI Chat implementation

## What changed
- Renamed Global Chat to Chat with Robot.
- Replaced the old Talking Stage member-to-member milestone screen with a romantic AI companion chat.
- Both chat experiences require an authenticated Premium member. The API independently checks the member's current Supabase membership status on every request.
- Chat histories are stored separately by member, chat type and Talking Stage personality.
- Each qualifying member message earns ₦100 after an AI reply is successfully generated and stored.
- One shared cap of 100 qualifying messages per member per day applies across both experiences (maximum ₦10,000/day). The day resets using Africa/Lagos time.
- Qualifying checks reject very short, one-word and repeated-character messages. The database enforces the daily cap and uses an idempotency key to prevent duplicate credits.
- AI chat rewards are written to `wallet_ledger` as approved records and appear in member wallet/earnings history and admin ledger.
- The old ₦5,000 Talking Stage milestone interface and approval flow are removed from the active page.

## Supabase migration
Run this file once in Supabase SQL Editor:

`supabase/migrations/20261129_mova_ai_companions_rewards.sql`

It creates private AI conversation/message tables, daily usage tracking and the server-only reward function. It does not alter existing MOVA tables or existing RLS policies. The new chat tables have RLS enabled and are accessed by the authenticated server API using the service-role key.

## Vercel environment variables
Keep these values server-side where noted:

- `VITE_SUPABASE_URL` (existing)
- `VITE_SUPABASE_PUBLISHABLE_KEY` (existing)
- `SUPABASE_SERVICE_ROLE_KEY` (existing, server-only secret)
- `GEMINI_API_KEY` (new, server-only secret)
- `GEMINI_CHAT_MODEL=gemini-3.5-flash-lite` (optional; can be changed to a model enabled for the Google AI Studio project)

Do not add the Gemini key with a `VITE_` prefix and do not commit it to GitHub.

## Important free-tier limitation
Gemini's free tier has model/project-specific quotas and can return HTTP 429 when exhausted. The app displays a temporary-unavailability message in that case. It does not generate a fake response and does not credit a reward when an AI response was not successfully generated. The 100-message reward cap is a MOVA wallet rule, not a promise that the AI provider's free quota can serve 100 requests every day.

## Deployment order
1. Run the Supabase migration.
2. Add `GEMINI_API_KEY` in Vercel Production (and Preview/Development if needed).
3. Deploy the updated source from GitHub.
4. Test with a Premium test member: one message in Chat with Robot, then one in Talking Stage. Confirm both receive contextual AI replies and each qualifying message creates one ₦100 wallet-ledger credit.
5. Test with a Standard member and confirm the API returns 403 and the UI routes them to Upgrade.
6. Test the 100-message daily limit in a controlled test account before promoting the feature broadly.


## Interactions API response parsing fix

The REST Interactions API returns generated text in `steps[]` entries where `type` is `model_output`, and each text block is in `content[]` with `type: text`. The backend now reads this documented response structure. This fixes the empty-reply error caused by looking for a legacy `output` field.
