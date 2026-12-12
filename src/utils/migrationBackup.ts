import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ServerAutoVaultState } from './autoFulfillment.ts';
import { isValidPackageStockKey, validateWebhookUrlStrict } from './autoFulfillment.ts';
import {
  canonicalStableStringify,
  pruneExpiredIdempotency,
  type AuditLogEntry,
  type ServerLedgerState,
} from './paymentLedger.ts';

export const CURRENT_SCHEMA_VERSION = 3;

export interface ServerPublicStateShape {
  schemaVersion?: number;
  version: number;
  updatedAt: string;
  storeConfig: Record<string, unknown> | null;
  merchantQr: {
    isPublic: boolean;
    merchantId: string;
    merchantName: string;
    qrPayload: string;
    qrImageUrl: string;
    qrNote: string;
    updatedAt: string;
  } | null;
  paymentMethods: Array<Record<string, unknown>> | null;
  media: Record<string, string>;
  orders: Array<Record<string, unknown>>;
  migrationHistory?: Array<{
    fromVersion: number;
    toVersion: number;
    migratedAt: string;
    notes: string[];
  }>;
}

export interface BackupPayload {
  schemaVersion: number;
  storeConfig: Record<string, unknown> | null;
  merchantQr: ServerPublicStateShape['merchantQr'];
  paymentMethods: Array<Record<string, unknown>> | null;
  media: Record<string, string>;
  orders: Array<Record<string, unknown>>;
  autoVault: ServerAutoVaultState;
}

export interface BackupSnapshot {
  id: string;
  createdAt: string;
  reason: string;
  actor: string;
  schemaVersion: number;
  orderCount: number;
  stockCodeCount: number;
  sha256: string;
  payload: BackupPayload;
}

export interface MigrationResult {
  fromVersion: number;
  toVersion: number;
  migrated: boolean;
  notes: string[];
  state: ServerPublicStateShape;
  autoVault: ServerAutoVaultState;
  ledger: ServerLedgerState;
}

function normalizeLegacyEmailString(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const lower = raw.toLowerCase();
  if (lower.includes('kuropay') || lower.includes('kapilstha6769')) {
    return raw
      .replace(/kapilstha6769@gmail\.com/gi, 'bauchasir1@gmail.com')
      .replace(/support@kuropay\.store/gi, 'bauchasir1@gmail.com')
      .replace(/admin@kuropay\.store/gi, 'bauchasir1@gmail.com');
  }
  return raw;
}

