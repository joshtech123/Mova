MOVA Password Reset Implementation

Implemented:
1. Login page Forgot Password submits the registered email to Supabase Auth recovery.
2. Supabase recovery email redirects to `/reset-password`.
3. The reset page reads the recovery access token from the URL hash and lets the member set and confirm a new password (minimum 8 characters).
4. The reset is submitted to Supabase Auth `/auth/v1/user` with the recovery access token. The temporary local session is cleared and the member is sent back to login.
5. Auth modal forgot-password now requests a real recovery email instead of showing a fake success message.
6. Admin > Members has a Reset password action. It requests a Supabase recovery email for the selected member and records the request in the MOVA admin audit log. Admins never see or set the member's password.

Required Supabase configuration:
- In Supabase Dashboard > Authentication > URL Configuration, set the Site URL to the live MOVA domain.
- Add the exact redirect URL `https://YOUR-LIVE-DOMAIN/reset-password` to Additional Redirect URLs (replace with the real domain).
- Configure Supabase SMTP / custom email provider for production password recovery emails. Supabase's default email service may be rate-limited and is not intended for production volume.
- Ensure the Supabase recovery email template uses the standard `{{ .ConfirmationURL }}` link so the recovery token is issued.
- The Vercel deployment must include the current `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and server-only `SUPABASE_SERVICE_ROLE_KEY`.
- Redeploy the project after updating environment variables.

Security:
- Passwords are never readable by admins.
- Admin action is protected by the existing `requireAdmin` check.
- Reset is completed by the account owner through the emailed recovery link.
- Never expose the service-role key in frontend variables.
