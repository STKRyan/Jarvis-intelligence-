import { Pool } from 'pg';

export interface PaperLedgerSnapshot {
  trades5m: unknown[];
  trades15m: unknown[];
  cash5m: number;
  cash15m: number;
  updatedAt?: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidInstallationId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function validatePaperLedgerSnapshot(value: unknown): value is PaperLedgerSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const data = value as Record<string, unknown>;
  return Array.isArray(data.trades5m) &&
    Array.isArray(data.trades15m) &&
    data.trades5m.length <= 1000 &&
    data.trades15m.length <= 1000 &&
    typeof data.cash5m === 'number' && Number.isFinite(data.cash5m) &&
    typeof data.cash15m === 'number' && Number.isFinite(data.cash15m) &&
    data.cash5m >= 0 && data.cash15m >= 0;
}

/**
 * PostgreSQL-backed paper ledger. Set DATABASE_URL to the existing Render
 * PostgreSQL connection string. No database is created or reset by this class.
 */
export class PaperLedgerStore {
  private pool: Pool | null = null;
  private initialized: Promise<void> | null = null;

  constructor() {
    const connectionString = process.env.DATABASE_URL?.trim();
    if (connectionString) {
      this.pool = new Pool({
        connectionString,
        max: 5,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 5_000,
        ...(process.env.PGSSLMODE === 'require'
          ? { ssl: { rejectUnauthorized: false } }
          : {}),
      });
      this.pool.on('error', (error) => {
        console.error('[paper-ledger] PostgreSQL pool error:', error.message);
      });
    }
  }

  get configured(): boolean {
    return Boolean(this.pool);
  }

  /**
   * Create the additive paper-ledger table during application startup so the
   * database feature is ready before the first browser session uses it.
   */
  async initialize(): Promise<void> {
    if (!this.pool) {
      console.warn('[paper-ledger] DATABASE_URL is not configured; PostgreSQL sync is disabled.');
      return;
    }
    await this.ensureTable();
  }

  private async ensureTable(): Promise<void> {
    if (!this.pool) throw new Error('DATABASE_URL is not configured.');
    if (!this.initialized) {
      this.initialized = this.pool.query(`
        CREATE TABLE IF NOT EXISTS jarvis_paper_ledgers (
          installation_id UUID PRIMARY KEY,
          snapshot JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `).then(() => this.pool!.query(`
        CREATE INDEX IF NOT EXISTS jarvis_paper_ledgers_updated_at_idx
          ON jarvis_paper_ledgers (updated_at DESC)
      `)).then(() => undefined).catch((error) => {
        this.initialized = null;
        throw error;
      });
    }
    await this.initialized;
  }

  async read(installationId: string): Promise<PaperLedgerSnapshot | null> {
    await this.ensureTable();
    const result = await this.pool!.query(
      'SELECT snapshot FROM jarvis_paper_ledgers WHERE installation_id = $1',
      [installationId]
    );
    return (result.rows[0]?.snapshot as PaperLedgerSnapshot | undefined) ?? null;
  }

  async write(installationId: string, snapshot: PaperLedgerSnapshot): Promise<void> {
    await this.ensureTable();
    await this.pool!.query(
      `INSERT INTO jarvis_paper_ledgers (installation_id, snapshot, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (installation_id)
       DO UPDATE SET snapshot = EXCLUDED.snapshot, updated_at = NOW()`,
      [installationId, JSON.stringify({ ...snapshot, updatedAt: Date.now() })]
    );
  }

  async close(): Promise<void> {
    await this.pool?.end();
  }
}
