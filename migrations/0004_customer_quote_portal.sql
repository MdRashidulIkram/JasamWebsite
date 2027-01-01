ALTER TABLE quotes
ADD COLUMN public_token_hash TEXT;

ALTER TABLE quotes
ADD COLUMN responded_at TEXT;

ALTER TABLE quotes
ADD COLUMN response_note TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_quotes_public_token_hash ON quotes (public_token_hash)
WHERE
    public_token_hash IS NOT NULL;