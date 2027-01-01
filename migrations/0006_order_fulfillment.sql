ALTER TABLE orders ADD COLUMN retailer_order_number TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN purchased_at TEXT;
ALTER TABLE orders ADD COLUMN us_received_at TEXT;
ALTER TABLE orders ADD COLUMN shipment_carrier TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN tracking_number TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN tracking_url TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN shipped_at TEXT;
ALTER TABLE orders ADD COLUMN delivered_at TEXT;
ALTER TABLE orders ADD COLUMN shipment_email_sent_at TEXT;

CREATE TABLE IF NOT EXISTS order_events (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('status_changed', 'internal_note', 'shipment_email_sent')),
    description TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_order_events_order_created
ON order_events(order_id, created_at DESC);
