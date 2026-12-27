# Identity security release notes

## Before deploying

- Rotate the exposed production ADMIN_PIN through Render; the operator must enter the new value directly. Do not paste credentials into chat or commit them to the repository.
- Confirm a fresh, verified production backup exists. The application JSON export does not contain the complete PostgreSQL database, schema, or every profile. Verify a provider-level backup and test restore separately.
- Existing unsigned browser IDs cannot prove ownership. Do not offer automatic migration based only on an ID, display name, post, or publicly visible information.
- Existing legacy posts and messages remain stored, but this release will not automatically link them to a new guest session. New messages to legacy-only owners are blocked. Use a verified identity or a separately reviewed support process for recovery.
- Guest identity is tied to an HttpOnly cookie. Clearing cookies, expiry, or changing SESSION_SECRET loses access to that guest identity. This is not a portable account or recovery mechanism.
- Check the backup, security and status tests against the target release before deployment. Deploy only after the migration impact has been explained to affected users.

## Validation

Run `npm run test:identity`, `npm run smoke`, `npm run preflight`, and `node scripts/status-check-test.js`. Test posting, replying, messaging and administration in an isolated staging environment with two separate browser sessions. Verify legacy posts remain visible without granting ownership or DM access.

For live monitoring, an external service should test `/readyz` and alert an operator when it is not ready. `/healthz` alone does not check the database. Allow for the hosting provider's cold start; verify the notification destination and recovery notification. The local `ops:watch` command is not an always-on monitoring service.
