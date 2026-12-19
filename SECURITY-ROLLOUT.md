# Phase 0 Security Rollout

## Development safeguards

Production mode skips all seeded demo identities and requires an explicit JWT secret. Admin responses omit password hashes. Production OTP, registration and self-service premium upgrades return HTTP 503 until secure replacements exist. Sessions expire after 15 minutes.

## Deployment warning

Do not merge this branch directly into the live deployment. The current backend has no persistent identity store or real OTP delivery. Enabling these safeguards in production will disable demo access and leave no usable accounts. The Render blueprint sets `NODE_ENV=production`, but existing services may require their settings to be updated separately.

## Before production rollout

1. Review the branch and confirm the acceptable preview downtime or restricted-access plan.
2. Prepare persistent authentication, verified signup, rate limiting, account recovery and payment entitlements in staging.
3. Verify a generated JWT secret, HTTPS cookies, access controls and that production has no demo accounts.
4. Test login, denied access, expired sessions and redacted admin responses in staging.
5. Deploy with a rollback plan and verify the public site and API health. Monitor authentication errors.

The existing public deployment remains exposed to the prototype risks until a reviewed mitigation is deployed. Keep real users and sensitive data out of the preview.
