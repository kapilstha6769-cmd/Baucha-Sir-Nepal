import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import {
  hashPasscodeScrypt,
  isStrongAdminPasscode,
  signAdminToken,
  verifyAdminToken,
  verifyPasscodeScrypt,
  verifyTimingSafeString,
} from './src/utils/adminAuth.ts';
import { DEFAULT_STORE_CONFIG, INITIAL_GAMES, INITIAL_ORDERS } from './src/data/seedData.ts';
import type { GameTitle, TopUpOrder } from './src/types/domain.ts';
import {
  buildPublicRecentOrdersFeed,
  buildRobotsTxt,
  buildServerSeoAndCatalogHtml,
  buildSitemapXml,
  injectSsrIntoHtml,
  resolveCanonicalOrigin,
} from './src/utils/seoRenderer.ts';
import {
  buildAutoDeliveryMap,
  isValidPackageStockKey,
  maskCodePreview,
  parseStockCodesInput,
  signVerifiedProofToken,
  validateWebhookUrlStrict,
  verifyProofToken,
  type ServerAutoVaultState,
} from './src/utils/autoFulfillment.ts';
import {
  appendAuditLog,
  beginInventoryTransaction,
  commitInventoryTransaction,
  hashIdempotentRequest,
  lookupIdempotencyRecord,
  normalizeIdempotencyKey,
  parseInboundWebhookEvent,
  pruneExpiredIdempotency,
  reserveInventoryPinsInTx,
  restoreOrderPinsToVault,
  rollbackInventoryTransaction,
  signWebhookPayload,
  storeIdempotencyRecord,
  verifyWebhookRequestSignature,
  type AuditLogEntry,
  type ServerLedgerState,
} from './src/utils/paymentLedger.ts';
import {
  appendBackupSnapshot,
  createBackupSnapshot,
  CURRENT_SCHEMA_VERSION,
  migrateServerData,
  restoreFromBackupSnapshot,
  verifyBackupSnapshot,
  writeJsonFileAtomic,
  type BackupSnapshot,
  type ServerPublicStateShape,
} from './src/utils/migrationBackup.ts';
import { validateCheckoutSubmissionServer } from './src/utils/checkoutSecurity.ts';
import {
  applyGameCustomizations,
  calculateCheckoutBreakdown,
  generateOrderNumber,
  generateReceiptHash,
  isExactOrderTrackingCode,
  isPackageAvailable,
  normalizeCustomDomainHost,
  normalizeGoogleVerificationToken,
  sanitizeGameCustomizations,
  sanitizeQrImageUrl,
  slugifyId,
} from './src/utils/commerce.ts';
import {
  evaluateReceiptAudit,
  validatePaymentProofPayload,
  type PaymentVerificationResult,
} from './src/utils/paymentVerification.ts';
import {
  normalizeHandle,
  validatePlayerIdentifierLocally,
  type PlayerVerificationResult,
} from './src/utils/playerValidation.ts';
import {
  getTodayIsoDateNpt,
  maskIdentifierForPublic,
  normalizeMerchantId,
} from './src/utils/qrGenerator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const BOOTSTRAPPED_ADMIN_EMAIL = 'bauchasir1@gmail.com';
const OWNER_EMAIL_MASKED = 'ba***@gmail.com';
const OWNER_AUTH_FILE = path.resolve(__dirname, '.bauchasir-owner.json');
const STORE_STATE_FILE = path.resolve(__dirname, '.bauchasir-state.json');
const AUTO_VAULT_FILE = path.resolve(__dirname, '.bauchasir-auto-vault.json');
const LEDGER_FILE = path.resolve(__dirname, '.bauchasir-ledger.json');
const BACKUPS_FILE = path.resolve(__dirname, '.bauchasir-backups.json');

function loadFirebaseProjectId(): string {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return (parsed.projectId || '').trim();
  } catch {
    return '';
  }
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();

function getConfiguredGeminiKey(): string {
  const raw = (process.env.GEMINI_API_KEY || '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') {
    return '';
  }
  return raw;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = getConfiguredGeminiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseErrorStatus(err: unknown): number {
  if (err && typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    if (typeof rec.status === 'number') return rec.status;
    if (typeof rec.code === 'number') return rec.code;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('400')) return 400;
  if (msg.includes('PERMISSION_DENIED') || msg.includes('403')) return 403;
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) return 429;
  return 502;
}

const proofRateWindows = new Map<string, { count: number; resetAt: number }>();
const PROOF_RATE_LIMIT = 15;
const PROOF_WINDOW_MS = 60_000;

function checkProofRateLimit(ip: string): boolean {
  const now = Date.now();
  if (proofRateWindows.size > 5000) {
    for (const [k, v] of proofRateWindows) {
      if (v.resetAt <= now) proofRateWindows.delete(k);
    }
  }
  const entry = proofRateWindows.get(ip);
  if (!entry || entry.resetAt <= now) {
    proofRateWindows.set(ip, { count: 1, resetAt: now + PROOF_WINDOW_MS });
    return true;
  }
  if (entry.count >= PROOF_RATE_LIMIT) {
    return false;
  }
  entry.count += 1;
  return true;
}

// --- Persistent Owner Auth & Public Store State ---
const SERVER_BOOT_ID = crypto.randomBytes(6).toString('hex');
const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const ENV_ADMIN_PASSCODE = (process.env.ADMIN_PASSCODE || '').trim();
const ENV_PAYMENT_WEBHOOK_SECRET = (process.env.PAYMENT_WEBHOOK_SECRET || '').trim();

interface OwnerAuthDiskState {
  passcodeHash: string | null;
  passcodeLocked: boolean;
  webhookSecret: string;
}

function loadOwnerAuthState(): OwnerAuthDiskState {
  try {
    if (!fs.existsSync(OWNER_AUTH_FILE)) {
      return {
        passcodeHash: null,
        passcodeLocked: false,
        webhookSecret: crypto.randomBytes(32).toString('hex'),
      };
    }
    const raw = fs.readFileSync(OWNER_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      passcodeHash?: unknown;
      passcodeLocked?: unknown;
      webhookSecret?: unknown;
    };
    const existingWhSecret =
      typeof parsed.webhookSecret === 'string' && parsed.webhookSecret.trim().length >= 24
        ? parsed.webhookSecret.trim()
        : crypto.randomBytes(32).toString('hex');
    return {
      passcodeHash:
        typeof parsed.passcodeHash === 'string' && parsed.passcodeHash.startsWith('scrypt:')
          ? parsed.passcodeHash
          : null,
      passcodeLocked: Boolean(parsed.passcodeLocked),
      webhookSecret: existingWhSecret,
    };
  } catch {
    return {
      passcodeHash: null,
      passcodeLocked: false,
      webhookSecret: crypto.randomBytes(32).toString('hex'),
    };
  }
}

function saveOwnerAuthState(
  passcodeHash: string | null,
  passcodeLocked: boolean,
  webhookSecret: string = serverManagedWebhookSecret
): void {
  writeJsonFileAtomic(OWNER_AUTH_FILE, {
    passcodeHash,
    passcodeLocked,
    webhookSecret,
    updatedAt: new Date().toISOString(),
  });
}

const initialOwnerAuth = loadOwnerAuthState();
let claimedPasscodeHash: string | null = initialOwnerAuth.passcodeHash;
let passcodeLockedUntilEmailOtp: boolean = initialOwnerAuth.passcodeLocked;
let serverManagedWebhookSecret: string = initialOwnerAuth.webhookSecret;

function getWebhookSigningSecret(): string {
  return ENV_PAYMENT_WEBHOOK_SECRET || serverManagedWebhookSecret;
}

function maskSecretPreview(secret: string): string {
  if (!secret || secret.length < 8) return 'unconfigured';
  return `whsec_${secret.slice(0, 4)}••••${secret.slice(-4)}`;
}

interface EmailOtpChallenge {
  hash: string;
  expiresAt: number;
  attempts: number;
}
let activeEmailOtpChallenge: EmailOtpChallenge | null = null;
const otpRequestWindows = new Map<string, { count: number; resetAt: number }>();

function checkOtpRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = otpRequestWindows.get(ip);
  if (!entry || entry.resetAt <= now) {
    otpRequestWindows.set(ip, { count: 1, resetAt: now + 15 * 60_000 });
    return true;
  }
  if (entry.count >= 3) {
    return false;
  }
  entry.count += 1;
  return true;
}

interface StoredMerchantQr {
  isPublic: boolean;
  merchantId: string;
  merchantName: string;
  qrPayload: string;
  qrImageUrl: string;
  qrNote: string;
  updatedAt: string;
}

type ServerPublicState = ServerPublicStateShape;

const DEFAULT_SERVER_STATE: ServerPublicState = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  version: 0,
  updatedAt: new Date().toISOString(),
  storeConfig: null,
  merchantQr: null,
  paymentMethods: null,
  media: {},
  orders: [],
  migrationHistory: [],
};

function sanitizeServerMediaMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>).slice(0, 60)) {
    if (
      /^[a-zA-Z0-9_-]{1,64}$/.test(key) &&
      typeof val === 'string' &&
      /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(val) &&
      val.length <= 2_000_000
    ) {
      out[key] = val;
    }
  }
  return out;
}

function readJsonFileSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const DEFAULT_AUTO_VAULT: ServerAutoVaultState = {
  pinsByKey: {},
  supplierWebhook: {
    enabled: false,
    url: '',
    authToken: '',
    skuByKey: {},
  },
  usedEsewaRefs: [],
};

const rawLoadedState = readJsonFileSafe<Partial<ServerPublicState>>(STORE_STATE_FILE, {
  ...DEFAULT_SERVER_STATE,
});
if (rawLoadedState && rawLoadedState.media) {
  rawLoadedState.media = sanitizeServerMediaMap(rawLoadedState.media);
}
const rawLoadedVault = readJsonFileSafe<Partial<ServerAutoVaultState>>(AUTO_VAULT_FILE, {
  ...DEFAULT_AUTO_VAULT,
});
const rawLoadedLedger = readJsonFileSafe<Partial<ServerLedgerState>>(LEDGER_FILE, {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  idempotency: [],
  auditLogs: [],
});

const bootMigration = migrateServerData(rawLoadedState, rawLoadedVault, rawLoadedLedger);
let serverState: ServerPublicState = bootMigration.state;
let autoVault: ServerAutoVaultState = bootMigration.autoVault;
const ledgerState: ServerLedgerState = bootMigration.ledger;
const usedEsewaRefs = new Set<string>(autoVault.usedEsewaRefs);

function loadBackupsFromDisk(): BackupSnapshot[] {
  const parsed = readJsonFileSafe<{ snapshots?: unknown }>(BACKUPS_FILE, {});
  if (!Array.isArray(parsed.snapshots)) return [];
  const valid: BackupSnapshot[] = [];
  for (const item of parsed.snapshots.slice(0, 15)) {
    const check = verifyBackupSnapshot(item);
    if (check.valid) valid.push(check.snapshot);
  }
  return valid;
}

let serverBackups: BackupSnapshot[] = loadBackupsFromDisk();

function scrubPublicStoreConfig(raw: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const copy = { ...raw };
  delete copy.developerPinHash;
  delete copy.requireDevPin;
  delete copy.hasCustomDevPin;
  if ('customDomain' in copy) {
    copy.customDomain = normalizeCustomDomainHost(copy.customDomain);
  }
  if ('seoTitle' in copy && typeof copy.seoTitle === 'string') {
    copy.seoTitle = copy.seoTitle.trim().slice(0, 96);
  }
  if ('seoDescription' in copy && typeof copy.seoDescription === 'string') {
    copy.seoDescription = copy.seoDescription.trim().slice(0, 180);
  }
  if ('seoKeywords' in copy && typeof copy.seoKeywords === 'string') {
    copy.seoKeywords = copy.seoKeywords.trim().slice(0, 320);
  }
  if ('googleSiteVerification' in copy) {
    copy.googleSiteVerification = normalizeGoogleVerificationToken(copy.googleSiteVerification);
  }
  return copy;
}

function persistStoreState(): void {
  writeJsonFileAtomic(STORE_STATE_FILE, serverState);
}

function persistAutoVault(): void {
  autoVault.usedEsewaRefs = Array.from(usedEsewaRefs).slice(-10000);
  writeJsonFileAtomic(AUTO_VAULT_FILE, autoVault);
}

function persistLedger(): void {
  ledgerState.idempotency = pruneExpiredIdempotency(ledgerState.idempotency);
  writeJsonFileAtomic(LEDGER_FILE, ledgerState);
}

function persistBackups(): void {
  writeJsonFileAtomic(BACKUPS_FILE, { snapshots: serverBackups.slice(0, 15) });
}

