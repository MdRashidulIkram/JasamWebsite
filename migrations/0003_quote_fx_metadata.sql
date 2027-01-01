ALTER TABLE quotes
ADD COLUMN exchange_rate_source TEXT NOT NULL DEFAULT 'Manual entry';

ALTER TABLE quotes
ADD COLUMN exchange_rate_date TEXT;