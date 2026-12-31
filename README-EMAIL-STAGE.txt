JASAM WEBSITE — EMAIL NOTIFICATIONS (STAGING)

This stage adds two transactional emails after a new product request has been
successfully saved to D1:
1. Acknowledgement to the customer, including the request reference.
2. New-request notification to ADMIN_EMAIL.

The customer acknowledgement clearly says that the message confirms receipt
only; it is not a quotation or purchase confirmation.

CLOUDFLARE PREVIEW SETTINGS
Keep the existing DB D1 binding and existing Cloudflare Access settings.
Add/check these under the Preview environment:

- ZEPTOMAIL_FROM = notifications@jasamglobaltrading.com
- ADMIN_EMAIL = admin@jasamglobaltrading.com
- ZEPTOMAIL_TOKEN = your Jasam_Website Agent API send-mail token (store as a Secret)

The API host is set in functions/api/requests.js to the Canadian data-center
endpoint shown in the Agent setup: https://cpaas.zohocloud.ca/v1.1/email
Do not use the SMTP password here. Do not put the API key in frontend code,
GitHub, or a plain-text source file.

DEPLOY / TEST
1. Merge/copy these files into the existing staging branch, preserving any
   unrelated changes made since the previous admin package.
2. Confirm the three Preview variables above and the DB Preview binding exist.
3. Redeploy the staging branch.
4. Submit a NEW product request using an email address you can access.
5. Confirm the form returns a JG reference, then check:
   - Customer inbox and spam/junk folder for the acknowledgement.
   - admin@jasamglobaltrading.com for the new-request alert.
   - D1 product_requests for the saved row.
6. Check the Cloudflare Pages Function logs if the request is saved but either
   email does not arrive. The request endpoint intentionally still returns
   success when the mail provider is unavailable, so a mail failure does not
   lose a customer's saved request.

IMPORTANT
- These emails are triggered only for NEW submissions after this deployment;
  existing requests are not retroactively emailed.
- The admin dashboard URL in the admin notification currently points to the
  stable staging hostname https://staging.jasamglobaltrading.pages.dev/admin/.
- This package does not send quotation emails yet. Those belong in the quote
  workflow stage.
- Before production deployment, change the admin link to the production URL
  and configure the same secrets/bindings in the Production environment.
