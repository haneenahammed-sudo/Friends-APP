# Friends App Web Roadmap

## Current Stage

The Next.js web app and Fastify API are deployed. The public site and API health checks responded successfully. Authentication, matchmaking, events, celebrity profiles, support, and admin routes exist. The backend uses an in-memory store and simulated call tokens. Android and iOS remain on hold until requested.

## Phase 1 — Secure the Public Preview

- Disable seeded privileged accounts, fixed demo OTPs, and public demo shortcuts in production. Restrict preview access while securing the service.
- Replace SHA-256 password hashing with a salted password hashing library. Require a strong JWT secret, short-lived sessions, secure cookies, CSRF protection, and rate limits.
- Add real OTP delivery and verification, attempt limits, expiration, and account recovery. Require verification before activating accounts.
- Review role permissions and prevent users from granting themselves paid or privileged access.
- Verify that unauthorized requests and login abuse are rejected in production-like tests.

## Phase 2 — Persist Data

- Provision PostgreSQL and use `backend/db/init.sql` as a starting point for versioned migrations.
- Replace `memoryStore.ts` access with database repositories for users, profiles, bookings, support, restrictions, and audit logs.
- Use transactions for bookings and other concurrent updates. Configure backups and test restoration.
- Verify that accounts and bookings survive a backend restart.

## Phase 3 — Complete Web Workflows

- Split the large web page into reusable feature components. Improve loading, error, empty, and mobile-browser states.
- Complete role-specific dashboards for users, celebrities, organisations, support, and administrators.
- Validate event creation, ticket capacity, booking cancellation, and support replies.
- Add reporting, blocking, moderation queues, privacy controls, account deletion, and age-appropriate safeguards before opening social features.
- Test each role in a browser, including session expiry and sign-out.

## Phase 4 — Real Calling

- Integrate LiveKit with server-issued, short-lived room tokens and browser audio/video controls.
- Add queue expiry, cancellation, reconnection, consent, reporting, and block enforcement.
- Test with two separate browsers and networks. Confirm unauthorized users cannot join rooms.

## Phase 5 — Payments and Launch

- Define premium and ticket pricing. Integrate a payment provider with verified webhooks and idempotent updates before accepting money.
- Add monitoring, error reporting, health checks, alerts, and a rollback procedure. Review privacy, retention, and support policies.
- Add browser end-to-end tests and CI for backend tests, type checks, and web builds.
- Verify Vercel and Render deployments after each release. Run a small invited beta before public launch.

## Release Workflow

Develop and test web/API changes, commit to GitHub, then verify the deployment at https://friends-app-self.vercel.app and the Render `/health` endpoint. Keep secrets outside Git. Mobile development begins only when requested.