function recordAuditLog(
  input: Omit<AuditLogEntry, 'id' | 'timestamp'>,
  persistNow: boolean = true
): AuditLogEntry {
  ledgerState.auditLogs = appendAuditLog(ledgerState.auditLogs, input, 400);
  if (persistNow) {
    persistLedger();
  }
  return ledgerState.auditLogs[0];
}

if (bootMigration.migrated) {
  recordAuditLog(
    {
      category: 'migration',
      action: 'schema_migrated',
      status: 'ok',
      actor: 'system_boot',
      message: `Schema migrated v${bootMigration.fromVersion} -> v${bootMigration.toVersion}: ${bootMigration.notes.join(' ')}`,
    },
    false
  );
  if (serverBackups.length === 0) {
    serverBackups = appendBackupSnapshot(
      serverBackups,
      createBackupSnapshot({
        reason: `Automatic v${CURRENT_SCHEMA_VERSION} baseline snapshot`,
        actor: 'system_boot',
        state: serverState,
        autoVault,
      })
    );
    persistBackups();
  }
  persistStoreState();
  persistAutoVault();
  persistLedger();
}

const sseClients = new Set<Response>();

function broadcastUpgradeEvent(): void {
  const payload = JSON.stringify({
    type: 'upgrade',
    bootId: SERVER_BOOT_ID,
    version: serverState.version,
    updatedAt: serverState.updatedAt,
  });
  const frame = `event: upgrade\ndata: ${payload}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

const bannedUids = new Set<string>();
const bannedEmails = new Set<string>();
const banReasonByKey = new Map<string, string>();

function getServerGames(): GameTitle[] {
  const rawCustom = serverState.storeConfig?.gameCustomizations;
  const sanitized = sanitizeGameCustomizations(rawCustom);
  return applyGameCustomizations(INITIAL_GAMES, { gameCustomizations: sanitized });
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGoogleCerts && cachedGoogleCerts.expiresAt > now) {
    return cachedGoogleCerts.certs;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!res.ok) {
    throw new Error('Failed to fetch Google token verification keys');
  }
  const certs = (await res.json()) as Record<string, string>;
  cachedGoogleCerts = { certs, expiresAt: now + 3600_000 };
  return certs;
}

async function verifyOwnerFirebaseIdToken(idToken: string): Promise<boolean> {
  if (!FIREBASE_PROJECT_ID || !idToken) return false;
  const parts = idToken.split('.');
  if (parts.length !== 3) return false;
  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      iat?: number;
      exp?: number;
      email?: string;
      email_verified?: boolean;
    };
    const nowMs = Date.now();
    if (header.alg !== 'RS256' || !header.kid) return false;
    if (typeof payload.sub !== 'string' || !payload.sub.trim()) return false;
    if (payload.aud !== FIREBASE_PROJECT_ID) return false;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return false;
    if (typeof payload.iat !== 'number' || payload.iat * 1000 > nowMs + 60_000) return false;
    if (typeof payload.exp !== 'number' || payload.exp * 1000 < nowMs) return false;
    if (
      String(payload.email || '').toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL ||
      payload.email_verified !== true
    ) {
      return false;
    }

    const certs = await fetchGooglePublicCerts();
    const pem = certs[header.kid];
    if (!pem) return false;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = Buffer.from(sigB64, 'base64url');
    return verifier.verify(pem, sigBuf);
  } catch {
    return false;
  }
}

function getBearerToken(req: Request): string {
  const auth = req.header('authorization') || '';
  if (!auth.toLowerCase().startsWith('bearer ')) return '';
  return auth.slice(7).trim();
}

function requireAdminAuth(req: Request, res: Response): boolean {
  const token = getBearerToken(req);
  const payload = verifyAdminToken(token, SESSION_SECRET);
  if (!payload) {
    recordAuditLog({
      category: 'auth',
      action: token ? 'token_invalid' : 'auth_denied',
      status: 'warn',
      actor: req.ip || 'anonymous',
      message: `${token ? 'Rejected invalid/expired admin Bearer token' : 'Rejected unauthenticated admin request'} on ${req.method} ${req.path}`,
    });
    res.status(401).json({
      ok: false,
      error: 'Owner authorization required. Sign in as the store owner or unlock with your Developer Code.',
    });
    return false;
  }
  return true;
}

function checkAccountBan(uid?: string, email?: string): { banned: boolean; reason?: string } {
  const cleanUid = (uid || '').trim();
  const cleanEmail = (email || '').trim().toLowerCase();
  if (cleanUid && bannedUids.has(cleanUid)) {
    return {
      banned: true,
      reason: banReasonByKey.get(`uid:${cleanUid}`) || 'Account permanently banned for fake payment activity.',
    };
  }
  if (cleanEmail && bannedEmails.has(cleanEmail)) {
    return {
      banned: true,
      reason:
        banReasonByKey.get(`email:${cleanEmail}`) || 'Account permanently banned for fake payment activity.',
    };
  }
  return { banned: false };
}

async function sendOwnerOtpEmail(code: string): Promise<void> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (!resendKey) {
    throw new Error('EMAIL_NOT_CONFIGURED');
  }
  const fromAddr =
    (process.env.RESEND_FROM || '').trim() || 'BauchaSirNepal Security <onboarding@resend.dev>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromAddr,
      to: [BOOTSTRAPPED_ADMIN_EMAIL],
      subject: 'BauchaSirNepal.com Developer Mode Verification Code',
      text: `Your BauchaSirNepal.com owner Developer Mode verification code is: ${code}\n\nThis code expires in 10 minutes. Never share it with anyone.`,
    }),
  });
  if (!res.ok) {
    throw new Error(`Email delivery rejected (${res.status})`);
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '5mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  app.use((_req: Request, res: Response, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    const pkg = (process.env.TWA_PACKAGE_NAME || '').trim();
    const fingerprints = (process.env.TWA_SHA256_FINGERPRINTS || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}$/.test(s));

    if (!pkg || fingerprints.length === 0) {
      res.json([]);
      return;
    }

    res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: pkg,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ]);
  });

  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).send('ok');
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(getConfiguredGeminiKey()),
      supercellConfigured: Boolean((process.env.SUPERCELL_API_KEY || '').trim()),
    });
  });

  // --- Public Live Upgrade Sync & Store State ---
  app.get('/api/public/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const initPayload = JSON.stringify({
      type: 'connected',
      bootId: SERVER_BOOT_ID,
      version: serverState.version,
      updatedAt: serverState.updatedAt,
    });
    res.write(`event: connected\ndata: ${initPayload}\n\n`);

    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.get('/api/public/recent-orders', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      orders: buildPublicRecentOrdersFeed(
        serverState.orders as unknown as TopUpOrder[],
        INITIAL_ORDERS,
        10
      ),
    });
  });

  app.get('/api/public/store-state', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      bootId: SERVER_BOOT_ID,
      version: serverState.version,
      updatedAt: serverState.updatedAt,
      storeConfig: scrubPublicStoreConfig(serverState.storeConfig),
      merchantQr: serverState.merchantQr,
      paymentMethods: serverState.paymentMethods,
      media: sanitizeServerMediaMap(serverState.media),
      autoDeliveryMap: buildAutoDeliveryMap(autoVault.pinsByKey, autoVault.supplierWebhook),
      recentOrders: buildPublicRecentOrdersFeed(
        serverState.orders as unknown as TopUpOrder[],
        INITIAL_ORDERS,
        10
      ),
    });
  });

  app.get('/api/public/media/:key', (req: Request, res: Response) => {
    const rawKey = String(req.params.key || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(rawKey)) {
      res.status(400).json({ error: 'Invalid media key.' });
      return;
    }
    const dataUrl = serverState.media[rawKey];
    if (!dataUrl) {
      res.status(404).json({ error: 'Media not found.' });
      return;
    }
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
    if (!match) {
      res.status(404).json({ error: 'Invalid stored media.' });
      return;
    }
    const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const buf = Buffer.from(match[2], 'base64');
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buf);
  });

  app.get('/api/admin/media-export', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      media: serverState.media,
      version: serverState.version,
      updatedAt: serverState.updatedAt,
    });
  });

  app.post('/api/admin/media', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawKey = typeof body.key === 'string' ? body.key.trim() : '';
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(rawKey)) {
      res.status(400).json({ ok: false, error: 'Invalid media slot key.' });
      return;
    }
    if (
      !/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(dataUrl) ||
      dataUrl.length > 2_000_000
    ) {
      res.status(400).json({ ok: false, error: 'Image must be JPEG, PNG, or WebP under 1.5 MB.' });
      return;
    }

    serverState.media[rawKey] = dataUrl;
    serverState.version += 1;
    serverState.updatedAt = new Date().toISOString();
    persistStoreState();
    broadcastUpgradeEvent();

    const stamp = Date.now().toString(36);
    res.json({
      ok: true,
      url: `/api/public/media/${encodeURIComponent(rawKey)}?v=${stamp}`,
      version: serverState.version,
      updatedAt: serverState.updatedAt,
    });
  });

  app.post('/api/admin/store-state', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.storeConfig && typeof body.storeConfig === 'object' && !Array.isArray(body.storeConfig)) {
      serverState.storeConfig = scrubPublicStoreConfig(body.storeConfig as Record<string, unknown>);
    }
    if (Array.isArray(body.paymentMethods)) {
      serverState.paymentMethods = body.paymentMethods
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .slice(0, 40);
    }
    serverState.version += 1;
    serverState.updatedAt = new Date().toISOString();
    persistStoreState();
    broadcastUpgradeEvent();
    res.json({
      ok: true,
      version: serverState.version,
      updatedAt: serverState.updatedAt,
    });
  });

  app.post('/api/admin/merchant-qr', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const cleanQrImg = sanitizeQrImageUrl(body.qrImageUrl, '');
    const nextQr: StoredMerchantQr = {
      isPublic: true,
      merchantId: normalizeMerchantId(typeof body.merchantId === 'string' ? body.merchantId : ''),
      merchantName:
        typeof body.merchantName === 'string' ? body.merchantName.trim().slice(0, 60) : '',
      qrPayload: typeof body.qrPayload === 'string' ? body.qrPayload.trim().slice(0, 600) : '',
      qrImageUrl: cleanQrImg,
      qrNote: typeof body.qrNote === 'string' ? body.qrNote.trim().slice(0, 160) : '',
      updatedAt: new Date().toISOString(),
    };
    serverState.merchantQr = nextQr;
    serverState.version += 1;
    serverState.updatedAt = nextQr.updatedAt;
    persistStoreState();
    broadcastUpgradeEvent();
    res.json({
      ok: true,
      version: serverState.version,
      updatedAt: serverState.updatedAt,
      merchantQr: nextQr,
    });
  });

  // --- Owner Auto-Fulfillment Vault & Supplier API Routes ---
  app.get('/api/admin/auto-fulfillment', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const stockCounts: Record<string, number> = {};
    const previewsByKey: Record<string, string[]> = {};
    for (const [key, list] of Object.entries(autoVault.pinsByKey)) {
      if (!isValidPackageStockKey(key) || !Array.isArray(list) || list.length === 0) continue;
      stockCounts[key] = list.length;
      previewsByKey[key] = list.slice(0, 5).map(maskCodePreview);
    }
    res.json({
      geminiConfigured: Boolean(getConfiguredGeminiKey()),
      merchantQrConfigured: Boolean(serverState.merchantQr?.qrImageUrl || serverState.merchantQr?.merchantId),
      stockCounts,
      previewsByKey,
      webhook: {
        enabled: autoVault.supplierWebhook.enabled,
        url: autoVault.supplierWebhook.url,
        hasAuthToken: Boolean(autoVault.supplierWebhook.authToken),
        skuByKey: autoVault.supplierWebhook.skuByKey,
      },
      autoDeliveryMap: buildAutoDeliveryMap(autoVault.pinsByKey, autoVault.supplierWebhook),
    });
  });

  app.post('/api/admin/auto-fulfillment/pins', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const key = typeof body.key === 'string' ? body.key.trim() : '';
    const action = typeof body.action === 'string' ? body.action.trim() : 'add';
    const codesText = typeof body.codesText === 'string' ? body.codesText : '';

    if (!isValidPackageStockKey(key)) {
      res.status(400).json({ ok: false, error: 'Invalid game/package stock slot key.' });
      return;
    }

    if (action === 'clear') {
      delete autoVault.pinsByKey[key];
      recordAuditLog(
        {
          category: 'inventory',
          action: 'inventory_cleared',
          status: 'warn',
          actor: 'owner_admin',
          inventoryKey: key,
          message: `Cleared vault stock for ${key}.`,
        },
        false
      );
    } else {
      const incoming = parseStockCodesInput(codesText);
      if (incoming.length === 0) {
        res.status(400).json({
          ok: false,
          error: 'Paste at least one valid diamond/voucher code (4 to 140 characters per line).',
        });
        return;
      }
      if (action === 'replace') {
        autoVault.pinsByKey[key] = incoming;
      } else {
        const existing = autoVault.pinsByKey[key] ?? [];
        const mergedSet = new Set(existing);
        const merged = [...existing];
        for (const code of incoming) {
          if (!mergedSet.has(code) && merged.length < 500) {
            mergedSet.add(code);
            merged.push(code);
          }
        }
        autoVault.pinsByKey[key] = merged;
      }
      recordAuditLog(
        {
          category: 'inventory',
          action: action === 'replace' ? 'inventory_replaced' : 'inventory_restock',
          status: 'ok',
          actor: 'owner_admin',
          inventoryKey: key,
          message: `Updated ${key}: ${autoVault.pinsByKey[key]?.length ?? 0} code(s) live.`,
        },
        false
      );
    }

    persistAutoVault();
    persistLedger();
    serverState.version += 1;
    serverState.updatedAt = new Date().toISOString();
    persistStoreState();
    broadcastUpgradeEvent();

    const list = autoVault.pinsByKey[key] ?? [];
    res.json({
      ok: true,
      key,
      stockCount: list.length,
      previews: list.slice(0, 5).map(maskCodePreview),
      autoDeliveryMap: buildAutoDeliveryMap(autoVault.pinsByKey, autoVault.supplierWebhook),
      version: serverState.version,
    });
  });

  app.post('/api/admin/auto-fulfillment/webhook', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const enabled = Boolean(body.enabled);
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const authToken = typeof body.authToken === 'string' ? body.authToken.trim() : '';
    const clearAuthToken = Boolean(body.clearAuthToken);

    let normalizedUrl = '';
    if (enabled || rawUrl) {
      const check = validateWebhookUrlStrict(rawUrl);
      if (!check.valid) {
        res.status(400).json({ ok: false, error: check.error });
        return;
      }
      normalizedUrl = check.normalizedUrl;
    }

    const nextSkus: Record<string, string> = {};
    if (body.skuByKey && typeof body.skuByKey === 'object' && !Array.isArray(body.skuByKey)) {
      for (const [k, v] of Object.entries(body.skuByKey as Record<string, unknown>).slice(0, 120)) {
        if (isValidPackageStockKey(k) && typeof v === 'string' && v.trim()) {
          nextSkus[k] = v.trim().slice(0, 100);
        }
      }
    }

    const nextAuthToken = clearAuthToken
      ? ''
      : authToken
        ? authToken.slice(0, 300)
        : autoVault.supplierWebhook.authToken;

    autoVault.supplierWebhook = {
      enabled: enabled && Boolean(normalizedUrl),
      url: normalizedUrl,
      authToken: nextAuthToken,
      skuByKey: nextSkus,
    };

    recordAuditLog(
      {
        category: 'webhook',
        action: 'supplier_webhook_updated',
        status: 'ok',
        actor: 'owner_admin',
        message: autoVault.supplierWebhook.enabled
          ? `Supplier API webhook enabled (${autoVault.supplierWebhook.url}).`
          : 'Supplier API webhook disabled.',
      },
      false
    );

    persistAutoVault();
    persistLedger();
    serverState.version += 1;
    serverState.updatedAt = new Date().toISOString();
    persistStoreState();
    broadcastUpgradeEvent();

    res.json({
      ok: true,
      webhook: {
        enabled: autoVault.supplierWebhook.enabled,
        url: autoVault.supplierWebhook.url,
        hasAuthToken: Boolean(autoVault.supplierWebhook.authToken),
        skuByKey: autoVault.supplierWebhook.skuByKey,
      },
      autoDeliveryMap: buildAutoDeliveryMap(autoVault.pinsByKey, autoVault.supplierWebhook),
      version: serverState.version,
    });
  });

  // --- Shared Inbound Webhook Handler (Used by Public Signed Endpoint & Admin Test Harness) ---
  const processInboundPaymentWebhookEvent = (
    rawBody: string,
    parsedBody: unknown,
    signatureHeader: string | undefined,
    timestampHeader: string | undefined,
    explicitIdemKey: string | undefined,
    actor: string
  ): { statusCode: number; body: Record<string, unknown>; replayed?: boolean } => {
    const sigCheck = verifyWebhookRequestSignature({
      secret: getWebhookSigningSecret(),
      rawBody,
      signatureHeader,
      timestampHeader,
    });
    if (!sigCheck.valid) {
      recordAuditLog({
        category: 'webhook',
        action: 'webhook_signature_invalid',
        status: 'error',
        actor,
        message: sigCheck.reason,
      });
      return { statusCode: 401, body: { ok: false, error: sigCheck.reason } };
    }

    const parsedEvent = parseInboundWebhookEvent(parsedBody);
    if (!parsedEvent.ok) {
      recordAuditLog({
        category: 'webhook',
        action: 'webhook_payload_invalid',
        status: 'warn',
        actor,
        message: parsedEvent.error,
      });
      return { statusCode: 400, body: { ok: false, error: parsedEvent.error } };
    }

    const event = parsedEvent.event;
    const rawHeaderKey = explicitIdemKey?.trim();
    const idemKey = rawHeaderKey ? normalizeIdempotencyKey(rawHeaderKey) : event.eventId;
    if (!idemKey) {
      return { statusCode: 400, body: { ok: false, error: 'Invalid Idempotency-Key header format.' } };
    }

    const requestHash = hashIdempotentRequest('webhook_inbound', event);
    const lookup = lookupIdempotencyRecord(
      ledgerState.idempotency,
      'webhook_inbound',
      idemKey,
      requestHash
    );
    if (lookup.status === 'conflict') {
      recordAuditLog({
        category: 'webhook',
        action: 'idempotency_conflict',
        status: 'warn',
        actor,
        paymentRef: event.paymentRef || undefined,
        message: `Webhook Idempotency-Key "${idemKey}" reused with different payload.`,
      });
      return {
        statusCode: 409,
        body: { ok: false, error: 'Idempotency-Key reused with mismatched webhook payload.' },
      };
    }
    if (lookup.status === 'replay') {
      recordAuditLog({
        category: 'webhook',
        action: 'idempotency_hit',
        status: 'ok',
        actor,
        paymentRef: event.paymentRef || undefined,
        message: `Deduplicated replay of inbound webhook "${event.eventType}" (${idemKey}).`,
      });
      return {
        statusCode: lookup.record.statusCode,
        body: {
          ...(lookup.record.responseBody as Record<string, unknown>),
          idempotencyReplayed: true,
        },
        replayed: true,
      };
    }

    let responsePayload: Record<string, unknown>;
    if (event.eventType === 'inventory.restock' && event.inventoryKey && event.codes) {
      const existing = autoVault.pinsByKey[event.inventoryKey] ?? [];
      const seen = new Set(existing);
      const added: string[] = [];
      for (const c of event.codes) {
        if (!seen.has(c) && existing.length + added.length < 500) {
          seen.add(c);
          added.push(c);
        }
      }
      autoVault.pinsByKey[event.inventoryKey] = [...existing, ...added];
      persistAutoVault();
      serverState.version += 1;
      serverState.updatedAt = new Date().toISOString();
      persistStoreState();
      broadcastUpgradeEvent();
      recordAuditLog({
        category: 'inventory',
        action: 'webhook_restock',
        status: 'ok',
        actor,
        inventoryKey: event.inventoryKey,
        message: `Webhook added ${added.length} stock code(s) to ${event.inventoryKey}.`,
      });
      responsePayload = {
        ok: true,
        eventId: event.eventId,
        eventType: event.eventType,
        inventoryKey: event.inventoryKey,
        addedCount: added.length,
        stockCount: autoVault.pinsByKey[event.inventoryKey].length,
      };
    } else {
      const orderIdx = serverState.orders.findIndex((o) => {
        if (event.orderId && String(o.id || '') === event.orderId) return true;
        if (event.orderNumber && String(o.orderNumber || '').toUpperCase() === event.orderNumber) {
          return true;
        }
        if (event.paymentRef && String(o.paymentRef || '').toUpperCase() === event.paymentRef) {
          return true;
        }
        return false;
      });

      if (orderIdx < 0) {
        return {
          statusCode: 404,
          body: { ok: false, error: 'Target order not found for webhook event.' },
        };
      }

      const targetOrder = { ...serverState.orders[orderIdx] };
      const key = `${String(targetOrder.gameId || '')}:${String(targetOrder.packageId || '')}`;
      const qty = Math.max(1, Math.min(20, Number(targetOrder.quantity ?? 1)));
      const nowIso = new Date().toISOString();

      if (event.eventType === 'payment.completed' || event.eventType === 'order.fulfilled') {
        if (event.pin) {
          targetOrder.voucherPin = event.pin;
          targetOrder.status = 'delivered';
        } else if (targetOrder.status !== 'delivered') {
          const tx = beginInventoryTransaction(autoVault.pinsByKey, usedEsewaRefs, event.paymentRef);
          const popped = reserveInventoryPinsInTx(tx, autoVault.pinsByKey, key, qty);
          if (popped) {
            commitInventoryTransaction(tx);
            persistAutoVault();
            targetOrder.voucherPin = popped.join(' | ');
            targetOrder.status = 'delivered';
            recordAuditLog(
              {
                category: 'inventory',
                action: 'inventory_pop',
                status: 'ok',
                actor,
                orderId: String(targetOrder.id),
                inventoryKey: key,
                message: `Webhook popped ${popped.length} vault code(s) for ${String(targetOrder.orderNumber)}.`,
              },
              false
            );
          } else {
            targetOrder.status = event.eventType === 'order.fulfilled' ? 'delivered' : 'processing';
          }
        }
        if (event.note) {
          targetOrder.fulfillmentNote = event.note;
        } else if (targetOrder.status === 'delivered' && !String(targetOrder.fulfillmentNote || '').includes('[AUTO-DELIVERED]')) {
          targetOrder.fulfillmentNote = `[WEBHOOK] Confirmed & fulfilled (${event.eventType}).`.slice(0, 160);
        }
        targetOrder.updatedAt = nowIso;
        serverState.orders[orderIdx] = targetOrder;
        serverState.version += 1;
        serverState.updatedAt = nowIso;
        persistStoreState();
        broadcastUpgradeEvent();
        recordAuditLog({
          category: 'webhook',
          action: 'webhook_inbound',
          status: 'ok',
          actor,
          orderId: String(targetOrder.id),
          paymentRef: String(targetOrder.paymentRef || event.paymentRef || ''),
          message: `Processed ${event.eventType} for ${String(targetOrder.orderNumber)} -> ${String(targetOrder.status)}.`,
        });
      } else {
        // payment.failed or order.refunded -> mark refunded/flagged and roll back any allocated vault PINs
        let restoredCount = 0;
        if (typeof targetOrder.voucherPin === 'string' && targetOrder.voucherPin.trim()) {
          const restored = restoreOrderPinsToVault(
            autoVault.pinsByKey,
            key,
            targetOrder.voucherPin
          );
          restoredCount = restored.length;
          delete targetOrder.voucherPin;
        }
        if (event.eventType === 'payment.failed' && typeof targetOrder.paymentRef === 'string') {
          usedEsewaRefs.delete(targetOrder.paymentRef.trim().toUpperCase());
        }
        persistAutoVault();
        targetOrder.status = event.eventType === 'order.refunded' ? 'refunded' : 'flagged';
        targetOrder.fulfillmentNote = (
          event.note || `Payment webhook ${event.eventType} (${nowIso.slice(0, 10)}).`
        ).slice(0, 160);
        targetOrder.updatedAt = nowIso;
        serverState.orders[orderIdx] = targetOrder;
        serverState.version += 1;
        serverState.updatedAt = nowIso;
        persistStoreState();
        broadcastUpgradeEvent();
        recordAuditLog({
          category: restoredCount > 0 ? 'inventory' : 'webhook',
          action: restoredCount > 0 ? 'inventory_rollback' : 'webhook_inbound',
          status: 'warn',
          actor,
          orderId: String(targetOrder.id),
          paymentRef: String(targetOrder.paymentRef || event.paymentRef || ''),
          inventoryKey: restoredCount > 0 ? key : undefined,
          message: `Handled ${event.eventType} for ${String(targetOrder.orderNumber)}${restoredCount > 0 ? ` (rolled back ${restoredCount} code(s))` : ''}.`,
        });
      }

      responsePayload = {
        ok: true,
        eventId: event.eventId,
        eventType: event.eventType,
        orderId: targetOrder.id,
        orderNumber: targetOrder.orderNumber,
        status: targetOrder.status,
      };
    }

    ledgerState.idempotency = storeIdempotencyRecord(ledgerState.idempotency, {
      key: idemKey,
      scope: 'webhook_inbound',
      requestHash,
      statusCode: 200,
      responseBody: responsePayload,
    });
    persistLedger();

    return { statusCode: 200, body: responsePayload };
  };

  app.post('/api/webhooks/payments', (req: Request, res: Response) => {
    const rawBody = (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
    const result = processInboundPaymentWebhookEvent(
      rawBody,
      req.body,
      req.header('x-baucha-signature'),
      req.header('x-baucha-timestamp'),
      req.header('idempotency-key'),
      `webhook:${req.ip || 'remote'}`
    );
    if (result.replayed) {
      res.setHeader('Idempotency-Replayed', 'true');
    }
    res.status(result.statusCode).json(result.body);
  });

  // --- Orders Cross-Device Sync, Server-Authoritative Auto-Fulfillment & Masked Public Tracking ---
  app.post('/api/orders/checkout', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawIdemHeader = req.header('idempotency-key') || (typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '');
    let checkoutIdemKey: string | null = null;
    if (rawIdemHeader && rawIdemHeader.trim()) {
      checkoutIdemKey = normalizeIdempotencyKey(rawIdemHeader);
      if (!checkoutIdemKey) {
        res.status(400).json({ ok: false, error: 'Invalid Idempotency-Key header format.' });
        return;
      }
    }

    const requestHash = checkoutIdemKey ? hashIdempotentRequest('checkout', body) : '';
    if (checkoutIdemKey) {
      const idemHit = lookupIdempotencyRecord(
        ledgerState.idempotency,
        'checkout',
        checkoutIdemKey,
        requestHash
      );
      if (idemHit.status === 'conflict') {
        recordAuditLog({
          category: 'payment',
          action: 'idempotency_conflict',
          status: 'warn',
          actor: req.ip || 'buyer',
          message: `Checkout Idempotency-Key "${checkoutIdemKey}" reused with different payload.`,
        });
        res.status(409).json({
          ok: false,
          error: 'Idempotency-Key was already used for a different checkout payload.',
        });
        return;
      }
      if (idemHit.status === 'replay') {
        recordAuditLog({
          category: 'payment',
          action: 'idempotency_hit',
          status: 'ok',
          actor: req.ip || 'buyer',
          message: `Returned cached checkout response for Idempotency-Key "${checkoutIdemKey}".`,
        });
        res.setHeader('Idempotency-Replayed', 'true');
        res.status(idemHit.record.statusCode).json(idemHit.record.responseBody);
        return;
      }
    }

    const buyerUid = typeof body.buyerUid === 'string' ? body.buyerUid.trim().slice(0, 80) : '';
    const buyerEmail = typeof body.buyerEmail === 'string' ? body.buyerEmail.trim().slice(0, 200) : '';

    const banStatus = checkAccountBan(buyerUid, buyerEmail);
    if (banStatus.banned) {
      res.status(403).json({ ok: false, banned: true, error: banStatus.reason });
      return;
    }

    const activeGames = getServerGames();
    const pmList = Array.isArray(serverState.paymentMethods) ? serverState.paymentMethods : [];
    const requestedPmId = typeof body.paymentMethodId === 'string' ? body.paymentMethodId.trim() : 'pm-esewa';
    const matchedPm =
      pmList.find((m) => String(m.id || '') === requestedPmId) ||
      pmList.find((m) => String(m.code || '').toUpperCase() === 'ESEWA');
    const serverFeePercent =
      matchedPm && typeof matchedPm.feePercent === 'number' && Number.isFinite(matchedPm.feePercent)
        ? Math.max(0, Math.min(25, matchedPm.feePercent))
        : 0;
    const paymentMethodName =
      matchedPm && typeof matchedPm.name === 'string' && matchedPm.name.trim()
        ? matchedPm.name.trim().slice(0, 60)
        : 'eSewa';

    const validation = validateCheckoutSubmissionServer(
      {
        ...body,
        feePercent: serverFeePercent,
        merchantConfigured: Boolean(serverState.merchantQr?.qrImageUrl || serverState.merchantQr?.merchantId),
      },
      {
        bannedUids,
        bannedEmails,
        usedEsewaRefs,
        games: activeGames,
        now: new Date(),
      }
    );

    if (!validation.ok || !validation.canonicalItems || !validation.normalizedRef) {
      recordAuditLog({
        category: 'payment',
        action: 'checkout_rejected',
        status: 'warn',
        actor: buyerEmail || buyerUid || 'buyer',
        message: validation.error || 'Checkout validation failed.',
      });
      res.status(validation.banned ? 403 : 400).json({
        ok: false,
        banned: validation.banned,
        error: validation.error || 'Checkout validation failed.',
      });
      return;
    }

    const outOfStockIds = Array.isArray(serverState.storeConfig?.outOfStockIds)
      ? serverState.storeConfig.outOfStockIds.filter((id): id is string => typeof id === 'string')
      : [];
    for (const item of validation.canonicalItems) {
      if (!isPackageAvailable(outOfStockIds, item.gameId, item.packageId)) {
        const game = activeGames.find((g) => g.id === item.gameId);
        res.status(409).json({
          ok: false,
          error: `${game?.title || item.gameId} pack is currently marked out of stock.`,
        });
        return;
      }
    }

    const expectedAmountNpr = validation.expectedAmountNpr ?? 0;
    const normalizedRef = validation.normalizedRef;
    const proofVerified = verifyProofToken(body.proofToken, {
      txnRef: normalizedRef,
      expectedAmountNpr,
      merchantId: serverState.merchantQr?.merchantId || '',
      secret: SESSION_SECRET,
    });

    const displayCurrency =
      typeof body.displayCurrency === 'string' && /^(NPR|USD|EUR|JPY|IDR|GBP)$/.test(body.displayCurrency)
        ? body.displayCurrency
        : 'NPR';
    const rawNote = typeof body.fulfillmentNote === 'string' ? body.fulfillmentNote.trim().slice(0, 120) : '';
    const promoCodeApplied = validation.promoCodeApplied || '';
    const totalGross = Math.max(0.01, validation.grossSubtotalUsd ?? 0.01);
    const totalDiscount = validation.discountUsd ?? 0;

    // Begin atomic inventory + payment ref transaction so any downstream exception rolls back cleanly
    const invTx = beginInventoryTransaction(autoVault.pinsByKey, usedEsewaRefs, normalizedRef);
    const createdOrders: Array<Record<string, unknown>> = [];
    let autoDeliveredCount = 0;

    try {
      for (const item of validation.canonicalItems) {
        const game = activeGames.find((g) => g.id === item.gameId);
        const pkg = game?.packages.find((p) => p.id === item.packageId);
        const itemLabel = pkg?.label || item.packageId;
        const itemGross = item.unitPriceUsd * item.quantity;
        const itemShare = Math.min(1, itemGross / totalGross);
        const itemDiscount = Math.round(totalDiscount * itemShare * 10000) / 10000;
        const itemBreakdown = calculateCheckoutBreakdown(
          item.unitPriceUsd,
          item.quantity,
          serverFeePercent,
          ''
        );
        const netSub = Math.max(0.01, Math.round((itemGross - itemDiscount) * 10000) / 10000);
        const feeUsd = Math.round(netSub * (serverFeePercent / 100) * 100) / 100;
        const totalUsd = Math.round((netSub + feeUsd) * 10000) / 10000;
        const totalCurrencyAmount = (pkg?.currencyAmount ?? itemBreakdown.quantity) * item.quantity;
        const totalBonusAmount = (pkg?.bonusAmount ?? 0) * item.quantity;

        const orderNumber = generateOrderNumber();
        const orderId = `ord-${slugifyId(orderNumber).toLowerCase()}-${crypto.randomBytes(2).toString('hex')}`;
        const receiptHash = generateReceiptHash(orderNumber, item.trimmedUid, totalUsd);
        const nowIso = new Date().toISOString();

        const key = `${item.gameId}:${item.packageId}`;
        let orderStatus: 'pending' | 'delivered' = 'pending';
        let voucherPin: string | undefined;
        let fulfillmentNote = rawNote
          ? `eSewa Ref: ${normalizedRef} (${validation.normalizedDate}) · ${rawNote}`
          : `eSewa Ref: ${normalizedRef} · Payer: ${validation.normalizedPhone} · Date: ${validation.normalizedDate}`;

        if (proofVerified) {
          const poppedPins = reserveInventoryPinsInTx(
            invTx,
            autoVault.pinsByKey,
            key,
            item.quantity
          );
          if (poppedPins) {
            orderStatus = 'delivered';
            voucherPin = poppedPins.join(' | ');
            autoDeliveredCount += 1;
            fulfillmentNote = `[AUTO-DELIVERED] Instant code dispatched after eSewa Ref ${normalizedRef} verified.`;
            recordAuditLog(
              {
                category: 'inventory',
                action: 'inventory_pop',
                status: 'ok',
                actor: buyerEmail || 'buyer',
                orderId,
                paymentRef: normalizedRef,
                inventoryKey: key,
                message: `Reserved & dispatched ${poppedPins.length} vault PIN(s) for ${orderNumber}.`,
              },
              false
            );
          } else if (
            autoVault.supplierWebhook.enabled &&
            autoVault.supplierWebhook.url &&
            autoVault.supplierWebhook.skuByKey[key]
          ) {
            const urlCheck = validateWebhookUrlStrict(autoVault.supplierWebhook.url);
            if (urlCheck.valid) {
              const sku = autoVault.supplierWebhook.skuByKey[key];
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 6000);
              const outboundBody = JSON.stringify({
                orderNumber,
                gameId: item.gameId,
                packageId: item.packageId,
                sku,
                playerUid: item.trimmedUid,
                serverRegion: item.serverRegion,
                quantity: item.quantity,
                totalAmountNpr: expectedAmountNpr,
                paymentRef: normalizedRef,
              });
              const sigMeta = signWebhookPayload({
                secret: autoVault.supplierWebhook.authToken || getWebhookSigningSecret(),
                payloadJson: outboundBody,
              });
              try {
                const headers: Record<string, string> = {
                  'Content-Type': 'application/json',
                  'X-Baucha-Timestamp': sigMeta.timestamp,
                  'X-Baucha-Delivery-Id': sigMeta.deliveryId,
                  'X-Baucha-Signature': sigMeta.signature,
                  'Idempotency-Key': `${orderNumber}:${item.gameId}:${item.packageId}`,
                };
                if (autoVault.supplierWebhook.authToken) {
                  headers.Authorization = `Bearer ${autoVault.supplierWebhook.authToken}`;
                }
                const whRes = await fetch(urlCheck.normalizedUrl, {
                  method: 'POST',
                  headers,
                  signal: controller.signal,
                  body: outboundBody,
                });
                if (whRes.ok) {
                  const whJson = (await whRes.json().catch(() => null)) as Record<string, unknown> | null;
                  if (
                    whJson &&
                    (whJson.ok === true ||
                      whJson.delivered === true ||
                      whJson.status === 'delivered')
                  ) {
                    orderStatus = 'delivered';
                    autoDeliveredCount += 1;
                    if (typeof whJson.pin === 'string' && whJson.pin.trim()) {
                      voucherPin = whJson.pin.trim().slice(0, 240);
                    } else if (typeof whJson.voucherPin === 'string' && whJson.voucherPin.trim()) {
                      voucherPin = whJson.voucherPin.trim().slice(0, 240);
                    }
                    const extRef =
                      typeof whJson.reference === 'string' && whJson.reference.trim()
                        ? ` (${whJson.reference.trim().slice(0, 48)})`
                        : '';
                    fulfillmentNote = `[AUTO-DELIVERED] Reseller API credited ${item.trimmedUid}${extRef}.`;
                  }
                }
                recordAuditLog(
                  {
                    category: 'webhook',
                    action: 'webhook_outbound',
                    status: orderStatus === 'delivered' ? 'ok' : 'warn',
                    actor: 'system_checkout',
                    orderId,
                    paymentRef: normalizedRef,
                    message: `Supplier webhook responded HTTP ${whRes.status} for ${orderNumber} (${orderStatus}).`,
                  },
                  false
                );
              } catch {
                recordAuditLog(
                  {
                    category: 'webhook',
                    action: 'webhook_outbound',
                    status: 'warn',
                    actor: 'system_checkout',
                    orderId,
                    paymentRef: normalizedRef,
                    message: `Supplier webhook call failed/timed out for ${orderNumber}; left pending.`,
                  },
                  false
                );
              } finally {
                clearTimeout(timer);
              }
            }
          }
        }

        const record: Record<string, unknown> = {
          id: orderId,
          orderNumber,
          buyerId: buyerUid || 'local-merchant',
          buyerEmail,
          gameId: item.gameId,
          gameTitle: game?.title || item.gameId,
          packageId: item.packageId,
          packageLabel: itemLabel,
          currencyAmount: totalCurrencyAmount,
          bonusAmount: totalBonusAmount,
          playerUid: item.trimmedUid,
          serverRegion: item.serverRegion,
          paymentMethodId: requestedPmId || 'pm-esewa',
          paymentMethodName,
          subtotalUsd: netSub,
          feeUsd,
          totalUsd,
          ...(promoCodeApplied ? { promoCode: promoCodeApplied } : {}),
          ...(itemDiscount > 0 ? { discountUsd: itemDiscount } : {}),
          displayCurrency,
          status: orderStatus,
          receiptHash,
          ...(voucherPin ? { voucherPin } : {}),
          fulfillmentNote: fulfillmentNote.slice(0, 160),
          paymentRef: normalizedRef,
          quantity: item.quantity,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        createdOrders.push(record);
      }

      commitInventoryTransaction(invTx);

      serverState.orders = [...createdOrders, ...serverState.orders].slice(0, 200);
      serverState.version += 1;
      serverState.updatedAt = new Date().toISOString();

      recordAuditLog(
        {
          category: 'payment',
          action: 'payment_checkout',
          status: 'ok',
          actor: buyerEmail || buyerUid || 'buyer',
          orderId: String(createdOrders[0]?.id || ''),
          paymentRef: normalizedRef,
          message: `Checkout accepted (${createdOrders.length} order(s), proofVerified=${proofVerified}, autoDelivered=${autoDeliveredCount}).`,
        },
        false
      );

      const responseBody = {
        ok: true,
        proofVerified,
        autoDeliveredCount,
        orders: createdOrders,
      };

      if (checkoutIdemKey) {
        ledgerState.idempotency = storeIdempotencyRecord(ledgerState.idempotency, {
          key: checkoutIdemKey,
          scope: 'checkout',
          requestHash,
          statusCode: 200,
          responseBody,
        });
      }

      persistAutoVault();
      persistStoreState();
      persistLedger();
      broadcastUpgradeEvent();

      res.json(responseBody);
    } catch (checkoutErr) {
      const rolled = rollbackInventoryTransaction(invTx, autoVault.pinsByKey, usedEsewaRefs);
      recordAuditLog({
        category: 'inventory',
        action: 'inventory_rollback',
        status: 'error',
        actor: 'system_checkout',
        paymentRef: normalizedRef,
        message: `Rolled back transaction (${rolled.restoredKeys.length} key(s) restored, ref=${rolled.releasedRef || 'none'}): ${checkoutErr instanceof Error ? checkoutErr.message : 'Checkout error'}`,
      });
      res.status(500).json({
        ok: false,
        error: 'Checkout failed cleanly and any reserved inventory was rolled back. Please try again.',
      });
    }
  });

  app.post('/api/orders', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const order = body.order as Record<string, unknown> | undefined;
    if (!order || typeof order !== 'object' || Array.isArray(order)) {
      res.status(400).json({ ok: false, error: 'Order payload required.' });
      return;
    }

    const token = getBearerToken(req);
    const isAuthedOwner = Boolean(token && verifyAdminToken(token, SESSION_SECRET));
    const orderId = String(order.id || '').trim().slice(0, 80);
    if (!orderId) {
      res.status(400).json({ ok: false, error: 'Order id is required.' });
      return;
    }

    const existingIdx = serverState.orders.findIndex((o) => o.id === orderId);
    if (existingIdx >= 0 && !isAuthedOwner) {
      recordAuditLog({
        category: 'auth',
        action: 'auth_denied',
        status: 'warn',
        actor: req.ip || 'anonymous',
        orderId,
        message: `Blocked unauthenticated overwrite attempt on existing order ${orderId}.`,
      });
      res.status(403).json({
        ok: false,
        error: 'Admin authorization is required to update an existing order.',
      });
      return;
    }

    const paymentRef = typeof order.paymentRef === 'string' ? order.paymentRef.trim().toUpperCase() : '';
    if (!isAuthedOwner) {
      const totalUsd = Number(order.totalUsd ?? 0);
      const approxNpr = Math.max(1, Math.round(totalUsd * 135));
      const hasValidProof =
        Boolean(paymentRef) &&
        verifyProofToken(body.proofToken, {
          txnRef: paymentRef,
          expectedAmountNpr: approxNpr,
          merchantId: serverState.merchantQr?.merchantId || '',
          secret: SESSION_SECRET,
        });
      if (!hasValidProof) {
        recordAuditLog({
          category: 'auth',
          action: 'auth_denied',
          status: 'warn',
          actor: req.ip || 'anonymous',
          orderId,
          message: 'Rejected unauthenticated /api/orders sync without admin token or verified payment proof.',
        });
        res.status(401).json({
          ok: false,
          error: 'Authorization or verified payment proof required.',
        });
        return;
      }
      if (usedEsewaRefs.has(paymentRef)) {
        res.status(409).json({
          ok: false,
          error: `eSewa reference ${paymentRef} was already used for an order.`,
        });
        return;
      }
    }

    const safeStatus =
      isAuthedOwner && typeof order.status === 'string' ? order.status : 'pending';
    const orderRecord: Record<string, unknown> = {
      id: orderId,
      orderNumber: String(order.orderNumber || '').slice(0, 32),
      buyerId: String(order.buyerId || 'local-merchant').slice(0, 80),
      buyerEmail: String(order.buyerEmail || '').slice(0, 200),
      gameId: String(order.gameId || '').slice(0, 64),
      gameTitle: String(order.gameTitle || '').slice(0, 80),
      packageId: String(order.packageId || '').slice(0, 64),
      packageLabel: String(order.packageLabel || '').slice(0, 100),
      currencyAmount: Number(order.currencyAmount ?? 0),
      bonusAmount: Number(order.bonusAmount ?? 0),
      playerUid: String(order.playerUid || '').slice(0, 48),
      playerNickname: typeof order.playerNickname === 'string' ? order.playerNickname.slice(0, 80) : undefined,
      serverRegion: String(order.serverRegion || '').slice(0, 48),
      paymentMethodId: String(order.paymentMethodId || 'pm-esewa').slice(0, 64),
      paymentMethodName: String(order.paymentMethodName || 'eSewa').slice(0, 60),
      subtotalUsd: Number(order.subtotalUsd ?? 0),
      feeUsd: Number(order.feeUsd ?? 0),
      totalUsd: Number(order.totalUsd ?? 0),
      displayCurrency: String(order.displayCurrency || 'NPR').slice(0, 8),
      status: safeStatus,
      receiptHash: String(order.receiptHash || '').slice(0, 128),
      ...(isAuthedOwner && typeof order.voucherPin === 'string' && order.voucherPin.trim()
        ? { voucherPin: order.voucherPin.trim().slice(0, 240) }
        : {}),
      fulfillmentNote: String(order.fulfillmentNote || '').slice(0, 160),
      paymentRef: paymentRef || undefined,
      quantity: Number(order.quantity ?? 1),
      createdAt: String(order.createdAt || new Date().toISOString()),
      updatedAt: String(order.updatedAt || new Date().toISOString()),
    };

    if (!isAuthedOwner && paymentRef) {
      usedEsewaRefs.add(paymentRef);
      persistAutoVault();
    }

    if (existingIdx >= 0) {
      serverState.orders[existingIdx] = orderRecord;
    } else {
      serverState.orders = [orderRecord, ...serverState.orders].slice(0, 200);
    }
    recordAuditLog(
      {
        category: 'payment',
        action: existingIdx >= 0 ? 'order_updated_admin' : 'order_created_sync',
        status: 'ok',
        actor: isAuthedOwner ? 'owner_admin' : 'buyer_verified',
        orderId: orderRecord.id as string,
        paymentRef: paymentRef || undefined,
        message: `Synced order ${String(orderRecord.orderNumber || orderRecord.id)} (${safeStatus}).`,
      },
      false
    );
    persistLedger();
    persistStoreState();
    res.json({ ok: true, id: orderRecord.id });
  });

  app.get('/api/orders/track', (req: Request, res: Response) => {
    const qRaw = typeof req.query.q === 'string' ? req.query.q : '';
    const q = qRaw.trim().toLowerCase();
    if (!isExactOrderTrackingCode(qRaw)) {
      res.json({ orders: [] });
      return;
    }
    const matches = serverState.orders
      .filter((o) => {
        const orderNumber = String(o.orderNumber || '').toLowerCase();
        const receiptHash = String(o.receiptHash || '').toLowerCase();
        return orderNumber === q || receiptHash === q;
      })
      .slice(0, 5)
      .map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        gameId: o.gameId,
        gameTitle: o.gameTitle,
        packageLabel: o.packageLabel,
        playerUidMasked: maskIdentifierForPublic(String(o.playerUid || '')),
        serverRegion: o.serverRegion,
        paymentMethodName: o.paymentMethodName,
        totalUsd: o.totalUsd,
        displayCurrency: o.displayCurrency,
        status: o.status,
        fulfillmentNote: o.fulfillmentNote,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
      }));
    res.json({ orders: matches });
  });

  app.get('/api/admin/orders', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    res.json({ orders: serverState.orders });
  });

  app.post('/api/admin/orders/clear', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    serverBackups = appendBackupSnapshot(
      serverBackups,
      createBackupSnapshot({
        reason: 'Auto-backup before clearing orders',
        actor: 'owner_admin',
        state: serverState,
        autoVault,
      })
    );
    persistBackups();
    serverState.orders = [];
    serverState.version += 1;
    serverState.updatedAt = new Date().toISOString();
    recordAuditLog({
      category: 'payment',
      action: 'orders_cleared',
      status: 'warn',
      actor: 'owner_admin',
      message: 'Cleared order list (pre-clear backup snapshot saved automatically).',
    });
    persistStoreState();
    broadcastUpgradeEvent();
    res.json({
      ok: true,
      cleared: true,
      version: serverState.version,
      updatedAt: serverState.updatedAt,
    });
  });

  app.post('/api/admin/orders/:id/status', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const orderId = req.params.id;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const nextStatus = typeof body.status === 'string' ? body.status : '';
    const allowedStatuses = new Set(['pending', 'processing', 'delivered', 'refunded', 'flagged']);
    if (!allowedStatuses.has(nextStatus)) {
      res.status(400).json({ ok: false, error: 'Invalid order status.' });
      return;
    }
    const cleanNote =
      typeof body.fulfillmentNote === 'string' ? body.fulfillmentNote.trim().slice(0, 160) : '';
    const idx = serverState.orders.findIndex((o) => o.id === orderId);
    if (idx >= 0) {
      const target = { ...serverState.orders[idx] };
      let restoredCount = 0;
      if (nextStatus === 'refunded' && body.restoreInventory !== false && typeof target.voucherPin === 'string' && target.voucherPin.trim()) {
        const key = `${String(target.gameId || '')}:${String(target.packageId || '')}`;
        const restored = restoreOrderPinsToVault(autoVault.pinsByKey, key, target.voucherPin);
        restoredCount = restored.length;
        if (restoredCount > 0) {
          delete target.voucherPin;
          persistAutoVault();
        }
      }
      serverState.orders[idx] = {
        ...target,
        status: nextStatus,
        ...(cleanNote ? { fulfillmentNote: cleanNote } : {}),
        updatedAt: new Date().toISOString(),
      };
      recordAuditLog(
        {
          category: restoredCount > 0 ? 'inventory' : 'payment',
          action: restoredCount > 0 ? 'inventory_rollback' : 'order_status_changed',
          status: nextStatus === 'refunded' ? 'warn' : 'ok',
          actor: 'owner_admin',
          orderId,
          message: `Order ${String(target.orderNumber || orderId)} -> ${nextStatus}${restoredCount > 0 ? ` (returned ${restoredCount} code(s) to vault)` : ''}.`,
        },
        false
      );
      persistLedger();
      serverState.version += 1;
      serverState.updatedAt = new Date().toISOString();
      persistStoreState();
      broadcastUpgradeEvent();
    }
    res.json({ ok: true });
  });

  // --- Admin Audit Logs, Webhook Security, Migration, Backup & Rollback ---
  app.get('/api/admin/audit-logs', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 80));
    const filtered = category && category !== 'all'
      ? ledgerState.auditLogs.filter((l) => l.category === category)
      : ledgerState.auditLogs;
    res.json({
      ok: true,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      idempotencyCount: ledgerState.idempotency.length,
      logs: filtered.slice(0, limit),
    });
  });

  app.get('/api/admin/webhooks/config', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    res.json({
      ok: true,
      inboundEndpoint: '/api/webhooks/payments',
      signatureHeader: 'X-Baucha-Signature',
      timestampHeader: 'X-Baucha-Timestamp',
      idempotencyHeader: 'Idempotency-Key',
      secretSource: ENV_PAYMENT_WEBHOOK_SECRET ? 'env' : 'server',
      secretPreview: maskSecretPreview(getWebhookSigningSecret()),
      canRotateSecret: !ENV_PAYMENT_WEBHOOK_SECRET,
    });
  });

  app.post('/api/admin/webhooks/rotate-secret', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    if (ENV_PAYMENT_WEBHOOK_SECRET) {
      res.status(409).json({
        ok: false,
        error: 'PAYMENT_WEBHOOK_SECRET is locked via server environment secrets.',
      });
      return;
    }
    serverManagedWebhookSecret = crypto.randomBytes(32).toString('hex');
    saveOwnerAuthState(claimedPasscodeHash, passcodeLockedUntilEmailOtp, serverManagedWebhookSecret);
    recordAuditLog({
      category: 'webhook',
      action: 'webhook_secret_rotated',
      status: 'ok',
      actor: 'owner_admin',
      message: 'Rotated server payment webhook HMAC signing secret.',
    });
    res.json({
      ok: true,
      secretPreview: maskSecretPreview(serverManagedWebhookSecret),
    });
  });

  app.post('/api/admin/webhooks/test-signed', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const targetOrder = serverState.orders[0];
    const eventType =
      typeof body.eventType === 'string' && body.eventType.trim()
        ? body.eventType.trim()
        : targetOrder
          ? 'payment.completed'
          : 'inventory.restock';
    const samplePayloadObj =
      eventType === 'inventory.restock'
        ? {
            eventId: `test-wh-${Date.now().toString(36)}`,
            eventType: 'inventory.restock',
            inventoryKey: 'free-fire:ff-115',
            codes: ['TEST-PIN-' + crypto.randomBytes(2).toString('hex').toUpperCase()],
          }
        : {
            eventId: `test-wh-${Date.now().toString(36)}`,
            eventType,
            orderNumber:
              typeof body.orderNumber === 'string' && body.orderNumber.trim()
                ? body.orderNumber.trim()
                : String(targetOrder?.orderNumber || 'TEST-NONE'),
            note: '[SIGNED WEBHOOK TEST]',
          };

    const rawBody = JSON.stringify(samplePayloadObj);
    const sig = signWebhookPayload({
      secret: getWebhookSigningSecret(),
      payloadJson: rawBody,
    });

    if (body.dryRun !== false) {
      const check = verifyWebhookRequestSignature({
        secret: getWebhookSigningSecret(),
        rawBody,
        signatureHeader: sig.signature,
        timestampHeader: sig.timestamp,
      });
      recordAuditLog({
        category: 'webhook',
        action: 'webhook_signed_test',
        status: check.valid ? 'ok' : 'error',
        actor: 'owner_admin',
        message: check.valid
          ? `Verified HMAC-SHA256 webhook signature (${sig.deliveryId}).`
          : check.reason,
      });
      res.json({
        ok: check.valid,
        dryRun: true,
        deliveryId: sig.deliveryId,
        timestamp: sig.timestamp,
        signatureHeader: sig.signature,
      });
      return;
    }

    const result = processInboundPaymentWebhookEvent(
      rawBody,
      samplePayloadObj,
      sig.signature,
      sig.timestamp,
      samplePayloadObj.eventId,
      'owner_admin:signed_test'
    );
    res.status(result.statusCode).json(result.body);
  });

  app.get('/api/admin/backups', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const downloadId = typeof req.query.downloadId === 'string' ? req.query.downloadId.trim() : '';
    if (downloadId) {
      const found = serverBackups.find((b) => b.id === downloadId);
      if (!found) {
        res.status(404).json({ ok: false, error: 'Backup snapshot not found.' });
        return;
      }
      res.json({ ok: true, snapshot: found });
      return;
    }
    res.json({
      ok: true,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      migrationHistory: serverState.migrationHistory ?? [],
      backups: serverBackups.map(({ payload: _omit, ...meta }) => meta),
    });
  });

  app.post('/api/admin/backups/create', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 120)
        : 'Manual backup from Developer Mode';
    const snapshot = createBackupSnapshot({
      reason,
      actor: 'owner_admin',
      state: serverState,
      autoVault,
    });
    serverBackups = appendBackupSnapshot(serverBackups, snapshot, 15);
    persistBackups();
    recordAuditLog({
      category: 'backup',
      action: 'backup_created',
      status: 'ok',
      actor: 'owner_admin',
      message: `Created backup ${snapshot.id} (${snapshot.orderCount} order(s), ${snapshot.stockCodeCount} code(s)).`,
    });
    const { payload: _omit, ...meta } = snapshot;
    res.json({ ok: true, backup: meta, schemaVersion: CURRENT_SCHEMA_VERSION });
  });

  const applyRestoredState = (
    restored: Extract<ReturnType<typeof restoreFromBackupSnapshot>, { ok: true }>,
    reasonLabel: string
  ) => {
    // Capture an automatic pre-rollback safety snapshot before overwriting active state
    const safetySnap = createBackupSnapshot({
      reason: `Pre-rollback safety snapshot (${reasonLabel})`,
      actor: 'system_rollback',
      state: serverState,
      autoVault,
    });
    serverBackups = appendBackupSnapshot(serverBackups, safetySnap, 15);

    serverState = {
      ...restored.state,
      version: serverState.version + 1,
      updatedAt: new Date().toISOString(),
    };
    autoVault = restored.autoVault;
    usedEsewaRefs.clear();
    for (const ref of autoVault.usedEsewaRefs) {
      usedEsewaRefs.add(ref);
    }

    persistBackups();
    persistStoreState();
    persistAutoVault();
    recordAuditLog({
      category: 'backup',
      action: 'rollback_executed',
      status: 'ok',
      actor: 'owner_admin',
      message: `Rolled back to snapshot ${restored.snapshotMeta.id} (safety backup ${safetySnap.id} saved).`,
    });
    broadcastUpgradeEvent();
    return safetySnap.id;
  };

  app.post('/api/admin/backups/:id/rollback', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const backupId = String(req.params.id || '').trim();
    const found = serverBackups.find((b) => b.id === backupId);
    if (!found) {
      res.status(404).json({ ok: false, error: 'Backup snapshot not found.' });
      return;
    }
    const restored = restoreFromBackupSnapshot(found);
    if (!restored.ok) {
      res.status(400).json({ ok: false, error: restored.error });
      return;
    }
    const safetyBackupId = applyRestoredState(restored, backupId);
    res.json({
      ok: true,
      restoredId: backupId,
      safetyBackupId,
      version: serverState.version,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    });
  });

  app.post('/api/admin/backups/restore', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const candidate = body.snapshot ?? req.body;
    const restored = restoreFromBackupSnapshot(candidate);
    if (!restored.ok) {
      recordAuditLog({
        category: 'backup',
        action: 'backup_restore_rejected',
        status: 'error',
        actor: 'owner_admin',
        message: restored.error,
      });
      res.status(400).json({ ok: false, error: restored.error });
      return;
    }
    const safetyBackupId = applyRestoredState(restored, `upload:${restored.snapshotMeta.id}`);
    res.json({
      ok: true,
      restoredId: restored.snapshotMeta.id,
      safetyBackupId,
      migratedNotes: restored.migratedNotes,
      version: serverState.version,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    });
  });

  // --- Admin Auth Gate Routes (Strictly Owner Locked) ---
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    res.json({
      envConfigured: Boolean(ENV_ADMIN_PASSCODE),
      hasPasscode: Boolean(ENV_ADMIN_PASSCODE || claimedPasscodeHash),
      passcodeLocked: passcodeLockedUntilEmailOtp,
      emailOtpConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
      ownerEmailMasked: OWNER_EMAIL_MASKED,
      needsClaim: false,
    });
  });

  // Requires verified owner session (Bearer token or verified owner Firebase ID token)
  app.post('/api/admin/claim', async (req: Request, res: Response) => {
    if (ENV_ADMIN_PASSCODE || claimedPasscodeHash) {
      res.status(409).json({
        ok: false,
        error: 'Developer Code is already configured. Unlock with your code, Google owner account, or email verification.',
      });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const token = getBearerToken(req);
    const hasBearer = Boolean(token && verifyAdminToken(token, SESSION_SECRET));
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    const hasOwnerGoogle = idToken ? await verifyOwnerFirebaseIdToken(idToken) : false;

    if (!hasBearer && !hasOwnerGoogle) {
      res.status(403).json({
        ok: false,
        error: `Only the store owner (${BOOTSTRAPPED_ADMIN_EMAIL}) can set the Developer Code.`,
      });
      return;
    }

    const passcode = typeof body.passcode === 'string' ? body.passcode : '';
    const check = isStrongAdminPasscode(passcode);
    if (!check.valid) {
      res.status(400).json({ ok: false, error: check.error });
      return;
    }
    claimedPasscodeHash = hashPasscodeScrypt(passcode);
    passcodeLockedUntilEmailOtp = false;
    saveOwnerAuthState(claimedPasscodeHash, false);
    const nextToken = signAdminToken(SESSION_SECRET);
    res.json({ ok: true, token: nextToken });
  });

  app.post('/api/admin/change-passcode', async (req: Request, res: Response) => {
    if (ENV_ADMIN_PASSCODE) {
      res.status(409).json({
        ok: false,
        error: 'ADMIN_PASSCODE is locked via server environment secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const token = getBearerToken(req);
    const hasBearer = Boolean(token && verifyAdminToken(token, SESSION_SECRET));
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    const hasOwnerGoogle = idToken ? await verifyOwnerFirebaseIdToken(idToken) : false;

    if (!hasBearer && !hasOwnerGoogle) {
      res.status(401).json({
        ok: false,
        error: 'Owner authorization required to set or update the Developer Code.',
      });
      return;
    }

    const newPasscode = typeof body.newPasscode === 'string' ? body.newPasscode : '';
    const check = isStrongAdminPasscode(newPasscode);
    if (!check.valid) {
      res.status(400).json({ ok: false, error: check.error });
      return;
    }

    claimedPasscodeHash = hashPasscodeScrypt(newPasscode);
    passcodeLockedUntilEmailOtp = false;
    saveOwnerAuthState(claimedPasscodeHash, false);
    const nextToken = signAdminToken(SESSION_SECRET);
    res.json({ ok: true, token: nextToken });
  });

  app.post('/api/admin/request-email-code', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkOtpRateLimit(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'Too many verification code requests. Please wait 15 minutes and try again.',
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    activeEmailOtpChallenge = {
      hash: hashPasscodeScrypt(code),
      expiresAt: Date.now() + 10 * 60_000,
      attempts: 0,
    };

    try {
      await sendOwnerOtpEmail(code);
      res.json({
        ok: true,
        message: `6-digit verification code sent to ${OWNER_EMAIL_MASKED}.`,
      });
    } catch (err) {
      activeEmailOtpChallenge = null;
      const isMissingKey = err instanceof Error && err.message === 'EMAIL_NOT_CONFIGURED';
      res.status(isMissingKey ? 503 : 502).json({
        ok: false,
        error: isMissingKey
          ? `Email delivery is not configured (set RESEND_API_KEY in Secrets). Sign in with ${BOOTSTRAPPED_ADMIN_EMAIL} Google Account right above to unlock.`
          : 'Could not send verification email right now. Try Google Sign-In above.',
      });
    }
  });

  app.post('/api/admin/verify-email-code', (req: Request, res: Response) => {
    if (!activeEmailOtpChallenge || Date.now() > activeEmailOtpChallenge.expiresAt) {
      activeEmailOtpChallenge = null;
      res.status(400).json({
        ok: false,
        error: 'Verification code expired or was not requested. Request a new code.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const newPasscode = typeof body.newPasscode === 'string' ? body.newPasscode : '';

    if (activeEmailOtpChallenge.attempts >= 5) {
      activeEmailOtpChallenge = null;
      res.status(429).json({
        ok: false,
        error: 'Too many invalid attempts. Request a fresh verification code.',
      });
      return;
    }

    const valid = /^\d{6}$/.test(code) && verifyPasscodeScrypt(code, activeEmailOtpChallenge.hash);
    if (!valid) {
      activeEmailOtpChallenge.attempts += 1;
      res.status(401).json({
        ok: false,
        error: 'Incorrect 6-digit verification code.',
      });
      return;
    }

    if (newPasscode.trim()) {
      if (ENV_ADMIN_PASSCODE) {
        res.status(409).json({
          ok: false,
          error: 'ADMIN_PASSCODE is locked by server secrets and cannot be overwritten here.',
        });
        return;
      }
      const check = isStrongAdminPasscode(newPasscode);
      if (!check.valid) {
        res.status(400).json({ ok: false, error: check.error });
        return;
      }
      claimedPasscodeHash = hashPasscodeScrypt(newPasscode);
    }

    passcodeLockedUntilEmailOtp = false;
    saveOwnerAuthState(claimedPasscodeHash, false);
    activeEmailOtpChallenge = null;
    const token = signAdminToken(SESSION_SECRET);
    res.json({ ok: true, token });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    if (!ENV_ADMIN_PASSCODE && !claimedPasscodeHash) {
      res.status(403).json({
        ok: false,
        error: `No Developer Code configured yet. Sign in with ${BOOTSTRAPPED_ADMIN_EMAIL} Google Account or verify your owner email below to set your code.`,
      });
      return;
    }

    if (passcodeLockedUntilEmailOtp) {
      res.status(423).json({
        ok: false,
        locked: true,
        requiresEmailOtp: true,
        error: `Developer Code entry is locked after an incorrect attempt. Request and verify the 6-digit code sent to ${OWNER_EMAIL_MASKED} (or sign in as ${BOOTSTRAPPED_ADMIN_EMAIL}) to unlock.`,
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';
    const valid = ENV_ADMIN_PASSCODE
      ? verifyTimingSafeString(passcode, ENV_ADMIN_PASSCODE)
      : claimedPasscodeHash
        ? verifyPasscodeScrypt(passcode, claimedPasscodeHash)
        : false;

    if (!valid) {
      passcodeLockedUntilEmailOtp = true;
      saveOwnerAuthState(claimedPasscodeHash, true);
      res.status(423).json({
        ok: false,
        locked: true,
        requiresEmailOtp: true,
        error: `Wrong Developer Code. Code entry is now locked so nobody can guess again — send a 6-digit code to ${OWNER_EMAIL_MASKED} or sign in with your owner Google Account to unlock.`,
      });
      return;
    }

    const token = signAdminToken(SESSION_SECRET);
    res.json({ ok: true, token });
  });

  app.post('/api/admin/firebase-exchange', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    const verifiedOwner = await verifyOwnerFirebaseIdToken(idToken);
    if (!verifiedOwner) {
      res.status(403).json({
        ok: false,
        error: `Verified store-owner Google account (${BOOTSTRAPPED_ADMIN_EMAIL}) required.`,
      });
      return;
    }
    if (passcodeLockedUntilEmailOtp) {
      passcodeLockedUntilEmailOtp = false;
      saveOwnerAuthState(claimedPasscodeHash, false);
    }
    const token = signAdminToken(SESSION_SECRET);
    res.json({ ok: true, token });
  });

  app.get('/api/admin/verify', (req: Request, res: Response) => {
    const payload = verifyAdminToken(getBearerToken(req), SESSION_SECRET);
    if (!payload) {
      res.status(401).json({ valid: false });
      return;
    }
    res.json({ valid: true, exp: payload.exp });
  });

  // --- Ban Enforcement Routes ---
  app.get('/api/bans/check', (req: Request, res: Response) => {
    const uid = typeof req.query.uid === 'string' ? req.query.uid : '';
    const email = typeof req.query.email === 'string' ? req.query.email : '';
    res.json(checkAccountBan(uid, email));
  });

  app.post('/api/admin/ban', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const uid = typeof body.uid === 'string' ? body.uid.trim().slice(0, 128) : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : '';
    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 200)
        : 'Fake eSewa payment / transaction code abuse.';
    if (!uid && !email) {
      res.status(400).json({ ok: false, error: 'Provide uid or email to ban.' });
      return;
    }
    if (uid) {
      bannedUids.add(uid);
      banReasonByKey.set(`uid:${uid}`, reason);
    }
    if (email) {
      bannedEmails.add(email);
      banReasonByKey.set(`email:${email}`, reason);
    }
    res.json({ ok: true, uid, email, reason });
  });

  app.post('/api/admin/unban', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (uid) {
      bannedUids.delete(uid);
      banReasonByKey.delete(`uid:${uid}`);
    }
    if (email) {
      bannedEmails.delete(email);
      banReasonByKey.delete(`email:${email}`);
    }
    res.json({ ok: true });
  });

  // --- Strict Checkout Validation Route ---
  app.post('/api/checkout/validate', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const commitRef = Boolean(body.commitRef);
    const result = validateCheckoutSubmissionServer(body, {
      bannedUids,
      bannedEmails,
      usedEsewaRefs,
    });

    if (result.banned) {
      res.status(403).json(result);
      return;
    }
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    if (commitRef && result.normalizedRef) {
      usedEsewaRefs.add(result.normalizedRef);
    }
    res.json(result);
  });

  app.post('/api/verify-player-id', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkProofRateLimit(clientIp)) {
      res.status(429).json({
        valid: false,
        error: 'Too many account checks right now. Please wait a minute and try again.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const gameId = typeof body.gameId === 'string' ? body.gameId.trim().slice(0, 64) : '';
    const playerUid = typeof body.playerUid === 'string' ? body.playerUid.trim().slice(0, 64) : '';
    const serverRegion =
      typeof body.serverRegion === 'string' && body.serverRegion.trim()
        ? body.serverRegion.trim().slice(0, 48)
        : 'Global';

    if (!gameId || !playerUid) {
      res.status(400).json({
        valid: false,
        error: 'gameId and playerUid are required for verification.',
      });
      return;
    }

    const localResult = validatePlayerIdentifierLocally(gameId, playerUid, serverRegion);
    if (!localResult.valid) {
      res.json(localResult);
      return;
    }

    if (gameId === 'robux-topup') {
      const handle = normalizeHandle(localResult.trimmedUid);
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        const rbxRes = await fetch('https://users.roblox.com/v1/usernames/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ usernames: [handle], excludeBannedUsers: false }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (rbxRes.ok) {
          const rbxData = (await rbxRes.json()) as {
            data?: Array<{ id: number; name: string; displayName: string }>;
          };
          const matched = rbxData.data?.[0];
          if (!matched) {
            const notFound: PlayerVerificationResult = {
              valid: false,
              mode: 'live_api',
              gameId,
              trimmedUid: handle,
              sourceLabel: 'Roblox Live User API',
              error: `Roblox account "${handle}" was not found. Double-check spelling before checkout.`,
            };
            res.json(notFound);
            return;
          }
          const verified: PlayerVerificationResult = {
            valid: true,
            mode: 'live_api',
            gameId,
            trimmedUid: matched.name,
            displayName:
              matched.displayName && matched.displayName !== matched.name
                ? `${matched.displayName} (@${matched.name})`
                : `@${matched.name}`,
            verifiedRegion: 'Global Roblox',
            accountId: String(matched.id),
            sourceLabel: 'Verified Live via Roblox API',
          };
          res.json(verified);
          return;
        }
      } catch {
        // Fall back gracefully
      }
    }

    if (gameId === 'telegram-premium') {
      const cleanHandle = normalizeHandle(localResult.trimmedUid);
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        const tgRes = await fetch(`https://t.me/${encodeURIComponent(cleanHandle)}`, {
          method: 'GET',
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (tgRes.ok) {
          const html = await tgRes.text();
          const hasTitleDiv = html.includes('class="tgme_page_title"');
          const metaMatch = html.match(/<meta\s+property="og:title"\s+content="([^"]*)"/i);
          const ogTitle = metaMatch?.[1]?.trim() || '';
          if (!hasTitleDiv) {
            const notFound: PlayerVerificationResult = {
              valid: false,
              mode: 'live_api',
              gameId,
              trimmedUid: `@${cleanHandle}`,
              sourceLabel: 'Telegram Public Handle Check',
              error: `Telegram username @${cleanHandle} does not appear to exist. Check spelling or privacy settings.`,
            };
            res.json(notFound);
            return;
          }
          const verified: PlayerVerificationResult = {
            valid: true,
            mode: 'live_api',
            gameId,
            trimmedUid: `@${cleanHandle}`,
            displayName: ogTitle ? `${ogTitle} (@${cleanHandle})` : `@${cleanHandle}`,
            verifiedRegion: 'Global Telegram',
            sourceLabel: 'Verified Live via Telegram Handle Registry',
          };
          res.json(verified);
          return;
        }
      } catch {
        // Fall back to strict Telegram username verification
      }
    }

    const supercellKey = (process.env.SUPERCELL_API_KEY || '').trim();
    if (gameId === 'clash-of-clans' && supercellKey) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        const cocRes = await fetch(
          `https://api.clashofclans.com/v1/players/${encodeURIComponent(localResult.trimmedUid)}`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${supercellKey}` },
            signal: controller.signal,
          }
        );
        clearTimeout(timer);
        if (cocRes.status === 404) {
          res.json({
            valid: false,
            mode: 'live_api',
            gameId,
            trimmedUid: localResult.trimmedUid,
            sourceLabel: 'Supercell Official API',
            error: `Player Tag ${localResult.trimmedUid} was not found in Clash of Clans.`,
          } satisfies PlayerVerificationResult);
          return;
        }
        if (cocRes.ok) {
          const cocData = (await cocRes.json()) as {
            name?: string;
            townHallLevel?: number;
            tag?: string;
          };
          res.json({
            valid: true,
            mode: 'live_api',
            gameId,
            trimmedUid: cocData.tag || localResult.trimmedUid,
            displayName: cocData.name
              ? `${cocData.name} (TH${cocData.townHallLevel ?? '?'})`
              : localResult.trimmedUid,
            verifiedRegion: serverRegion,
            accountId: cocData.tag || localResult.trimmedUid,
            sourceLabel: 'Verified Live via Supercell API',
          } satisfies PlayerVerificationResult);
          return;
        }
      } catch {
        // Graceful fallback
      }
    }

    res.json(localResult);
  });

  app.post('/api/verify-payment-proof', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkProofRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Too many proof verification attempts. Please wait a minute and try again.',
      });
      return;
    }

    const parsed = validatePaymentProofPayload(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured yet. Add your key under Settings > Secrets as GEMINI_API_KEY.',
      });
      return;
    }

    const {
      methodName,
      expectedCurrency,
      expectedAmountDisplay,
      expectedAmountNpr,
      referenceText,
      submittedPhone,
      submittedDate,
      merchantId,
      merchantName,
      imageMimeType,
      imageBase64,
    } = parsed.data;

    if (!imageMimeType || !imageBase64) {
      res.status(400).json({
        error: 'Upload your real eSewa receipt screenshot so numbers, QR receiver, and date can be checked.',
      });
      return;
    }

    try {
      const todayIso = getTodayIsoDateNpt(new Date());
      const promptParts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [
        {
          inlineData: {
            mimeType: imageMimeType,
            data: imageBase64,
          },
        },
        {
          text: [
            `Inspect this Nepal digital payment receipt screenshot for authenticity, numbers, receiver/QR identity, and date.`,
            `Expected payment method: ${methodName}`,
            `Expected currency: ${expectedCurrency}`,
            `Expected display total: ${expectedAmountDisplay}`,
            expectedAmountNpr ? `Expected exact NPR: Rs. ${expectedAmountNpr}` : '',
            `Customer entered Transaction Code: ${referenceText || '(none)'}`,
            `Customer entered eSewa Phone: ${submittedPhone || '(none)'}`,
            `Customer entered Payment Date: ${submittedDate || '(none)'}`,
            `Today's date (Nepal NPT): ${todayIso}`,
            merchantId ? `Store Owner eSewa ID: ${merchantId}` : '',
            merchantName ? `Store Owner Account Name: ${merchantName}` : '',
            `Strict Inspection Rules:`,
            `1. Check if this looks like an authentic, unedited eSewa / Fonepay mobile receipt screenshot. Look closely for edited fonts, pasted numbers, mismatched backgrounds, fake mockups, cropped-out status/dates, or non-payment images. If tampered or non-receipt, set verdict="fake" and list tamperSignals.`,
            `2. Extract extractedTxnId (exact Transaction Code / Reference Code), extractedAmount (exact NPR amount), extractedDate in YYYY-MM-DD format if visible, extractedReceiverId (merchant/receiver phone, ID, or name paid to), and extractedSenderPhone if visible.`,
            `3. Check numbersMatched: true ONLY if extractedTxnId matches customer Transaction Code (if provided) AND extractedAmount matches expected NPR.`,
            `4. Check qrMerchantMatched: true ONLY if the Store Owner eSewa ID or Name matches extractedReceiverId (or true if owner metadata wasn't supplied and receiver looks valid).`,
            `5. Check dateValid: true ONLY if receipt date is visible, matches submittedDate (if provided), and is within 2 days of Today's date (${todayIso}).`,
            `6. Set verdict="real" and verified=true ONLY if receipt is genuine, completed (not pending/failed), and all checks pass. Set verdict="fake" if tampered, wrong receiver, wrong amount, wrong txn code, or too old/future. Otherwise verdict="suspicious".`,
          ]
            .filter(Boolean)
            .join('\n'),
        },
      ];

      const promptConfig = {
        systemInstruction:
          'You are a strict forensic Nepal eSewa payment receipt inspector. Detect edited/fake screenshots, extract numbers, receiver QR/ID, and date accurately, and return strict JSON.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verified: {
              type: Type.BOOLEAN,
              description: 'True only if authentic receipt confirms the expected payment, receiver, and date.',
            },
            verdict: {
              type: Type.STRING,
              description: 'Must be one of: real, suspicious, fake.',
            },
            confidence: {
              type: Type.NUMBER,
              description: 'Confidence score from 0 to 100.',
            },
            detectedProvider: {
              type: Type.STRING,
              description: 'Detected wallet/bank name (e.g. eSewa) or Unknown.',
            },
            extractedAmount: {
              type: Type.STRING,
              description: 'Amount read from the receipt (e.g. Rs. 1,350), or Unknown.',
            },
            extractedTxnId: {
              type: Type.STRING,
              description: 'Exact Transaction / Reference Code read from the proof, or empty string.',
            },
            extractedDate: {
              type: Type.STRING,
              description: 'Receipt payment date normalized to YYYY-MM-DD if visible, or empty string.',
            },
            extractedReceiverId: {
              type: Type.STRING,
              description: 'Receiver name, eSewa ID, or merchant phone shown on receipt, or empty string.',
            },
            extractedSenderPhone: {
              type: Type.STRING,
              description: 'Sender phone or eSewa ID shown on receipt if visible, or empty string.',
            },
            numbersMatched: {
              type: Type.BOOLEAN,
              description: 'True only if transaction code and NPR amount match.',
            },
            qrMerchantMatched: {
              type: Type.BOOLEAN,
              description: 'True only if paid receiver matches store owner eSewa ID/name.',
            },
            dateValid: {
              type: Type.BOOLEAN,
              description: 'True only if receipt date is current (within 2 days) and matches submitted date.',
            },
            tamperSignals: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'List of suspicious/fake signals or mismatches found.',
            },
            summary: {
              type: Type.STRING,
              description: 'Short verification note under 100 characters.',
            },
          },
          required: [
            'verified',
            'verdict',
            'confidence',
            'detectedProvider',
            'extractedAmount',
            'extractedTxnId',
            'extractedDate',
            'extractedReceiverId',
            'extractedSenderPhone',
            'numbersMatched',
            'qrMerchantMatched',
            'dateValid',
            'tamperSignals',
            'summary',
          ],
        },
      };

      let response;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: { parts: promptParts },
            config: promptConfig,
          });
          break;
        } catch (attemptErr) {
          const attemptStatus = parseErrorStatus(attemptErr);
          if (attempt === 0 && attemptStatus >= 500) {
            await new Promise((resolve) => setTimeout(resolve, 600));
            continue;
          }
          throw attemptErr;
        }
      }

      const rawText = (response?.text ?? '{}').trim();
      const rawJson = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
      const parsedResult = JSON.parse(rawJson || '{}') as Partial<PaymentVerificationResult>;
      const audited = evaluateReceiptAudit(parsedResult, {
        expectedTxnRef: referenceText,
        expectedAmountNpr,
        submittedPhone,
        submittedDate,
        merchantId,
        merchantName,
        now: new Date(),
      });

      if (audited.verified && audited.verdict === 'real') {
        const parsedAmount = Number(String(audited.extractedAmount || '').replace(/[^0-9.]/g, ''));
        const tokenAmount =
          typeof expectedAmountNpr === 'number' && expectedAmountNpr > 0
            ? expectedAmountNpr
            : Number.isFinite(parsedAmount) && parsedAmount > 0
              ? parsedAmount
              : 1;
        const tokenRef = referenceText || audited.extractedTxnId || '';
        if (tokenRef) {
          audited.proofToken = signVerifiedProofToken({
            txnRef: tokenRef,
            expectedAmountNpr: tokenAmount,
            merchantId: merchantId || serverState.merchantQr?.merchantId || '',
            secret: SESSION_SECRET,
          });
        }
      }

      res.json(audited);
    } catch (err) {
      const status = parseErrorStatus(err);
      console.error(
        'Server payment proof verification error:',
        status,
        err instanceof Error ? err.name : 'UnknownError'
      );
      if (status === 400 || status === 403) {
        res.status(status).json({
          error:
            'Gemini API key was rejected or invalid. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error:
            'Gemini API rate limit reached for the current key. Please try again shortly or upgrade quota in Settings > Secrets.',
        });
        return;
      }
      res.status(502).json({
        error: 'Could not verify payment proof right now. Please try again or complete manual QR checkout.',
      });
    }
  });

  app.get('/api/admin/seo-audit', (req: Request, res: Response) => {
    if (!requireAdminAuth(req, res)) return;
    const cfg = serverState.storeConfig as Record<string, unknown> | null;
    const brandName =
      typeof cfg?.brandName === 'string' && cfg.brandName.trim()
        ? cfg.brandName.trim()
        : DEFAULT_STORE_CONFIG.brandName;
    const customDomain = normalizeCustomDomainHost(cfg?.customDomain);
    const forwardedProto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
    const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    const requestOrigin = host ? `${forwardedProto}://${host}` : '';
    const canonicalOrigin = resolveCanonicalOrigin({
      customDomain,
      appOrigin: requestOrigin || process.env.APP_URL || '',
    });
    const activeGames = getServerGames();
    const sitemapRoutes = [
      '/',
      '/all-products',
      '/track',
      '/rules',
      ...activeGames.map((g) => `/product/${g.id}`),
    ];
    const brokenLinks: string[] = [];
    for (const g of activeGames) {
      if (!g.id || !g.title || !Array.isArray(g.packages) || g.packages.length === 0) {
        brokenLinks.push(`/product/${g.id || 'missing-id'}`);
      }
      if (g.imageUrl && !g.imageUrl.startsWith('/') && !g.imageUrl.startsWith('https://')) {
        brokenLinks.push(`image:${g.id}`);
      }
    }
    const seoTitle =
      typeof cfg?.seoTitle === 'string' && cfg.seoTitle.trim()
        ? cfg.seoTitle.trim()
        : DEFAULT_STORE_CONFIG.seoTitle || brandName;
    const seoDescription =
      typeof cfg?.seoDescription === 'string' && cfg.seoDescription.trim()
        ? cfg.seoDescription.trim()
        : DEFAULT_STORE_CONFIG.seoDescription || '';
    const seoKeywords =
      typeof cfg?.seoKeywords === 'string' && cfg.seoKeywords.trim()
        ? cfg.seoKeywords.trim()
        : DEFAULT_STORE_CONFIG.seoKeywords || '';
    const googleSiteVerification = normalizeGoogleVerificationToken(cfg?.googleSiteVerification);

    res.json({
      ok: true,
      brandName,
      customDomain,
      canonicalOrigin: canonicalOrigin || requestOrigin,
      sitemapUrl: `${canonicalOrigin || requestOrigin}/sitemap.xml`,
      robotsUrl: `${canonicalOrigin || requestOrigin}/robots.txt`,
      indexedUrlCount: sitemapRoutes.length + 5,
      brokenLinkCount: brokenLinks.length,
      brokenLinks,
      seoTitleLength: seoTitle.length,
      seoDescriptionLength: seoDescription.length,
      hasKeywords: Boolean(seoKeywords),
      googleSearchConsoleReady: Boolean(googleSiteVerification),
    });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const resolveRequestOrigin = (req: Request): string => {
    const forwardedProto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
    const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    const rawOrigin = host ? `${forwardedProto}://${host}` : process.env.APP_URL || '';
    const cfg = serverState.storeConfig as Record<string, unknown> | null;
    return (
      resolveCanonicalOrigin({
        customDomain: typeof cfg?.customDomain === 'string' ? cfg.customDomain : '',
        appOrigin: rawOrigin,
      }) || rawOrigin
    );
  };

  app.get('/robots.txt', (req: Request, res: Response) => {
    const origin = resolveRequestOrigin(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.send(buildRobotsTxt(origin));
  });

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const origin = resolveRequestOrigin(req);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.send(
      buildSitemapXml({
        origin: origin || 'https://bauuchasirnepal.com',
        games: getServerGames(),
        updatedAt: serverState.updatedAt,
      })
    );
  });

  app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
    const cfg = serverState.storeConfig as Record<string, unknown> | null;
    const brandName =
      typeof cfg?.brandName === 'string' && cfg.brandName.trim()
        ? cfg.brandName.trim()
        : DEFAULT_STORE_CONFIG.brandName;
    const seoDesc =
      typeof cfg?.seoDescription === 'string' && cfg.seoDescription.trim()
        ? cfg.seoDescription.trim()
        : DEFAULT_STORE_CONFIG.seoDescription;
    const themeColor =
      typeof cfg?.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.accentColor)
        ? '#060911'
        : '#060911';

    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({
      id: '/',
      name: brandName,
      short_name: brandName === 'BauuchaSirNepal' ? 'BauchaSirNP' : brandName.slice(0, 12),
      description: seoDesc,
      theme_color: themeColor,
      background_color: '#060911',
      display: 'standalone',
      display_override: ['standalone', 'minimal-ui'],
      orientation: 'portrait-primary',
      start_url: '/',
      scope: '/',
      prefer_related_applications: false,
      categories: ['shopping', 'games', 'utilities'],
      shortcuts: [
        {
          name: 'All Products',
          short_name: 'Products',
          url: '/all-products',
          icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
        },
        {
          name: 'Track Order',
          short_name: 'Track',
          url: '/track',
          icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
        },
      ],
      icons: [
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        {
          src: '/pwa-maskable-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    });
  });

  app.get('/google:code.html', (req: Request, res: Response, next) => {
    const cfg = serverState.storeConfig as Record<string, unknown> | null;
    const token = normalizeGoogleVerificationToken(cfg?.googleSiteVerification);
    const requestedFile = `google${String(req.params.code || '')}.html`;
    if (token && token.toLowerCase() === requestedFile.toLowerCase()) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(`google-site-verification: ${token}`);
      return;
    }
    next();
  });

  const renderSsrPage = (req: Request, htmlTemplate: string): string => {
    const cfg = serverState.storeConfig as Record<string, unknown> | null;
    const brandName =
      typeof cfg?.brandName === 'string' && cfg.brandName.trim()
        ? cfg.brandName.trim()
        : DEFAULT_STORE_CONFIG.brandName;
    const supportPhone =
      typeof cfg?.supportPhone === 'string' && cfg.supportPhone.trim()
        ? cfg.supportPhone.trim()
        : DEFAULT_STORE_CONFIG.supportPhone;
    const rawSupportEmail =
      typeof cfg?.supportEmail === 'string' && cfg.supportEmail.trim()
        ? cfg.supportEmail.trim()
        : DEFAULT_STORE_CONFIG.supportEmail;
    const supportEmail = /kuropay|kapilstha6769|support@bauchasirnepal\.com/i.test(rawSupportEmail)
      ? DEFAULT_STORE_CONFIG.supportEmail
      : rawSupportEmail;
    const categoryParam =
      typeof req.query.category === 'string' ? req.query.category : undefined;
    const forwardedProto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
    const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    const appOrigin = host ? `${forwardedProto}://${host}` : process.env.APP_URL || '';

    const seo = buildServerSeoAndCatalogHtml({
      pathname: req.path,
      categoryParam,
      games: getServerGames(),
      brandName,
      supportPhone,
      supportEmail,
      autoDeliveryMap: buildAutoDeliveryMap(autoVault.pinsByKey, autoVault.supplierWebhook),
      appOrigin,
      customDomain: typeof cfg?.customDomain === 'string' ? cfg.customDomain : '',
      seoTitle: typeof cfg?.seoTitle === 'string' ? cfg.seoTitle : undefined,
      seoDescription: typeof cfg?.seoDescription === 'string' ? cfg.seoDescription : undefined,
      seoKeywords: typeof cfg?.seoKeywords === 'string' ? cfg.seoKeywords : undefined,
      googleSiteVerification:
        typeof cfg?.googleSiteVerification === 'string' ? cfg.googleSiteVerification : undefined,
    });
    return injectSsrIntoHtml(htmlTemplate, seo);
  };

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom',
    });
    // HMR is disabled in this environment; keep Vite CSS/module runtime exports
    // and import.meta.hot.send() working via a no-op transport so neither
    // WebSocket errors nor SendBeforeConnectError can occur.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const mod = await vite.transformRequest('/@vite/client');
        if (!mod?.code) {
          next();
          return;
        }
        const safeCode = mod.code.replace(
          /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
          'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(safeCode);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
    app.use(async (req: Request, res: Response, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) {
        next();
        return;
      }
      const ext = path.extname(req.path);
      if (ext && ext !== '.html') {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawTemplate = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const ssrHtml = renderSsrPage(req, transformed);
        res.status(200).set({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
        });
        res.send(ssrHtml);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const distIndex = path.join(distDir, 'index.html');
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.use((req: Request, res: Response, next) => {
      if (req.method !== 'GET') {
        next();
        return;
      }
      const ext = path.extname(req.path);
      if (ext && ext !== '.html') {
        res.status(404).end();
        return;
      }
      if (fs.existsSync(distIndex)) {
        const template = fs.readFileSync(distIndex, 'utf8');
        const ssrHtml = renderSsrPage(req, template);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.send(ssrHtml);
      } else {
        res.status(200).send(
          '<!doctype html><title>BauchaSirNepal</title><h1>BauchaSirNepal is starting up…</h1>'
        );
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
