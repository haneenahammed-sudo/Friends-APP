# PostgreSQL and Account Setup

## Production configuration

Set these variables in the Render backend environment. Keep secrets out of Git.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Neon PostgreSQL connection string |
| `JWT_SECRET` | Unique cryptographically random secret of at least 32 characters |
| `FIREBASE_API_KEY` | Firebase project Web API key for Authentication |
| `WEB_ORIGIN` | `https://friends-app-self.vercel.app` |

Set Vercel's `BACKEND_URL` to the Render service URL. Redeploy after changing
environment variables. Production startup requires the database and Firebase key.

## Firebase Authentication

Use the no-cost Spark plan. Enable Email/Password in Authentication and add
`friends-app-self.vercel.app` to authorized domains. Configure the verification
and password-reset email templates in the Firebase console. The backend uses
Firebase's hosted email links and checks the verified identity before creating
an app session. Passwords are handled by Firebase. Review the current
[Firebase quotas](https://firebase.google.com/docs/auth/limits) before launch.

## Database deployment

Neon project `super-wildflower-77859049`, organization
`org-odd-pine-46344289`, branch `br-round-field-bf3qncdf` has
`001_platform.sql` applied. The migration ledger was checked after applying it.
The backend runs versioned migrations from `backend/db/migrations/` under a
PostgreSQL advisory lock. Add a new numbered migration for future changes.
Use a separate database for staging and test backup restoration before launch.

Register and verify the first operator account, then run `npm run build` and
`npm run admin:grant -- operator@example.com` from a trusted backend environment
with the production database connection. Use the actual operator email.

## Verification

Run `npm test` in `backend` and `npm run build` in both `backend` and `web`.
For PostgreSQL integration tests, set `TEST_DATABASE_URL` to a disposable
database. Tests create records there.

After deployment, verify registration, email delivery, sign-in, sign-out,
password reset, and persistence across a backend restart. Check the public
[website](https://friends-app-self.vercel.app) and its `/api/health` route.
Demo identities are never migrated to production. Matchmaking queues remain
temporary and real calling is a later milestone.
