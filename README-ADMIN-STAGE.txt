JASAM GLOBAL TRADING — ADMIN DASHBOARD (STAGING)

WHAT THIS UPDATE ADDS
- Private admin page at /admin/ for reviewing product requests.
- Search by reference, customer name/email, or product URL.
- Filter requests by status.
- Update request status: new, reviewing, quoted, accepted, declined, closed.
- Admin API at /api/admin/requests.
- Server-side Cloudflare Access JWT verification. The API denies requests unless a valid Access JWT is presented and matches the configured audience.
- Removes the outdated homepage sentence claiming product requests only open an email draft.

IMPORTANT SECURITY SETUP — DO THIS BEFORE TESTING THE ADMIN PAGE
1. In Cloudflare Zero Trust, create a self-hosted Access application for your STAGING BRANCH HOSTNAME (prefer the stable branch alias, e.g. staging.jasamglobaltrading.pages.dev, rather than a one-off deployment hash URL).
2. Protect BOTH paths on that hostname: /admin* and /api/admin*. If the dashboard requires separate applications for the two paths, use a consistent Access policy and configure the API application's AUD value in the Pages environment.
3. Create an Allow policy restricted to your own email address. Do not allow Everyone or public access.
4. Copy the Access application's AUD (Application Audience / AUD tag).
5. In Pages > Settings > Variables and Secrets, add these variables for the Preview environment:
   - CF_ACCESS_TEAM_DOMAIN = https://YOUR-TEAM-NAME.cloudflareaccess.com
   - CF_ACCESS_AUD = the exact AUD tag for the Access application protecting /api/admin/requests
   These are configuration variables, not secrets. Do not put them in HTML or commit them to Git.
6. Confirm the Preview D1 binding DB points to your staging database. Redeploy the staging branch after changing bindings or variables.
7. Open https://YOUR-STAGING-HOST/admin/ and sign in through Cloudflare Access.

The admin API independently verifies the signed Access JWT (issuer, audience, expiry, and RS256 signature). It fails closed if the two variables are missing or the token is invalid. Keep both /admin* and /api/admin* behind the same Access application/audience where possible.

TEST CHECKLIST
- Signed-out visitor cannot load /admin/ or call /api/admin/requests.
- Your allowed email can sign in and load the dashboard.
- The test request JG-DEC1B98A appears in the table (if it is still among the 100 most recent records).
- Search by reference works.
- Change its status to reviewing and click Save.
- Verify in D1: SELECT reference, status, updated_at FROM product_requests WHERE reference = 'JG-DEC1B98A';

EMAIL STATUS
This stage does not send email yet. The public form still stores requests and returns a reference number. Next, configure a transactional email provider (e.g. Zoho ZeptoMail or Resend) with an authenticated sending domain and API key. Then add customer acknowledgements and admin notifications, followed by quotation emails. Never put provider API keys in frontend code or the repository.

NOTES
- The dashboard shows up to 100 recent matching requests.
- This is a staging implementation. Do not merge to production until Access protection, authentication, and status updates have been tested.
- Keep the production D1 database separate from staging.
