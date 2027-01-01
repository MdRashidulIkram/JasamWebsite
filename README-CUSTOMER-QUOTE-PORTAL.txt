JASAM CUSTOMER QUOTATION PORTAL — STAGING UPDATE

New files
- quote/index.html: customer-facing quote review and accept/decline page.
- functions/api/quote.js: public token-protected quote lookup and response endpoint.
- migrations/0004_customer_quote_portal.sql: adds hashed customer-link token and response metadata.

Updated file
- functions/api/admin/quotes.js: quote emails now include a unique customer portal link. A new 32-byte random token is generated for each send; only its SHA-256 hash is stored in D1. Customer acceptance/decline is recorded through the public endpoint.
- admin/index.html: accepted/declined requests are marked in the admin list and cannot be reopened for quote editing.

DEPLOYMENT ORDER
1. In Cloudflare D1, select ONLY jasam-product-requests-staging.
2. Run migrations/0004_customer_quote_portal.sql once.
3. Commit/push all updated files to the staging branch.
4. Wait for the Pages staging deployment.
5. Test using a NEW test product request and a NEW quote. Do not test with a quote sent before this update because older emails do not contain a portal link.

CUSTOMER FLOW
1. Admin prepares and sends a quote as before.
2. Customer receives a private link to /quote/?token=...
3. Customer reviews the price breakdown, quote validity and customs estimate notice.
4. Customer accepts or declines.
5. The quote status and corresponding product request status become accepted or declined, with a response timestamp.
6. No payment is collected and no product is purchased automatically.

SECURITY / LIMITATIONS
- The customer link uses 256 bits of random token entropy. The database stores only the SHA-256 hash.
- Public API responses do not expose customer email, phone or delivery address.
- The page is noindex and sends no referrer header.
- Links are bearer links: anyone with the complete link can view and respond. Customers should not forward them.
- Expiration is checked against the Bangladesh local calendar date.
- Customer acceptance is not a purchase confirmation or payment authorization.
- The site URL defaults to https://staging.jasamglobaltrading.pages.dev. If a different staging hostname is used, set the Pages environment variable PUBLIC_SITE_URL to the correct base URL (without trailing slash).
- Production database and main branch are not modified by this package.
