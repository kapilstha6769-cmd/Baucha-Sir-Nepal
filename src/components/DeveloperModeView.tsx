import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  BellRing,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  DatabaseBackup,
  Download,
  ExternalLink,
  Globe,
  History,
  ImagePlus,
  KeyRound,
  Link2,
  Lock,
  PackageCheck,
  Palette,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  ARTWORK_PRESETS,
  FONT_PAIRING_META,
  HERO_SHOWCASE_IMAGE,
  INITIAL_GAMES,
  STUDIO_THEME_PRESETS,
} from '../data/seedData';
import { LANGUAGE_CATALOG } from '../i18n/translations';
import type {
  AuditLogItem,
  BackupSummaryItem,
  CardAspect,
  CardRadius,
  CurrencyCode,
  FontPairing,
  GameCustomization,
  LanguageCode,
  OrderStatus,
  PaymentCategory,
  SettlementType,
  StoreConfig,
  SupplierWebhookPublicConfig,
  SurfaceStyle,
  TopUpOrder,
  TopUpPackage,
} from '../types/domain';
import {
  buildDoneNoticeText,
  convertFromUsd,
  convertToUsd,
  formatCurrency,
  isItemInStock,
  isPackageAvailable,
  normalizeCustomDomainHost,
  normalizeGoogleVerificationToken,
  resolveMediaSrc,
  sanitizeMediaUrl,
  slugifyId,
  validatePlayerUid,
} from '../utils/commerce';
import { OwnerAuthGate } from './OwnerAuthGate';
import { QrCodeDisplay } from './QrCodeDisplay';

const ACCENT_PRESETS = [
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Crimson', hex: '#DC2626' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Ocean', hex: '#0284C7' },
];

