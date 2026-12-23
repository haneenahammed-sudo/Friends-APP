# Friends App — Project checkpoint

## Resume instructions

Last updated 23 December 2026. When the owner says “restart” or “continue,”
read this file and AGENTS.md, inspect Git status and the deployed health endpoints,
then continue from the next approved milestone. Phase 2 is planned only.
Confirm the implementation plan before writing Phase 2 code.

The owner wants a web-first, functional product, minimal design work, and free
services only. Do not upgrade plans, add billing, or enable paid features without
explicit approval. Leave Android and iOS untouched until requested.

## What is live

- GitHub repository: https://github.com/haneenahammed-sudo/Friends-APP
- Web: https://friends-app-self.vercel.app
- Backend: https://friends-app-backend-g0nk.onrender.com/health
- Phase 1 release: commit f0cbcb4 on main.
- Firebase email/password authentication and email verification are configured.
  The owner confirmed registration/login works. Reset email delivery still needs
  a real end-to-end check. Existing app sessions can last up to 15 minutes after
  a Firebase password reset.
- Neon PostgreSQL stores app data. The backend runs migrations at startup.
- Random matching and call tokens are still prototypes. Events, support,
  celebrity and admin workflows need full role-based testing.

## Services

- GitHub stores source and triggers deploys. Codex is used for development.
- Vercel hosts Next.js and proxies /api requests to Render.
- Render runs the Fastify API. Its free instance can sleep.
- Neon hosts PostgreSQL. Firebase Spark handles email/password identity and
  verification links. Secrets belong in Render environment settings.
- LiveKit Cloud is proposed for real calls. No cloud project or credentials
  have been configured for Phase 2.
- Resend was explored and is unused. Its test sender cannot email arbitrary
  users without a verified domain.
- Docker Compose contains local PostgreSQL/PostGIS, Redis and LiveKit services.
  These local services are not part of the current public deployment.

## Next milestones

1. Phase 2A: Review and approve a free LiveKit setup, secure room authorization,
   short-lived tokens, usage controls and safe rollout.
2. Phase 2B: Implement reliable matching, mutual acceptance, cancellation,
   expiry, block/report and real audio between two accounts.
3. Phase 2C: Add video, device permissions, mute/camera controls, reconnect
   and reliable cleanup.
4. Phase 2D: Verify celebrity calls, support assignment and replies, events,
   ticket capacity, role approvals and admin audit trails. Keep paid features
   disabled until a real payment system is approved.
5. Phase 2E/F: Review age-appropriate access, moderation and privacy before
   public social access. Test two browsers and networks, denied permissions,
   blocked users, unauthorized rooms and restarts. Release and verify public
   endpoints only after tests pass.

## Free-plan limits

Plans change. Recheck the official pricing and account dashboards before
enabling anything. No unlimited free production guarantee.

- Render Free shares 750 instance hours per workspace per month and sleeps
  after 15 minutes of inactivity. Cold starts can take about a minute. It has
  bandwidth/build allowances and no persistent disk.
  https://render.com/docs/free
- Neon Free currently includes 100 CU-hours, 1 GB database storage and 5 GB
  public transfer per project per month. Storage and transfer have separate
  limits. https://neon.com/docs/introduction/plans
- Firebase Spark currently lists 1,000 verification emails and 150 password
  reset emails per day. Other authentication quotas also apply.
  https://firebase.google.com/docs/auth/limits
- Vercel Hobby has usage limits and is for personal or non-commercial use.
  Its published allowance includes 100 GB Fast Data Transfer and 1 million
  function invocations per billing period. Verify the actual account plan.
  https://vercel.com/docs/plans/hobby
  https://vercel.com/legal/terms
- LiveKit Build lists 5,000 WebRTC participant minutes, 50 GB downstream
  transfer and 100 concurrent connections. A two-person 10-minute call uses
  about 20 participant minutes. Check quotas before launch.
  https://livekit.com/pricing
- GitHub Free supports repositories. Actions and other optional metered
  services have separate allowances. https://docs.github.com/en/billing

Monitor usage dashboards and stop new calls before limits are reached.
Commercial launch needs a review of hosting terms and capacity. Paid services,
domains, storage and payment processing can introduce costs.

## Verification

Run backend tests and build, then the web production build. Test public /api/health
and /health after an approved release. Keep credentials and connection strings
out of Git and chat.
