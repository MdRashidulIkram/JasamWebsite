CREATE TABLE
  IF NOT EXISTS quotes (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL UNIQUE,
    product_price_usd REAL NOT NULL DEFAULT 0,
    sales_tax_usd REAL NOT NULL DEFAULT 0,
    domestic_shipping_usd REAL NOT NULL DEFAULT 0,
    international_shipping_usd REAL NOT NULL DEFAULT 0,
    exchange_rate REAL NOT NULL,
    customs_bdt REAL NOT NULL DEFAULT 0,
    customs_is_estimate INTEGER NOT NULL DEFAULT 1,
    service_fee_usd REAL NOT NULL DEFAULT 10,
    usd_subtotal REAL NOT NULL,
    service_fee_bdt REAL NOT NULL,
    total_bdt REAL NOT NULL,
    validity_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    sent_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime ('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime ('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (request_id) REFERENCES product_requests (id) ON DELETE CASCADE
  );

CREATE INDEX IF NOT EXISTS idx_quotes_request_id ON quotes (request_id);