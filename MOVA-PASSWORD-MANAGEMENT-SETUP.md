# MOVA password management and second admin setup

## Password management changes
- Admin Dashboard > Members now has a Change password action.
- Admin sets and confirms a new password; the server updates the Supabase Auth user using the service-role Admin API.
- The new password is not stored in MOVA or written to the audit log. The UI attempts to copy it to the admin clipboard after success so it can be shared privately.
- Members can change their own password from Profile > Security & Authentication. They must enter their current password and confirm a new password of at least 8 characters.
- Forgot-password screens now direct members to contact a MOVA administrator instead of requiring SMTP or recovery email.

## Add joshuatemitope77@gmail.com as an administrator
1. Ensure `joshuatemitope77@gmail.com` has an account in the same Supabase project used by MOVA. If it does not, register that email through MOVA first.
2. Open Supabase > SQL Editor.
3. Run the SQL in `MOVA-ADMIN-PASSWORD-SETUP.sql`.
4. Confirm the query returns the email with `role = admin`.
5. Sign out of MOVA and sign in again with that account so the app reloads the updated profile role.

The server-side admin allowlist now includes `movadigital87@gmail.com` and `joshuatemitope77@gmail.com`. Both the allowlist and `profiles.role = 'admin'` are required for privileged API actions. Do not remove the original admin unless intentionally transferring ownership.

## Deploy
Push the updated project to GitHub and confirm Vercel deploys the latest commit. Keep `SUPABASE_SERVICE_ROLE_KEY` configured only as a server-side Vercel environment variable. Never put it in a `VITE_` variable or frontend code.

## Important
No admin can retrieve a member's old password. An admin can only set a replacement password. Share temporary passwords privately and encourage members to change them after signing in.