export function DeveloperModeView() {
  const {
    storeConfig,
    updateStoreConfig,
    resetStoreConfig,
    toggleStockItem,
    heroImageSrc,
    localMedia,
    uploadCustomImage,
    importCustomMediaDataUrl,
    updateGameCustomization,
    resetGameCustomization,
    games,
    paymentMethods,
    merchantQr,
    saveMerchantQrConfig,
    addPaymentMethod,
    togglePaymentMethod,
    togglePaymentMethod247,
    updatePaymentMethodQr,
    deletePaymentMethod,
    orders,
    createOrder,
    updateOrderStatus,
    setActiveReceiptOrder,
    bannedAccounts,
    banUserAccount,
    unbanUserAccount,
    language,
    setLanguage,
    t,
    user,
    isAdmin,
    adminToken,
    adminAuthStatus,
    changeAdminPasscode,
    logoutAdmin,
    cloudConnected,
    signIn,
    syncSeedToCloud,
    syncServerPublicState,
    autoDeliveryMap,
    notifications,
    unreadNotificationCount,
    devSoundEnabled,
    setDevSoundEnabled,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
  } = useStore();

  const [qrMerchantIdDraft, setQrMerchantIdDraft] = useState(merchantQr.merchantId);
  const [qrMerchantNameDraft, setQrMerchantNameDraft] = useState(merchantQr.merchantName);
  const [qrPayloadDraft, setQrPayloadDraft] = useState(merchantQr.qrPayload);
  const [qrImageUrlDraft, setQrImageUrlDraft] = useState(merchantQr.qrImageUrl);
  const [qrNoteDraftGlobal, setQrNoteDraftGlobal] = useState(merchantQr.qrNote);
  const qrDirtyRef = useRef(false);
  const [qrSaveStatus, setQrSaveStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [securityDeskMsg, setSecurityDeskMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [banUidDraft, setBanUidDraft] = useState('');
  const [banEmailDraft, setBanEmailDraft] = useState('');
  const [banReasonDraft, setBanReasonDraft] = useState('');

  const [newDevCode, setNewDevCode] = useState('');
  const [confirmDevCode, setConfirmDevCode] = useState('');
  const [devCodeSaving, setDevCodeSaving] = useState(false);
  const [devCodeStatus, setDevCodeStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const [draft, setDraft] = useState<StoreConfig>(storeConfig);
  const [savedNotice, setSavedNotice] = useState(false);
  const [brandingError, setBrandingError] = useState<string | null>(null);
  const dirtyBrandingRef = useRef(false);

  // Payment method creation state (Nepal NPR default, 24/7)
  const [pmName, setPmName] = useState('');
  const [pmCode, setPmCode] = useState('');
  const [pmRegion, setPmRegion] = useState('Nepal · 24/7 Instant');
  const [pmCurrency, setPmCurrency] = useState('NPR');
  const [pmFee, setPmFee] = useState('0');
  const [pmCategory, setPmCategory] = useState<PaymentCategory>('ewallet');
  const [pmSettlement, setPmSettlement] = useState<SettlementType>('instant');
  const [pmAlways247, setPmAlways247] = useState(true);
  const [pmQrUrl, setPmQrUrl] = useState('');
  const [pmQrNote, setPmQrNote] = useState('');
  const [pmError, setPmError] = useState<string | null>(null);
  const [pmListError, setPmListError] = useState<string | null>(null);
  const [editingQrMethodId, setEditingQrMethodId] = useState<string | null>(null);
  const [qrUrlDraft, setQrUrlDraft] = useState('');
  const [qrNoteDraft, setQrNoteDraft] = useState('');

  // Developer Direct Top-Up Dispatch state
  const [dispatchGameId, setDispatchGameId] = useState(games[0]?.id ?? 'free-fire');
  const dispatchGame = useMemo(
    () => games.find((g) => g.id === dispatchGameId) ?? games[0],
    [games, dispatchGameId]
  );
  const [dispatchPkgId, setDispatchPkgId] = useState(dispatchGame?.packages[0]?.id ?? '');
  const [dispatchServer, setDispatchServer] = useState(dispatchGame?.servers[0] ?? 'South Asia');
  const [dispatchUid, setDispatchUid] = useState('');
  const [dispatchBuyerContact, setDispatchBuyerContact] = useState('');
  const [dispatchNote, setDispatchNote] = useState('Top-up completed & sent by developer desk');
  const [dispatchMethodId, setDispatchMethodId] = useState(paymentMethods[0]?.id ?? '');
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [dispatchSuccessMsg, setDispatchSuccessMsg] = useState<string | null>(null);

  // Live Order Queue filter & feedback
  const [orderTab, setOrderTab] = useState<'all' | 'active' | 'delivered' | 'refunded'>('all');
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);

  // Visual studio, per-game customizer & package editor draft state
  const [heroUrlDraft, setHeroUrlDraft] = useState(storeConfig.heroImageUrl);
  const dirtyHeroUrlRef = useRef(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [gameDrafts, setGameDrafts] = useState<Record<string, GameCustomization>>(
    storeConfig.gameCustomizations ?? {}
  );
  const dirtyGameIdsRef = useRef<Set<string>>(new Set());
  const [expandedPkgGameId, setExpandedPkgGameId] = useState<string | null>(null);
  const [selectedPricingGameId, setSelectedPricingGameId] = useState<string>(
    games[0]?.id ?? 'free-fire'
  );
  const [pkgLabelInputs, setPkgLabelInputs] = useState<Record<string, string>>({});
  const [pkgPriceInputs, setPkgPriceInputs] = useState<Record<string, string>>({});
  const [pkgBonusInputs, setPkgBonusInputs] = useState<Record<string, string>>({});
  const [pricingNotice, setPricingNotice] = useState<string | null>(null);
  const [pricingError, setPricingError] = useState<string | null>(null);
  const [savedRowId, setSavedRowId] = useState<string | null>(null);
  const dirtyPkgIdsRef = useRef<Set<string>>(new Set());
  const inFlightPkgSavesRef = useRef<Map<string, string>>(new Map());
  const prevCurrencyRef = useRef<CurrencyCode>(storeConfig.defaultCurrency);
  const [newPackDrafts, setNewPackDrafts] = useState<
    Record<string, { label: string; price: string; units: string; bonus: string; popular: boolean }>
  >({});
  const [cloudStatusMsg, setCloudStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Expanded package stock editor
  const [expandedStockGameId, setExpandedStockGameId] = useState<string | null>(
    games[0]?.id ?? null
  );

  // Zero-Work Auto-TopUp Vault & Supplier API state
  const [vaultGameId, setVaultGameId] = useState<string>(games[0]?.id ?? 'free-fire');
  const vaultGame = useMemo(
    () => games.find((g) => g.id === vaultGameId) ?? games[0],
    [games, vaultGameId]
  );
  const [vaultPkgId, setVaultPkgId] = useState<string>(games[0]?.packages[0]?.id ?? '');
  const [vaultCodesText, setVaultCodesText] = useState('');
  const [vaultLoading, setVaultLoading] = useState(false);
  const [vaultSaving, setVaultSaving] = useState(false);
  const [vaultBanner, setVaultBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [autoAdminState, setAutoAdminState] = useState<{
    geminiConfigured: boolean;
    merchantQrConfigured: boolean;
    stockCounts: Record<string, number>;
    previewsByKey: Record<string, string[]>;
    webhook: SupplierWebhookPublicConfig;
  } | null>(null);
  const [webhookEnabledDraft, setWebhookEnabledDraft] = useState(false);
  const [webhookUrlDraft, setWebhookUrlDraft] = useState('');
  const [webhookTokenDraft, setWebhookTokenDraft] = useState('');
  const [webhookClearTokenDraft, setWebhookClearTokenDraft] = useState(false);
  const [webhookSkuDrafts, setWebhookSkuDrafts] = useState<Record<string, string>>({});

  // Audit Logs, Webhook Signing & Schema Migration / Backup / Rollback state
  const [opsLoading, setOpsLoading] = useState(false);
  const [opsBusy, setOpsBusy] = useState(false);
  const [opsBanner, setOpsBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [auditCategory, setAuditCategory] = useState<'all' | AuditLogItem['category']>('all');
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [idempotencyCount, setIdempotencyCount] = useState(0);
  const [schemaVersion, setSchemaVersion] = useState(3);
  const [migrationHistory, setMigrationHistory] = useState<
    Array<{ fromVersion: number; toVersion: number; migratedAt: string; notes: string[] }>
  >([]);
  const [backupsList, setBackupsList] = useState<BackupSummaryItem[]>([]);
  const [webhookSecurityInfo, setWebhookSecurityInfo] = useState<{
    inboundEndpoint: string;
    signatureHeader: string;
    timestampHeader: string;
    idempotencyHeader: string;
    secretSource: 'env' | 'server';
    secretPreview: string;
    canRotateSecret: boolean;
  } | null>(null);

  // Live Title, Domain, SEO & Google Search Console state
  const [seoSaveStatus, setSeoSaveStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [seoSaving, setSeoSaving] = useState(false);
  const [seoAuditLoading, setSeoAuditLoading] = useState(false);
  const [seoAuditResult, setSeoAuditResult] = useState<{
    canonicalOrigin: string;
    sitemapUrl: string;
    robotsUrl: string;
    indexedUrlCount: number;
    brokenLinks: Array<{ url: string; reason: string }>;
    checks: {
      titleLength: number;
      titleOk: boolean;
      descriptionLength: number;
      descriptionOk: boolean;
      keywordsCount: number;
      keywordsOk: boolean;
      customDomainConfigured: boolean;
      searchConsoleVerified: boolean;
    };
  } | null>(null);

  useEffect(() => {
    setDraft((prev) => (dirtyBrandingRef.current ? prev : storeConfig));
    setHeroUrlDraft((prev) => (dirtyHeroUrlRef.current ? prev : storeConfig.heroImageUrl));
    setGameDrafts((prev) => {
      const cloudCustom = storeConfig.gameCustomizations ?? {};
      if (dirtyGameIdsRef.current.size === 0) return cloudCustom;
      const merged: Record<string, GameCustomization> = { ...cloudCustom };
      for (const dirtyId of dirtyGameIdsRef.current) {
        if (prev[dirtyId]) {
          merged[dirtyId] = prev[dirtyId];
        }
      }
      return merged;
    });
  }, [storeConfig]);

  useEffect(() => {
    if (qrDirtyRef.current) return;
    setQrMerchantIdDraft(merchantQr.merchantId);
    setQrMerchantNameDraft(merchantQr.merchantName);
    setQrPayloadDraft(merchantQr.qrPayload);
    setQrImageUrlDraft(merchantQr.qrImageUrl);
    setQrNoteDraftGlobal(merchantQr.qrNote);
  }, [merchantQr]);

  useEffect(() => {
    const currencyChanged = prevCurrencyRef.current !== storeConfig.defaultCurrency;
    if (currencyChanged) {
      dirtyPkgIdsRef.current.clear();
      prevCurrencyRef.current = storeConfig.defaultCurrency;
    }

    setPkgLabelInputs((prev) => {
      const next: Record<string, string> = {};
      for (const game of games) {
        for (const pkg of game.packages) {
          next[pkg.id] =
            !currencyChanged && dirtyPkgIdsRef.current.has(pkg.id) && prev[pkg.id] !== undefined
              ? prev[pkg.id]
              : pkg.label;
        }
      }
      return next;
    });

    setPkgPriceInputs((prev) => {
      const next: Record<string, string> = {};
      for (const game of games) {
        for (const pkg of game.packages) {
          next[pkg.id] =
            !currencyChanged && dirtyPkgIdsRef.current.has(pkg.id) && prev[pkg.id] !== undefined
              ? prev[pkg.id]
              : String(convertFromUsd(pkg.priceUsd, storeConfig.defaultCurrency));
        }
      }
      return next;
    });

    setPkgBonusInputs((prev) => {
      const next: Record<string, string> = {};
      for (const game of games) {
        for (const pkg of game.packages) {
          next[pkg.id] =
            !currencyChanged && dirtyPkgIdsRef.current.has(pkg.id) && prev[pkg.id] !== undefined
              ? prev[pkg.id]
              : String(pkg.bonusAmount);
        }
      }
      return next;
    });
  }, [games, storeConfig.defaultCurrency]);

  useEffect(() => {
    if (!dispatchGame) return;
    setDispatchPkgId(dispatchGame.packages[0]?.id ?? '');
    setDispatchServer(dispatchGame.servers[0] ?? 'South Asia');
  }, [dispatchGame]);

  useEffect(() => {
    if (paymentMethods.length > 0 && !paymentMethods.some((m) => m.id === dispatchMethodId)) {
      setDispatchMethodId(paymentMethods[0].id);
    }
  }, [paymentMethods, dispatchMethodId]);

  useEffect(() => {
    if (!vaultGame) return;
    if (!vaultGame.packages.some((p) => p.id === vaultPkgId)) {
      setVaultPkgId(vaultGame.packages[0]?.id ?? '');
    }
  }, [vaultGame, vaultPkgId]);

  const fetchAdminAutoFulfillment = React.useCallback(async () => {
    if (!adminToken) return;
    setVaultLoading(true);
    try {
      const res = await fetch('/api/admin/auto-fulfillment', {
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not load Auto-TopUp Vault settings.');
      }
      setAutoAdminState({
        geminiConfigured: Boolean(data.geminiConfigured),
        merchantQrConfigured: Boolean(data.merchantQrConfigured),
        stockCounts: (data.stockCounts && typeof data.stockCounts === 'object' ? data.stockCounts : {}) as Record<
          string,
          number
        >,
        previewsByKey: (data.previewsByKey && typeof data.previewsByKey === 'object'
          ? data.previewsByKey
          : {}) as Record<string, string[]>,
        webhook: {
          enabled: Boolean(data.webhook?.enabled),
          url: String(data.webhook?.url || ''),
          hasAuthToken: Boolean(data.webhook?.hasAuthToken),
          skuByKey: (data.webhook?.skuByKey && typeof data.webhook.skuByKey === 'object'
            ? data.webhook.skuByKey
            : {}) as Record<string, string>,
        },
      });
      setWebhookEnabledDraft(Boolean(data.webhook?.enabled));
      setWebhookUrlDraft(String(data.webhook?.url || ''));
      setWebhookSkuDrafts(
        (data.webhook?.skuByKey && typeof data.webhook.skuByKey === 'object'
          ? data.webhook.skuByKey
          : {}) as Record<string, string>
      );
    } catch (err) {
      setVaultBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load Auto-TopUp Vault.',
      });
    } finally {
      setVaultLoading(false);
    }
  }, [adminToken]);

  const fetchAdminOpsSecurity = React.useCallback(
    async (categoryFilter: 'all' | AuditLogItem['category'] = auditCategory) => {
      if (!adminToken) return;
      setOpsLoading(true);
      try {
        const headers = { Authorization: `Bearer ${adminToken}` };
        const [logsRes, whRes, bkpRes] = await Promise.all([
          fetch(`/api/admin/audit-logs?category=${encodeURIComponent(categoryFilter)}&limit=60`, {
            headers,
          }),
          fetch('/api/admin/webhooks/config', { headers }),
          fetch('/api/admin/backups', { headers }),
        ]);
        const [logsData, whData, bkpData] = await Promise.all([
          logsRes.json().catch(() => ({})),
          whRes.json().catch(() => ({})),
          bkpRes.json().catch(() => ({})),
        ]);
        if (logsRes.ok && logsData.ok) {
          setAuditLogs(Array.isArray(logsData.logs) ? logsData.logs : []);
          setIdempotencyCount(Number(logsData.idempotencyCount || 0));
          if (typeof logsData.schemaVersion === 'number') setSchemaVersion(logsData.schemaVersion);
        }
        if (whRes.ok && whData.ok) {
          setWebhookSecurityInfo({
            inboundEndpoint: String(whData.inboundEndpoint || '/api/webhooks/payments'),
            signatureHeader: String(whData.signatureHeader || 'X-Baucha-Signature'),
            timestampHeader: String(whData.timestampHeader || 'X-Baucha-Timestamp'),
            idempotencyHeader: String(whData.idempotencyHeader || 'Idempotency-Key'),
            secretSource: whData.secretSource === 'env' ? 'env' : 'server',
            secretPreview: String(whData.secretPreview || 'whsec_****'),
            canRotateSecret: Boolean(whData.canRotateSecret),
          });
        }
        if (bkpRes.ok && bkpData.ok) {
          setBackupsList(Array.isArray(bkpData.backups) ? bkpData.backups : []);
          setMigrationHistory(
            Array.isArray(bkpData.migrationHistory) ? bkpData.migrationHistory : []
          );
          if (typeof bkpData.schemaVersion === 'number') setSchemaVersion(bkpData.schemaVersion);
        }
      } catch (err) {
        setOpsBanner({
          type: 'err',
          text: err instanceof Error ? err.message : 'Failed to load logs and backups.',
        });
      } finally {
        setOpsLoading(false);
      }
    },
    [adminToken, auditCategory]
  );

  useEffect(() => {
    if (adminToken) {
      void fetchAdminAutoFulfillment();
      void fetchAdminOpsSecurity();
    }
  }, [adminToken, fetchAdminAutoFulfillment, fetchAdminOpsSecurity]);

  const handleVaultPinsAction = async (action: 'add' | 'clear') => {
    if (!adminToken || !vaultGame || !vaultPkgId) return;
    const key = `${vaultGame.id}:${vaultPkgId}`;
    setVaultBanner(null);
    setVaultSaving(true);
    try {
      const res = await fetch('/api/admin/auto-fulfillment/pins', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          key,
          action,
          codesText: action === 'add' ? vaultCodesText : '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not update Auto-TopUp Vault codes.');
      }
      if (action === 'add') {
        setVaultCodesText('');
      }
      await Promise.all([fetchAdminAutoFulfillment(), syncServerPublicState()]);
      setVaultBanner({
        type: 'ok',
        text:
          action === 'clear'
            ? `Cleared all stocked codes for ${key}.`
            : `Vault updated: ${data.stockCount ?? 0} auto-delivery code(s) ready for ${key}.`,
      });
    } catch (err) {
      setVaultBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update vault stock.',
      });
    } finally {
      setVaultSaving(false);
    }
  };

  const handleSaveSupplierWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setVaultBanner(null);
    setVaultSaving(true);
    try {
      const res = await fetch('/api/admin/auto-fulfillment/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          enabled: webhookEnabledDraft,
          url: webhookUrlDraft.trim(),
          authToken: webhookTokenDraft.trim(),
          clearAuthToken: webhookClearTokenDraft,
          skuByKey: webhookSkuDrafts,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not save Supplier API settings.');
      }
      setWebhookTokenDraft('');
      setWebhookClearTokenDraft(false);
      await Promise.all([fetchAdminAutoFulfillment(), syncServerPublicState()]);
      setVaultBanner({
        type: 'ok',
        text: data.webhook?.enabled
          ? 'Supplier Direct-UID API enabled & synced live.'
          : 'Supplier API settings saved (webhook disabled).',
      });
    } catch (err) {
      setVaultBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save Supplier API settings.',
      });
    } finally {
      setVaultSaving(false);
    }
  };

  const filteredOrders = useMemo(() => {
    if (orderTab === 'active') {
      return orders.filter((o) => o.status === 'pending' || o.status === 'processing');
    }
    if (orderTab === 'delivered') return orders.filter((o) => o.status === 'delivered');
    if (orderTab === 'refunded') return orders.filter((o) => o.status === 'refunded');
    return orders;
  }, [orders, orderTab]);

  const compressQrFileToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/')) {
        reject(new Error('Please select a valid PNG, JPEG, or WebP QR image.'));
        return;
      }
      if (file.size > 6_000_000) {
        reject(new Error('QR image must be under 6 MB.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read the QR image file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Unsupported QR image format.'));
        img.onload = () => {
          const maxDim = 480;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(120, Math.round(img.width * scale));
          canvas.height = Math.max(120, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Browser canvas is unavailable.'));
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const qualities = [0.85, 0.72, 0.6, 0.48];
          for (const q of qualities) {
            const out = canvas.toDataURL('image/jpeg', q);
            if (out.length <= 195_000) {
              resolve(out);
              return;
            }
          }
          reject(new Error('QR image is still too detailed after compression. Try a cropped QR photo.'));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });

  const handleSaveMerchantQr = async (e: React.FormEvent) => {
    e.preventDefault();
    setQrSaveStatus(null);
    if (!qrImageUrlDraft.trim()) {
      setQrSaveStatus({
        type: 'err',
        text: 'Upload your real eSewa QR image (or paste an HTTPS QR image URL) before publishing.',
      });
      return;
    }
    try {
      qrDirtyRef.current = false;
      await saveMerchantQrConfig({
        merchantId: qrMerchantIdDraft,
        merchantName: qrMerchantNameDraft,
        qrPayload: qrPayloadDraft,
        qrImageUrl: qrImageUrlDraft,
        qrNote: qrNoteDraftGlobal,
      });
      setQrSaveStatus({
        type: 'ok',
        text: 'Your eSewa QR is now published live to all customer checkouts.',
      });
      window.setTimeout(() => setQrSaveStatus(null), 3500);
    } catch (err) {
      setQrSaveStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not publish eSewa QR.',
      });
    }
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    setBrandingError(null);
    if (!draft.brandName.trim()) {
      setBrandingError('Store brand name is required.');
      return;
    }
    if (draft.supportPhone.trim().length < 3 || draft.supportEmail.trim().length < 3) {
      setBrandingError('Support phone and email must each be at least 3 characters.');
      return;
    }
    try {
      dirtyBrandingRef.current = false;
      await updateStoreConfig({
        brandName: draft.brandName,
        supportPhone: draft.supportPhone,
        supportEmail: draft.supportEmail,
        heroBadge: draft.heroBadge,
        heroCaption: draft.heroCaption,
        promoNotice: draft.promoNotice,
        heroHeadline: draft.heroHeadline,
        heroSubheadline: draft.heroSubheadline,
        themeMode: draft.themeMode,
        defaultCurrency: draft.defaultCurrency,
        accentColor: draft.accentColor,
        cardRadius: draft.cardRadius,
        showBonusRates: draft.showBonusRates,
        customDomain: normalizeCustomDomainHost(draft.customDomain ?? ''),
        seoTitle: draft.seoTitle ?? '',
        seoDescription: draft.seoDescription ?? '',
        seoKeywords: draft.seoKeywords ?? '',
        googleSiteVerification: normalizeGoogleVerificationToken(
          draft.googleSiteVerification ?? ''
        ),
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      console.error('Failed to save branding:', err);
      setBrandingError('Could not save store branding to cloud. Please try again.');
    }
  };

  const handleToggleEnabledLanguage = async (code: LanguageCode) => {
    const exists = draft.enabledLanguages.includes(code);
    let nextList: LanguageCode[];
    if (exists) {
      if (draft.enabledLanguages.length <= 1) return;
      nextList = draft.enabledLanguages.filter((c) => c !== code);
    } else {
      nextList = [...draft.enabledLanguages, code];
    }
    const prevList = draft.enabledLanguages;
    setDraft((prev) => ({ ...prev, enabledLanguages: nextList }));
    try {
      await updateStoreConfig({ enabledLanguages: nextList });
    } catch (err) {
      console.error('Failed to update enabled languages:', err);
      setDraft((prev) => ({ ...prev, enabledLanguages: prevList }));
    }
  };

  const handleAddMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pmName.trim().length < 2 || pmRegion.trim().length < 2) {
      setPmError('Gateway name and supported region must each be at least 2 characters.');
      return;
    }
    if (pmCurrency.trim().length < 3) {
      setPmError('Currency code must be at least 3 characters (e.g. NPR, USD).');
      return;
    }
    setPmError(null);
    try {
      await addPaymentMethod({
        name: pmName,
        code: pmCode.trim().length >= 2 ? pmCode : pmName,
        region: pmRegion,
        currency: pmCurrency,
        feePercent: Number(pmFee),
        category: pmCategory,
        settlementType: pmSettlement,
        alwaysOnline: pmAlways247,
        qrCodeUrl: pmQrUrl,
        qrNote: pmQrNote,
      });
      setPmName('');
      setPmCode('');
      setPmRegion('Nepal · 24/7 Instant');
      setPmCurrency('NPR');
      setPmFee('0');
      setPmAlways247(true);
      setPmQrUrl('');
      setPmQrNote('');
    } catch (err) {
      console.error('Failed to add payment method:', err);
      setPmError('Could not save payment gateway. Check fields and cloud connection.');
    }
  };

  const handleCopyDone = async (order: TopUpOrder) => {
    const text = buildDoneNoticeText(order, storeConfig.brandName, storeConfig.supportPhone);
    try {
      await navigator.clipboard.writeText(text);
    } catch {}
    setCopiedOrderId(order.id);
    window.setTimeout(() => setCopiedOrderId(null), 2000);
  };

  const handleOrderAction = async (
    order: TopUpOrder,
    nextStatus: OrderStatus,
    note: string
  ) => {
    setOrderError(null);
    try {
      await updateOrderStatus(order.id, nextStatus, note);
      if (nextStatus === 'delivered') {
        await handleCopyDone({ ...order, status: 'delivered', fulfillmentNote: note });
      }
    } catch (err) {
      console.error('Failed to update order status:', err);
      setOrderError(
        nextStatus === 'refunded'
          ? 'Could not refund order in cloud storage (store admin permission required).'
          : 'Could not update order status in cloud storage.'
      );
    }
  };

  const handleDirectTopUpDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchGame) return;
    const pkg =
      dispatchGame.packages.find((p) => p.id === dispatchPkgId) ?? dispatchGame.packages[0];
    const method =
      paymentMethods.find((m) => m.id === dispatchMethodId) ?? paymentMethods[0];
    if (!pkg || !method) return;

    const uidCheck = validatePlayerUid(dispatchUid, dispatchGame.uidPattern);
    if (!uidCheck.valid) {
      setDispatchError(`Enter a valid ${dispatchGame.uidLabel} (${dispatchGame.uidHint}).`);
      return;
    }
    setDispatchError(null);

    try {
      const created = await createOrder({
        game: dispatchGame,
        pkg,
        playerUid: uidCheck.trimmed,
        serverRegion: dispatchServer,
        paymentMethod: method,
        buyerEmail: dispatchBuyerContact,
        confirmed: true,
        banPolicyAccepted: true,
        skipServerValidation: true,
        initialStatus: 'delivered',
        fulfillmentNote: dispatchNote || 'Top-up completed & sent by developer desk',
      });

      setDispatchUid('');
      setDispatchSuccessMsg(
        `Done! Order ${created.orderNumber} (${created.gameTitle} · ${created.packageLabel}) marked delivered for ${created.playerUid}.`
      );
      window.setTimeout(() => setDispatchSuccessMsg(null), 5000);
    } catch (err) {
      console.error('Direct top-up dispatch failed:', err);
      setDispatchError('Could not dispatch top-up order to cloud storage.');
    }
  };

  const showStudioNotice = (msg: string) => {
    setMediaError(null);
    setMediaNotice(msg);
    window.setTimeout(() => setMediaNotice(null), 2800);
  };

  const handleApplyStudioPreset = async (presetId: string) => {
    const preset = STUDIO_THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const patch = {
      themeMode: preset.themeMode,
      accentColor: preset.accentColor,
      cardRadius: preset.cardRadius,
      fontPairing: preset.fontPairing,
      surfaceStyle: preset.surfaceStyle,
      cardAspect: preset.cardAspect,
      heroImageUrl: preset.heroImageUrl,
    };
    dirtyHeroUrlRef.current = false;
    setDraft((prev) => ({ ...prev, ...patch }));
    setHeroUrlDraft(preset.heroImageUrl);
    try {
      await updateStoreConfig(patch);
      showStudioNotice(`Applied "${preset.name}" studio theme.`);
    } catch (err) {
      console.error('Failed to apply studio preset:', err);
      setMediaError('Could not save studio preset to cloud storage.');
    }
  };

  const handleApplyHeroUrl = async (rawUrl?: string) => {
    const trimmedRaw = (rawUrl ?? heroUrlDraft).trim();
    try {
      let candidate: string;
      if (trimmedRaw.startsWith('data:image/')) {
        candidate = await importCustomMediaDataUrl('hero', trimmedRaw);
      } else {
        candidate = sanitizeMediaUrl(trimmedRaw, HERO_SHOWCASE_IMAGE);
      }
      dirtyHeroUrlRef.current = false;
      setHeroUrlDraft(candidate);
      setDraft((prev) => ({ ...prev, heroImageUrl: candidate }));
      await updateStoreConfig({ heroImageUrl: candidate });
      showStudioNotice('Hero showcase artwork synced for web & app.');
    } catch (err) {
      console.error('Failed to update hero URL:', err);
      setMediaError(err instanceof Error ? err.message : 'Could not save hero image URL.');
    }
  };

  const handleHeroFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const token = await uploadCustomImage('hero', file);
      dirtyHeroUrlRef.current = false;
      setHeroUrlDraft(token);
      setDraft((prev) => ({ ...prev, heroImageUrl: token }));
      await updateStoreConfig({ heroImageUrl: token });
      showStudioNotice('Uploaded custom hero image for web & app.');
    } catch (err) {
      console.error('Hero image upload failed:', err);
      setMediaError(err instanceof Error ? err.message : 'Failed to upload hero image.');
    }
  };

  const handleGameFileUpload = async (
    gameId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const token = await uploadCustomImage(`card-${gameId}`, file);
      dirtyGameIdsRef.current.delete(gameId);
      setGameDrafts((prev) => ({
        ...prev,
        [gameId]: { ...(prev[gameId] ?? {}), imageUrl: token },
      }));
      await updateGameCustomization(gameId, (current) => ({
        ...current,
        imageUrl: token,
      }));
      showStudioNotice('Uploaded custom game card image for web & app.');
    } catch (err) {
      console.error('Game card upload failed:', err);
      setMediaError(err instanceof Error ? err.message : 'Failed to upload game image.');
    }
  };

  const handleCommitGameDraft = async (gameId: string, patch?: GameCustomization) => {
    const merged = { ...(gameDrafts[gameId] ?? {}), ...(patch ?? {}) };
    dirtyGameIdsRef.current.delete(gameId);
    try {
      if (typeof merged.imageUrl === 'string' && merged.imageUrl.trim().startsWith('data:image/')) {
        merged.imageUrl = await importCustomMediaDataUrl(`card-${gameId}`, merged.imageUrl.trim());
      }
      setGameDrafts((prev) => ({ ...prev, [gameId]: merged }));
      await updateGameCustomization(gameId, (current) => ({
        ...current,
        ...merged,
      }));
      showStudioNotice('Game card details saved for web & app.');
    } catch (err) {
      console.error('Failed to save game customization:', err);
      setMediaError(err instanceof Error ? err.message : 'Could not save game card settings to cloud.');
    }
  };

  const showPricingStatus = (msg: string) => {
    setPricingError(null);
    setPricingNotice(msg);
    window.setTimeout(() => setPricingNotice(null), 3200);
  };

  const parsePriceInput = (raw: string | number | undefined): number => {
    const cleaned = String(raw ?? '')
      .replace(/,/g, '')
      .trim();
    return Number(cleaned);
  };

  const handleUpdatePackagePrice = async (
    gameId: string,
    pkg: TopUpPackage,
    rawPrice: string | number,
    newLabel?: string,
    newBonusAmount?: number
  ) => {
    const numericPrice = parsePriceInput(rawPrice);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setPricingError(`Enter a valid price greater than 0 for "${pkg.label}".`);
      return;
    }

    const cleanUsd = convertToUsd(numericPrice, storeConfig.defaultCurrency);
    const cleanLabel = newLabel?.trim() ? newLabel.trim().slice(0, 100) : pkg.label;
    const cleanBonus =
      typeof newBonusAmount === 'number' && Number.isFinite(newBonusAmount)
        ? Math.max(0, Math.round(newBonusAmount))
        : pkg.bonusAmount;
    const saveSig = `${cleanUsd}|${cleanLabel}|${cleanBonus}`;

    if (inFlightPkgSavesRef.current.get(pkg.id) === saveSig) {
      return;
    }
    inFlightPkgSavesRef.current.set(pkg.id, saveSig);

    try {
      await updateGameCustomization(gameId, (current) => ({
        ...current,
        packageOverrides: {
          ...(current.packageOverrides ?? {}),
          [pkg.id]: {
            ...(current.packageOverrides?.[pkg.id] ?? {}),
            priceUsd: cleanUsd,
            ...(newLabel && newLabel.trim() ? { label: cleanLabel } : {}),
            ...(typeof newBonusAmount === 'number' && Number.isFinite(newBonusAmount)
              ? { bonusAmount: cleanBonus }
              : {}),
          },
        },
      }));
      dirtyPkgIdsRef.current.delete(pkg.id);
      setSavedRowId(pkg.id);
      window.setTimeout(() => setSavedRowId((cur) => (cur === pkg.id ? null : cur)), 2400);
      showPricingStatus(
        `Saved "${cleanLabel}" at ${formatCurrency(cleanUsd, storeConfig.defaultCurrency)}`
      );
      showStudioNotice(`Updated ${cleanLabel} price.`);
    } catch (err) {
      console.error('Failed to save package price:', err);
      setPricingError('Could not sync price to cloud storage. Check connection and try again.');
    } finally {
      if (inFlightPkgSavesRef.current.get(pkg.id) === saveSig) {
        inFlightPkgSavesRef.current.delete(pkg.id);
      }
    }
  };

  const handleSaveAllPackagesForGame = async (gameId: string) => {
    const targetGame = games.find((g) => g.id === gameId);
    if (!targetGame) return;

    const batchOverrides: Record<string, Partial<TopUpPackage>> = {};
    for (const pkg of targetGame.packages) {
      const priceNum = parsePriceInput(pkgPriceInputs[pkg.id]);
      const bonusNum = Number(pkgBonusInputs[pkg.id]);
      const labelText = (pkgLabelInputs[pkg.id] ?? pkg.label).trim().slice(0, 100);
      const validPrice =
        Number.isFinite(priceNum) && priceNum > 0
          ? convertToUsd(priceNum, storeConfig.defaultCurrency)
          : pkg.priceUsd;
      const validBonus =
        Number.isFinite(bonusNum) && bonusNum >= 0 ? Math.round(bonusNum) : pkg.bonusAmount;
      batchOverrides[pkg.id] = {
        priceUsd: validPrice,
        label: labelText || pkg.label,
        bonusAmount: validBonus,
      };
      dirtyPkgIdsRef.current.delete(pkg.id);
    }

    try {
      await updateGameCustomization(gameId, (current) => {
        const nextOverrides = { ...(current.packageOverrides ?? {}) };
        for (const [pkgId, patch] of Object.entries(batchOverrides)) {
          nextOverrides[pkgId] = {
            ...(nextOverrides[pkgId] ?? {}),
            ...patch,
          };
        }
        return {
          ...current,
          packageOverrides: nextOverrides,
        };
      });
      showPricingStatus(`Saved all ${targetGame.packages.length} package prices for ${targetGame.title}.`);
    } catch (err) {
      console.error('Failed to save all packages:', err);
      setPricingError('Could not save prices to cloud storage. Please try again.');
    }
  };

  const handleAddGamePackage = async (gameId: string) => {
    const form = newPackDrafts[gameId] ?? {
      label: '',
      price: '250',
      units: '1',
      bonus: '0',
      popular: false,
    };
    const label = form.label.trim();
    if (!label) {
      setPricingError('Enter a name for the new top-up pack or pass.');
      return;
    }
    const priceNum = Math.max(0.01, parsePriceInput(form.price) || 1);
    const unitsNum = Math.max(1, Math.round(Number(form.units) || 1));
    const bonusNum = Math.max(0, Math.round(Number(form.bonus) || 0));
    const newPkg: TopUpPackage = {
      id: slugifyId(`pkg-${gameId}-${Date.now().toString(36)}`),
      label: label.slice(0, 100),
      currencyAmount: unitsNum,
      bonusAmount: bonusNum,
      priceUsd: convertToUsd(priceNum, storeConfig.defaultCurrency),
      popular: form.popular,
    };
    try {
      await updateGameCustomization(gameId, (current) => ({
        ...current,
        addedPackages: [...(current.addedPackages ?? []), newPkg],
      }));
      setNewPackDrafts((prev) => ({
        ...prev,
        [gameId]: { label: '', price: form.price, units: '1', bonus: '0', popular: false },
      }));
      showPricingStatus(`Added "${newPkg.label}" to game packages.`);
      showStudioNotice(`Added "${newPkg.label}" to game packages.`);
    } catch (err) {
      console.error('Failed to add package:', err);
      setPricingError('Could not add new package to cloud storage.');
    }
  };

  const handleRemoveGamePackage = async (gameId: string, pkgId: string) => {
    try {
      dirtyPkgIdsRef.current.delete(pkgId);
      await updateGameCustomization(gameId, (current) => {
        const isAdded = (current.addedPackages ?? []).some((p) => p.id === pkgId);
        if (isAdded) {
          return {
            ...current,
            addedPackages: (current.addedPackages ?? []).filter((p) => p.id !== pkgId),
          };
        }
        return {
          ...current,
          removedPackageIds: Array.from(new Set([...(current.removedPackageIds ?? []), pkgId])),
        };
      });
      showPricingStatus('Removed top-up package.');
      showStudioNotice('Removed top-up package.');
    } catch (err) {
      console.error('Failed to remove package:', err);
      setPricingError('Could not remove package.');
    }
  };

  const handleRestoreGamePackages = async (gameId: string) => {
    try {
      await updateGameCustomization(gameId, (current) => ({
        ...current,
        removedPackageIds: [],
      }));
      showPricingStatus('Restored default top-up packages.');
      showStudioNotice('Restored default top-up packages.');
    } catch (err) {
      console.error('Failed to restore packages:', err);
      setPricingError('Could not restore default packages.');
    }
  };

  const handleResetGamePrices = async (gameId: string) => {
    const targetGame = games.find((g) => g.id === gameId);
    if (targetGame) {
      for (const p of targetGame.packages) {
        dirtyPkgIdsRef.current.delete(p.id);
      }
    }
    try {
      await updateGameCustomization(gameId, (current) => ({
        ...current,
        packageOverrides: {},
        removedPackageIds: [],
      }));
      showPricingStatus('Reset package prices & packs to defaults.');
    } catch (err) {
      console.error('Failed to reset game prices:', err);
      setPricingError('Could not reset prices.');
    }
  };

  return (
    <OwnerAuthGate
      title="Owner Developer Desk"
      subtitle="Protected owner workspace. Sign in with the store owner Google account or unlock with your server-verified Admin Passcode."
    >
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            {t.developer.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t.developer.subtitle}
          </p>
        </div>

        {adminToken && !isAdmin ? (
          <button
            type="button"
            data-testid="dev-lock-session-btn"
            onClick={() => logoutAdmin()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Lock Admin Session</span>
          </button>
        ) : null}
      </div>

      {/* Live Web Cloud Sync Status Bar (cross-container sync between Dev & Published Live Web) */}
      <div
        data-testid="dev-live-cloud-banner"
        className={`border p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          isAdmin && user
            ? 'border-emerald-300/70 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/20'
            : 'border-amber-300/80 dark:border-amber-700/80 bg-amber-50/70 dark:bg-amber-950/20'
        }`}
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Cloud
              className={`w-4 h-4 shrink-0 ${
                isAdmin && user ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
              }`}
              aria-hidden="true"
            />
            <span>
              {isAdmin && user
                ? `Live Web Cloud Sync Active (${user.email})`
                : 'Connect Google Account (bauchasir1@gmail.com) for Live Web Sync'}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {isAdmin && user
              ? 'Every price change, uploaded image, branding update, and SEO setting automatically updates your preview, real published website, and installed app live.'
              : 'You are unlocked locally with your Developer Code. Connect bauchasir1@gmail.com once so all edited prices, uploaded photos, and SEO settings push directly to both the live website and installed app.'}
          </p>
          {cloudStatusMsg ? (
            <p
              role={cloudStatusMsg.type === 'err' ? 'alert' : 'status'}
              className={`text-xs font-semibold pt-0.5 ${
                cloudStatusMsg.type === 'err'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {cloudStatusMsg.text}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && user ? (
            <button
              type="button"
              data-testid="dev-push-all-live-btn"
              onClick={async () => {
                setCloudStatusMsg(null);
                try {
                  await syncSeedToCloud();
                  await syncServerPublicState();
                  setCloudStatusMsg({
                    type: 'ok',
                    text: 'All edited prices, uploaded images, QR & SEO synced live!',
                  });
                  window.setTimeout(() => setCloudStatusMsg(null), 4500);
                } catch (err) {
                  console.error('Push all live failed:', err);
                  setCloudStatusMsg({
                    type: 'err',
                    text: 'Could not push all edits live. Check connection and try again.',
                  });
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
              style={{ backgroundColor: storeConfig.accentColor }}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Push All Prices &amp; Images Live Now</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="dev-connect-google-sync-btn"
              onClick={() => void signIn()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
              style={{ backgroundColor: storeConfig.accentColor }}
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Connect bauchasir1@gmail.com</span>
            </button>
          )}
        </div>
      </div>

      {/* Real-Time Client Top-Up Purchase Notifications */}
      <div
        data-testid="dev-notifications-panel"
        className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-4"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <BellRing
              className="w-5 h-5 shrink-0"
              style={{ color: storeConfig.accentColor }}
              aria-hidden="true"
            />
            <div>
              <h2 className="text-base font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                <span>Client Top-Up Notifications</span>
                {unreadNotificationCount > 0 ? (
                  <span
                    data-testid="dev-panel-unread-count"
                    className="font-mono tabular-nums text-xs font-bold text-rose-600 dark:text-rose-400"
                  >
                    {unreadNotificationCount} unread
                  </span>
                ) : (
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    All caught up
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time alerts whenever a client buys diamonds, UC, Robux, vouchers, or memberships.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="dev-sound-toggle"
              onClick={() => setDevSoundEnabled(!devSoundEnabled)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {devSoundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              )}
              <span>{devSoundEnabled ? 'Sound On' : 'Muted'}</span>
            </button>

            {unreadNotificationCount > 0 ? (
              <button
                type="button"
                data-testid="dev-mark-all-read-btn"
                onClick={() => markAllNotificationsRead()}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Mark All Read
              </button>
            ) : null}

            {notifications.length > 0 ? (
              <button
                type="button"
                data-testid="dev-clear-notifs-btn"
                onClick={() => clearNotifications()}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>

        {notifications.length === 0 ? (
          <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
            No client purchases yet in this session. New top-up orders appear here immediately with sound chime & receipt inspection.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto pr-1">
            {notifications.slice(0, 20).map((notif) => {
              const matchedOrder = orders.find((o) => o.id === notif.orderId);
              return (
                <div
                  key={notif.id}
                  data-testid={`dev-notif-${notif.orderNumber}`}
                  className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                    !notif.read ? 'bg-indigo-50/40 dark:bg-indigo-950/20 px-3 -mx-3 rounded-lg' : ''
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {!notif.read ? (
                        <span
                          aria-label="Unread purchase alert"
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: storeConfig.accentColor }}
                        />
                      ) : null}
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {notif.orderNumber}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {notif.gameTitle} · {notif.packageLabel}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(notif.totalUsd, storeConfig.defaultCurrency)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono truncate">
                      UID: {notif.playerUid}
                      {notif.playerNickname ? ` (${notif.playerNickname})` : ''} ·{' '}
                      {notif.paymentMethodName}
                      {notif.buyerEmail ? ` · ${notif.buyerEmail}` : ''} ·{' '}
                      {new Date(notif.createdAt).toLocaleTimeString()}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {matchedOrder ? (
                      <button
                        type="button"
                        onClick={() => {
                          markNotificationRead(notif.id);
                          setActiveReceiptOrder(matchedOrder);
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Inspect Receipt
                      </button>
                    ) : null}

                    {matchedOrder &&
                    matchedOrder.status !== 'delivered' &&
                    matchedOrder.status !== 'refunded' ? (
                      <button
                        type="button"
                        onClick={() =>
                          handleOrderAction(
                            matchedOrder,
                            'delivered',
                            'Top-up done & confirmation sent by developer'
                          )
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold text-white rounded-md cursor-pointer"
                        style={{ backgroundColor: storeConfig.accentColor }}
                      >
                        Mark Done
                      </button>
                    ) : null}

                    {!notif.read ? (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(notif.id)}
                        className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Mark Read
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400 px-1.5">Read</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* eSewa QR Generator + Security & Permanent Ban Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Panel A: Safe eSewa QR Code Generator & Merchant Setup */}
        <form
          onSubmit={handleSaveMerchantQr}
          data-testid="dev-qr-generator-panel"
          className="lg:col-span-6 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-4"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-500" aria-hidden="true" />
              <div>
                <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                  Owner eSewa QR Upload (No AI / Auto-QR)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Upload your real eSewa QR photo below. Customer checkout only displays the exact QR you upload here.
                </p>
              </div>
            </div>
          </div>

          <QrCodeDisplay
            merchantId={qrMerchantIdDraft}
            merchantName={qrMerchantNameDraft}
            qrPayload={qrPayloadDraft}
            qrImageUrl={qrImageUrlDraft}
            qrNote={qrNoteDraftGlobal}
            amountNpr={1350}
            amountLabel="Live Preview"
            localMedia={localMedia}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="dev-qr-merchant-id"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                eSewa Merchant Phone / ID
              </label>
              <input
                id="dev-qr-merchant-id"
                data-testid="dev-qr-merchant-id"
                type="text"
                value={qrMerchantIdDraft}
                onChange={(e) => {
                  qrDirtyRef.current = true;
                  setQrMerchantIdDraft(e.target.value);
                }}
                placeholder="9801124700"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="dev-qr-merchant-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Account Display Name
              </label>
              <input
                id="dev-qr-merchant-name"
                data-testid="dev-qr-merchant-name"
                type="text"
                value={qrMerchantNameDraft}
                onChange={(e) => {
                  qrDirtyRef.current = true;
                  setQrMerchantNameDraft(e.target.value);
                }}
                placeholder="BauchaSirNepal"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="dev-qr-image-url"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Uploaded QR Image Status / Image URL
            </label>
            <input
              id="dev-qr-image-url"
              data-testid="dev-qr-image-url"
              type="text"
              value={qrImageUrlDraft.startsWith('data:image/') ? 'Uploaded QR photo attached (ready to publish)' : qrImageUrlDraft}
              readOnly={qrImageUrlDraft.startsWith('data:image/')}
              onChange={(e) => {
                qrDirtyRef.current = true;
                setQrImageUrlDraft(e.target.value);
              }}
              placeholder="Upload your QR photo below or paste an https:// QR image URL"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="dev-qr-note-global"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Payment Note Shown Under QR
            </label>
            <input
              id="dev-qr-note-global"
              type="text"
              value={qrNoteDraftGlobal}
              onChange={(e) => {
                qrDirtyRef.current = true;
                setQrNoteDraftGlobal(e.target.value);
              }}
              placeholder="Scan with eSewa app and enter your Transaction Code before confirming."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="dev-global-qr-upload"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload My eSewa QR</span>
              <input
                id="dev-global-qr-upload"
                data-testid="dev-global-qr-upload"
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    const compressed = await compressQrFileToDataUrl(file);
                    qrDirtyRef.current = true;
                    setQrImageUrlDraft(compressed);
                    setQrSaveStatus({
                      type: 'ok',
                      text: 'QR photo compressed and ready. Click "Save & Publish QR" to show it live.',
                    });
                  } catch (err) {
                    setQrSaveStatus({
                      type: 'err',
                      text: err instanceof Error ? err.message : 'QR image upload failed.',
                    });
                  }
                }}
                className="sr-only"
              />
            </label>

            {qrImageUrlDraft ? (
              <button
                type="button"
                data-testid="dev-qr-remove-btn"
                onClick={() => {
                  qrDirtyRef.current = true;
                  setQrImageUrlDraft('');
                }}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 cursor-pointer"
              >
                Remove QR
              </button>
            ) : null}

            <button
              type="submit"
              data-testid="dev-qr-save-btn"
              className="ml-auto px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
              style={{ backgroundColor: storeConfig.accentColor }}
            >
              Save & Publish QR
            </button>
          </div>

          {qrSaveStatus ? (
            <p
              role={qrSaveStatus.type === 'err' ? 'alert' : 'status'}
              className={`text-xs font-medium ${
                qrSaveStatus.type === 'ok'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {qrSaveStatus.text}
            </p>
          ) : null}
        </form>

        {/* Panel B: Strict Payment Security & Permanent Ban Desk */}
        <div
          data-testid="dev-security-ban-panel"
          className="lg:col-span-6 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-5"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-500" aria-hidden="true" />
              <div>
                <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                  Security & Permanent Ban Desk
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Inspect pending eSewa proof submissions and permanently ban accounts sending fake receipts or codes.
                </p>
              </div>
            </div>
          </div>

          {securityDeskMsg ? (
            <p
              role={securityDeskMsg.type === 'err' ? 'alert' : 'status'}
              className={`text-xs font-medium ${
                securityDeskMsg.type === 'ok'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {securityDeskMsg.text}
            </p>
          ) : null}

          {/* Pending eSewa Orders Quick Audit */}
          <div className="space-y-2 max-h-44 overflow-y-auto pr-1 divide-y divide-slate-100 dark:divide-slate-800">
            {orders.filter((o) => o.status === 'pending' || o.status === 'flagged').length === 0 ? (
              <p className="py-3 text-xs text-slate-500 dark:text-slate-400">
                No pending or flagged eSewa payments in queue.
              </p>
            ) : (
              orders
                .filter((o) => o.status === 'pending' || o.status === 'flagged')
                .slice(0, 8)
                .map((ord) => (
                  <div
                    key={ord.id}
                    className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {ord.orderNumber}
                        </span>
                        <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                          {formatCurrency(ord.totalUsd, storeConfig.defaultCurrency)}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {ord.buyerEmail || ord.playerUid}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {ord.fulfillmentNote || 'Pending owner check'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setActiveReceiptOrder(ord)}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setSecurityDeskMsg(null);
                          try {
                            await banUserAccount({
                              uid: ord.buyerId || ord.playerUid,
                              email: ord.buyerEmail,
                              reason: `Fake eSewa proof on ${ord.orderNumber}`,
                              orderId: ord.id,
                            });
                            setSecurityDeskMsg({
                              type: 'ok',
                              text: `Permanently banned ${ord.buyerEmail || ord.playerUid}.`,
                            });
                          } catch (err) {
                            setSecurityDeskMsg({
                              type: 'err',
                              text: err instanceof Error ? err.message : 'Ban failed.',
                            });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Ban className="w-3 h-3" aria-hidden="true" />
                        <span>Ban</span>
                      </button>
                    </div>
                  </div>
                ))
            )}
          </div>

          {/* Manual Account Ban Form */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSecurityDeskMsg(null);
              if (!banUidDraft.trim() && !banEmailDraft.trim()) {
                setSecurityDeskMsg({
                  type: 'err',
                  text: 'Enter a user UID or email to ban.',
                });
                return;
              }
              try {
                await banUserAccount({
                  uid: banUidDraft.trim() || 'manual-ban',
                  email: banEmailDraft.trim(),
                  reason: banReasonDraft.trim() || 'Fake payment / chargeback abuse',
                });
                setBanUidDraft('');
                setBanEmailDraft('');
                setBanReasonDraft('');
                setSecurityDeskMsg({
                  type: 'ok',
                  text: 'Account permanently banned across checkout.',
                });
              } catch (err) {
                setSecurityDeskMsg({
                  type: 'err',
                  text: err instanceof Error ? err.message : 'Could not ban account.',
                });
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800"
          >
            <input
              type="text"
              data-testid="manual-ban-uid"
              value={banUidDraft}
              onChange={(e) => setBanUidDraft(e.target.value)}
              placeholder="Player / Buyer UID"
              className="sm:col-span-4 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <input
              type="email"
              data-testid="manual-ban-email"
              value={banEmailDraft}
              onChange={(e) => setBanEmailDraft(e.target.value)}
              placeholder="bauchasir1@gmail.com"
              className="sm:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <input
              type="text"
              data-testid="manual-ban-reason"
              value={banReasonDraft}
              onChange={(e) => setBanReasonDraft(e.target.value)}
              placeholder="Ban reason (fake txn)"
              className="sm:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              data-testid="manual-ban-submit-btn"
              className="sm:col-span-12 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Ban className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ban Account Permanently</span>
            </button>
          </form>

          {/* Banned Accounts List */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-400">
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Banned Accounts ({bannedAccounts.length})</span>
            </div>

            {bannedAccounts.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                No banned users right now.
              </p>
            ) : (
              <div
                data-testid="dev-banned-accounts-list"
                className="space-y-1.5 max-h-36 overflow-y-auto pr-1"
              >
                {bannedAccounts.map((ban) => (
                  <div
                    key={ban.id}
                    className="flex items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-rose-900 dark:text-rose-200 truncate">
                        {ban.email || ban.uid}
                      </div>
                      <div className="text-rose-700 dark:text-rose-300 truncate">
                        {ban.reason}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`unban-btn-${ban.id}`}
                      onClick={() => void unbanUserAccount(ban.id)}
                      className="px-2 py-1 rounded border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/40 font-semibold shrink-0 cursor-pointer"
                    >
                      Unban
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Prominent Game Package Prices, Weekly/Monthly Passes & Top-Ups Editor */}
      {(() => {
        const activePricingGame =
          games.find((g) => g.id === selectedPricingGameId) ?? games[0];
        if (!activePricingGame) return null;
        const removedCount =
          storeConfig.gameCustomizations?.[activePricingGame.id]?.removedPackageIds?.length ?? 0;

        return (
          <div
            data-testid="dev-pricing-studio"
            className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-5"
            style={{ borderRadius: 'var(--brand-radius)' }}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                  Game Package Prices, Passes & Top-Ups
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select any game below to change package prices in {storeConfig.defaultCurrency}, edit labels/bonuses, add Weekly/Monthly passes, or remove packs.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {pricingError ? (
                  <span
                    role="alert"
                    className="text-xs font-semibold text-rose-600 dark:text-rose-400"
                  >
                    {pricingError}
                  </span>
                ) : pricingNotice ? (
                  <span
                    role="status"
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                  >
                    {pricingNotice}
                  </span>
                ) : null}
                <select
                  aria-label="Pricing editor currency"
                  value={storeConfig.defaultCurrency}
                  onChange={(e) => {
                    const nextCurrency = e.target.value as CurrencyCode;
                    setDraft((prev) => ({ ...prev, defaultCurrency: nextCurrency }));
                    updateStoreConfig({ defaultCurrency: nextCurrency });
                  }}
                  className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="NPR">NPR (Rs.)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="JPY">JPY (¥)</option>
                  <option value="IDR">IDR (Rp)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
                <button
                  type="button"
                  onClick={() => handleResetGamePrices(activePricingGame.id)}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Reset Prices
                </button>
                <button
                  type="button"
                  data-testid={`pricing-save-all-${activePricingGame.id}`}
                  onClick={() => handleSaveAllPackagesForGame(activePricingGame.id)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg cursor-pointer"
                  style={{ backgroundColor: storeConfig.accentColor }}
                >
                  Save All Prices
                </button>
              </div>
            </div>

            {/* 7-Game Selector Strip */}
            <div
              role="tablist"
              aria-label="Select game to edit package prices"
              className="flex flex-wrap items-center gap-1.5"
            >
              {games.map((g) => {
                const selected = g.id === activePricingGame.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-testid={`pricing-tab-${g.id}`}
                    onClick={() => setSelectedPricingGameId(g.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'text-white border-transparent'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                    style={selected ? { backgroundColor: storeConfig.accentColor } : undefined}
                  >
                    {g.title} ({g.packages.length})
                  </button>
                );
              })}
            </div>

            {/* Editable Package Price Table */}
            <div className="space-y-2">
              <div className="hidden md:grid md:grid-cols-12 gap-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <div className="col-span-5">Package / Weekly / Monthly Label</div>
                <div className="col-span-2">Bonus Units</div>
                <div className="col-span-3">Price ({storeConfig.defaultCurrency})</div>
                <div className="col-span-2 text-right">Actions</div>
              </div>

              {activePricingGame.packages.map((pkg) => {
                const currentLabel = pkgLabelInputs[pkg.id] ?? pkg.label;
                const currentBonus = pkgBonusInputs[pkg.id] ?? String(pkg.bonusAmount);
                const livePrice = convertFromUsd(pkg.priceUsd, storeConfig.defaultCurrency);
                const currentPrice = pkgPriceInputs[pkg.id] ?? String(livePrice);
                const parsedNum = parsePriceInput(currentPrice);
                const isDirty =
                  currentLabel !== pkg.label ||
                  (Number.isFinite(parsedNum) && parsedNum !== livePrice) ||
                  Number(currentBonus) !== pkg.bonusAmount;
                const rowJustSaved = savedRowId === pkg.id && !isDirty;

                return (
                  <div
                    key={pkg.id}
                    data-testid={`pricing-row-${pkg.id}`}
                    className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#060911]"
                  >
                    <div className="md:col-span-5">
                      <input
                        type="text"
                        aria-label={`Edit label for ${pkg.label}`}
                        value={currentLabel}
                        onChange={(e) => {
                          dirtyPkgIdsRef.current.add(pkg.id);
                          setPkgLabelInputs((prev) => ({ ...prev, [pkg.id]: e.target.value }));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleUpdatePackagePrice(
                              activePricingGame.id,
                              pkg,
                              currentPrice,
                              currentLabel,
                              Number(currentBonus)
                            );
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="md:col-span-2 flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-500 md:hidden">Bonus:</span>
                      <input
                        type="number"
                        min="0"
                        aria-label={`Bonus units for ${pkg.label}`}
                        value={currentBonus}
                        onChange={(e) => {
                          dirtyPkgIdsRef.current.add(pkg.id);
                          setPkgBonusInputs((prev) => ({ ...prev, [pkg.id]: e.target.value }));
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="md:col-span-3 flex items-center gap-1.5">
                      <span className="text-xs font-mono text-slate-500 shrink-0">
                        {storeConfig.defaultCurrency}
                      </span>
                      <input
                        type="number"
                        step={storeConfig.defaultCurrency === 'NPR' || storeConfig.defaultCurrency === 'JPY' || storeConfig.defaultCurrency === 'IDR' ? '1' : '0.01'}
                        min="0.01"
                        data-testid={`pricing-pkg-price-${pkg.id}`}
                        aria-label={`Package price in ${storeConfig.defaultCurrency} for ${pkg.label}`}
                        value={currentPrice}
                        onChange={(e) => {
                          dirtyPkgIdsRef.current.add(pkg.id);
                          setPkgPriceInputs((prev) => ({ ...prev, [pkg.id]: e.target.value }));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleUpdatePackagePrice(
                              activePricingGame.id,
                              pkg,
                              currentPrice,
                              currentLabel,
                              Number(currentBonus)
                            );
                          }
                        }}
                        onBlur={() => {
                          if (isDirty && Number.isFinite(parsedNum) && parsedNum > 0) {
                            handleUpdatePackagePrice(
                              activePricingGame.id,
                              pkg,
                              currentPrice,
                              currentLabel,
                              Number(currentBonus)
                            );
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="md:col-span-2 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        data-testid={`pricing-pkg-save-${pkg.id}`}
                        onClick={() =>
                          handleUpdatePackagePrice(
                            activePricingGame.id,
                            pkg,
                            currentPrice,
                            currentLabel,
                            Number(currentBonus)
                          )
                        }
                        className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md cursor-pointer ${
                          rowJustSaved
                            ? 'bg-emerald-600 text-white'
                            : isDirty
                              ? 'text-white'
                              : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                        style={
                          !rowJustSaved && isDirty
                            ? { backgroundColor: storeConfig.accentColor }
                            : undefined
                        }
                      >
                        {rowJustSaved ? 'Saved' : 'Save'}
                      </button>
                      <button
                        type="button"
                        data-testid={`pricing-pkg-remove-${pkg.id}`}
                        aria-label={`Remove ${pkg.label}`}
                        onClick={() => handleRemoveGamePackage(activePricingGame.id, pkg.id)}
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Inline Add New Weekly / Monthly / Top-Up Pack */}
            <div className="p-3.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-[#060911] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Add Weekly / Monthly / Custom Top-Up to {activePricingGame.title}
                </span>
                {removedCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => handleRestoreGamePackages(activePricingGame.id)}
                    className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Restore {removedCount} removed
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  data-testid={`pricing-add-label-${activePricingGame.id}`}
                  placeholder="e.g. Monthly Star Pass or 1,000 Coins"
                  value={newPackDrafts[activePricingGame.id]?.label ?? ''}
                  onChange={(e) =>
                    setNewPackDrafts((prev) => ({
                      ...prev,
                      [activePricingGame.id]: {
                        label: e.target.value,
                        price: prev[activePricingGame.id]?.price ?? '250',
                        units: prev[activePricingGame.id]?.units ?? '100',
                        bonus: prev[activePricingGame.id]?.bonus ?? '0',
                        popular: prev[activePricingGame.id]?.popular ?? false,
                      },
                    }))
                  }
                  className="sm:col-span-5 px-2.5 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  data-testid={`pricing-add-price-${activePricingGame.id}`}
                  placeholder={`Price (${storeConfig.defaultCurrency})`}
                  value={newPackDrafts[activePricingGame.id]?.price ?? '250'}
                  onChange={(e) =>
                    setNewPackDrafts((prev) => ({
                      ...prev,
                      [activePricingGame.id]: {
                        label: prev[activePricingGame.id]?.label ?? '',
                        price: e.target.value,
                        units: prev[activePricingGame.id]?.units ?? '100',
                        bonus: prev[activePricingGame.id]?.bonus ?? '0',
                        popular: prev[activePricingGame.id]?.popular ?? false,
                      },
                    }))
                  }
                  className="sm:col-span-2 px-2.5 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  min="1"
                  placeholder="Units (e.g. 500)"
                  value={newPackDrafts[activePricingGame.id]?.units ?? '100'}
                  onChange={(e) =>
                    setNewPackDrafts((prev) => ({
                      ...prev,
                      [activePricingGame.id]: {
                        label: prev[activePricingGame.id]?.label ?? '',
                        price: prev[activePricingGame.id]?.price ?? '250',
                        units: e.target.value,
                        bonus: prev[activePricingGame.id]?.bonus ?? '0',
                        popular: prev[activePricingGame.id]?.popular ?? false,
                      },
                    }))
                  }
                  className="sm:col-span-2 px-2.5 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  data-testid={`pricing-add-btn-${activePricingGame.id}`}
                  onClick={() => handleAddGamePackage(activePricingGame.id)}
                  className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white rounded-md cursor-pointer"
                  style={{ backgroundColor: storeConfig.accentColor }}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Top-Up Pack</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Live Fulfillment Queue & Direct Top-Up Dispatch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Top-Up Order Queue: Accept, Complete & Send Done, or Refund */}
        <div
          className="lg:col-span-7 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-4"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                Top-Up Orders: Accept, Send Done & Refund
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Accept incoming orders, mark top-ups done to notify the customer receipt, or refund money.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs shrink-0">
              {(['all', 'active', 'delivered', 'refunded'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setOrderTab(tab)}
                  className={`px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                    orderTab === tab
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab === 'delivered' ? 'Done' : tab}
                </button>
              ))}
            </div>
          </div>

          {orderError ? (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {orderError}
            </p>
          ) : null}

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto pr-1">
            {filteredOrders.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No orders in this queue view.
              </p>
            ) : (
              filteredOrders.map((order) => (
                <div
                  key={order.id}
                  data-testid={`dev-order-row-${order.orderNumber}`}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveReceiptOrder(order)}
                        className="font-mono font-bold hover:underline cursor-pointer"
                        style={{ color: storeConfig.accentColor }}
                      >
                        {order.orderNumber}
                      </button>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {order.gameTitle} · {order.packageLabel}
                      </span>
                      <span
                        data-testid={`dev-order-status-${order.orderNumber}`}
                        className={`font-semibold capitalize ${
                          order.status === 'delivered'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : order.status === 'refunded'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        ({order.status === 'delivered' ? 'Done' : order.status})
                      </span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 font-mono">
                      UID: {order.playerUid} · {order.paymentMethodName} ·{' '}
                      {formatCurrency(order.totalUsd, storeConfig.defaultCurrency)}
                      {order.paymentRef ? (
                        <span
                          data-testid={`dev-order-ref-${order.orderNumber}`}
                          className="ml-2 inline-block px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900"
                        >
                          eSewa Ref: {order.paymentRef}
                        </span>
                      ) : null}
                    </div>
                    {order.fulfillmentNote ? (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {order.fulfillmentNote}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {order.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() =>
                          handleOrderAction(
                            order,
                            'processing',
                            'Accepted by developer desk — top-up in progress'
                          )
                        }
                        className="px-2.5 py-1.5 rounded-md border border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 font-medium cursor-pointer"
                      >
                        Accept
                      </button>
                    )}

                    {(order.status === 'pending' || order.status === 'processing') && (
                      <button
                        type="button"
                        onClick={() =>
                          handleOrderAction(
                            order,
                            'delivered',
                            'Top-up done & confirmation sent by developer'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-white font-semibold cursor-pointer"
                        style={{ backgroundColor: storeConfig.accentColor }}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Top-Up & Send Done</span>
                      </button>
                    )}

                    {order.status === 'delivered' && (
                      <button
                        type="button"
                        onClick={() => handleCopyDone(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-medium cursor-pointer"
                      >
                        {copiedOrderId === order.id ? (
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{copiedOrderId === order.id ? 'Done Sent/Copied' : 'Send Done'}</span>
                      </button>
                    )}

                    {(order.status === 'pending' || order.status === 'processing') && (
                      <button
                        type="button"
                        data-testid={`dev-ban-order-${order.orderNumber}`}
                        onClick={async () => {
                          setOrderError(null);
                          try {
                            await banUserAccount({
                              uid: order.buyerId,
                              email: order.buyerEmail,
                              reason: `Fake eSewa transaction code${order.paymentRef ? ` (${order.paymentRef})` : ''} on order ${order.orderNumber}`,
                              orderId: order.id,
                            });
                          } catch (err) {
                            setOrderError(
                              err instanceof Error ? err.message : 'Failed to ban user account.'
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 font-medium cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Fake Pay & Ban</span>
                      </button>
                    )}

                    {order.status !== 'refunded' && (
                      <button
                        type="button"
                        onClick={() =>
                          handleOrderAction(
                            order,
                            'refunded',
                            `Refunded via ${order.paymentMethodName}`
                          )
                        }
                        className="px-2.5 py-1.5 rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 font-medium cursor-pointer"
                      >
                        Refund Money
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Direct Developer Top-Up & Send Done Dispatch */}
        <form
          onSubmit={handleDirectTopUpDispatch}
          className="lg:col-span-5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-4"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Send className="w-4 h-4 text-slate-600 dark:text-slate-300" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                Direct Top-Up & Send Done
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Top up a customer account directly and issue a completed receipt right away.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="dev-dispatch-game"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Title
              </label>
              <select
                id="dev-dispatch-game"
                value={dispatchGameId}
                onChange={(e) => setDispatchGameId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="dev-dispatch-pkg"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Package
              </label>
              <select
                id="dev-dispatch-pkg"
                value={dispatchPkgId}
                onChange={(e) => setDispatchPkgId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                {dispatchGame?.packages.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {pkg.label} ({formatCurrency(pkg.priceUsd, storeConfig.defaultCurrency)})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="dev-dispatch-uid"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {dispatchGame?.uidLabel ?? 'Player UID'}
              </label>
              <input
                id="dev-dispatch-uid"
                type="text"
                value={dispatchUid}
                onChange={(e) => {
                  setDispatchUid(e.target.value);
                  if (dispatchError) setDispatchError(null);
                }}
                placeholder={dispatchGame?.uidPlaceholder}
                required
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="dev-dispatch-method"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Payment Rail
              </label>
              <select
                id="dev-dispatch-method"
                value={dispatchMethodId}
                onChange={(e) => setDispatchMethodId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                {paymentMethods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="dev-dispatch-server"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Server
              </label>
              <select
                id="dev-dispatch-server"
                value={dispatchServer}
                onChange={(e) => setDispatchServer(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                {dispatchGame?.servers.map((srv) => (
                  <option key={srv} value={srv}>
                    {srv}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="dev-dispatch-contact"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Customer Email / Phone
              </label>
              <input
                id="dev-dispatch-contact"
                type="text"
                value={dispatchBuyerContact}
                onChange={(e) => setDispatchBuyerContact(e.target.value)}
                placeholder="bauchasir1@gmail.com"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="dev-dispatch-note"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Confirmation Note
            </label>
            <input
              id="dev-dispatch-note"
              type="text"
              maxLength={160}
              value={dispatchNote}
              onChange={(e) => setDispatchNote(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          {dispatchError ? (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {dispatchError}
            </p>
          ) : null}
          {dispatchSuccessMsg ? (
            <p role="status" className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {dispatchSuccessMsg}
            </p>
          ) : null}

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white rounded-lg cursor-pointer"
            style={{ backgroundColor: storeConfig.accentColor }}
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Complete Top-Up & Send Done</span>
          </button>
        </form>
      </div>

      {/* Zero-Work Auto Top-Up Vault & Supplier Reseller API */}
      <div
        data-testid="dev-auto-topup-panel"
        className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-5"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        {(() => {
          const countsRecord: Record<string, number> =
            autoAdminState?.stockCounts ??
            Object.entries(autoDeliveryMap).reduce<Record<string, number>>((acc, [k, v]) => {
              acc[k] = Number(v?.stockCount ?? 0);
              return acc;
            }, {});
          const totalVaultCodes = Object.values(countsRecord).reduce<number>(
            (sum, n) => sum + (typeof n === 'number' && Number.isFinite(n) ? n : 0),
            0
          );
          const ownerQrReady =
            Boolean((merchantQr.qrImageUrl || '').trim()) ||
            Boolean(autoAdminState?.merchantQrConfigured);
          const geminiReady = Boolean(autoAdminState?.geminiConfigured);
          const webhookReady = Boolean(autoAdminState?.webhook.enabled);
          const activeVaultPkg =
            vaultGame?.packages.find((p) => p.id === vaultPkgId) ?? vaultGame?.packages[0];
          const activeSlotKey =
            vaultGame && activeVaultPkg ? `${vaultGame.id}:${activeVaultPkg.id}` : '';
          const activeSlotCount = activeSlotKey
            ? autoAdminState?.stockCounts[activeSlotKey] ??
              autoDeliveryMap[activeSlotKey]?.stockCount ??
              0
            : 0;
          const activeSlotPreviews = activeSlotKey
            ? autoAdminState?.previewsByKey[activeSlotKey] ?? []
            : [];
          const stockedEntries = Object.entries(autoAdminState?.stockCounts ?? {}).filter(
            ([, count]) => count > 0
          );

          return (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <div>
                    <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                      Zero-Work Auto Top-Up Vault & Supplier API
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Load diamond/voucher codes or connect your licensed reseller HTTPS API so verified eSewa buyers get topped up automatically without manual work.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono text-slate-600 dark:text-slate-300 shrink-0">
                  {vaultLoading ? 'Syncing…' : `${totalVaultCodes} code(s) live`}
                </span>
              </div>

              {/* 3 Pipeline Readiness Indicators */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50/70 dark:bg-slate-950/50 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      1. Owner eSewa QR
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        ownerQrReady
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {ownerQrReady ? 'Ready' : 'Upload QR Above'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Buyers pay directly to your eSewa QR.
                  </p>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50/70 dark:bg-slate-950/50 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      2. AI Receipt Check
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        autoAdminState === null
                          ? 'text-slate-500 dark:text-slate-400'
                          : geminiReady
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {autoAdminState === null
                        ? 'Checking…'
                        : geminiReady
                          ? 'Active'
                          : 'Needs GEMINI_API_KEY'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Verifies receipt before releasing stock or calling API.
                  </p>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50/70 dark:bg-slate-950/50 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      3. Auto-Delivery Supply
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        totalVaultCodes > 0 || webhookReady
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {totalVaultCodes > 0 || webhookReady ? 'Armed' : 'Empty (Manual Pending)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {totalVaultCodes} vault code(s) · Webhook: {webhookReady ? 'Active' : 'Off'}
                  </p>
                </div>
              </div>

              {vaultBanner ? (
                <div
                  data-testid="vault-status-banner"
                  role={vaultBanner.type === 'err' ? 'alert' : 'status'}
                  className={`border rounded-lg px-3.5 py-2.5 text-xs font-medium ${
                    vaultBanner.type === 'err'
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                      : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {vaultBanner.text}
                </div>
              ) : null}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left Column: Built-in Diamond / Voucher Code Vault */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3.5 bg-slate-50/40 dark:bg-slate-950/30">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-slate-700 dark:text-slate-300" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Built-in Diamond / Voucher Code Vault
                      </h3>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {activeSlotCount} ready in pack
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    When a buyer&apos;s eSewa receipt passes verification, 1 real code per quantity pops atomically and appears on their receipt immediately — zero manual work.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="vault-game-select"
                        className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
                      >
                        Game / Platform
                      </label>
                      <select
                        id="vault-game-select"
                        data-testid="vault-game-select"
                        value={vaultGame?.id ?? ''}
                        onChange={(e) => setVaultGameId(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      >
                        {games.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="vault-pkg-select"
                        className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
                      >
                        Diamond / Voucher Pack
                      </label>
                      <select
                        id="vault-pkg-select"
                        data-testid="vault-pkg-select"
                        value={activeVaultPkg?.id ?? ''}
                        onChange={(e) => setVaultPkgId(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      >
                        {(vaultGame?.packages ?? []).map((p) => {
                          const slotKey = `${vaultGame.id}:${p.id}`;
                          const cnt =
                            autoAdminState?.stockCounts[slotKey] ??
                            autoDeliveryMap[slotKey]?.stockCount ??
                            0;
                          return (
                            <option key={p.id} value={p.id}>
                              {p.label} ({cnt} codes)
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  {activeSlotPreviews.length > 0 ? (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-md px-3 py-2 bg-white dark:bg-slate-900 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Next queued (masked):{' '}
                      </span>
                      <span className="font-mono">{activeSlotPreviews.join(' · ')}</span>
                    </div>
                  ) : null}

                  <div>
                    <label
                      htmlFor="vault-codes-textarea"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Paste Redeem Codes (One Per Line)
                    </label>
                    <textarea
                      id="vault-codes-textarea"
                      data-testid="vault-codes-textarea"
                      rows={4}
                      value={vaultCodesText}
                      onChange={(e) => setVaultCodesText(e.target.value)}
                      placeholder="One code per line (e.g. UPNP-XXXX-YYYY)"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="vault-add-codes-btn"
                      disabled={vaultSaving || !vaultCodesText.trim()}
                      onClick={() => handleVaultPinsAction('add')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: storeConfig.accentColor }}
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Codes to Vault</span>
                    </button>

                    <button
                      type="button"
                      data-testid="vault-clear-codes-btn"
                      disabled={vaultSaving || activeSlotCount === 0}
                      onClick={() => handleVaultPinsAction('clear')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-white dark:bg-slate-900 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Clear Pack Stock</span>
                    </button>
                  </div>

                  {stockedEntries.length > 0 ? (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                        Stocked Vault Packs
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {stockedEntries.map(([slotKey, count]) => (
                          <div
                            key={slotKey}
                            className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                          >
                            <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                              {slotKey}
                            </span>
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                              {count} left
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Right Column: Optional Direct-UID Supplier / Reseller API Webhook */}
                <form
                  onSubmit={handleSaveSupplierWebhook}
                  className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3.5 bg-slate-50/40 dark:bg-slate-950/30"
                >
                  <div className="flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-slate-700 dark:text-slate-300" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Optional Direct-UID Supplier / Reseller API
                    </h3>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Direct UID diamond top-ups without voucher codes require your own licensed supplier/reseller HTTPS endpoint (e.g., Smile.One / UniPin wholesaler). When vault stock is empty, verified orders call this webhook automatically.
                  </p>

                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="webhook-enabled-checkbox"
                      checked={webhookEnabledDraft}
                      onChange={(e) => setWebhookEnabledDraft(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-700"
                    />
                    <span>Enable Direct-UID Supplier HTTPS Webhook</span>
                  </label>

                  <div>
                    <label
                      htmlFor="webhook-url-input"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Reseller HTTPS Endpoint URL
                    </label>
                    <input
                      id="webhook-url-input"
                      data-testid="webhook-url-input"
                      type="url"
                      value={webhookUrlDraft}
                      onChange={(e) => setWebhookUrlDraft(e.target.value)}
                      placeholder="https://api.your-reseller.com/topup"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="webhook-token-input"
                        className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                      >
                        Bearer / API Secret (Optional)
                      </label>
                      {autoAdminState?.webhook.hasAuthToken ? (
                        <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          Token saved on server
                        </span>
                      ) : null}
                    </div>
                    <input
                      id="webhook-token-input"
                      data-testid="webhook-token-input"
                      type="password"
                      value={webhookTokenDraft}
                      onChange={(e) => setWebhookTokenDraft(e.target.value)}
                      placeholder={
                        autoAdminState?.webhook.hasAuthToken
                          ? 'Saved — enter new token only to replace'
                          : 'Paste reseller Bearer token'
                      }
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    {autoAdminState?.webhook.hasAuthToken ? (
                      <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={webhookClearTokenDraft}
                          onChange={(e) => setWebhookClearTokenDraft(e.target.checked)}
                        />
                        <span>Remove saved Bearer token on save</span>
                      </label>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Supplier SKU Mapping ({vaultGame?.title ?? 'Selected Game'})
                    </p>
                    <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                      {(vaultGame?.packages ?? []).map((pkg) => {
                        const slotKey = `${vaultGame.id}:${pkg.id}`;
                        return (
                          <div key={pkg.id} className="grid grid-cols-12 items-center gap-2">
                            <span className="col-span-6 text-xs text-slate-700 dark:text-slate-300 truncate">
                              {pkg.label}
                            </span>
                            <input
                              type="text"
                              data-testid={`webhook-sku-${pkg.id}`}
                              value={webhookSkuDrafts[slotKey] ?? ''}
                              onChange={(e) =>
                                setWebhookSkuDrafts((prev) => ({
                                  ...prev,
                                  [slotKey]: e.target.value,
                                }))
                              }
                              placeholder="Reseller SKU (e.g. FF_100D)"
                              className="col-span-6 px-2.5 py-1.5 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="submit"
                    data-testid="webhook-save-btn"
                    disabled={vaultSaving}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: storeConfig.accentColor }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save Supplier API Settings</span>
                  </button>
                </form>
              </div>
            </>
          );
        })()}
      </div>

      {/* Audit Logs, Signed Webhooks & Schema Migration / Backup / Rollback */}
      <div
        data-testid="dev-ops-security-backups"
        className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-5"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-start gap-2.5">
            <DatabaseBackup className="w-5 h-5 text-indigo-500 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                  Audit Logs, Signed Webhooks &amp; Backup / Rollback
                </h2>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                  Schema v{schemaVersion}
                </span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                  {idempotencyCount} Idempotency Key{idempotencyCount === 1 ? '' : 's'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Inspect payment, webhook, inventory, and auth audit events, verify HMAC signatures, create SHA-256 backups, or roll back safely in 1 click.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void fetchAdminOpsSecurity(auditCategory)}
            disabled={opsLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${opsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh Console</span>
          </button>
        </div>

        {opsBanner ? (
          <div
            role={opsBanner.type === 'err' ? 'alert' : 'status'}
            className={`p-3 rounded-lg border text-xs font-medium ${
              opsBanner.type === 'err'
                ? 'border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200'
                : 'border-emerald-300 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            {opsBanner.text}
          </div>
        ) : null}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Audit Logs + Signed Inbound Webhook Verification */}
          <div className="lg:col-span-7 space-y-5">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                  <span>Inbound Payment Webhook (HMAC-SHA256)</span>
                </div>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Secret: {webhookSecurityInfo?.secretPreview || '••••'} ({webhookSecurityInfo?.secretSource || 'server'})
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                <div className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 truncate">
                  POST {webhookSecurityInfo?.inboundEndpoint || '/api/webhooks/payments'}
                </div>
                <div className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 truncate">
                  {webhookSecurityInfo?.signatureHeader || 'X-Baucha-Signature'}
                </div>
                <div className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 truncate">
                  {webhookSecurityInfo?.idempotencyHeader || 'Idempotency-Key'}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="webhook-verify-btn"
                  disabled={opsBusy || !adminToken}
                  onClick={async () => {
                    if (!adminToken) return;
                    setOpsBusy(true);
                    setOpsBanner(null);
                    try {
                      const res = await fetch('/api/admin/webhooks/test-signed', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${adminToken}`,
                        },
                        body: JSON.stringify({ dryRun: true }),
                      });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok || !data.ok) {
                        throw new Error(data.error || 'Signed webhook verification failed.');
                      }
                      setOpsBanner({
                        type: 'ok',
                        text: `Verified HMAC-SHA256 webhook signature cleanly (${data.deliveryId}).`,
                      });
                      await fetchAdminOpsSecurity(auditCategory);
                    } catch (err) {
                      setOpsBanner({
                        type: 'err',
                        text: err instanceof Error ? err.message : 'Webhook test failed.',
                      });
                    } finally {
                      setOpsBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: storeConfig.accentColor }}
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Verify Signed Webhook</span>
                </button>

                {webhookSecurityInfo?.canRotateSecret ? (
                  <button
                    type="button"
                    data-testid="webhook-rotate-btn"
                    disabled={opsBusy || !adminToken}
                    onClick={async () => {
                      if (!adminToken) return;
                      setOpsBusy(true);
                      setOpsBanner(null);
                      try {
                        const res = await fetch('/api/admin/webhooks/rotate-secret', {
                          method: 'POST',
                          headers: { Authorization: `Bearer ${adminToken}` },
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok || !data.ok) {
                          throw new Error(data.error || 'Could not rotate webhook secret.');
                        }
                        setOpsBanner({
                          type: 'ok',
                          text: `Rotated webhook HMAC secret (${data.secretPreview}).`,
                        });
                        await fetchAdminOpsSecurity(auditCategory);
                      } catch (err) {
                        setOpsBanner({
                          type: 'err',
                          text: err instanceof Error ? err.message : 'Secret rotation failed.',
                        });
                      } finally {
                        setOpsBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Rotate Signing Secret</span>
                  </button>
                ) : null}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                  <Terminal className="w-4 h-4 text-indigo-500" aria-hidden="true" />
                  <span>Audit Logs ({auditLogs.length})</span>
                </div>
                <select
                  aria-label="Filter audit logs by category"
                  value={auditCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value as 'all' | AuditLogItem['category'];
                    setAuditCategory(nextCat);
                    void fetchAdminOpsSecurity(nextCat);
                  }}
                  className="px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                >
                  <option value="all">All Categories</option>
                  <option value="payment">Payments</option>
                  <option value="webhook">Webhooks</option>
                  <option value="inventory">Inventory</option>
                  <option value="auth">Auth &amp; Security</option>
                  <option value="migration">Migrations</option>
                  <option value="backup">Backups &amp; Rollbacks</option>
                </select>
              </div>

              <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                    No audit log events recorded for this filter yet.
                  </p>
                ) : (
                  auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                              log.status === 'error'
                                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                                : log.status === 'warn'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                            }`}
                          >
                            {log.category}
                          </span>
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {log.action}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                          {new Date(log.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-700 dark:text-slate-300 break-words">
                        {log.message}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        <span>Actor: {log.actor}</span>
                        {log.orderId ? <span>Order: {log.orderId}</span> : null}
                        {log.paymentRef ? <span>Ref: {log.paymentRef}</span> : null}
                        {log.inventoryKey ? <span>Pack: {log.inventoryKey}</span> : null}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right 5 cols: Schema Migrations, Backups, JSON Restore & 1-Click Rollback */}
          <div className="lg:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                <History className="w-4 h-4 text-indigo-500" aria-hidden="true" />
                <span>Backups, Migration &amp; Rollback</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="create-backup-btn"
                disabled={opsBusy || !adminToken}
                onClick={async () => {
                  if (!adminToken) return;
                  setOpsBusy(true);
                  setOpsBanner(null);
                  try {
                    const res = await fetch('/api/admin/backups/create', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${adminToken}`,
                      },
                      body: JSON.stringify({ reason: 'Manual snapshot from Developer Console' }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok || !data.ok) {
                      throw new Error(data.error || 'Could not create backup snapshot.');
                    }
                    setOpsBanner({
                      type: 'ok',
                      text: `Created verified backup ${data.backup?.id || ''}.`,
                    });
                    await fetchAdminOpsSecurity(auditCategory);
                  } catch (err) {
                    setOpsBanner({
                      type: 'err',
                      text: err instanceof Error ? err.message : 'Backup creation failed.',
                    });
                  } finally {
                    setOpsBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: storeConfig.accentColor }}
              >
                <DatabaseBackup className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create Backup Snapshot</span>
              </button>

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Import &amp; Restore JSON</span>
                <input
                  type="file"
                  accept="application/json"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file || !adminToken) return;
                    setOpsBusy(true);
                    setOpsBanner(null);
                    try {
                      const raw = await file.text();
                      const parsed = JSON.parse(raw) as Record<string, unknown>;
                      const candidate = parsed.snapshot ?? parsed;
                      const res = await fetch('/api/admin/backups/restore', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${adminToken}`,
                        },
                        body: JSON.stringify({ snapshot: candidate }),
                      });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok || !data.ok) {
                        throw new Error(data.error || 'Backup file verification failed.');
                      }
                      await Promise.all([
                        syncServerPublicState(),
                        fetchAdminAutoFulfillment(),
                        fetchAdminOpsSecurity(auditCategory),
                      ]);
                      setOpsBanner({
                        type: 'ok',
                        text: `Restored backup ${data.restoredId} cleanly (pre-restore safety snapshot saved).`,
                      });
                    } catch (err) {
                      setOpsBanner({
                        type: 'err',
                        text: err instanceof Error ? err.message : 'Invalid backup JSON file.',
                      });
                    } finally {
                      setOpsBusy(false);
                    }
                  }}
                />
              </label>
            </div>

            {migrationHistory.length > 0 ? (
              <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] space-y-1">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Latest Schema Migration: v{migrationHistory[0].fromVersion} → v{migrationHistory[0].toVersion}
                </p>
                <p className="text-slate-500 dark:text-slate-400">
                  {migrationHistory[0].notes.join(' · ') || 'Schema verified cleanly.'}
                </p>
              </div>
            ) : null}

            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {backupsList.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  No snapshots saved yet. Click Create Backup Snapshot above.
                </p>
              ) : (
                backupsList.map((bkp) => (
                  <div
                    key={bkp.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                        {bkp.id}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                        v{bkp.schemaVersion} · SHA {bkp.sha256.slice(0, 8)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-300">{bkp.reason}</p>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      <span>
                        {bkp.orderCount} orders · {bkp.stockCodeCount} codes
                      </span>
                      <span>{new Date(bkp.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={opsBusy || !adminToken}
                        onClick={async () => {
                          if (!adminToken) return;
                          try {
                            const res = await fetch(
                              `/api/admin/backups?downloadId=${encodeURIComponent(bkp.id)}`,
                              { headers: { Authorization: `Bearer ${adminToken}` } }
                            );
                            const data = await res.json().catch(() => ({}));
                            if (!res.ok || !data.snapshot) {
                              throw new Error(data.error || 'Could not download snapshot.');
                            }
                            const blob = new Blob([JSON.stringify(data.snapshot, null, 2)], {
                              type: 'application/json',
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `${bkp.id}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                          } catch (err) {
                            setOpsBanner({
                              type: 'err',
                              text: err instanceof Error ? err.message : 'Download failed.',
                            });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3 h-3" aria-hidden="true" />
                        <span>Download JSON</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`rollback-btn-${bkp.id}`}
                        disabled={opsBusy || !adminToken}
                        onClick={async () => {
                          if (!adminToken) return;
                          setOpsBusy(true);
                          setOpsBanner(null);
                          try {
                            const res = await fetch(
                              `/api/admin/backups/${encodeURIComponent(bkp.id)}/rollback`,
                              {
                                method: 'POST',
                                headers: { Authorization: `Bearer ${adminToken}` },
                              }
                            );
                            const data = await res.json().catch(() => ({}));
                            if (!res.ok || !data.ok) {
                              throw new Error(data.error || 'Rollback failed.');
                            }
                            await Promise.all([
                              syncServerPublicState(),
                              fetchAdminAutoFulfillment(),
                              fetchAdminOpsSecurity(auditCategory),
                            ]);
                            setOpsBanner({
                              type: 'ok',
                              text: `Rolled back to ${data.restoredId}. Pre-rollback backup ${data.safetyBackupId} saved automatically.`,
                            });
                          } catch (err) {
                            setOpsBanner({
                              type: 'err',
                              text: err instanceof Error ? err.message : 'Rollback failed.',
                            });
                          } finally {
                            setOpsBusy(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Rollback</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live Website Title, Custom Domain, SEO & Google Search Console (Zero-Republish Sync) */}
      <div
        data-testid="dev-seo-domain-panel"
        className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-5"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Globe
              className="w-5 h-5 shrink-0"
              style={{ color: storeConfig.accentColor }}
              aria-hidden="true"
            />
            <div>
              <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                Live Title, Custom Domain, SEO &amp; Google Search Console
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Updates your live site title, domain canonicals, sitemap.xml, robots.txt, Search Console meta/file, and app name in real time with zero republish needed.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="run-seo-audit-btn"
            disabled={seoAuditLoading || !adminToken}
            onClick={async () => {
              if (!adminToken) return;
              setSeoAuditLoading(true);
              setSeoSaveStatus(null);
              try {
                const res = await fetch('/api/admin/seo-audit', {
                  headers: { Authorization: `Bearer ${adminToken}` },
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.ok) {
                  throw new Error(data.error || 'Could not run SEO & link check.');
                }
                setSeoAuditResult(data.audit);
              } catch (err) {
                setSeoSaveStatus({
                  type: 'err',
                  text: err instanceof Error ? err.message : 'SEO check failed.',
                });
              } finally {
                setSeoAuditLoading(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{seoAuditLoading ? 'Checking...' : 'Check SEO & Broken Links'}</span>
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSeoSaving(true);
            setSeoSaveStatus(null);
            dirtyBrandingRef.current = false;
            try {
              const cleanedDomain = normalizeCustomDomainHost(draft.customDomain ?? '');
              const cleanedGsc = normalizeGoogleVerificationToken(
                draft.googleSiteVerification ?? ''
              );
              const cleanedBrand = (draft.brandName || 'BauuchaSirNepal').trim() || 'BauuchaSirNepal';
              await updateStoreConfig({
                brandName: cleanedBrand,
                customDomain: cleanedDomain,
                seoTitle: (draft.seoTitle ?? '').trim(),
                seoDescription: (draft.seoDescription ?? '').trim(),
                seoKeywords: (draft.seoKeywords ?? '').trim(),
                googleSiteVerification: cleanedGsc,
              });
              setDraft((prev) => ({
                ...prev,
                brandName: cleanedBrand,
                customDomain: cleanedDomain,
                googleSiteVerification: cleanedGsc,
              }));
              setSeoSaveStatus({
                type: 'ok',
                text: 'Saved live! Browser title, Search Console meta, sitemap.xml, robots.txt, and app manifest are updated immediately.',
              });
            } catch (err) {
              setSeoSaveStatus({
                type: 'err',
                text: err instanceof Error ? err.message : 'Could not save live SEO settings.',
              });
            } finally {
              setSeoSaving(false);
            }
          }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-5"
        >
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="dev-seo-brand"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Live Brand / App Title
                </label>
                <input
                  id="dev-seo-brand"
                  data-testid="seo-brand-input"
                  type="text"
                  maxLength={48}
                  value={draft.brandName}
                  onChange={(e) => {
                    dirtyBrandingRef.current = true;
                    setDraft((prev) => ({ ...prev, brandName: e.target.value }));
                  }}
                  placeholder="BauuchaSirNepal"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dev-custom-domain"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Custom Domain Hostname
                </label>
                <input
                  id="dev-custom-domain"
                  data-testid="seo-custom-domain-input"
                  type="text"
                  maxLength={120}
                  value={draft.customDomain ?? ''}
                  onChange={(e) => {
                    dirtyBrandingRef.current = true;
                    setDraft((prev) => ({ ...prev, customDomain: e.target.value }));
                  }}
                  placeholder="bauuchasirnepal.com"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="dev-seo-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                SEO Browser &amp; Google Search Title (50–70 chars ideal)
              </label>
              <input
                id="dev-seo-title"
                data-testid="seo-title-input"
                type="text"
                maxLength={120}
                value={draft.seoTitle ?? ''}
                onChange={(e) => {
                  dirtyBrandingRef.current = true;
                  setDraft((prev) => ({ ...prev, seoTitle: e.target.value }));
                }}
                placeholder="BauuchaSirNepal — Instant Nepal Game Top-Ups & Gift Cards (NPR)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="dev-seo-description"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                SEO Meta Description (120–160 chars ideal)
              </label>
              <textarea
                id="dev-seo-description"
                data-testid="seo-description-input"
                rows={2}
                maxLength={320}
                value={draft.seoDescription ?? ''}
                onChange={(e) => {
                  dirtyBrandingRef.current = true;
                  setDraft((prev) => ({ ...prev, seoDescription: e.target.value }));
                }}
                placeholder="Buy Free Fire Diamonds, PUBG Mobile UC, MLBB, Roblox Robux, UniPin Vouchers & Apple Gift Cards in Nepal (NPR) via eSewa QR."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="dev-seo-keywords"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Target SEO Keywords (comma-separated)
              </label>
              <input
                id="dev-seo-keywords"
                data-testid="seo-keywords-input"
                type="text"
                maxLength={400}
                value={draft.seoKeywords ?? ''}
                onChange={(e) => {
                  dirtyBrandingRef.current = true;
                  setDraft((prev) => ({ ...prev, seoKeywords: e.target.value }));
                }}
                placeholder="BauuchaSirNepal, Nepal game top-up, Free Fire diamond Nepal, eSewa top up..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="dev-gsc-token"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Google Search Console Verification Code (paste token or full HTML meta/google*.html filename)
              </label>
              <input
                id="dev-gsc-token"
                data-testid="seo-gsc-token-input"
                type="text"
                maxLength={180}
                value={draft.googleSiteVerification ?? ''}
                onChange={(e) => {
                  dirtyBrandingRef.current = true;
                  setDraft((prev) => ({ ...prev, googleSiteVerification: e.target.value }));
                }}
                placeholder="Paste Google meta content token or google1234567890abcdef.html"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            {seoSaveStatus ? (
              <p
                role={seoSaveStatus.type === 'err' ? 'alert' : 'status'}
                className={`text-xs font-medium ${
                  seoSaveStatus.type === 'ok'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {seoSaveStatus.text}
              </p>
            ) : null}

            <button
              type="submit"
              data-testid="save-seo-live-btn"
              disabled={seoSaving}
              className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: storeConfig.accentColor }}
            >
              {seoSaving ? 'Applying Live...' : 'Save & Apply Live Now'}
            </button>
          </div>

          <div className="lg:col-span-5 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911] p-4 text-xs">
            <div className="font-bold text-slate-900 dark:text-white">
              Live Sitemap, Search Console &amp; Custom Domain Links
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                    XML Sitemap (Submit in Search Console)
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    /sitemap.xml
                  </div>
                </div>
                <a
                  href="/sitemap.xml"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>

              <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                    Robots Rules &amp; Crawl Policy
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    /robots.txt
                  </div>
                </div>
                <a
                  href="/robots.txt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              <div className="font-semibold text-slate-900 dark:text-white">
                How to Connect Domain &amp; Google Search Console:
              </div>
              <p>
                1. Save your domain above (for example <span className="font-mono">bauuchasirnepal.com</span>) so canonical links and <span className="font-mono">/sitemap.xml</span> point to it live.
              </p>
              <p>
                2. Point your registrar CNAME (<span className="font-mono">www</span>) or A record to your Cloud Run / Hosting host IP, then paste your Search Console code above and click Save.
              </p>
              <p>
                3. Both <span className="font-mono">&lt;meta name=&quot;google-site-verification&quot;&gt;</span> and <span className="font-mono">/google*.html</span> verify automatically, and submitting <span className="font-mono">/sitemap.xml</span> indexes every product page.
              </p>
            </div>

            {seoAuditResult ? (
              <div
                data-testid="seo-audit-summary"
                className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-1.5 text-[11px]"
              >
                <div className="font-bold text-emerald-800 dark:text-emerald-300">
                  Live Audit: {seoAuditResult.indexedUrlCount} Sitemap URLs · {seoAuditResult.brokenLinks.length} Broken Links
                </div>
                <div className="text-slate-700 dark:text-slate-300">
                  Canonical: <span className="font-mono">{seoAuditResult.canonicalOrigin}</span>
                </div>
                <div className="flex flex-wrap gap-3 text-slate-700 dark:text-slate-300">
                  <span>Title: {seoAuditResult.checks.titleLength} chars ({seoAuditResult.checks.titleOk ? 'OK' : 'Short'})</span>
                  <span>Desc: {seoAuditResult.checks.descriptionLength} chars ({seoAuditResult.checks.descriptionOk ? 'OK' : 'Short'})</span>
                  <span>Keywords: {seoAuditResult.checks.keywordsCount}</span>
                </div>
              </div>
            ) : null}
          </div>
        </form>
      </div>

      {/* Live Stock Manager (Always Live across Storefront, Checkout, Tabs & Firestore) */}
      <div
        className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-4"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-slate-600 dark:text-slate-300" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                Live Stock Availability (Always Live)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Toggle any title or currency pack In Stock / Out of Stock — updates storefront and checkout immediately.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {storeConfig.outOfStockIds.length === 1
              ? '1 paused item'
              : `${storeConfig.outOfStockIds.length} paused items`}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {games.map((game) => {
            const gameInStock = isItemInStock(storeConfig.outOfStockIds, game.id);
            const isExpanded = expandedStockGameId === game.id;
            return (
              <div
                key={game.id}
                className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {game.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {game.packages.filter((p) => isPackageAvailable(storeConfig.outOfStockIds, game.id, p.id)).length}{' '}
                      / {game.packages.length} packs live
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid={`stock-toggle-${game.id}`}
                    onClick={() => toggleStockItem(game.id)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded border shrink-0 cursor-pointer ${
                      gameInStock
                        ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-white dark:bg-slate-900'
                        : 'border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-white dark:bg-slate-900'
                    }`}
                  >
                    {gameInStock ? 'In Stock' : 'Out of Stock'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setExpandedStockGameId(isExpanded ? null : game.id)}
                  className="text-xs font-medium hover:underline cursor-pointer"
                  style={{ color: storeConfig.accentColor }}
                >
                  {isExpanded ? 'Hide packages' : 'Manage package stock'}
                </button>

                {isExpanded ? (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {game.packages.map((pkg) => {
                      const pkgInStock = isItemInStock(storeConfig.outOfStockIds, pkg.id);
                      return (
                        <div
                          key={pkg.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-slate-700 dark:text-slate-300 truncate">
                            {pkg.label}
                          </span>
                          <button
                            type="button"
                            data-testid={`stock-toggle-${pkg.id}`}
                            onClick={() => toggleStockItem(pkg.id)}
                            className={`px-2 py-0.5 rounded border text-[11px] font-medium shrink-0 cursor-pointer ${
                              pkgInStock
                                ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                : 'border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {pkgInStock ? 'In Stock' : 'Out'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Visual Studio, Theme Presets & Complete Storefront Media Customizer */}
      <div
        data-testid="dev-visual-studio"
        className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-8"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-indigo-500" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                Visual Studio, Theme Presets & Image Customizer
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Customize hero artwork, all game card images (upload from device, URL, or studio gallery), display fonts, and theme presets.
              </p>
            </div>
          </div>
          {mediaError ? (
            <span
              role="alert"
              className="text-xs font-semibold text-rose-600 dark:text-rose-400 shrink-0"
            >
              {mediaError}
            </span>
          ) : mediaNotice ? (
            <span
              role="status"
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0"
            >
              {mediaNotice}
            </span>
          ) : null}
        </div>

        {/* Row 1: 1-Click Studio Theme Presets + Typography, Surface & Aspect Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Palette className="w-3.5 h-3.5" aria-hidden="true" />
              <span>1-Click Studio Theme Presets</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STUDIO_THEME_PRESETS.map((preset) => {
                const isSelected =
                  storeConfig.surfaceStyle === preset.surfaceStyle &&
                  storeConfig.fontPairing === preset.fontPairing &&
                  storeConfig.accentColor.toLowerCase() === preset.accentColor.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`studio-preset-${preset.id}`}
                    onClick={() => handleApplyStudioPreset(preset.id)}
                    className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-500/5 dark:bg-indigo-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911] hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold font-display text-slate-900 dark:text-white">
                        {preset.name}
                      </span>
                      <span
                        className="w-4 h-4 rounded-sm border border-white/20 shrink-0"
                        style={{ backgroundColor: preset.accentColor }}
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4 bg-slate-50/70 dark:bg-[#060911] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <div className="space-y-1.5">
              <label
                htmlFor="dev-font-pairing"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Display Font Pairing
              </label>
              <select
                id="dev-font-pairing"
                value={draft.fontPairing}
                onChange={(e) => {
                  const nextFp = e.target.value as FontPairing;
                  setDraft((prev) => ({ ...prev, fontPairing: nextFp }));
                  updateStoreConfig({ fontPairing: nextFp });
                  showStudioNotice('Display typography updated.');
                }}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
              >
                {(Object.keys(FONT_PAIRING_META) as FontPairing[]).map((fp) => (
                  <option key={fp} value={fp}>
                    {FONT_PAIRING_META[fp].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Surface Style
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-[#0B101B] border border-slate-200 dark:border-slate-800 rounded-lg">
                  {(['obsidian', 'editorial', 'clean'] as SurfaceStyle[]).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => {
                        setDraft((prev) => ({ ...prev, surfaceStyle: style }));
                        updateStoreConfig({ surfaceStyle: style });
                      }}
                      className={`py-1 text-[11px] font-medium rounded capitalize cursor-pointer ${
                        draft.surfaceStyle === style
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Card Image Aspect
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#0B101B] border border-slate-200 dark:border-slate-800 rounded-lg">
                  {(['4/3', '16/9'] as CardAspect[]).map((asp) => (
                    <button
                      key={asp}
                      type="button"
                      onClick={() => {
                        setDraft((prev) => ({ ...prev, cardAspect: asp }));
                        updateStoreConfig({ cardAspect: asp });
                      }}
                      className={`py-1 text-[11px] font-mono font-medium rounded cursor-pointer ${
                        draft.cardAspect === asp
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {asp}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Row 2: Hero Showcase Banner Image Customizer */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold font-display text-slate-900 dark:text-white">
              <ImagePlus className="w-4 h-4 text-indigo-500" aria-hidden="true" />
              <h3>Hero Showcase Artwork</h3>
            </div>
            <label
              htmlFor="dev-hero-upload"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload Hero Image</span>
              <input
                id="dev-hero-upload"
                type="file"
                accept="image/*"
                onChange={handleHeroFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-4 aspect-video rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#060911]">
              <img
                src={heroImageSrc}
                alt="Current hero showcase preview"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="lg:col-span-8 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="dev-hero-image-url"
                  type="text"
                  aria-label="Hero showcase image URL"
                  value={heroUrlDraft}
                  onChange={(e) => {
                    dirtyHeroUrlRef.current = true;
                    setHeroUrlDraft(e.target.value);
                  }}
                  placeholder="/src/assets/images/... or https://..."
                  className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  data-testid="dev-apply-hero-url"
                  onClick={() => handleApplyHeroUrl()}
                  className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer shrink-0"
                  style={{ backgroundColor: storeConfig.accentColor }}
                >
                  Apply URL
                </button>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {ARTWORK_PRESETS.slice(0, 6).map((preset) => {
                  const selected = draft.heroImageUrl === preset.url;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`dev-hero-preset-${preset.id}`}
                      onClick={() => handleApplyHeroUrl(preset.url)}
                      title={preset.label}
                      className={`group rounded-md overflow-hidden border text-left cursor-pointer ${
                        selected
                          ? 'border-indigo-500 ring-2 ring-indigo-500/40'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-400'
                      }`}
                    >
                      <div className="aspect-video bg-[#060911] overflow-hidden">
                        <img
                          src={preset.url}
                          alt={preset.label}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      </div>
                      <div className="px-1.5 py-1 text-[10px] font-medium text-slate-700 dark:text-slate-300 truncate bg-white dark:bg-[#060911]">
                        {preset.label.split(' (')[0]}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Row 3: All 4 Game Cards Media, Title, Currency & Accent Customizer */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-6 space-y-4">
          <div>
            <h3 className="text-sm font-bold font-display text-slate-900 dark:text-white">
              Game Cards Media, Titles & Accent Customizer
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Replace any card image (upload, paste URL, or pick from the studio gallery) and customize titles, currency labels, delivery speeds, or CTA accents.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {games.map((game) => {
              const seedGame = INITIAL_GAMES.find((g) => g.id === game.id) ?? game;
              const custom = gameDrafts[game.id] ?? {};
              const titleVal = custom.title ?? game.title;
              const publisherVal = custom.publisher ?? game.publisher;
              const currencyVal = custom.currencyName ?? game.currencyName;
              const speedVal = custom.deliverySpeed ?? game.deliverySpeed;
              const accentVal = custom.accentHex ?? game.accentHex;
              const imageUrlVal = custom.imageUrl ?? seedGame.imageUrl ?? '';

              return (
                <div
                  key={game.id}
                  data-testid={`dev-game-customizer-${game.id}`}
                  className="border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911] rounded-lg p-4 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-24 aspect-[4/3] rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#090D16] shrink-0">
                      <img
                        src={game.imageUrl || seedGame.imageUrl || HERO_SHOWCASE_IMAGE}
                        alt={`${game.title} thumbnail`}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.currentTarget;
                          const fallback = seedGame.imageUrl || HERO_SHOWCASE_IMAGE;
                          if (fallback && target.src !== fallback && !target.dataset.fallbackApplied) {
                            target.dataset.fallbackApplied = '1';
                            target.src = fallback;
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold font-display text-slate-900 dark:text-white truncate">
                          {game.title}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <label
                            htmlFor={`dev-upload-${game.id}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Upload className="w-3 h-3" aria-hidden="true" />
                            <span>Upload</span>
                            <input
                              id={`dev-upload-${game.id}`}
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleGameFileUpload(game.id, e)}
                              className="sr-only"
                            />
                          </label>
                          <button
                            type="button"
                            data-testid={`dev-reset-game-${game.id}`}
                            onClick={async () => {
                              dirtyGameIdsRef.current.delete(game.id);
                              setGameDrafts((prev) => {
                                const copy = { ...prev };
                                delete copy[game.id];
                                return copy;
                              });
                              try {
                                await resetGameCustomization(game.id);
                                showStudioNotice(`Reset ${seedGame.title} card defaults.`);
                              } catch (err) {
                                console.error('Failed to reset game card:', err);
                                setMediaError('Could not reset game card defaults.');
                              }
                            }}
                            className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Reset
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Studio artwork preset for ${seedGame.title}`}
                          value={
                            ARTWORK_PRESETS.some((p) => p.url === imageUrlVal) ? imageUrlVal : ''
                          }
                          onChange={(e) => {
                            if (e.target.value) {
                              void handleCommitGameDraft(game.id, { imageUrl: e.target.value });
                            }
                          }}
                          className="w-full px-2.5 py-1.5 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                        >
                          <option value="">Choose studio preset artwork...</option>
                          {ARTWORK_PRESETS.map((art) => (
                            <option key={art.id} value={art.url}>
                              {art.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={`dev-game-img-${game.id}`}
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Custom Image URL
                    </label>
                    <input
                      id={`dev-game-img-${game.id}`}
                      data-testid={`dev-game-image-url-${game.id}`}
                      type="text"
                      value={imageUrlVal}
                      onChange={(e) => {
                        dirtyGameIdsRef.current.add(game.id);
                        setGameDrafts((prev) => ({
                          ...prev,
                          [game.id]: { ...(prev[game.id] ?? {}), imageUrl: e.target.value },
                        }));
                      }}
                      onBlur={() => {
                        if (dirtyGameIdsRef.current.has(game.id)) {
                          void handleCommitGameDraft(game.id);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label
                        htmlFor={`dev-game-title-${game.id}`}
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Display Title
                      </label>
                      <input
                        id={`dev-game-title-${game.id}`}
                        data-testid={`dev-game-title-${game.id}`}
                        type="text"
                        maxLength={80}
                        value={titleVal}
                        onChange={(e) => {
                          dirtyGameIdsRef.current.add(game.id);
                          setGameDrafts((prev) => ({
                            ...prev,
                            [game.id]: { ...(prev[game.id] ?? {}), title: e.target.value },
                          }));
                        }}
                        onBlur={() => {
                          if (dirtyGameIdsRef.current.has(game.id)) {
                            void handleCommitGameDraft(game.id);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor={`dev-game-currency-${game.id}`}
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Currency Label
                      </label>
                      <input
                        id={`dev-game-currency-${game.id}`}
                        data-testid={`dev-game-currency-${game.id}`}
                        type="text"
                        maxLength={48}
                        value={currencyVal}
                        onChange={(e) => {
                          dirtyGameIdsRef.current.add(game.id);
                          setGameDrafts((prev) => ({
                            ...prev,
                            [game.id]: { ...(prev[game.id] ?? {}), currencyName: e.target.value },
                          }));
                        }}
                        onBlur={() => {
                          if (dirtyGameIdsRef.current.has(game.id)) {
                            void handleCommitGameDraft(game.id);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor={`dev-game-pub-${game.id}`}
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Publisher
                      </label>
                      <input
                        id={`dev-game-pub-${game.id}`}
                        type="text"
                        maxLength={60}
                        value={publisherVal}
                        onChange={(e) => {
                          dirtyGameIdsRef.current.add(game.id);
                          setGameDrafts((prev) => ({
                            ...prev,
                            [game.id]: { ...(prev[game.id] ?? {}), publisher: e.target.value },
                          }));
                        }}
                        onBlur={() => {
                          if (dirtyGameIdsRef.current.has(game.id)) {
                            void handleCommitGameDraft(game.id);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor={`dev-game-speed-${game.id}`}
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Delivery Speed & Accent
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id={`dev-game-speed-${game.id}`}
                          type="text"
                          maxLength={48}
                          value={speedVal}
                          onChange={(e) => {
                            dirtyGameIdsRef.current.add(game.id);
                            setGameDrafts((prev) => ({
                              ...prev,
                              [game.id]: { ...(prev[game.id] ?? {}), deliverySpeed: e.target.value },
                            }));
                          }}
                          onBlur={() => {
                            if (dirtyGameIdsRef.current.has(game.id)) {
                              void handleCommitGameDraft(game.id);
                            }
                          }}
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                        />
                        <input
                          type="color"
                          aria-label={`Accent color for ${seedGame.title}`}
                          value={accentVal}
                          onChange={(e) =>
                            handleCommitGameDraft(game.id, { accentHex: e.target.value })
                          }
                          className="w-8 h-7 p-0 border border-slate-300 dark:border-slate-700 rounded cursor-pointer bg-transparent shrink-0"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      data-testid={`dev-manage-packages-${game.id}`}
                      onClick={() =>
                        setExpandedPkgGameId(expandedPkgGameId === game.id ? null : game.id)
                      }
                      className="text-[11px] font-semibold hover:underline cursor-pointer"
                      style={{ color: storeConfig.accentColor }}
                    >
                      {expandedPkgGameId === game.id
                        ? `Hide Top-Ups & Prices (${game.packages.length})`
                        : `Manage Top-Ups, Weekly/Monthly & Prices (${game.packages.length})`}
                    </button>
                    <button
                      type="button"
                      data-testid={`dev-save-game-${game.id}`}
                      onClick={() => handleCommitGameDraft(game.id)}
                      className="px-3 py-1.5 text-[11px] font-semibold text-white rounded-md cursor-pointer"
                      style={{ backgroundColor: storeConfig.accentColor }}
                    >
                      Save Card
                    </button>
                  </div>

                  {expandedPkgGameId === game.id ? (
                    <div
                      data-testid={`dev-packages-panel-${game.id}`}
                      className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          Top-Ups & Memberships ({storeConfig.defaultCurrency} Prices)
                        </span>
                        {(storeConfig.gameCustomizations?.[game.id]?.removedPackageIds?.length ??
                          0) > 0 ? (
                          <button
                            type="button"
                            onClick={() => handleRestoreGamePackages(game.id)}
                            className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            Restore removed packs
                          </button>
                        ) : null}
                      </div>

                      <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                        {game.packages.map((pkg) => {
                          const displayPrice = convertFromUsd(
                            pkg.priceUsd,
                            storeConfig.defaultCurrency
                          );
                          const rowLabel = pkgLabelInputs[pkg.id] ?? pkg.label;
                          const rowPrice = pkgPriceInputs[pkg.id] ?? String(displayPrice);
                          return (
                            <div
                              key={pkg.id}
                              data-testid={`dev-pkg-row-${pkg.id}`}
                              className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] text-[11px]"
                            >
                              <input
                                type="text"
                                aria-label={`Package label for ${pkg.label}`}
                                value={rowLabel}
                                onChange={(e) => {
                                  dirtyPkgIdsRef.current.add(pkg.id);
                                  setPkgLabelInputs((prev) => ({
                                    ...prev,
                                    [pkg.id]: e.target.value,
                                  }));
                                }}
                                onBlur={() => {
                                  const nextLabel = rowLabel.trim();
                                  const num = parsePriceInput(rowPrice);
                                  if (nextLabel && nextLabel !== pkg.label && Number.isFinite(num) && num > 0) {
                                    handleUpdatePackagePrice(game.id, pkg, rowPrice, nextLabel);
                                  }
                                }}
                                className="flex-1 min-w-[110px] px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060911] text-slate-900 dark:text-white"
                              />
                              <div className="flex items-center gap-1 shrink-0">
                                <span className="text-[10px] font-mono text-slate-500">
                                  {storeConfig.defaultCurrency}
                                </span>
                                <input
                                  type="number"
                                  step={storeConfig.defaultCurrency === 'NPR' || storeConfig.defaultCurrency === 'JPY' || storeConfig.defaultCurrency === 'IDR' ? '1' : '0.01'}
                                  min="0.01"
                                  data-testid={`dev-pkg-price-${pkg.id}`}
                                  aria-label={`Price in ${storeConfig.defaultCurrency} for ${pkg.label}`}
                                  value={rowPrice}
                                  onChange={(e) => {
                                    dirtyPkgIdsRef.current.add(pkg.id);
                                    setPkgPriceInputs((prev) => ({
                                      ...prev,
                                      [pkg.id]: e.target.value,
                                    }));
                                  }}
                                  onBlur={() => {
                                    const num = parsePriceInput(rowPrice);
                                    if (Number.isFinite(num) && num > 0 && num !== displayPrice) {
                                      handleUpdatePackagePrice(game.id, pkg, rowPrice, rowLabel);
                                    }
                                  }}
                                  className="w-20 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060911] text-slate-900 dark:text-white"
                                />
                              </div>
                              <button
                                type="button"
                                data-testid={`dev-pkg-save-${pkg.id}`}
                                onClick={() =>
                                  handleUpdatePackagePrice(game.id, pkg, rowPrice, rowLabel)
                                }
                                className="px-2 py-1 text-[10px] font-semibold rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                data-testid={`dev-pkg-remove-${pkg.id}`}
                                aria-label={`Remove ${pkg.label}`}
                                onClick={() => handleRemoveGamePackage(game.id, pkg.id)}
                                className="p-1 rounded text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {/* Add New Weekly / Monthly / Top-Up Pack */}
                      <div className="p-2.5 rounded border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-[#0B101B] space-y-2">
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          Add Weekly / Monthly / Custom Pack
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          <input
                            type="text"
                            data-testid={`dev-add-pkg-label-${game.id}`}
                            placeholder="e.g. Monthly Gold Pass"
                            value={newPackDrafts[game.id]?.label ?? ''}
                            onChange={(e) =>
                              setNewPackDrafts((prev) => ({
                                ...prev,
                                [game.id]: {
                                  label: e.target.value,
                                  price: prev[game.id]?.price ?? '250',
                                  units: prev[game.id]?.units ?? '100',
                                  bonus: prev[game.id]?.bonus ?? '0',
                                  popular: prev[game.id]?.popular ?? false,
                                },
                              }))
                            }
                            className="col-span-2 px-2 py-1.5 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                          />
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            data-testid={`dev-add-pkg-price-${game.id}`}
                            placeholder={`Price (${storeConfig.defaultCurrency})`}
                            value={newPackDrafts[game.id]?.price ?? '250'}
                            onChange={(e) =>
                              setNewPackDrafts((prev) => ({
                                ...prev,
                                [game.id]: {
                                  label: prev[game.id]?.label ?? '',
                                  price: e.target.value,
                                  units: prev[game.id]?.units ?? '100',
                                  bonus: prev[game.id]?.bonus ?? '0',
                                  popular: prev[game.id]?.popular ?? false,
                                },
                              }))
                            }
                            className="px-2 py-1.5 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                          />
                          <input
                            type="number"
                            min="1"
                            placeholder="Units (e.g. 500)"
                            value={newPackDrafts[game.id]?.units ?? '100'}
                            onChange={(e) =>
                              setNewPackDrafts((prev) => ({
                                ...prev,
                                [game.id]: {
                                  label: prev[game.id]?.label ?? '',
                                  price: prev[game.id]?.price ?? '250',
                                  units: e.target.value,
                                  bonus: prev[game.id]?.bonus ?? '0',
                                  popular: prev[game.id]?.popular ?? false,
                                },
                              }))
                            }
                            className="px-2 py-1.5 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={newPackDrafts[game.id]?.popular ?? false}
                              onChange={(e) =>
                                setNewPackDrafts((prev) => ({
                                  ...prev,
                                  [game.id]: {
                                    label: prev[game.id]?.label ?? '',
                                    price: prev[game.id]?.price ?? '250',
                                    units: prev[game.id]?.units ?? '100',
                                    bonus: prev[game.id]?.bonus ?? '0',
                                    popular: e.target.checked,
                                  },
                                }))
                              }
                            />
                            <span>Mark default / popular</span>
                          </label>
                          <button
                            type="button"
                            data-testid={`dev-add-pkg-btn-${game.id}`}
                            onClick={() => handleAddGamePackage(game.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white rounded cursor-pointer"
                            style={{ backgroundColor: storeConfig.accentColor }}
                          >
                            <Plus className="w-3 h-3" aria-hidden="true" />
                            <span>Add Top-Up Pack</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Column 1: Branding, Announcement Banner, Customer Support Phone + Developer Access PIN */}
        <div className="lg:col-span-6 space-y-6">
          <form
            onSubmit={handleSaveBranding}
            className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-5"
            style={{ borderRadius: 'var(--brand-radius)' }}
          >
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                {t.developer.brandingSection} & Customer Support
              </h2>
              {brandingError ? (
                <span role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {brandingError}
                </span>
              ) : savedNotice ? (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  Changes saved
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="dev-brand-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.developer.brandName}
                </label>
                <input
                  id="dev-brand-name"
                  type="text"
                  maxLength={48}
                  value={draft.brandName}
                  onChange={(e) => {
                    dirtyBrandingRef.current = true;
                    setDraft((prev) => ({ ...prev, brandName: e.target.value }));
                  }}
                  onBlur={() => {
                    dirtyBrandingRef.current = false;
                    void updateStoreConfig({ brandName: draft.brandName }).catch((err) =>
                      console.error('Brand name sync error:', err)
                    );
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dev-support-phone"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3 h-3" aria-hidden="true" />
                    <span>Customer Support Phone</span>
                  </span>
                </label>
                <input
                  id="dev-support-phone"
                  type="tel"
                  maxLength={32}
                  value={draft.supportPhone}
                  onChange={(e) => {
                    dirtyBrandingRef.current = true;
                    setDraft((prev) => ({ ...prev, supportPhone: e.target.value }));
                  }}
                  onBlur={() => {
                    dirtyBrandingRef.current = false;
                    void updateStoreConfig({ supportPhone: draft.supportPhone }).catch((err) =>
                      console.error('Support phone sync error:', err)
                    );
                  }}
                  placeholder="+977 980-000-0000"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="dev-support-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.developer.supportEmail}
                </label>
                <input
                  id="dev-support-email"
                  type="email"
                  maxLength={160}
                  value={draft.supportEmail}
                  onChange={(e) => {
                    dirtyBrandingRef.current = true;
                    setDraft((prev) => ({ ...prev, supportEmail: e.target.value }));
                  }}
                  onBlur={() => {
                    dirtyBrandingRef.current = false;
                    void updateStoreConfig({ supportEmail: draft.supportEmail }).catch((err) =>
                      console.error('Support email sync error:', err)
                    );
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="dev-hero-badge"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Hero Kicker Label
                </label>
                <input
                  id="dev-hero-badge"
                  type="text"
                  maxLength={60}
                  value={draft.heroBadge}
                  onChange={(e) => {
                    dirtyBrandingRef.current = true;
                    setDraft((prev) => ({ ...prev, heroBadge: e.target.value }));
                  }}
                  onBlur={() => {
                    dirtyBrandingRef.current = false;
                    void updateStoreConfig({ heroBadge: draft.heroBadge }).catch((err) =>
                      console.error('Hero badge sync error:', err)
                    );
                  }}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dev-hero-caption"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Hero Artwork Caption
                </label>
                <input
                  id="dev-hero-caption"
                  type="text"
                  maxLength={120}
                  value={draft.heroCaption}
                  onChange={(e) => {
                    dirtyBrandingRef.current = true;
                    setDraft((prev) => ({ ...prev, heroCaption: e.target.value }));
                  }}
                  onBlur={() => {
                    dirtyBrandingRef.current = false;
                    void updateStoreConfig({ heroCaption: draft.heroCaption }).catch((err) =>
                      console.error('Hero caption sync error:', err)
                    );
                  }}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="dev-promo-notice"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Top Announcement Ribbon (leave empty to hide)
              </label>
              <input
                id="dev-promo-notice"
                type="text"
                maxLength={140}
                value={draft.promoNotice}
                onChange={(e) => {
                  dirtyBrandingRef.current = true;
                  setDraft((prev) => ({ ...prev, promoNotice: e.target.value }));
                }}
                onBlur={() => {
                  dirtyBrandingRef.current = false;
                  void updateStoreConfig({ promoNotice: draft.promoNotice }).catch((err) =>
                    console.error('Promo notice sync error:', err)
                  );
                }}
                placeholder="24/7 Nepal Instant Delivery..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="dev-hero-headline"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {t.developer.heroHeadline}
              </label>
              <input
                id="dev-hero-headline"
                type="text"
                maxLength={120}
                value={draft.heroHeadline}
                onChange={(e) => setDraft((prev) => ({ ...prev, heroHeadline: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="dev-hero-subheadline"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {t.developer.heroSubheadline}
              </label>
              <textarea
                id="dev-hero-subheadline"
                rows={2}
                maxLength={240}
                value={draft.heroSubheadline}
                onChange={(e) => setDraft((prev) => ({ ...prev, heroSubheadline: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.developer.themeMode}
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, themeMode: 'light' }));
                      updateStoreConfig({ themeMode: 'light' });
                    }}
                    className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      draft.themeMode === 'light'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {t.developer.light}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, themeMode: 'dark' }));
                      updateStoreConfig({ themeMode: 'dark' });
                    }}
                    className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      draft.themeMode === 'dark'
                        ? 'bg-slate-800 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {t.developer.dark}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dev-currency"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.developer.defaultCurrency}
                </label>
                <select
                  id="dev-currency"
                  value={draft.defaultCurrency}
                  onChange={(e) => {
                    const nextCur = e.target.value as CurrencyCode;
                    setDraft((prev) => ({ ...prev, defaultCurrency: nextCur }));
                    updateStoreConfig({ defaultCurrency: nextCur });
                  }}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="NPR">NPR (Rs. Nepal)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="JPY">JPY (¥)</option>
                  <option value="IDR">IDR (Rp)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.developer.accentColor}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENT_PRESETS.map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      aria-label={`Select accent color ${preset.name}`}
                      onClick={() => {
                        setDraft((prev) => ({ ...prev, accentColor: preset.hex }));
                        updateStoreConfig({ accentColor: preset.hex });
                      }}
                      className={`w-7 h-7 rounded-md border-2 cursor-pointer ${
                        draft.accentColor.toLowerCase() === preset.hex.toLowerCase()
                          ? 'border-slate-900 dark:border-white scale-110'
                          : 'border-transparent'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom accent color picker"
                    value={draft.accentColor}
                    onChange={(e) => {
                      const hex = e.target.value;
                      setDraft((prev) => ({ ...prev, accentColor: hex }));
                      updateStoreConfig({ accentColor: hex });
                    }}
                    className="w-8 h-7 p-0 border border-slate-300 dark:border-slate-700 rounded cursor-pointer bg-transparent"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.developer.cardRadius}
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {(['sharp', 'balanced', 'soft'] as CardRadius[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setDraft((prev) => ({ ...prev, cardRadius: r }));
                        updateStoreConfig({ cardRadius: r });
                      }}
                      className={`py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer ${
                        draft.cardRadius === r
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.showBonusRates}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setDraft((prev) => ({ ...prev, showBonusRates: checked }));
                  updateStoreConfig({ showBonusRates: checked });
                }}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              <span>{t.developer.showBonusRates}</span>
            </label>

            <div className="pt-2 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={async () => {
                  dirtyBrandingRef.current = false;
                  dirtyHeroUrlRef.current = false;
                  dirtyGameIdsRef.current.clear();
                  setBrandingError(null);
                  try {
                    await resetStoreConfig();
                    setSavedNotice(true);
                    window.setTimeout(() => setSavedNotice(false), 2500);
                  } catch (err) {
                    console.error('Reset store config failed:', err);
                    setBrandingError('Could not reset store settings.');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.developer.resetDefaults}</span>
              </button>

              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-white rounded-lg transition-opacity hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: storeConfig.accentColor }}
              >
                {t.developer.saveBranding}
              </button>
            </div>
          </form>

          {/* Server-Verified Owner Security & Code Update */}
          <div
            className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-4"
            style={{ borderRadius: 'var(--brand-radius)' }}
          >
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <ShieldCheck className="w-4 h-4 text-emerald-500" aria-hidden="true" />
              <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                Owner Authentication & Developer Code
              </h2>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Developer Mode is strictly locked to store owner{' '}
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                bauchasir1@gmail.com
              </span>
              , your personal Developer Code, or 6-digit email verification codes. Any wrong Developer Code attempt immediately locks code retries until unlocked via owner email verification.
            </p>

            <div className="text-xs font-mono text-slate-700 dark:text-slate-300">
              Mode:{' '}
              {adminAuthStatus?.envConfigured
                ? 'Server ADMIN_PASSCODE active'
                : adminAuthStatus?.hasPasscode
                  ? adminAuthStatus.passcodeLocked
                    ? 'Owner Developer Code active (locked pending Email OTP)'
                    : 'Owner Developer Code active (1-strike Email OTP lock armed)'
                  : 'Google / Email OTP active (set your code below)'}
            </div>

            {!adminAuthStatus?.envConfigured ? (
              <form
                data-testid="change-dev-code-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setDevCodeStatus(null);
                  if (newDevCode.trim() !== confirmDevCode.trim()) {
                    setDevCodeStatus({ type: 'err', text: 'Developer codes do not match.' });
                    return;
                  }
                  setDevCodeSaving(true);
                  try {
                    await changeAdminPasscode(newDevCode);
                    setNewDevCode('');
                    setConfirmDevCode('');
                    setDevCodeStatus({
                      type: 'ok',
                      text: 'Owner Developer Code saved and encrypted on server.',
                    });
                  } catch (err) {
                    setDevCodeStatus({
                      type: 'err',
                      text: err instanceof Error ? err.message : 'Could not update Developer Code.',
                    });
                  } finally {
                    setDevCodeSaving(false);
                  }
                }}
                className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Set or Change Your Owner Developer Code</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="password"
                    data-testid="new-dev-code-input"
                    value={newDevCode}
                    onChange={(e) => setNewDevCode(e.target.value)}
                    placeholder="New code (8+ chars)"
                    required
                    minLength={8}
                    className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                  <input
                    type="password"
                    data-testid="confirm-dev-code-input"
                    value={confirmDevCode}
                    onChange={(e) => setConfirmDevCode(e.target.value)}
                    placeholder="Confirm new code"
                    required
                    minLength={8}
                    className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                {devCodeStatus ? (
                  <p
                    role={devCodeStatus.type === 'err' ? 'alert' : 'status'}
                    className={`text-xs font-medium ${
                      devCodeStatus.type === 'ok'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {devCodeStatus.text}
                  </p>
                ) : null}
                <button
                  type="submit"
                  data-testid="save-dev-code-btn"
                  disabled={devCodeSaving}
                  className="px-4 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: storeConfig.accentColor }}
                >
                  {devCodeSaving ? 'Saving Code...' : 'Save Developer Code'}
                </button>
              </form>
            ) : null}

            {adminToken && !isAdmin ? (
              <button
                type="button"
                onClick={() => logoutAdmin()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lock Admin Session</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Column 2: Nepal & Global 24/7 Payment Methods + All 19 Languages + Cloud Storage */}
        <div className="lg:col-span-6 space-y-6">
          <form
            onSubmit={handleAddMethod}
            className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-4"
            style={{ borderRadius: 'var(--brand-radius)' }}
          >
            <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
              {t.developer.addMethodTitle} (Nepal 24/7 & Global)
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="pm-name-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.developer.methodName}
                </label>
                <input
                  id="pm-name-input"
                  type="text"
                  value={pmName}
                  onChange={(e) => setPmName(e.target.value)}
                  placeholder="Moru / Nabil SmartBank"
                  required
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="pm-code-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.developer.methodCode}
                </label>
                <input
                  id="pm-code-input"
                  type="text"
                  value={pmCode}
                  onChange={(e) => setPmCode(e.target.value)}
                  placeholder="MORU_NP"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="pm-region-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.developer.methodRegion}
                </label>
                <input
                  id="pm-region-input"
                  type="text"
                  value={pmRegion}
                  onChange={(e) => setPmRegion(e.target.value)}
                  placeholder="Nepal · 24/7 Instant"
                  required
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label
                    htmlFor="pm-currency-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {t.developer.methodCurrency}
                  </label>
                  <input
                    id="pm-currency-input"
                    type="text"
                    value={pmCurrency}
                    onChange={(e) => setPmCurrency(e.target.value)}
                    placeholder="NPR"
                    className="w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="pm-fee-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {t.developer.methodFee}
                  </label>
                  <input
                    id="pm-fee-input"
                    type="number"
                    step="0.1"
                    min="0"
                    max="25"
                    value={pmFee}
                    onChange={(e) => setPmFee(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="pm-category-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.developer.methodCategory}
                </label>
                <select
                  id="pm-category-select"
                  value={pmCategory}
                  onChange={(e) => setPmCategory(e.target.value as PaymentCategory)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="ewallet">eSewa / Mobile Payment</option>
                  <option value="bank">Bank / QR Transfer</option>
                  <option value="card">Card Network</option>
                  <option value="crypto">Crypto / Stablecoin</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="pm-settlement-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.developer.methodSettlement}
                </label>
                <select
                  id="pm-settlement-select"
                  value={pmSettlement}
                  onChange={(e) => setPmSettlement(e.target.value as SettlementType)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="instant">Instant QR</option>
                  <option value="bank_rail">Bank Rail / QR</option>
                  <option value="wallet">eSewa Rail</option>
                  <option value="crypto_rail">On-Chain Rail</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label
                  htmlFor="pm-qr-url-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Merchant QR Image URL (or Upload)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="pm-qr-url-input"
                    type="text"
                    value={pmQrUrl}
                    onChange={(e) => setPmQrUrl(e.target.value)}
                    placeholder="https://... or upload QR"
                    className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                  <label
                    htmlFor="pm-new-qr-upload"
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>QR</span>
                    <input
                      id="pm-new-qr-upload"
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const token = await uploadCustomImage(
                            `pm-qr-new-${Date.now().toString(36)}`,
                            file
                          );
                          setPmQrUrl(token);
                          setPmError(null);
                        } catch (err) {
                          setPmError(
                            err instanceof Error ? err.message : 'Failed to upload QR image.'
                          );
                        }
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="pm-qr-note-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  QR Scan Instructions / Merchant ID
                </label>
                <input
                  id="pm-qr-note-input"
                  type="text"
                  maxLength={160}
                  value={pmQrNote}
                  onChange={(e) => setPmQrNote(e.target.value)}
                  placeholder="Scan eSewa QR · 9801124700"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={pmAlways247}
                onChange={(e) => setPmAlways247(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              <span>Operate 24/7 non-stop (always active)</span>
            </label>

            {pmError ? (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {pmError}
              </p>
            ) : null}

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
              style={{ backgroundColor: storeConfig.accentColor }}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.developer.addMethodBtn}</span>
            </button>
          </form>

          {/* Configured Payment Methods List + QR Code Editor */}
          <div
            className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-3"
            style={{ borderRadius: 'var(--brand-radius)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold font-display text-slate-900 dark:text-white">
                {t.developer.paymentsSection} ({paymentMethods.length})
              </h2>
              {pmListError ? (
                <span role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {pmListError}
                </span>
              ) : null}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {paymentMethods.map((method) => {
                const resolvedQr = resolveMediaSrc(method.qrCodeUrl, localMedia);
                const isEditingQr = editingQrMethodId === method.id;
                return (
                  <div key={method.id} className="py-3 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {method.name}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 truncate">
                          {method.region} · {method.currency} ·{' '}
                          <span className="font-mono tabular-nums">
                            {method.feePercent.toFixed(1)}%
                          </span>
                          {resolvedQr ? ' · QR Ready' : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          data-testid={`dev-pm-qr-btn-${method.id}`}
                          onClick={() => {
                            if (isEditingQr) {
                              setEditingQrMethodId(null);
                            } else {
                              setEditingQrMethodId(method.id);
                              setQrUrlDraft(method.qrCodeUrl ?? '');
                              setQrNoteDraft(method.qrNote ?? '');
                            }
                          }}
                          aria-label={`Manage QR Code for ${method.name}`}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-medium cursor-pointer ${
                            resolvedQr
                              ? 'border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                              : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <QrCode className="w-3 h-3" aria-hidden="true" />
                          <span>QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setPmListError(null);
                            try {
                              await togglePaymentMethod247(method.id);
                            } catch (err) {
                              console.error('Toggle 24/7 failed:', err);
                              setPmListError('Could not update 24/7 availability in cloud storage.');
                            }
                          }}
                          aria-label={`Toggle 24/7 for ${method.name}`}
                          className={`px-2 py-1 rounded border font-medium cursor-pointer ${
                            method.alwaysOnline
                              ? 'border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                              : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {method.alwaysOnline ? '24/7' : 'Scheduled'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setPmListError(null);
                            try {
                              await togglePaymentMethod(method.id);
                            } catch (err) {
                              console.error('Toggle payment method failed:', err);
                              setPmListError('Could not update gateway status in cloud storage.');
                            }
                          }}
                          aria-label={`Toggle ${method.name}`}
                          className={`px-2.5 py-1 rounded border font-medium cursor-pointer ${
                            method.enabled
                              ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {method.enabled ? 'Enabled' : 'Disabled'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setPmListError(null);
                            try {
                              await deletePaymentMethod(method.id);
                            } catch (err) {
                              console.error('Delete payment method failed:', err);
                              setPmListError('Could not delete payment gateway in cloud storage.');
                            }
                          }}
                          aria-label={`Remove ${method.name}`}
                          className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {isEditingQr ? (
                      <div
                        data-testid={`dev-pm-qr-editor-${method.id}`}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] space-y-2.5"
                      >
                        <div className="flex items-start gap-3">
                          {resolveMediaSrc(qrUrlDraft, localMedia) ? (
                            <div className="w-16 h-16 rounded bg-white p-1 border border-slate-200 shrink-0 overflow-hidden">
                              <img
                                src={resolveMediaSrc(qrUrlDraft, localMedia)}
                                alt={`${method.name} QR preview`}
                                className="w-full h-full object-contain"
                              />
                            </div>
                          ) : null}
                          <div className="flex-1 space-y-2 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                data-testid={`dev-pm-qr-url-${method.id}`}
                                value={qrUrlDraft}
                                onChange={(e) => setQrUrlDraft(e.target.value)}
                                placeholder="Paste QR image URL or upload"
                                className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                              />
                              <label
                                htmlFor={`pm-qr-upload-${method.id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                              >
                                <Upload className="w-3 h-3" aria-hidden="true" />
                                <span>Upload QR</span>
                                <input
                                  id={`pm-qr-upload-${method.id}`}
                                  type="file"
                                  accept="image/*"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (!file) return;
                                    try {
                                      const token = await uploadCustomImage(
                                        `pm-qr-${method.id}`,
                                        file
                                      );
                                      setQrUrlDraft(token);
                                      setPmListError(null);
                                    } catch (err) {
                                      setPmListError(
                                        err instanceof Error
                                          ? err.message
                                          : 'Failed to upload QR image.'
                                      );
                                    }
                                  }}
                                  className="sr-only"
                                />
                              </label>
                            </div>
                            <input
                              type="text"
                              data-testid={`dev-pm-qr-note-${method.id}`}
                              maxLength={160}
                              value={qrNoteDraft}
                              onChange={(e) => setQrNoteDraft(e.target.value)}
                              placeholder="Scan instructions / merchant phone ID"
                              className="w-full px-2.5 py-1.5 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-white"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  setPmListError(null);
                                  try {
                                    setQrUrlDraft('');
                                    await updatePaymentMethodQr(method.id, '', qrNoteDraft);
                                    showStudioNotice(`Cleared QR for ${method.name}.`);
                                  } catch (err) {
                                    console.error('Clear QR failed:', err);
                                    setPmListError('Could not clear QR code in cloud storage.');
                                  }
                                }}
                                className="px-2.5 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                              >
                                Clear QR
                              </button>
                              <button
                                type="button"
                                data-testid={`dev-pm-qr-save-${method.id}`}
                                onClick={async () => {
                                  setPmListError(null);
                                  try {
                                    let finalUrl = qrUrlDraft.trim();
                                    if (finalUrl.startsWith('data:image/')) {
                                      finalUrl = await importCustomMediaDataUrl(
                                        `pm-qr-${method.id}`,
                                        finalUrl
                                      );
                                      setQrUrlDraft(finalUrl);
                                    }
                                    await updatePaymentMethodQr(method.id, finalUrl, qrNoteDraft);
                                    setEditingQrMethodId(null);
                                    showStudioNotice(`Saved QR code for ${method.name}.`);
                                  } catch (err) {
                                    console.error('Save QR failed:', err);
                                    setPmListError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Could not save QR code to cloud storage.'
                                    );
                                  }
                                }}
                                className="px-3 py-1 text-[11px] font-semibold text-white rounded cursor-pointer"
                                style={{ backgroundColor: storeConfig.accentColor }}
                              >
                                Save QR
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          {/* All 19 App Languages & Storefront Visibility */}
          <div
            className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 space-y-4"
            style={{ borderRadius: 'var(--brand-radius)' }}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold font-display text-slate-900 dark:text-white">
                <Globe className="w-4 h-4" aria-hidden="true" />
                <h2>{t.developer.localizationSection}</h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.devPin.enabledLanguagesHint}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
              {LANGUAGE_CATALOG.map((item) => {
                const isActive = language === item.code;
                const isEnabled = draft.enabledLanguages.includes(item.code);
                return (
                  <div
                    key={item.code}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                      isActive
                        ? 'border-slate-900 dark:border-white bg-slate-50 dark:bg-slate-800/70'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setLanguage(item.code)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {item.nativeName}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 truncate">
                        {item.englishName} · {item.code.toUpperCase()}
                      </div>
                    </button>

                    <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isEnabled}
                        onChange={() => handleToggleEnabledLanguage(item.code)}
                        aria-label={`Enable ${item.englishName} in storefront`}
                        className="rounded border-slate-300 dark:border-slate-700"
                      />
                      <span className="text-[11px]">Show</span>
                    </label>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Cloud Storage */}
          <div
            className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-5 space-y-3"
            style={{ borderRadius: 'var(--brand-radius)' }}
          >
            <div className="flex items-center gap-2 text-sm font-bold font-display text-slate-900 dark:text-white">
              <Cloud className="w-4 h-4" aria-hidden="true" />
              <h2>{t.developer.cloudSection}</h2>
            </div>
            {user ? (
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <p className="truncate">Signed in: {user.email}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setCloudStatusMsg(null);
                      try {
                        await syncSeedToCloud();
                        setCloudStatusMsg({
                          type: 'ok',
                          text: 'All edited prices, uploaded images, gateways & SEO pushed live!',
                        });
                        window.setTimeout(() => setCloudStatusMsg(null), 4000);
                      } catch (err) {
                        console.error('Sync live failed:', err);
                        setCloudStatusMsg({
                          type: 'err',
                          text: 'Could not push all edits to Firestore.',
                        });
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Push Prices, Images &amp; Gateways Live
                  </button>
                  {cloudStatusMsg ? (
                    <span
                      role={cloudStatusMsg.type === 'err' ? 'alert' : 'status'}
                      className={
                        cloudStatusMsg.type === 'err'
                          ? 'text-rose-600 dark:text-rose-400 font-medium'
                          : 'text-emerald-600 dark:text-emerald-400 font-medium'
                      }
                    >
                      {cloudStatusMsg.text}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
                <p>
                  {cloudConnected
                    ? 'Firebase Firestore connected. Sign in with Google to sync merchant settings and orders across devices.'
                    : 'Sign in with Google to enable live cloud sync.'}
                </p>
                <button
                  type="button"
                  onClick={() => signIn()}
                  className="px-3 py-1.5 text-xs font-semibold text-white rounded-md cursor-pointer"
                  style={{ backgroundColor: storeConfig.accentColor }}
                >
                  Sign In with Google
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
    </OwnerAuthGate>
  );
}
