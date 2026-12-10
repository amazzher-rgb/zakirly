import { DatabaseState } from '../types';

export const MERGEABLE_COLLECTIONS: (keyof DatabaseState)[] = [
  'students',
  'teachers',
  'parents',
  'courseSubjects',
  'subscriptions',
  'sessions',
  'attendance',
  'invoices',
  'payrolls',
  'trialLessons',
  'notifications',
  'users',
  'auditLogs',
];

export function makeTombstoneKey(collection: keyof DatabaseState | string, id: string): string {
  return `${String(collection)}::${id}`;
}

function parseTs(val: any): number {
  if (!val || typeof val !== 'string') return 0;
  // Date-only string like YYYY-MM-DD -> end of day or noon UTC
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    const t = Date.parse(`${val}T12:00:00.000Z`);
    return isNaN(t) ? 0 : t;
  }
  const t = Date.parse(val);
  return isNaN(t) ? 0 : t;
}

export function getItemActivityTime(item: any): number {
  if (!item || typeof item !== 'object') return 0;
  const candidates = [
    item.updatedAt,
    item.deletedAt,
    item.timestamp,
    item.completedAt,
    item.settledAt,
    item.restoredAt,
    item.lastLogin,
    item.lastConfirmationDate,
    item.lastCompletedDate,
    item.paidDate,
    item.createdAt,
    item.joinedDate,
  ];
  let maxTs = 0;
  for (const c of candidates) {
    const t = parseTs(c);
    if (t > maxTs) maxTs = t;
  }
  // Fallback to timestamp embedded in id like att-1796411850223-515
  if (maxTs === 0 && typeof item.id === 'string') {
    const m = item.id.match(/(\d{13})/);
    if (m) {
      const idTs = Number(m[1]);
      if (!isNaN(idTs)) maxTs = idTs;
    }
  }
  return maxTs;
}

function normalizeTenantBucket(tenantId?: string): 'courses' | 'curriculum' {
  return tenantId === 'tenant-zakirly-courses' ? 'courses' : 'curriculum';
}

export interface MergeOptions {
  /**
   * When an active user in a branch saves an edit, pass their activeTenantId
   * so records from the OTHER branch are NEVER overwritten or regressed by stale cache.
   */
  authoritativeTenantId?: string;
  /**
   * When true (default for an active user's save), prefer incoming changes for items
   * within `authoritativeTenantId` unless the cloud item has a strictly newer item-level timestamp.
   * When false (e.g. merging browser cache on startup), prefer newer timestamp across both.
   */
  preferIncoming?: boolean;
}

export interface MergeResult {
  merged: DatabaseState;
  rescuedCount: number;
  rescuedByCollection: Record<string, number>;
}

/**
 * Performs a lossless, per-record, per-tenant union & freshness merge between
 * a cloud/base state and an incoming/local state.
 * Respects explicit Super-Admin deletions via `deletedIds` & restorations via `restoredIds`.
 */
