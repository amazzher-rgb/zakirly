import { db } from './index.ts';
import { appStateStore } from './schema.ts';
import { eq, sql } from 'drizzle-orm';
import { DatabaseState } from '../types/index.ts';
import { mergeDatabaseStates } from '../utils/stateMerge.ts';

export async function loadStateFromSql(): Promise<{
  db: DatabaseState | null;
  version: number;
}> {
  try {
    const result = await db
      .select()
      .from(appStateStore)
      .where(eq(appStateStore.key, 'main_database_state'))
      .limit(1);

    if (result.length > 0 && result[0].value) {
      const value = result[0].value as DatabaseState;
      const version = Number(result[0].version) || Number(value.dataVersion) || 1;
      value.dataVersion = version;
      return { db: value, version };
    }
    return { db: null, version: 0 };
  } catch (error) {
    console.warn('Could not load state from SQL table, using local cache:', error);
    return { db: null, version: 0 };
  }
}

export async function saveStateToSql(
  state: DatabaseState,
  authoritativeTenantId?: string
): Promise<{ success: boolean; db: DatabaseState; version: number }> {
  try {
    const current = await loadStateFromSql();
    const baseDb = current.db;
    const baseVer = current.version || 0;

    const merged = baseDb
      ? mergeDatabaseStates(baseDb, state, {
          authoritativeTenantId,
          preferIncoming: true,
        }).merged
      : (JSON.parse(JSON.stringify(state)) as DatabaseState);

    const nextVer = Math.max(baseVer + 1, Number(merged.dataVersion) || 1);
    merged._userModified = true;
    merged.dataVersion = nextVer;
    merged.lastSavedAt = new Date().toISOString();

    await db
      .insert(appStateStore)
      .values({
        key: 'main_database_state',
        value: merged,
        version: nextVer,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: appStateStore.key,
        set: {
          value: merged,
          version: sql`GREATEST(app_state_store.version + 1, ${nextVer})`,
          updatedAt: new Date(),
        },
      });
    return { success: true, db: merged, version: nextVer };
  } catch (error) {
    console.warn('Could not save state to SQL table, preserved locally:', error);
    return { success: false, db: state, version: Number(state.dataVersion) || 1 };
  }
}
