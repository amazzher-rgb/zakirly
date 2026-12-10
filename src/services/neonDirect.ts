import { neon, NeonQueryFunction } from '@neondatabase/serverless';
import { DatabaseState } from '../types';
import { mergeDatabaseStates } from '../utils/stateMerge';

export const NEON_CONNECTION_STRING =
  'postgresql://neondb_owner:npg_pRLUnPEiv96b@ep-late-rice-ayyenzvz-pooler.c-5.us-east-2.aws.neon.tech/neondb?sslmode=require';

// Helper to get active connection string (from local storage if overridden, or default)
export function getActiveNeonConnectionString(): string {
  try {
    const custom = localStorage.getItem('zakirly_neon_connection_string');
    if (custom && custom.trim().startsWith('postgres')) {
      return custom.trim();
    }
  } catch {}
  return NEON_CONNECTION_STRING;
}

export function setActiveNeonConnectionString(connStr: string | null): void {
  try {
    if (connStr && connStr.trim().startsWith('postgres')) {
      localStorage.setItem('zakirly_neon_connection_string', connStr.trim());
    } else {
      localStorage.removeItem('zakirly_neon_connection_string');
    }
  } catch {}
  cachedSql = null;
  currentConnUrl = '';
}

let cachedSql: NeonQueryFunction<false, false> | null = null;
let currentConnUrl = '';

function getSql(): NeonQueryFunction<false, false> {
  const activeUrl = getActiveNeonConnectionString();
  if (!cachedSql || currentConnUrl !== activeUrl) {
    currentConnUrl = activeUrl;
    cachedSql = neon(activeUrl);
  }
  return cachedSql;
}

let hasEnsuredTable = false;
export async function ensureNeonTableExists(): Promise<void> {
  if (hasEnsuredTable) return;
  try {
    const sql = getSql();
    await sql`
      CREATE TABLE IF NOT EXISTS app_state_store (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        version BIGINT DEFAULT 1 NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
      );
    `;
    await sql`
      ALTER TABLE app_state_store ADD COLUMN IF NOT EXISTS version BIGINT DEFAULT 1;
    `;
    hasEnsuredTable = true;
  } catch (err) {
    console.warn('[Neon Direct] Table check warning:', err);
  }
}

/**
 * Fetch the latest state directly from Neon Database over HTTPS
 */
export async function fetchDirectFromNeon(): Promise<{
  success: boolean;
  db?: DatabaseState;
  version?: number;
  updatedAt?: string;
  error?: string;
}> {
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT key, updated_at::text as updated_at, version, value
      FROM app_state_store
      WHERE key = 'main_database_state'
      LIMIT 1;
    `;

    if (rows && rows.length > 0 && rows[0].value) {
      const db = rows[0].value as DatabaseState;
      const ver = Number(rows[0].version) || Number((db as any)?.dataVersion) || 1;
      db.dataVersion = ver;
      return {
        success: true,
        db,
        version: ver,
        updatedAt: String(rows[0].updated_at || ''),
      };
    }

    return {
      success: false,
      error: 'No database state row found in Neon',
    };
  } catch (err: any) {
    console.warn('[Neon Direct] Fetch error:', err);
    return {
      success: false,
      error: err?.message || 'Failed to fetch from Neon',
    };
  }
}

/**
 * Check only the version/timestamp from Neon (ultra-lightweight for background polling)
 */
export async function checkNeonVersion(): Promise<{
  success: boolean;
  version?: number;
  updatedAt?: string;
  error?: string;
}> {
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT updated_at::text as updated_at, version
      FROM app_state_store
      WHERE key = 'main_database_state'
      LIMIT 1;
    `;

    if (rows && rows.length > 0) {
      return {
        success: true,
        version: Number(rows[0].version) || 1,
        updatedAt: String(rows[0].updated_at || ''),
      };
    }
    return { success: false };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
}

// Track last rolling backup write so we don't write daily checkpoints on every keystroke
let lastCheckpointAt = 0;

async function saveDailyBackupCheckpoint(
  sql: NeonQueryFunction<false, false>,
  mergedDb: DatabaseState,
  ver: number
): Promise<void> {
  const now = Date.now();
  if (now - lastCheckpointAt < 15 * 60 * 1000) return;
  lastCheckpointAt = now;
  try {
    const todayKey = `daily_backup_${new Date().toISOString().split('T')[0]}`;
    const serialized = JSON.stringify(mergedDb);
    await sql`
      INSERT INTO app_state_store (key, value, version, updated_at)
      VALUES (${todayKey}, ${serialized}::jsonb, ${ver}, NOW())
      ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value,
          version = EXCLUDED.version,
          updated_at = NOW();
    `;
  } catch {}
}

