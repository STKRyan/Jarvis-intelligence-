-- Additive only: creates a dedicated paper-ledger table.
-- Does not alter, truncate, or delete existing Jarvis tables or historical records.
CREATE TABLE IF NOT EXISTS jarvis_paper_ledgers (
  installation_id UUID PRIMARY KEY,
  snapshot JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS jarvis_paper_ledgers_updated_at_idx
  ON jarvis_paper_ledgers (updated_at DESC);
