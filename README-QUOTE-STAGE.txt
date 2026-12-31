JASAM GLOBAL TRADING — QUOTATION WORKFLOW (STAGING)

WHAT THIS UPDATE ADDS
- Adds a Prepare quote action to each product request in /admin/.
- Lets the admin enter product price total for the requested quantity, U.S. sales tax, U.S. domestic shipping, international shipping, BDT/USD exchange rate, Bangladesh customs/duties, service fee, and quote expiry date.
- Defaults the Jasam service fee to USD 10. The fee is converted to BDT using the quote's exchange rate and remains editable per quote.
- Calculates and displays the BDT total in the admin form; the server independently validates and recalculates all totals.
- Saves a quote as a draft, or sends it to the customer through the existing ZeptoMail integration after an explicit Save & email quote click.
- Marks the product request as quoted only after the email provider accepts the send request.
- The quote email identifies customs/duties as an estimate by default, states the expiry date, and asks the customer to reply to accept. It does not collect payment or claim that a purchase has been made.
- Preserves the existing product-request intake and admin status workflow.

IMPORTANT: DATABASE SAFETY BEFORE DEPLOYMENT
1. Confirm that the D1 database attached to the Pages Preview environment is a STAGING-ONLY database and is not the database used by Production.
2. If Preview currently points to the same D1 database as Production, create a separate D1 database for staging, apply BOTH migrations (0001_product_requests.sql and 0002_quotes.sql) to it, and update the Preview DB binding to that staging database. Do not run the new migration against a shared production database as part of this staging test.
3. In the staging D1 Console, run migrations/0002_quotes.sql after confirming that product_requests already exists from migration 0001.
4. Commit/push this package to the staging branch only. Confirm Cloudflare Pages Preview uses the staging-only DB binding and existing Preview ZeptoMail secrets/variables.
5. Keep the Production branch and Production D1 binding unchanged until the full staging workflow is approved.

TEST CHECKLIST
1. Submit a test product request using an email address you control.
2. Confirm the request appears in /admin/ and both existing request emails still arrive.
3. Open Prepare quote. Enter realistic amounts and an exchange rate. Confirm the service fee defaults to USD 10 and the BDT total is calculated.
4. Save draft; close and reopen it; confirm all values persist.
5. Send a test quote to an email address you control. Confirm the email breakdown, total, customs estimate wording, and expiry date.
6. Confirm the request status changes to quoted only after successful email send.
7. Test a failed email configuration in Preview only; the quote should remain a draft and the request should not be marked quoted.

CALCULATION
Total BDT = (product price + U.S. sales tax + U.S. domestic shipping + international shipping) × exchange rate + Bangladesh customs/duties + (service fee USD × exchange rate).

NOT INCLUDED YET
- Payment collection or payment links.
- Automated retailer price checks, freight rates, or customs calculations.
- Multiple product lines in one request or quote revision history.
- Customer self-service quote acceptance.

SECURITY
- Admin quote endpoints use the same Cloudflare Access JWT verification pattern as the existing admin requests endpoint.
- ZeptoMail credentials remain server-side Cloudflare secrets. Never commit or paste the API token into source control or chat.
- The existing request email helper strips an optional "Zoho-enczapikey " prefix from the stored token before constructing the Authorization header, matching the working fix applied to the staging request.js file.