// Sequential queue for saves to prevent out-of-order writes on the same client
let saveQueue = Promise.resolve<any>(null);

/**
 * Save state directly to Neon Database over HTTPS using atomic Read-Merge-CAS
 * so concurrent writes across Courses/Curriculum branches or devices NEVER overwrite each other.
 */
export function saveDirectToNeon(
  db: DatabaseState,
  authoritativeTenantId?: string
): Promise<{
  success: boolean;
  error?: string;
  updatedAt?: string;
  version?: number;
  mergedDb?: DatabaseState;
}> {
  saveQueue = saveQueue.then(async () => {
    try {
      await ensureNeonTableExists();
      const sql = getSql();

      const MAX_RETRIES = 4;
      for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        const existingRows = await sql`
          SELECT version, value
          FROM app_state_store
          WHERE key = 'main_database_state'
          LIMIT 1;
        `;

        if (!existingRows || existingRows.length === 0 || !existingRows[0].value) {
          const initialPayload: DatabaseState = {
            ...db,
            _userModified: true,
            dataVersion: 1,
            lastSavedAt: db.lastSavedAt || new Date().toISOString(),
          };
          const serialized = JSON.stringify(initialPayload);
          const inserted = await sql`
            INSERT INTO app_state_store (key, value, version, updated_at)
            VALUES ('main_database_state', ${serialized}::jsonb, 1, NOW())
            ON CONFLICT (key) DO NOTHING
            RETURNING updated_at::text as updated_at, version;
          `;
          if (inserted && inserted.length > 0) {
            return {
              success: true,
              updatedAt: String(inserted[0].updated_at),
              version: Number(inserted[0].version) || 1,
              mergedDb: initialPayload,
            };
          }
          continue; // Another client inserted first; retry merge
        }

        const currentVersion = Number(existingRows[0].version) || 1;
        const currentCloudDb = existingRows[0].value as DatabaseState;

        const { merged } = mergeDatabaseStates(currentCloudDb, db, {
          authoritativeTenantId,
          preferIncoming: true,
        });

        const nextVersion = Math.max(currentVersion + 1, Number(merged.dataVersion) || 1);
        merged._userModified = true;
        merged.dataVersion = nextVersion;
        merged.lastSavedAt = new Date().toISOString();

        const serialized = JSON.stringify(merged);

        // Optimistic Compare-And-Swap on version so concurrent writers never overwrite each other
        const updated = await sql`
          UPDATE app_state_store
          SET value = ${serialized}::jsonb,
              version = ${nextVersion},
              updated_at = NOW()
          WHERE key = 'main_database_state'
            AND version = ${currentVersion}
          RETURNING updated_at::text as updated_at, version;
        `;

        if (updated && updated.length > 0) {
          const row = updated[0];
          const finalVer = Number(row.version) || nextVersion;
          const finalUpdatedAt = String(row.updated_at || merged.lastSavedAt);
          merged.dataVersion = finalVer;
          saveDailyBackupCheckpoint(sql, merged, finalVer).catch(() => {});
          return {
            success: true,
            updatedAt: finalUpdatedAt,
            version: finalVer,
            mergedDb: merged,
          };
        }
        // Version changed mid-flight by another client -> loop and re-merge!
      }

      return {
        success: false,
        error: 'Concurrent save conflict after retries',
      };
    } catch (err: any) {
      console.error('[Neon Direct] Save error:', err);
      return {
        success: false,
        error: err?.message || 'Failed to save to Neon',
      };
    }
  });

  return saveQueue;
}

/**
 * Test Neon Connection and measure latency
 */
export async function testDirectNeonConnection(customConnStr?: string): Promise<{
  success: boolean;
  latencyMs?: number;
  message?: string;
}> {
  const start = Date.now();
  try {
    const targetUrl = customConnStr || getActiveNeonConnectionString();
    const sql = neon(targetUrl);
    await sql`SELECT NOW();`;
    const latencyMs = Date.now() - start;
    return {
      success: true,
      latencyMs,
      message: 'متصل بنجاح بسحابة Neon المباشرة',
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'فشل الاتصال بـ Neon',
    };
  }
}