export function mergeDatabaseStates(
  baseCloud: DatabaseState | null | undefined,
  incoming: DatabaseState | null | undefined,
  options: MergeOptions = {}
): MergeResult {
  if (!baseCloud && !incoming) {
    throw new Error('Cannot merge two empty database states');
  }
  if (!baseCloud) {
    const cloned = JSON.parse(JSON.stringify(incoming)) as DatabaseState;
    return { merged: cloned, rescuedCount: 0, rescuedByCollection: {} };
  }
  if (!incoming) {
    const cloned = JSON.parse(JSON.stringify(baseCloud)) as DatabaseState;
    return { merged: cloned, rescuedCount: 0, rescuedByCollection: {} };
  }

  const preferIncoming = Boolean(options.preferIncoming);
  const authBucket = options.authoritativeTenantId
    ? normalizeTenantBucket(options.authoritativeTenantId)
    : null;

  // 1. Merge deletedIds and restoredIds tombstones (keeping latest timestamp per key)
  const mergedDeletedIds: Record<string, string> = {};
  const addDeleted = (map?: Record<string, string>) => {
    if (!map || typeof map !== 'object') return;
    for (const [k, ts] of Object.entries(map)) {
      if (!ts) continue;
      if (!mergedDeletedIds[k] || parseTs(ts) > parseTs(mergedDeletedIds[k])) {
        mergedDeletedIds[k] = ts;
      }
    }
  };
  addDeleted(baseCloud.deletedIds);
  addDeleted(incoming.deletedIds);

  const mergedRestoredIds: Record<string, string> = {};
  const addRestored = (map?: Record<string, string>) => {
    if (!map || typeof map !== 'object') return;
    for (const [k, ts] of Object.entries(map)) {
      if (!ts) continue;
      if (!mergedRestoredIds[k] || parseTs(ts) > parseTs(mergedRestoredIds[k])) {
        mergedRestoredIds[k] = ts;
      }
    }
  };
  addRestored(baseCloud.restoredIds);
  addRestored(incoming.restoredIds);

  // If restored strictly after deletion, remove active tombstone
  for (const [k, rTs] of Object.entries(mergedRestoredIds)) {
    const dTs = mergedDeletedIds[k];
    if (dTs && parseTs(rTs) >= parseTs(dTs)) {
      delete mergedDeletedIds[k];
    }
  }

  // Cap deletedIds map size to avoid unbounded growth (keep newest 3000)
  const delEntries = Object.entries(mergedDeletedIds);
  if (delEntries.length > 3000) {
    delEntries.sort((a, b) => parseTs(b[1]) - parseTs(a[1]));
    for (const key of Object.keys(mergedDeletedIds)) delete mergedDeletedIds[key];
    for (const [k, v] of delEntries.slice(0, 3000)) mergedDeletedIds[k] = v;
  }

  const isTombstoned = (col: keyof DatabaseState, item: any): boolean => {
    if (!item || !item.id) return false;
    const key = makeTombstoneKey(col, item.id);
    const delTs = parseTs(mergedDeletedIds[key]);
    if (!delTs) return false;
    const restTs = parseTs(mergedRestoredIds[key]);
    if (restTs >= delTs) return false;
    const itemTs = getItemActivityTime(item);
    // If the item was created/modified AFTER the deletion timestamp, keep it
    if (itemTs > delTs + 1000) return false;
    return true;
  };

  const merged: any = JSON.parse(JSON.stringify(baseCloud));
  const cloudTime = parseTs(baseCloud.lastSavedAt);
  const incomingTime = parseTs(incoming.lastSavedAt);

  // Merge tenants safely
  const cloudTenants = Array.isArray(baseCloud.tenants) ? baseCloud.tenants : [];
  const incomingTenants = Array.isArray(incoming.tenants) ? incoming.tenants : [];
  const tenantMap = new Map<string, any>();
  for (const t of cloudTenants) {
    if (t && t.id) tenantMap.set(t.id, JSON.parse(JSON.stringify(t)));
  }
  for (const t of incomingTenants) {
    if (!t || !t.id) continue;
    const existing = tenantMap.get(t.id);
    if (!existing) {
      tenantMap.set(t.id, JSON.parse(JSON.stringify(t)));
    } else if (
      preferIncoming &&
      (!authBucket || normalizeTenantBucket(t.id) === authBucket)
    ) {
      tenantMap.set(t.id, JSON.parse(JSON.stringify(t)));
    } else if (incomingTime > cloudTime) {
      tenantMap.set(t.id, JSON.parse(JSON.stringify(t)));
    }
  }
  merged.tenants = Array.from(tenantMap.values());

  let rescuedCount = 0;
  const rescuedByCollection: Record<string, number> = {};

  // Merge every collection by ID
  for (const col of MERGEABLE_COLLECTIONS) {
    const cloudArr: any[] = Array.isArray((baseCloud as any)[col]) ? (baseCloud as any)[col] : [];
    const incArr: any[] = Array.isArray((incoming as any)[col]) ? (incoming as any)[col] : [];

    const cloudMap = new Map<string, any>();
    for (const item of cloudArr) {
      if (!item) continue;
      if (col !== 'auditLogs' && isTombstoned(col, item)) continue;
      const key = item.id || JSON.stringify(item);
      cloudMap.set(key, item);
    }

    const resultMap = new Map<string, any>(cloudMap);

    for (const incItem of incArr) {
      if (!incItem) continue;
      if (col !== 'auditLogs' && isTombstoned(col, incItem)) continue;

      const key = incItem.id || JSON.stringify(incItem);
      const existing = resultMap.get(key);

      if (!existing) {
        // Item exists in incoming but missing from cloud -> ALWAYS PRESERVE (union)!
        resultMap.set(key, JSON.parse(JSON.stringify(incItem)));
        if (col !== 'auditLogs' && col !== 'notifications') {
          rescuedCount++;
          rescuedByCollection[String(col)] = (rescuedByCollection[String(col)] || 0) + 1;
        }
        continue;
      }

      if (col === 'auditLogs') {
        // Keep whichever audit log has restored flag or more metadata
        if (incItem.restored && !existing.restored) {
          resultMap.set(key, JSON.parse(JSON.stringify(incItem)));
        }
        continue;
      }

      // Item exists in both states: decide which version is fresher
      const itemBucket = normalizeTenantBucket(incItem.tenantId || existing.tenantId);
      const isSameBranchAsAuthor = !authBucket || itemBucket === authBucket;

      const existingTs = getItemActivityTime(existing);
      const incTs = getItemActivityTime(incItem);

      if (!isSameBranchAsAuthor) {
        // Other branch: strictly protect cloud state unless incoming item has a strictly newer timestamp
        if (incTs > existingTs + 1000) {
          resultMap.set(key, JSON.parse(JSON.stringify(incItem)));
        }
      } else if (preferIncoming) {
        // Active user's branch save: keep incoming edit unless cloud has a strictly newer edit on THIS exact item
        if (existingTs > incTs + 2000 && JSON.stringify(existing) !== JSON.stringify(incItem)) {
          // Keep newer cloud edit if another device modified this exact record more recently,
          // UNLESS incoming was updated right now (within current mutation)
          if (incomingTime >= cloudTime) {
            resultMap.set(key, JSON.parse(JSON.stringify(incItem)));
          }
        } else {
          resultMap.set(key, JSON.parse(JSON.stringify(incItem)));
        }
      } else {
        // Passive merge (e.g. startup local cache rescue): newer item timestamp wins
        if (incTs > existingTs) {
          resultMap.set(key, JSON.parse(JSON.stringify(incItem)));
        }
      }
    }

    let finalArr = Array.from(resultMap.values());

    if (col === 'auditLogs') {
      finalArr.sort((a, b) => parseTs(b?.timestamp) - parseTs(a?.timestamp));
      finalArr = finalArr.slice(0, 2000);
    }

    merged[col] = finalArr;
  }

  merged.deletedIds = mergedDeletedIds;
  merged.restoredIds = mergedRestoredIds;
  merged._userModified = Boolean(baseCloud._userModified || incoming._userModified);
  merged.dataVersion = Math.max(
    Number(baseCloud.dataVersion) || 1,
    Number(incoming.dataVersion) || 1
  );
  merged.lastSavedAt =
    incomingTime >= cloudTime
      ? incoming.lastSavedAt || new Date().toISOString()
      : baseCloud.lastSavedAt || new Date().toISOString();

  return {
    merged: merged as DatabaseState,
    rescuedCount,
    rescuedByCollection,
  };
}
