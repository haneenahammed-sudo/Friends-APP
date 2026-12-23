# PostgreSQL and Account Setup

## Configuration

Production startup requires PostgreSQL and a JWT secret of at least 32 characters. Set the following in the Render service environment. Keep values in the hosting dashboard or a secret manager.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string for the production database |
| `JWT_SECRET` | Cryptographically random secret, unique to this environment |
| `RESEND_API_KEY` | Resend API key with permission to send verification email |
| `EMAIL_FROM` | Sender address on a domain verified with Resend |
| `WEB_ORIGIN` | Exact web origin, currently `https://friends-app-self.vercel.app` |

Set Vercel's `BACKEND_URL` to the Render service URL. Redeploy the web app after changing its environment variables.

The account flow uses email codes for signup and password recovery. Phone OTP remains development-only. Real email delivery requires a configured sender and a working Resend account. Test delivery in staging before opening registration.

## Database deployment

The Neon production branch `br-round-field-bf3qncdf` in project
`super-wildflower-77859049` (organization `org-odd-pine-46344289`) has
`001_platform.sql` applied. The migration ledger was checked after applying it.
The application has not yet been deployed against this database.

In Neon, select this branch and copy its connection string from Connect. In
Render, open the backend service’s Environment settings and add it as
`DATABASE_URL`. Keep the value out of Git and chat. Set the other production
variables above before deploying the Phase 1 backend.

The backend runs versioned SQL migrations from `backend/db/migrations/` at startup under a PostgreSQL advisory lock. It records applied filenames in `friends_migrations`. Never edit a migration already applied to a shared database. Add a new numbered migration instead.

Provision a durable PostgreSQL instance with backups, configure its connection string, and test restoration before launch. Use a separate database for staging. Do not deploy this backend before setting `DATABASE_URL` and `JWT_SECRET`, as startup deliberately fails without them.

Register and verify the first operator account, then run `npm run build` and `npm run admin:grant -- operator@example.com` from a trusted backend environment with the production database connection. This grants the verified account administrator access and writes an audit entry. Use the actual operator email and restrict database access.

## Verification

Run `npm test` in `backend` and `npm run build` in both `backend` and `web`. For the PostgreSQL integration test, set `TEST_DATABASE_URL` to a dedicated disposable database and run `npm test`. The test creates records in that database.

After deployment, verify registration with a real email, sign-in, sign-out, password reset and persistence across a backend restart. Check the public site and its `/api/health` route.

The prototype's demo identities are never migrated to production. Matchmaking queues remain temporary and real calling is still a later milestone.
