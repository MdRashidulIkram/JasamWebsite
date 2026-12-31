JASAM STAGING UPDATE — EXCHANGE RATE

Changes:
- Exchange-rate input accepts whole numbers and decimals (step=any).
- Admin-only endpoint /api/admin/exchange-rate retrieves USD/BDT from the Bangladesh Bank (BB) provider through Frankfurter API.
- The quote editor has a Fetch latest rate button and keeps the rate manually editable.
- Quotes record exchange_rate_source and exchange_rate_date. The quote email identifies the source/date.

IMPORTANT: Apply migrations 0001_product_requests.sql, 0002_quotes.sql, and then 0003_quote_fx_metadata.sql to the STAGING D1 database jasam-product-requests-staging only. Do not apply to production.

The fetched value is a Bangladesh Bank interbank reference rate, not a guaranteed bank/card/remittance settlement rate. Verify your actual conversion costs and manually override when needed.
