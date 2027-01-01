CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    order_number TEXT NOT NULL UNIQUE,
    request_id TEXT NOT NULL UNIQUE,
    quote_id TEXT NOT NULL UNIQUE,

    request_reference TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL DEFAULT '',
    delivery_city TEXT NOT NULL,
    product_url TEXT NOT NULL,
    retailer TEXT NOT NULL DEFAULT '',
    quantity INTEGER NOT NULL,

    product_price_usd REAL NOT NULL,
    sales_tax_usd REAL NOT NULL,
    domestic_shipping_usd REAL NOT NULL,
    international_shipping_usd REAL NOT NULL,
    exchange_rate REAL NOT NULL,
    exchange_rate_source TEXT NOT NULL,
    exchange_rate_date TEXT,
    customs_bdt REAL NOT NULL,
    customs_is_estimate INTEGER NOT NULL,
    service_fee_usd REAL NOT NULL,
    service_fee_bdt REAL NOT NULL,
    usd_subtotal REAL NOT NULL,
    total_bdt REAL NOT NULL,

    order_status TEXT NOT NULL DEFAULT 'awaiting_payment'
        CHECK (order_status IN (
            'awaiting_payment',
            'payment_received',
            'purchasing',
            'received_at_us_facility',
            'preparing_shipment',
            'shipped',
            'delivered',
            'on_hold',
            'cancelled'
        )),

    payment_status TEXT NOT NULL DEFAULT 'unpaid'
        CHECK (payment_status IN (
            'unpaid',
            'partially_paid',
            'paid',
            'refunded'
        )),

    accepted_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    ),
    updated_at TEXT NOT NULL DEFAULT (
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    ),

    FOREIGN KEY (request_id)
        REFERENCES product_requests(id) ON DELETE RESTRICT,

    FOREIGN KEY (quote_id)
        REFERENCES quotes(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_orders_status_created
ON orders(order_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_customer_email
ON orders(customer_email, created_at DESC);