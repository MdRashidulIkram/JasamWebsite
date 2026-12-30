JASAM GLOBAL TRADING — PRODUCT REQUEST INTAKE (STAGING)

WHAT THIS UPDATE DOES
- Replaces the product request mailto draft with a POST to /api/requests.
- Saves product requests to Cloudflare D1 through a Pages Function.
- Validates required fields on the server and uses parameterized SQL.
- Returns a reference number after a successful save.
- Preserves shop.html and the wholesale/B2B Formspree form.
- Removes the visual-card rotation from the homepage.

CLOUDFLARE SETUP REQUIRED BEFORE THE FORM CAN SAVE REQUESTS
1. In Cloudflare Dashboard, open Workers & Pages > D1 SQL Database and create a database, e.g. jasam-product-requests-staging.
2. Open that database's Console and run the SQL in migrations/0001_product_requests.sql.
3. Open Workers & Pages > your Pages project > Settings > Functions > D1 database bindings.
4. Add a binding with Variable name: DB. Select the staging D1 database you created.
5. Redeploy the staging branch so the Pages Function receives the binding.
6. Test a request using a real email address you control. Confirm the success message and the new row in product_requests.

IMPORTANT
- Do not bind the staging project to a production database.
- The form will return a clear configuration error until DB is bound; it will not fall back to an email draft.
- This is request intake only. It does not email the customer or admin, create quotations, accept payments, or provide an admin dashboard yet.
- The current endpoint includes basic validation and a honeypot, but is not a complete anti-abuse system. Add Cloudflare Turnstile and rate limiting before broad public promotion.
- Do not put secrets or database credentials in the HTML or repository.
- The API intentionally has no public read endpoint. Admin access and email notifications are the next development stage.
