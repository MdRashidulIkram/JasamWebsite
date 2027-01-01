JASAM GLOBAL — ORDER FULFILLMENT STAGE (STAGING ONLY)

What this stage adds
- Order fulfillment fields: retailer order number, purchase date, U.S. facility received date, courier, tracking number/URL, shipped date, delivered date.
- Internal notes and a timestamped activity history.
- Shipment email notification sent through the existing ZeptoMail configuration.
- A shipment email can be sent only after the order is marked Shipped and a tracking number or tracking URL is saved. The UI prevents sending it twice after a successful send.
- Payment status is not changed by this stage.

IMPORTANT: Apply the database migration BEFORE deploying/testing the new code.

Cloudflare D1 migration
1. Open Cloudflare Dashboard → Workers & Pages → D1 → jasam-product-requests-staging.
2. Open Console.
3. Run the complete SQL in migrations/0006_order_fulfillment.sql.
4. Confirm it completes successfully. Do not run this against the production database.

Deploy
1. Replace your local staging project with this ZIP's JasamWebsite-staging folder contents.
2. Review the changes, commit and push to the staging branch only.
3. Wait for the Cloudflare Pages Preview deployment.

Test checklist
1. Open /admin/orders/ and open an accepted order's Details.
2. Enter retailer order number and purchase date; save; reopen and confirm they persist.
3. Add U.S. facility received date; save and confirm it persists.
4. Add an internal note; save; confirm it appears in Order activity & internal notes with a timestamp.
5. Add courier, tracking number, and an HTTPS tracking URL; set status to Shipped; save.
6. Click Send shipment email. Confirm the customer receives the message and the UI then shows Shipment email already sent.
7. Confirm the activity history records the shipment email.
8. Confirm payment status remains unchanged.

Email uses the existing Preview environment secrets/bindings:
- ZEPTOMAIL_TOKEN
- ZEPTOMAIL_FROM
- ADMIN_EMAIL (optional reply-to)
No new secrets or payment configuration are required.

Do not deploy this ZIP to the production/main branch until staging is fully tested.