export function migrateServerData(
  rawState: Partial<ServerPublicStateShape>,
  rawVault: Partial<ServerAutoVaultState>,
  rawLedger?: Partial<ServerLedgerState>
): MigrationResult {
  const fromVersion =
    typeof rawState.schemaVersion === 'number' && Number.isInteger(rawState.schemaVersion)
      ? Math.max(0, rawState.schemaVersion)
      : 0;

  const notes: string[] = [];

  // Normalize storeConfig (v0/v1 -> v2 -> v3)
  let storeConfig =
    rawState.storeConfig && typeof rawState.storeConfig === 'object' && !Array.isArray(rawState.storeConfig)
      ? { ...rawState.storeConfig }
      : null;

  if (storeConfig) {
    if (typeof storeConfig.supportEmail === 'string') {
      const normalized = normalizeLegacyEmailString(storeConfig.supportEmail);
      if (normalized !== storeConfig.supportEmail) {
        storeConfig.supportEmail = normalized;
        notes.push('Migrated legacy supportEmail to owner email.');
      }
    }
    if (!storeConfig.defaultCurrency) {
      storeConfig.defaultCurrency = 'NPR';
      notes.push('Initialized defaultCurrency to NPR.');
    }
    delete storeConfig.developerPinHash;
    delete storeConfig.requireDevPin;
    delete storeConfig.hasCustomDevPin;
  }

  // Normalize orders cleanly & clamp to 200 entries
  const orders = Array.isArray(rawState.orders)
    ? rawState.orders
        .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object' && !Array.isArray(o)))
        .slice(0, 200)
        .map((o) => ({
          ...o,
          buyerEmail: normalizeLegacyEmailString(o.buyerEmail) ?? '',
        }))
    : [];

  // Normalize Auto Vault
  const pinsByKey: Record<string, string[]> = {};
  if (rawVault.pinsByKey && typeof rawVault.pinsByKey === 'object' && !Array.isArray(rawVault.pinsByKey)) {
    for (const [k, list] of Object.entries(rawVault.pinsByKey)) {
      if (!isValidPackageStockKey(k) || !Array.isArray(list)) continue;
      const cleanList = Array.from(
        new Set(
          list
            .filter((c): c is string => typeof c === 'string' && c.trim().length >= 4 && c.trim().length <= 140)
            .map((c) => c.trim())
        )
      ).slice(0, 500);
      if (cleanList.length > 0) {
        pinsByKey[k] = cleanList;
      }
    }
  }

  const wh = rawVault.supplierWebhook;
  const skuByKey: Record<string, string> = {};
  if (wh && wh.skuByKey && typeof wh.skuByKey === 'object' && !Array.isArray(wh.skuByKey)) {
    for (const [k, v] of Object.entries(wh.skuByKey)) {
      if (isValidPackageStockKey(k) && typeof v === 'string' && v.trim()) {
        skuByKey[k] = v.trim().slice(0, 100);
      }
    }
  }
  const rawWhUrl = wh && typeof wh.url === 'string' ? wh.url.trim() : '';
  const whCheck = rawWhUrl ? validateWebhookUrlStrict(rawWhUrl) : null;

  const usedEsewaRefs = Array.isArray(rawVault.usedEsewaRefs)
    ? Array.from(
        new Set(
          rawVault.usedEsewaRefs
            .filter((r): r is string => typeof r === 'string' && r.trim().length >= 4)
            .map((r) => r.trim().toUpperCase())
        )
      ).slice(-10000)
    : [];

  const autoVault: ServerAutoVaultState = {
    pinsByKey,
    supplierWebhook: {
      enabled: Boolean(wh?.enabled && whCheck?.valid),
      url: whCheck?.valid ? whCheck.normalizedUrl : '',
      authToken: wh && typeof wh.authToken === 'string' ? wh.authToken.slice(0, 300) : '',
      skuByKey,
    },
    usedEsewaRefs,
  };

  // Normalize ledger
  const rawAuditLogs = Array.isArray(rawLedger?.auditLogs) ? rawLedger.auditLogs : [];
  const auditLogs: AuditLogEntry[] = rawAuditLogs
    .filter((l): l is AuditLogEntry => Boolean(l && typeof l === 'object' && typeof l.id === 'string'))
    .slice(0, 400);
  const idempotency = Array.isArray(rawLedger?.idempotency)
    ? pruneExpiredIdempotency(rawLedger.idempotency)
    : [];

  const history = Array.isArray(rawState.migrationHistory) ? [...rawState.migrationHistory] : [];
  const migrated = fromVersion < CURRENT_SCHEMA_VERSION;
  if (migrated) {
    const summaryNote =
      fromVersion === 0
        ? 'Initialized schema v3 with payment ledger, webhook signatures, and backup tracking.'
        : `Upgraded store schema from v${fromVersion} to v${CURRENT_SCHEMA_VERSION}.`;
    notes.push(summaryNote);
    history.unshift({
      fromVersion,
      toVersion: CURRENT_SCHEMA_VERSION,
      migratedAt: new Date().toISOString(),
      notes: [...notes],
    });
  }

  const nextState: ServerPublicStateShape = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    version:
      typeof rawState.version === 'number' && Number.isFinite(rawState.version)
        ? rawState.version
        : 0,
    updatedAt:
      typeof rawState.updatedAt === 'string' ? rawState.updatedAt : new Date().toISOString(),
    storeConfig,
    merchantQr:
      rawState.merchantQr && typeof rawState.merchantQr === 'object' ? rawState.merchantQr : null,
    paymentMethods: Array.isArray(rawState.paymentMethods) ? rawState.paymentMethods : null,
    media:
      rawState.media && typeof rawState.media === 'object' && !Array.isArray(rawState.media)
        ? rawState.media
        : {},
    orders,
    migrationHistory: history.slice(0, 20),
  };

  return {
    fromVersion,
    toVersion: CURRENT_SCHEMA_VERSION,
    migrated,
    notes,
    state: nextState,
    autoVault,
    ledger: {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      idempotency,
      auditLogs,
    },
  };
}

