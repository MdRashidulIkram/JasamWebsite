CREATE TABLE
  IF NOT EXISTS product_requests (
    id TEXT PRIMARY KEY,
    reference TEXT NOT NULL UNIQUE,
    product_url TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    retailer TEXT NOT NULL DEFAULT '',
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    delivery_city TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new' CHECK (
      status IN (
        'new',
        'reviewing',
        'quoted',
        'accepted',
        'declined',
        'closed'
      )
    ),
    created_at TEXT NOT NULL DEFAULT (strftime ('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime ('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

CREATE INDEX IF NOT EXISTS idx_product_requests_status_created ON product_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_product_requests_email_created ON product_requests (customer_email, created_at DESC);