export function computeSnapshotChecksum(payload: BackupPayload): string {
  return crypto
    .createHash('sha256')
    .update(canonicalStableStringify(payload))
    .digest('hex');
}

export function createBackupSnapshot(opts: {
  reason: string;
  actor: string;
  state: ServerPublicStateShape;
  autoVault: ServerAutoVaultState;
}): BackupSnapshot {
  const payload: BackupPayload = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    storeConfig: opts.state.storeConfig
      ? (JSON.parse(JSON.stringify(opts.state.storeConfig)) as Record<string, unknown>)
      : null,
    merchantQr: opts.state.merchantQr
      ? (JSON.parse(JSON.stringify(opts.state.merchantQr)) as ServerPublicStateShape['merchantQr'])
      : null,
    paymentMethods: opts.state.paymentMethods
      ? (JSON.parse(JSON.stringify(opts.state.paymentMethods)) as Array<Record<string, unknown>>)
      : null,
    media: JSON.parse(JSON.stringify(opts.state.media || {})) as Record<string, string>,
    orders: JSON.parse(JSON.stringify(opts.state.orders || [])) as Array<Record<string, unknown>>,
    autoVault: JSON.parse(JSON.stringify(opts.autoVault)) as ServerAutoVaultState,
  };

  const stockCodeCount = Object.values(payload.autoVault.pinsByKey).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0
  );

  return {
    id: `bkp-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
    createdAt: new Date().toISOString(),
    reason: (opts.reason || 'Manual owner backup').trim().slice(0, 120),
    actor: (opts.actor || 'owner_admin').trim().slice(0, 80),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    orderCount: payload.orders.length,
    stockCodeCount,
    sha256: computeSnapshotChecksum(payload),
    payload,
  };
}

export function verifyBackupSnapshot(
  candidate: unknown
): { valid: true; snapshot: BackupSnapshot } | { valid: false; error: string } {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { valid: false, error: 'Backup snapshot must be a JSON object.' };
  }
  const snap = candidate as Partial<BackupSnapshot>;
  if (
    typeof snap.id !== 'string' ||
    !snap.id.trim() ||
    typeof snap.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(snap.sha256) ||
    !snap.payload ||
    typeof snap.payload !== 'object' ||
    Array.isArray(snap.payload)
  ) {
    return { valid: false, error: 'Invalid backup snapshot structure or checksum.' };
  }

  const expectedHash = computeSnapshotChecksum(snap.payload as BackupPayload);
  const a = Buffer.from(snap.sha256.toLowerCase(), 'utf8');
  const b = Buffer.from(expectedHash.toLowerCase(), 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      valid: false,
      error: 'Backup checksum mismatch — file may be corrupted or modified.',
    };
  }
  return { valid: true, snapshot: snap as BackupSnapshot };
}

export function restoreFromBackupSnapshot(candidate: unknown):
  | {
      ok: true;
      state: ServerPublicStateShape;
      autoVault: ServerAutoVaultState;
      migratedNotes: string[];
      snapshotMeta: Omit<BackupSnapshot, 'payload'>;
    }
  | { ok: false; error: string } {
  const verified = verifyBackupSnapshot(candidate);
  if (!verified.valid) {
    return { ok: false, error: verified.error };
  }
  const { payload } = verified.snapshot;
  const migrated = migrateServerData(
    {
      schemaVersion: payload.schemaVersion,
      storeConfig: payload.storeConfig,
      merchantQr: payload.merchantQr,
      paymentMethods: payload.paymentMethods,
      media: payload.media,
      orders: payload.orders,
    },
    payload.autoVault
  );

  const { payload: _omit, ...meta } = verified.snapshot;
  return {
    ok: true,
    state: migrated.state,
    autoVault: migrated.autoVault,
    migratedNotes: migrated.notes,
    snapshotMeta: meta,
  };
}

export function appendBackupSnapshot(
  existing: BackupSnapshot[],
  snapshot: BackupSnapshot,
  maxSnapshots: number = 15
): BackupSnapshot[] {
  return [snapshot, ...existing.filter((b) => b.id !== snapshot.id)].slice(0, maxSnapshots);
}

export function writeJsonFileAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  const tmpPath = path.join(dir, `.${base}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
  }
}
