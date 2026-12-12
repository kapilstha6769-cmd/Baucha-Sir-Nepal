import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  MessageSquare,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Upload,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { INITIAL_GAMES } from '../data/seedData';
import type { CurrencyCode, GameTitle, SavedPlayerAccount } from '../types/domain';
import {
  buildWhatsAppSupportUrl,
  calculateCheckoutBreakdown,
  convertFromUsd,
  formatCurrency,
  getBestValuePackageId,
  getDeliverySummaryLabel,
  isItemInStock,
  isPackageAvailable,
} from '../utils/commerce';
import {
  formatCompactProofSummary,
  formatVerifiedOrderNote,
  type PaymentVerificationResult,
} from '../utils/paymentVerification';
import {
  isValidEmailAddress,
  validatePlayerIdentifierLocally,
  type PlayerVerificationResult,
} from '../utils/playerValidation';
import {
  getTodayIsoDateNpt,
  isMerchantQrConfigured,
  validateEsewaPhone,
  validateEsewaRef,
  validatePaidAmountNpr,
  validatePaymentDate,
} from '../utils/qrGenerator';
import { OrderConfirmModal } from './OrderConfirmModal';
import { QrCodeDisplay } from './QrCodeDisplay';

const CURRENCIES: CurrencyCode[] = ['NPR', 'USD', 'EUR', 'JPY', 'IDR', 'GBP'];
const SEED_GAME_ART: Record<string, string> = Object.fromEntries(
  INITIAL_GAMES.map((g) => [g.id, g.imageUrl || ''])
);

function ProductArtwork({ game, className }: { game: GameTitle; className?: string }) {
  const seedUrl = SEED_GAME_ART[game.id] || '';
  const [fallbackStage, setFallbackStage] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setFallbackStage(0);
  }, [game.imageUrl]);

  const activeSrc =
    fallbackStage === 0
      ? game.imageUrl || seedUrl
      : fallbackStage === 1 && seedUrl && seedUrl !== game.imageUrl
        ? seedUrl
        : '';

  if (activeSrc && fallbackStage < 2) {
    return (
      <img
        src={activeSrc}
        alt={`${game.title} artwork`}
        referrerPolicy="no-referrer"
        onError={() =>
          setFallbackStage((prev) =>
            prev === 0 && seedUrl && seedUrl !== activeSrc ? 1 : 2
          )
        }
        className={className ?? 'w-full h-full object-cover'}
      />
    );
  }

  return (
    <div
      className="w-full h-full flex items-center justify-center p-3 text-center"
      style={{
        background: `linear-gradient(135deg, #090D16 0%, ${game.accentHex}44 65%, #161E2E 100%)`,
      }}
    >
      <span className="text-xs font-bold text-white leading-tight">{game.title}</span>
    </div>
  );
}

export function TopUpProductView() {
  const {
    selectedGame,
    setSelectedGame,
    games,
    autoDeliveryMap,
    paymentMethods,
    merchantQr,
    activeBan,
    storeConfig,
    updateStoreConfig,
    localMedia,
    t,
    user,
    createOrder,
    addToCart,
    setCartOpen,
    savedAccounts,
    savePlayerAccount,
    deleteSavedAccount,
    pendingPrefill,
    clearPendingPrefill,
  } = useStore();

  const enabledMethods = useMemo(
    () => paymentMethods.filter((m) => m.enabled),
    [paymentMethods]
  );

  const [selectedPkgId, setSelectedPkgId] = useState('');
  const [playerUid, setPlayerUid] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [serverRegion, setServerRegion] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [quantity, setQuantity] = useState(1);

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [promoMessage, setPromoMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [verifiedPlayer, setVerifiedPlayer] = useState<{
    gameId: string;
    uid: string;
    name: string;
    region: string;
    mode: 'live_api' | 'strict_registry';
    sourceLabel: string;
  } | null>(null);
  const [checkingPlayer, setCheckingPlayer] = useState(false);
  const [uidError, setUidError] = useState<string | null>(null);
  const [cartAddedNotice, setCartAddedNotice] = useState(false);

  const [selectedMethodId, setSelectedMethodId] = useState('');
  const [proofRefText, setProofRefText] = useState('');
  const [payerPhone, setPayerPhone] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => getTodayIsoDateNpt());
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [paidAmountDirty, setPaidAmountDirty] = useState(false);
  const [proofImageDataUrl, setProofImageDataUrl] = useState('');
  const [verifyingProof, setVerifyingProof] = useState(false);
  const [proofResult, setProofResult] = useState<PaymentVerificationResult | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [confirmModalError, setConfirmModalError] = useState<string | null>(null);
  const [pendingVerifiedAccount, setPendingVerifiedAccount] = useState<{
    uid: string;
    name: string;
    region: string;
  } | null>(null);

  const selectedGameId = selectedGame?.id ?? null;

  useEffect(() => {
    if (!selectedGameId || !selectedGame) return;
    const inStockPkgs = selectedGame.packages.filter((p) =>
      isPackageAvailable(storeConfig.outOfStockIds, selectedGame.id, p.id)
    );
    const defaultPkg =
      inStockPkgs.find((p) => p.popular) ?? inStockPkgs[0] ?? selectedGame.packages[0];
    setSelectedPkgId(defaultPkg?.id ?? '');
    setServerRegion(selectedGame.servers[0] ?? 'South Asia');
    setPlayerUid('');
    setZoneId('');
    setQuantity(1);
    setPromoInput('');
    setAppliedPromoCode('');
    setPromoMessage(null);
    setVerifiedPlayer(null);
    setUidError(null);
    setCartAddedNotice(false);
    setCheckoutError(null);
    setProofRefText('');
    setPayerPhone('');
    setPaymentDate(getTodayIsoDateNpt());
    setPaidAmountDirty(false);
    setProofImageDataUrl('');
    setProofResult(null);
    setProofError(null);
    setActiveStep(1);
    setBuyerEmail(user?.email ?? '');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGameId]);

  useEffect(() => {
    if (user?.email) {
      setBuyerEmail((prev) => prev || user.email || '');
    }
  }, [user?.email]);

  useEffect(() => {
    if (!selectedGame || !pendingPrefill || pendingPrefill.gameId !== selectedGame.id) return;

    if (
      pendingPrefill.packageId &&
      selectedGame.packages.some(
        (p) =>
          p.id === pendingPrefill.packageId &&
          isPackageAvailable(storeConfig.outOfStockIds, selectedGame.id, p.id)
      )
    ) {
      setSelectedPkgId(pendingPrefill.packageId);
    }

    if (
      pendingPrefill.serverRegion &&
      selectedGame.servers.includes(pendingPrefill.serverRegion)
    ) {
      setServerRegion(pendingPrefill.serverRegion);
    }

    if (pendingPrefill.playerUid) {
      const rawUid = pendingPrefill.playerUid.trim();
      const zoneMatch =
        selectedGame.inputType === 'uid_zone' ? rawUid.match(/^(.+?)\s*\(([^)]+)\)$/) : null;
      if (zoneMatch) {
        setPlayerUid(zoneMatch[1].trim());
        setZoneId(zoneMatch[2].trim());
      } else {
        setPlayerUid(rawUid);
        setZoneId('');
      }
      setUidError(null);
    }

    clearPendingPrefill();
  }, [selectedGame, pendingPrefill, clearPendingPrefill, storeConfig.outOfStockIds]);

  useEffect(() => {
    if (!selectedGame) return;
    const currentStillValid =
      selectedPkgId &&
      selectedGame.packages.some(
        (p) =>
          p.id === selectedPkgId &&
          isPackageAvailable(storeConfig.outOfStockIds, selectedGame.id, p.id)
      );
    if (!currentStillValid) {
      const inStockPkgs = selectedGame.packages.filter((p) =>
        isPackageAvailable(storeConfig.outOfStockIds, selectedGame.id, p.id)
      );
      const fallbackPkg = inStockPkgs.find((p) => p.popular) ?? inStockPkgs[0];
      if (fallbackPkg) {
        setSelectedPkgId(fallbackPkg.id);
      }
    }
  }, [selectedGame, selectedPkgId, storeConfig.outOfStockIds]);

  useEffect(() => {
    if (enabledMethods.length > 0 && !enabledMethods.some((m) => m.id === selectedMethodId)) {
      setSelectedMethodId(enabledMethods[0].id);
    }
  }, [enabledMethods, selectedMethodId]);

  const gameSavedAccounts = useMemo(
    () => (selectedGameId ? savedAccounts.filter((a) => a.gameId === selectedGameId) : []),
    [savedAccounts, selectedGameId]
  );

  const bestValuePkgId = useMemo(
    () => (selectedGame ? getBestValuePackageId(selectedGame.packages) : null),
    [selectedGame]
  );

  if (!selectedGame) return null;

  const isZoneGame = selectedGame.inputType === 'uid_zone';
  const composedUid =
    isZoneGame && zoneId.trim() && !playerUid.includes('(')
      ? `${playerUid.trim()} (${zoneId.trim()})`
      : playerUid.trim();

  const activePkgCandidate =
    selectedGame.packages.find((p) => p.id === selectedPkgId) ?? selectedGame.packages[0];
  const activePkgAvailable = activePkgCandidate
    ? isPackageAvailable(storeConfig.outOfStockIds, selectedGame.id, activePkgCandidate.id)
    : false;
  const activePkg = activePkgAvailable
    ? activePkgCandidate
    : selectedGame.packages.find((p) =>
        isPackageAvailable(storeConfig.outOfStockIds, selectedGame.id, p.id)
      ) ?? null;

  const activeMethod =
    enabledMethods.find((m) => m.id === selectedMethodId) ?? enabledMethods[0] ?? null;

  const feePercent = activeMethod?.feePercent ?? 0;

  const breakdown = activePkg
    ? calculateCheckoutBreakdown(activePkg.priceUsd, quantity, feePercent, appliedPromoCode)
    : {
        unitPriceUsd: 0,
        quantity: 1,
        grossSubtotalUsd: 0,
        discountUsd: 0,
        promoCodeApplied: '',
        promoLabel: '',
        netSubtotalUsd: 0,
        feeUsd: 0,
        totalUsd: 0,
      };

  const amountNpr = convertFromUsd(breakdown.totalUsd, 'NPR');
  const expectedAmountNprRounded = Math.round(amountNpr);

  useEffect(() => {
    if (!paidAmountDirty && expectedAmountNprRounded > 0) {
      setPaidAmountInput(String(expectedAmountNprRounded));
    }
  }, [expectedAmountNprRounded, paidAmountDirty]);

  const liveAutoCount = selectedGame.packages.reduce(
    (sum, p) => {
      const entry = autoDeliveryMap[`${selectedGame.id}:${p.id}`];
      return sum + (entry?.mode === 'vault' ? (entry.stockCount ?? 0) : 0);
    },
    0
  );
  const hasLiveWebhook = selectedGame.packages.some(
    (p) => autoDeliveryMap[`${selectedGame.id}:${p.id}`]?.mode === 'webhook'
  );
  const heroDelivery = getDeliverySummaryLabel(
    selectedGame.deliveryMode,
    selectedGame.deliverySpeed,
    liveAutoCount,
    hasLiveWebhook
  );

  const relatedGames = games
    .filter((g) => g.id !== selectedGame.id && isItemInStock(storeConfig.outOfStockIds, g.id))
    .sort((a, b) => {
      const aMatch = a.storeCategory === selectedGame.storeCategory ? 0 : 1;
      const bMatch = b.storeCategory === selectedGame.storeCategory ? 0 : 1;
      return aMatch - bMatch;
    })
    .slice(0, 4);

  const handleApplySavedAccount = (acc: SavedPlayerAccount) => {
    const rawUid = acc.playerUid.trim();
    const zoneMatch = isZoneGame ? rawUid.match(/^(.+?)\s*\(([^)]+)\)$/) : null;
    if (zoneMatch) {
      setPlayerUid(zoneMatch[1].trim());
      setZoneId(zoneMatch[2].trim());
    } else {
      setPlayerUid(rawUid);
      setZoneId('');
    }
    if (acc.serverRegion && selectedGame.servers.includes(acc.serverRegion)) {
      setServerRegion(acc.serverRegion);
    }
    setUidError(null);
    setCartAddedNotice(false);
    if (acc.nickname) {
      setVerifiedPlayer({
        gameId: selectedGame.id,
        uid: rawUid,
        name: acc.nickname,
        region: acc.serverRegion || serverRegion,
        mode: 'strict_registry',
        sourceLabel: 'Saved Verified Account',
      });
    } else {
      setVerifiedPlayer(null);
    }
  };

  const verifyPlayerAccount = async (
    uidToVerify: string
  ): Promise<{
    gameId: string;
    uid: string;
    name: string;
    region: string;
    mode: 'live_api' | 'strict_registry';
    sourceLabel: string;
  } | null> => {
    const localRes = validatePlayerIdentifierLocally(selectedGame.id, uidToVerify, serverRegion);
    if (!localRes.valid) {
      setVerifiedPlayer(null);
      setUidError(localRes.error || t.checkout.uidInvalid);
      document.getElementById('pdp-player-uid')?.focus();
      return null;
    }

    setCheckingPlayer(true);
    try {
      const response = await fetch('/api/verify-player-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: selectedGame.id,
          playerUid: localRes.trimmedUid,
          serverRegion,
        }),
      });
      const data = (await response.json()) as Partial<PlayerVerificationResult>;
      if (!response.ok || !data.valid) {
        setVerifiedPlayer(null);
        setUidError(data.error || 'Could not verify this player ID.');
        document.getElementById('pdp-player-uid')?.focus();
        return null;
      }

      const verified = {
        gameId: selectedGame.id,
        uid: data.trimmedUid || localRes.trimmedUid,
        name: data.displayName || localRes.displayName || localRes.trimmedUid,
        region: data.verifiedRegion || localRes.verifiedRegion || serverRegion,
        mode: (data.mode === 'live_api' ? 'live_api' : 'strict_registry') as
          | 'live_api'
          | 'strict_registry',
        sourceLabel: data.sourceLabel || localRes.sourceLabel,
      };
      setUidError(null);
      setVerifiedPlayer(verified);
      savePlayerAccount({
        gameId: selectedGame.id,
        playerUid: verified.uid,
        nickname: verified.name,
        serverRegion: verified.region,
      });
      return verified;
    } catch {
      const fallbackVerified = {
        gameId: selectedGame.id,
        uid: localRes.trimmedUid,
        name: localRes.displayName || localRes.trimmedUid,
        region: localRes.verifiedRegion || serverRegion,
        mode: localRes.mode,
        sourceLabel: localRes.sourceLabel,
      };
      setUidError(null);
      setVerifiedPlayer(fallbackVerified);
      return fallbackVerified;
    } finally {
      setCheckingPlayer(false);
    }
  };

  const handleCheckPlayerName = async () => {
    await verifyPlayerAccount(composedUid);
  };

  const handleAddToCart = async () => {
    if (!activePkg) return;
    setCheckoutError(null);

    const localCheck = validatePlayerIdentifierLocally(selectedGame.id, composedUid, serverRegion);
    if (!localCheck.valid) {
      setVerifiedPlayer(null);
      setUidError(localCheck.error || t.checkout.uidInvalid);
      document.getElementById('pdp-player-uid')?.focus();
      return;
    }

    const activeVerified =
      verifiedPlayer &&
      verifiedPlayer.gameId === selectedGame.id &&
      verifiedPlayer.uid === localCheck.trimmedUid
        ? verifiedPlayer
        : await verifyPlayerAccount(localCheck.trimmedUid);

    if (!activeVerified) return;

    setUidError(null);
    addToCart({
      gameId: selectedGame.id,
      gameTitle: selectedGame.title,
      packageId: activePkg.id,
      packageLabel: activePkg.label,
      currencyAmount: activePkg.currencyAmount,
      bonusAmount: activePkg.bonusAmount,
      unitPriceUsd: activePkg.priceUsd,
      quantity,
      playerUid: activeVerified.uid,
      playerNickname: activeVerified.name,
      serverRegion,
      buyerEmail: buyerEmail.trim(),
      imageUrl: selectedGame.imageUrl,
      accentHex: selectedGame.accentHex,
    });
    setCartAddedNotice(true);
  };

  const handleApplyPromo = (codeOverride?: string) => {
    if (!activePkg) return;
    const raw = (codeOverride ?? promoInput).trim().toUpperCase();
    if (!raw) {
      setAppliedPromoCode('');
      setPromoMessage(null);
      return;
    }
    const test = calculateCheckoutBreakdown(activePkg.priceUsd, quantity, feePercent, raw);
    if (!test.promoCodeApplied) {
      setAppliedPromoCode('');
      setPromoMessage({
        ok: false,
        text: test.promoError || 'Promo code could not be applied.',
      });
      return;
    }
    setPromoInput(test.promoCodeApplied);
    setAppliedPromoCode(test.promoCodeApplied);
    setPromoMessage({
      ok: true,
      text: `${test.promoCodeApplied} applied — ${test.promoLabel}`,
    });
  };

  const handleProofFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setProofError('Please upload a PNG, JPEG, or WebP payment screenshot.');
      return;
    }
    if (file.size > 3_500_000) {
      setProofError('Screenshot file must be smaller than 3.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProofImageDataUrl(reader.result);
        setProofResult(null);
        setProofError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const runVerifyProofRequest = async (): Promise<PaymentVerificationResult | null> => {
    if (!activePkg || !activeMethod || !proofImageDataUrl) return null;
    setProofError(null);
    setProofResult(null);
    setVerifyingProof(true);
    try {
      const response = await fetch('/api/verify-payment-proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          methodName: activeMethod.name,
          expectedCurrency: storeConfig.defaultCurrency,
          expectedAmountDisplay: formatCurrency(breakdown.totalUsd, storeConfig.defaultCurrency),
          expectedAmountNpr: expectedAmountNprRounded,
          referenceText: proofRefText,
          submittedPhone: payerPhone,
          submittedDate: paymentDate,
          merchantId: merchantQr.merchantId,
          merchantName: merchantQr.merchantName,
          imageDataUrl: proofImageDataUrl,
        }),
      });
      if (response.status === 503) {
        return null;
      }
      const data = (await response.json()) as Partial<PaymentVerificationResult> & { error?: string };
      if (!response.ok) {
        setProofError(data.error || 'Could not verify payment proof.');
        return null;
      }
      const typed = data as PaymentVerificationResult;
      setProofResult(typed);
      if (typed.verdict === 'fake') {
        setProofError(typed.summary || 'Receipt failed verification (fake or mismatched proof).');
      }
      return typed;
    } catch {
      setProofError('Network error while verifying payment proof.');
      return null;
    } finally {
      setVerifyingProof(false);
    }
  };

  const handleVerifyProof = async () => {
    await runVerifyProofRequest();
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePkg) return;
    if (activeBan) {
      setCheckoutError(activeBan.reason || 'Your account is permanently banned.');
      return;
    }
    if (!activeMethod) {
      setCheckoutError('No eSewa payment gateway is currently enabled.');
      return;
    }
    if (!isMerchantQrConfigured(merchantQr)) {
      setCheckoutError('Store owner must configure their real eSewa QR in Developer Mode first.');
      return;
    }

    const localCheck = validatePlayerIdentifierLocally(selectedGame.id, composedUid, serverRegion);
    if (!localCheck.valid) {
      setVerifiedPlayer(null);
      setUidError(localCheck.error || t.checkout.uidInvalid);
      document.getElementById('pdp-player-uid')?.focus();
      return;
    }

    if (!isValidEmailAddress(buyerEmail)) {
      setCheckoutError('Enter a valid email address for receipt and top-up delivery updates.');
      document.getElementById('pdp-buyer-email')?.focus();
      return;
    }

    const refCheck = validateEsewaRef(proofRefText);
    if (!refCheck.valid) {
      setProofError(refCheck.error || 'Enter a valid eSewa Transaction Code after paying.');
      document.getElementById('checkout-proof-ref')?.focus();
      return;
    }

    const phoneCheck = validateEsewaPhone(payerPhone);
    if (!phoneCheck.valid) {
      setProofError(phoneCheck.error || 'Enter your real 10-digit Nepal eSewa mobile number.');
      document.getElementById('checkout-payer-phone')?.focus();
      return;
    }

    const dateCheck = validatePaymentDate(paymentDate);
    if (!dateCheck.valid) {
      setProofError(dateCheck.error || 'Select a valid recent payment date.');
      document.getElementById('checkout-payment-date')?.focus();
      return;
    }

    const paidCheck = validatePaidAmountNpr(Number(paidAmountInput), expectedAmountNprRounded);
    if (!paidCheck.valid) {
      setProofError(paidCheck.error || `Paid amount must match Rs. ${expectedAmountNprRounded}.`);
      document.getElementById('checkout-paid-amount')?.focus();
      return;
    }

    if (!proofImageDataUrl) {
      setProofError('Upload your real eSewa payment receipt screenshot before confirming.');
      return;
    }

    if (proofResult?.verdict === 'fake') {
      setProofError('Receipt check flagged fake or mismatched proof. Real payment required.');
      return;
    }

    setProofError(null);
    setUidError(null);
    setCheckoutError(null);
    setCheckingPlayer(true);
    try {
      const activeVerified =
        verifiedPlayer &&
        verifiedPlayer.gameId === selectedGame.id &&
        verifiedPlayer.uid === localCheck.trimmedUid
          ? verifiedPlayer
          : await verifyPlayerAccount(localCheck.trimmedUid);

      if (!activeVerified) {
        return;
      }

      setPendingVerifiedAccount({
        uid: activeVerified.uid,
        name: activeVerified.name,
        region: activeVerified.region,
      });
      setConfirmModalError(null);
      setConfirmModalOpen(true);
    } finally {
      setCheckingPlayer(false);
    }
  };

  const handleConfirmOrder = async () => {
    if (!activePkg || !pendingVerifiedAccount) return;
    const fallbackMethod = activeMethod ?? enabledMethods[0] ?? paymentMethods[0];
    if (!fallbackMethod) return;

    const normalizedRef =
      validateEsewaRef(proofRefText).normalized || proofRefText.trim().toUpperCase();
    const normalizedPhone = validateEsewaPhone(payerPhone).normalized;
    const normalizedDate = validatePaymentDate(paymentDate).normalized;
    const paidNpr = Math.round(Number(paidAmountInput)) || expectedAmountNprRounded;

    setConfirmModalError(null);
    setSubmitting(true);
    try {
      let activeProof = proofResult;
      if (!activeProof && proofImageDataUrl) {
        activeProof = await runVerifyProofRequest();
        if (activeProof?.verdict === 'fake') {
          setConfirmModalError(
            activeProof.summary ||
              'Receipt failed verification (fake or mismatched proof). Real payment required.'
          );
          setConfirmModalOpen(false);
          return;
        }
      }

      const fulfillmentNote = activeProof
        ? formatVerifiedOrderNote(activeProof, normalizedRef, normalizedPhone, normalizedDate)
        : formatCompactProofSummary({
            esewaRef: normalizedRef,
            payerPhone: normalizedPhone,
            paymentDate: normalizedDate,
            paidAmountNpr: paidNpr,
            screenshotAttached: Boolean(proofImageDataUrl),
          });

      await createOrder({
        game: selectedGame,
        pkg: activePkg,
        playerUid: pendingVerifiedAccount.uid,
        serverRegion,
        paymentMethod: fallbackMethod,
        buyerEmail: buyerEmail.trim(),
        quantity,
        promoCode: appliedPromoCode,
        esewaRef: normalizedRef,
        payerPhone: normalizedPhone,
        paymentDate: normalizedDate,
        paidAmountNpr: paidNpr,
        proofVerdict: activeProof?.verdict,
        proofToken: activeProof?.proofToken,
        hasScreenshot: Boolean(proofImageDataUrl),
        confirmed: true,
        banPolicyAccepted: true,
        playerNickname: pendingVerifiedAccount.name,
        fulfillmentNote,
      });
      setConfirmModalOpen(false);
      setProofRefText('');
      setPayerPhone('');
      setPaidAmountDirty(false);
      setProofImageDataUrl('');
      setProofResult(null);
      setProofError(null);
    } catch (err) {
      setConfirmModalError(
        err instanceof Error ? err.message : 'Could not complete checkout. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleProceedToQrStep = async () => {
    if (!activePkg) return;
    setCheckoutError(null);
    if (activeBan) {
      setCheckoutError(activeBan.reason || 'Your account is permanently banned.');
      return;
    }

    const localCheck = validatePlayerIdentifierLocally(selectedGame.id, composedUid, serverRegion);
    if (!localCheck.valid) {
      setVerifiedPlayer(null);
      setUidError(localCheck.error || t.checkout.uidInvalid);
      document.getElementById('pdp-player-uid')?.focus();
      return;
    }

    if (!isValidEmailAddress(buyerEmail)) {
      setCheckoutError('Enter a valid email address for your receipt and delivery alerts.');
      document.getElementById('pdp-buyer-email')?.focus();
      return;
    }

    const activeVerified =
      verifiedPlayer &&
      verifiedPlayer.gameId === selectedGame.id &&
      verifiedPlayer.uid === localCheck.trimmedUid
        ? verifiedPlayer
        : await verifyPlayerAccount(localCheck.trimmedUid);

    if (!activeVerified) return;
    setUidError(null);
    setCheckoutError(null);
    setActiveStep(2);
  };

  const howToSteps = selectedGame.howToSteps ?? [
    `Choose the ${selectedGame.currencyName} pack you want.`,
    `Enter your ${selectedGame.uidLabel} carefully and tap Check ID.`,
    'Pay with eSewa QR, upload your receipt screenshot, and confirm.',
  ];

  return (
    <div data-testid="topup-product-view" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10 pb-20">
      {/* Top Breadcrumb + Quick Currency Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <button
            type="button"
            data-testid="back-to-catalog-btn"
            onClick={() => setSelectedGame(null)}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>All Products</span>
          </button>
          <span aria-hidden="true">/</span>
          <span>{selectedGame.storeCategory || selectedGame.genre}</span>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-slate-900 dark:text-slate-200">{selectedGame.title}</span>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>Display Currency</span>
          <select
            aria-label="Product Page Currency"
            value={storeConfig.defaultCurrency}
            onChange={(e) => {
              void updateStoreConfig({
                defaultCurrency: e.target.value as CurrencyCode,
              }).catch(() => {});
            }}
            className="bg-white dark:bg-[#0B101B] border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1 text-xs font-mono font-semibold text-slate-900 dark:text-white"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      {activeBan ? (
        <div
          role="alert"
          data-testid="pdp-banned-alert"
          className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <strong>Account Permanently Banned:</strong> {activeBan.reason}
          </div>
        </div>
      ) : null}

      {/* Product Hero Strip */}
      <section
        className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-[#090D16] border border-slate-200 dark:border-slate-800 shrink-0">
            <ProductArtwork game={selectedGame} />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {selectedGame.publisher} · {selectedGame.storeCategory || selectedGame.genre}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-slate-900 dark:text-white tracking-tight">
              {selectedGame.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  heroDelivery.modeLabel === 'Auto Delivery'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {heroDelivery.modeLabel === 'Auto Delivery' ? (
                  <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {heroDelivery.modeLabel} · {heroDelivery.etaLabel}
                  {liveAutoCount > 0 ? ` · ${liveAutoCount} PINs Ready` : ''}
                </span>
              </span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="text-slate-600 dark:text-slate-300">
                {selectedGame.currencyName}
              </span>
            </div>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 whitespace-nowrap shrink-0">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Direct eSewa QR · Verified</span>
        </div>
      </section>

      {/* Inline Mobile Quick-Jump Summary (non-sticky to preserve mobile viewport) */}
      {activePkg ? (
        <div className="lg:hidden flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B]">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {activePkg.label}
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              {formatCurrency(breakdown.totalUsd, storeConfig.defaultCurrency)}
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              document.getElementById('pdp-checkout-panel')?.scrollIntoView({ behavior: 'smooth' })
            }
            className="px-3.5 py-2 text-xs font-semibold text-white rounded-lg shrink-0 cursor-pointer"
            style={{ backgroundColor: storeConfig.accentColor }}
          >
            Enter Account
          </button>
        </div>
      ) : null}

      {/* Main 2-Column AlicStore-Style Top-Up Workspace */}
      <form
        onSubmit={handleSubmitOrder}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* LEFT COLUMN: 1. Select Recharge */}
        <section
          className="lg:col-span-7 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-5 sm:p-6 space-y-5"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
              Choose a Pack
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {selectedGame.packages.length} options
              {activePkg ? ` · Selected: ${activePkg.label}` : ''}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {selectedGame.packages.map((pkg) => {
              const available = isPackageAvailable(
                storeConfig.outOfStockIds,
                selectedGame.id,
                pkg.id
              );
              const autoEntry = autoDeliveryMap[`${selectedGame.id}:${pkg.id}`];
              const isSelected = available && pkg.id === activePkg?.id;
              return (
                <button
                  key={pkg.id}
                  type="button"
                  data-testid={`pack-card-${pkg.id}`}
                  disabled={!available}
                  onClick={() => {
                    setSelectedPkgId(pkg.id);
                    if (appliedPromoCode) {
                      const recheck = calculateCheckoutBreakdown(
                        pkg.priceUsd,
                        quantity,
                        feePercent,
                        appliedPromoCode
                      );
                      if (!recheck.promoCodeApplied) {
                        setAppliedPromoCode('');
                        setPromoMessage({
                          ok: false,
                          text: recheck.promoError || 'Promo cleared for smaller pack.',
                        });
                      }
                    }
                  }}
                  aria-pressed={isSelected}
                  className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                    !available
                      ? 'opacity-45 border-slate-200 dark:border-slate-800 cursor-not-allowed'
                      : isSelected
                        ? 'border-2 bg-slate-50 dark:bg-slate-800/80 cursor-pointer shadow-xs'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer'
                  }`}
                  style={isSelected ? { borderColor: storeConfig.accentColor } : undefined}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {pkg.label}
                    </span>
                    {isSelected ? (
                      <Check
                        className="w-4 h-4 shrink-0 mt-0.5"
                        style={{ color: storeConfig.accentColor }}
                        aria-hidden="true"
                      />
                    ) : null}
                  </div>

                  <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/70">
                    <span
                      className={`text-xs ${
                        !available
                          ? 'text-slate-500 dark:text-slate-400'
                          : autoEntry || pkg.id === bestValuePkgId || pkg.popular
                            ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {!available
                        ? t.stock.outOfStock
                        : autoEntry?.mode === 'vault'
                          ? `Auto · ${autoEntry.stockCount} left`
                          : autoEntry?.mode === 'webhook'
                            ? 'Auto API'
                            : selectedGame.deliveryMode === 'manual'
                              ? 'Manual · 5–15 mins'
                              : pkg.id === bestValuePkgId
                                ? 'Best Value'
                                : pkg.popular
                                  ? 'Most Popular'
                                  : storeConfig.showBonusRates && pkg.bonusAmount > 0
                                    ? `+${pkg.bonusAmount.toLocaleString()} bonus`
                                    : 'Auto · Instant'}
                    </span>
                    <span className="text-sm font-mono tabular-nums font-extrabold text-slate-900 dark:text-white">
                      {formatCurrency(pkg.priceUsd, storeConfig.defaultCurrency)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* RIGHT COLUMN: 3-Step Guided Checkout (Account -> Owner eSewa QR -> Proof & Confirm) */}
        <section
          id="pdp-checkout-panel"
          className="lg:col-span-5 lg:sticky lg:top-20 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-5 sm:p-6 space-y-5"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          {/* 3-Step Stepper */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911]">
            {[
              { step: 1 as const, label: '1. Account & UID' },
              { step: 2 as const, label: '2. Review & QR' },
              { step: 3 as const, label: '3. Pay & Track' },
            ].map((item) => {
              const active = activeStep === item.step;
              const completed = activeStep > item.step;
              const canJump =
                item.step === 1 ||
                (item.step === 2 && Boolean(verifiedPlayer || playerUid.trim().length >= 3)) ||
                (item.step === 3 &&
                  isMerchantQrConfigured(merchantQr) &&
                  Boolean(verifiedPlayer || playerUid.trim().length >= 3));
              return (
                <button
                  key={item.step}
                  type="button"
                  data-testid={`checkout-step-${item.step}`}
                  disabled={!canJump}
                  onClick={() => setActiveStep(item.step)}
                  className={`py-2 px-2 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                    active
                      ? 'text-white shadow-xs cursor-pointer'
                      : completed
                        ? 'text-emerald-700 dark:text-emerald-400 hover:bg-white/70 dark:hover:bg-slate-800/70 cursor-pointer'
                        : canJump
                          ? 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer'
                          : 'text-slate-400 dark:text-slate-600 cursor-not-allowed'
                  }`}
                  style={active ? { backgroundColor: storeConfig.accentColor } : undefined}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {activeStep === 1 ? (
            <>
              {/* Account Info */}
              <div className="space-y-4">
                <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                  Step 1 · Pack &amp; Account ID
                </h2>

                <div
                  data-testid="uid-safety-notice"
                  className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200"
                >
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  <div>
                    <span className="font-bold">Account Safety Notice:</span> No game password is
                    ever required for UID top-ups. Never share your password or OTP with anyone.
                  </div>
                </div>

            {gameSavedAccounts.length > 0 ? (
              <div data-testid="saved-accounts-strip" className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Recent Accounts
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {gameSavedAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060911] text-xs"
                    >
                      <button
                        type="button"
                        data-testid={`saved-account-chip-${acc.playerUid}`}
                        onClick={() => handleApplySavedAccount(acc)}
                        className="px-2.5 py-1 text-left font-mono text-slate-800 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                      >
                        {acc.nickname ? `${acc.nickname} · ` : ''}
                        {acc.playerUid}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove saved account ${acc.playerUid}`}
                        onClick={() => deleteSavedAccount(acc.id)}
                        className="pr-2 pl-1 py-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {isZoneGame ? (
              <div className="grid grid-cols-5 gap-2.5">
                <div className="col-span-3 space-y-1">
                  <label
                    htmlFor="pdp-player-uid"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {selectedGame.uidLabel}
                  </label>
                  <input
                    id="pdp-player-uid"
                    data-testid="pdp-player-uid"
                    type="text"
                    value={playerUid}
                    onChange={(e) => {
                      setPlayerUid(e.target.value);
                      setUidError(null);
                      setVerifiedPlayer(null);
                    }}
                    placeholder="194820192"
                    required
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                  />
                </div>
                <div className="col-span-2 space-y-1">
                  <label
                    htmlFor="pdp-zone-id"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Zone ID
                  </label>
                  <input
                    id="pdp-zone-id"
                    data-testid="pdp-zone-id"
                    type="text"
                    value={zoneId}
                    onChange={(e) => {
                      setZoneId(e.target.value);
                      setUidError(null);
                      setVerifiedPlayer(null);
                    }}
                    placeholder="4021"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <label
                  htmlFor="pdp-player-uid"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {selectedGame.uidLabel}
                </label>
                <input
                  id="pdp-player-uid"
                  data-testid="pdp-player-uid"
                  type="text"
                  value={playerUid}
                  onChange={(e) => {
                    setPlayerUid(e.target.value);
                    setUidError(null);
                    setVerifiedPlayer(null);
                  }}
                  placeholder={selectedGame.uidPlaceholder}
                  required
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {selectedGame.uidHint}
              </p>
              <button
                type="button"
                data-testid="check-player-name-btn"
                disabled={checkingPlayer}
                onClick={() => void handleCheckPlayerName()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {checkingPlayer ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: storeConfig.accentColor }} aria-hidden="true" />
                ) : (
                  <UserCheck className="w-3.5 h-3.5" style={{ color: storeConfig.accentColor }} aria-hidden="true" />
                )}
                <span>{checkingPlayer ? 'Checking...' : 'Check ID'}</span>
              </button>
            </div>

            {uidError ? (
              <p
                role="alert"
                data-testid="uid-error-alert"
                className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/80 rounded-lg px-3 py-2"
              >
                {uidError}
              </p>
            ) : null}

            {verifiedPlayer ? (
              <div
                data-testid="verified-player-banner"
                className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 space-y-0.5">
                  <div>
                    Account found: <strong>{verifiedPlayer.name}</strong> ({verifiedPlayer.region})
                  </div>
                  <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
                    {verifiedPlayer.sourceLabel}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="pdp-server-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.checkout.serverLabel}
                </label>
                <select
                  id="pdp-server-select"
                  value={serverRegion}
                  onChange={(e) => setServerRegion(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                >
                  {selectedGame.servers.map((srv) => (
                    <option key={srv} value={srv}>
                      {srv}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="pdp-buyer-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.checkout.emailLabel}
                </label>
                <input
                  id="pdp-buyer-email"
                  type="email"
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  placeholder={t.checkout.emailPlaceholder}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Promo Code & Quantity */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="sm:col-span-8 space-y-1.5">
                <label
                  htmlFor="pdp-promo-input"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Promo Code</span>
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="pdp-promo-input"
                    data-testid="pdp-promo-input"
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="BAUCHA10"
                    className="flex-1 min-w-0 px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    data-testid="apply-promo-btn"
                    onClick={() => handleApplyPromo()}
                    className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    Apply
                  </button>
                </div>
                {promoMessage ? (
                  <p
                    data-testid="promo-feedback"
                    className={`text-[11px] font-medium ${
                      promoMessage.ok
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {promoMessage.text}
                  </p>
                ) : null}
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Quantity
                </span>
                <div className="inline-flex w-full items-center justify-between border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#060911] px-1.5 py-1">
                  <button
                    type="button"
                    data-testid="qty-decrease-btn"
                    aria-label="Decrease quantity"
                    disabled={quantity <= 1}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <span
                    data-testid="qty-value"
                    className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white px-2"
                  >
                    {quantity}
                  </span>
                  <button
                    type="button"
                    data-testid="qty-increase-btn"
                    aria-label="Increase quantity"
                    disabled={quantity >= 20}
                    onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>

              {checkoutError ? (
                <p
                  role="alert"
                  className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2"
                >
                  {checkoutError}
                </p>
              ) : null}

              {/* Step 1 Summary + Next Step CTA */}
              <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="flex justify-between items-baseline text-base font-extrabold text-slate-900 dark:text-white">
                  <span>Total Due</span>
                  <span data-testid="pdp-total-due" className="font-mono tabular-nums">
                    {formatCurrency(breakdown.totalUsd, storeConfig.defaultCurrency)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <button
                    type="button"
                    data-testid="add-to-cart-btn"
                    disabled={submitting || checkingPlayer || !activePkg}
                    onClick={() => void handleAddToCart()}
                    className="sm:col-span-5 py-3 px-4 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060911] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Add to Cart</span>
                  </button>

                  <button
                    type="button"
                    data-testid="step-1-continue-btn"
                    disabled={checkingPlayer || !activePkg || Boolean(activeBan)}
                    onClick={() => void handleProceedToQrStep()}
                    className="sm:col-span-7 py-3 px-4 text-sm font-bold text-white rounded-xl transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                    style={{ backgroundColor: storeConfig.accentColor }}
                  >
                    <span>{checkingPlayer ? 'Checking ID...' : 'Continue to Owner QR'}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                </div>

                {cartAddedNotice ? (
                  <div
                    data-testid="cart-added-notice"
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300"
                  >
                    <span>Added {activePkg?.label} to Cart.</span>
                    <button
                      type="button"
                      data-testid="open-cart-after-add-btn"
                      onClick={() => setCartOpen(true)}
                      className="font-bold underline cursor-pointer shrink-0"
                    >
                      Open Cart
                    </button>
                  </div>
                ) : null}
              </div>
            </>
          ) : null}

          {activeStep === 2 ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                  Step 2 · Review &amp; Scan Owner QR
                </h2>
                <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  Rs. {expectedAmountNprRounded.toLocaleString()}
                </span>
              </div>

              <div
                data-testid="step-2-review-details"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911] p-3.5 text-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    Confirm Your Order Details
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveStep(1)}
                    className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
                  >
                    Edit Details
                  </button>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Package</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white truncate">
                      {activePkg?.label} × {quantity}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Account / UID</dt>
                    <dd className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                      {composedUid}
                      {verifiedPlayer?.name ? ` (${verifiedPlayer.name})` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Region / Server</dt>
                    <dd className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {serverRegion}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Total Payable</dt>
                    <dd className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(breakdown.totalUsd, storeConfig.defaultCurrency)}
                    </dd>
                  </div>
                </dl>
              </div>

              {activeMethod ? (
                <div data-testid="checkout-qr-panel">
                  <QrCodeDisplay
                    merchantId={merchantQr.merchantId}
                    merchantName={merchantQr.merchantName}
                    qrPayload={merchantQr.qrPayload}
                    qrImageUrl={merchantQr.qrImageUrl || activeMethod.qrCodeUrl}
                    qrNote={merchantQr.qrNote || activeMethod.qrNote}
                    amountNpr={amountNpr}
                    amountLabel={formatCurrency(breakdown.totalUsd, storeConfig.defaultCurrency)}
                    localMedia={localMedia}
                  />
                </div>
              ) : (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  {t.checkout.noMethodsEnabled}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveStep(1)}
                  className="sm:col-span-4 py-3 px-4 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  data-testid="step-2-continue-btn"
                  disabled={!isMerchantQrConfigured(merchantQr) || !activeMethod}
                  onClick={() => setActiveStep(3)}
                  className="sm:col-span-8 py-3 px-4 text-xs sm:text-sm font-bold text-white rounded-xl transition-opacity hover:opacity-90 disabled:opacity-45 cursor-pointer flex items-center justify-center gap-2"
                  style={{ backgroundColor: storeConfig.accentColor }}
                >
                  <span>I Paid Rs. {expectedAmountNprRounded.toLocaleString()} — Next</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}

          {activeStep === 3 ? (
            <>
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                    Step 3 · Proof & Confirm
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveStep(2)}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    View QR Again
                  </button>
                </div>

                {/* Required eSewa payment proof fields */}
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911]/70 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="checkout-proof-ref"
                      className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      eSewa Transaction Code (Required)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor="pdp-proof-file"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Upload className="w-3 h-3" aria-hidden="true" />
                        <span>{proofImageDataUrl ? 'Screenshot Attached' : 'Upload Receipt (Required)'}</span>
                        <input
                          id="pdp-proof-file"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleProofFileChange}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        data-testid="checkout-verify-proof-btn"
                        disabled={verifyingProof || !proofImageDataUrl}
                        onClick={handleVerifyProof}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                        <span>{verifyingProof ? 'Checking...' : 'Check Proof'}</span>
                      </button>
                    </div>
                  </div>

                  <input
                    id="checkout-proof-ref"
                    data-testid="checkout-proof-ref"
                    type="text"
                    maxLength={64}
                    required
                    value={proofRefText}
                    onChange={(e) => {
                      setProofRefText(e.target.value);
                      if (proofResult) setProofResult(null);
                      if (proofError) setProofError(null);
                    }}
                    placeholder="e.g. ESW8829103 or your eSewa Reference ID"
                    aria-label="eSewa transaction code"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="space-y-1">
                      <label
                        htmlFor="checkout-payer-phone"
                        className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Sender eSewa Phone
                      </label>
                      <input
                        id="checkout-payer-phone"
                        data-testid="checkout-payer-phone"
                        type="tel"
                        maxLength={15}
                        required
                        value={payerPhone}
                        onChange={(e) => {
                          setPayerPhone(e.target.value);
                          if (proofResult) setProofResult(null);
                          if (proofError) setProofError(null);
                        }}
                        placeholder="98XXXXXXXX"
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="checkout-payment-date"
                        className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Payment Date
                      </label>
                      <input
                        id="checkout-payment-date"
                        data-testid="checkout-payment-date"
                        type="date"
                        required
                        value={paymentDate}
                        onChange={(e) => {
                          setPaymentDate(e.target.value);
                          if (proofResult) setProofResult(null);
                          if (proofError) setProofError(null);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="checkout-paid-amount"
                        className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Paid Amount (NPR)
                      </label>
                      <input
                        id="checkout-paid-amount"
                        data-testid="checkout-paid-amount"
                        type="number"
                        min={1}
                        step={1}
                        required
                        value={paidAmountInput}
                        onChange={(e) => {
                          setPaidAmountDirty(true);
                          setPaidAmountInput(e.target.value);
                          if (proofResult) setProofResult(null);
                          if (proofError) setProofError(null);
                        }}
                        placeholder={String(expectedAmountNprRounded)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Enter your exact payment numbers, upload your real eSewa receipt screenshot, and confirm. Fake proof results in a permanent ban.
                  </p>
                  {proofError ? (
                    <p role="alert" data-testid="checkout-proof-error" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      {proofError}
                    </p>
                  ) : null}
                  {proofResult && proofResult.verdict !== 'fake' ? (
                    <p
                      data-testid="checkout-proof-result"
                      className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
                    >
                      {proofResult.verified
                        ? 'Receipt verified (numbers, QR receiver & date matched)'
                        : proofResult.summary || 'Receipt checked — ready for owner review'}
                      {proofResult.extractedTxnId ? ` · ${proofResult.extractedTxnId}` : ''}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Totals Breakdown & Submit CTA */}
              <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>
                      {activePkg?.label} × {breakdown.quantity}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(breakdown.grossSubtotalUsd, storeConfig.defaultCurrency)}
                    </span>
                  </div>
                  {breakdown.discountUsd > 0 ? (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
                      <span>Promo ({breakdown.promoCodeApplied})</span>
                      <span className="font-mono tabular-nums">
                        -{formatCurrency(breakdown.discountUsd, storeConfig.defaultCurrency)}
                      </span>
                    </div>
                  ) : null}
                  {breakdown.feeUsd > 0 ? (
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>{t.checkout.gatewayFee}</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(breakdown.feeUsd, storeConfig.defaultCurrency)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-between items-baseline pt-2 border-t border-slate-200 dark:border-slate-800 text-base font-extrabold text-slate-900 dark:text-white">
                    <span>Total</span>
                    <span data-testid="pdp-total-due" className="font-mono tabular-nums">
                      {formatCurrency(breakdown.totalUsd, storeConfig.defaultCurrency)}
                    </span>
                  </div>
                </div>

                {checkoutError ? (
                  <p
                    role="alert"
                    className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2"
                  >
                    {checkoutError}
                  </p>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveStep(2)}
                    className="sm:col-span-4 py-3.5 px-4 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060911] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    Back to QR
                  </button>

                  <button
                    type="submit"
                    data-testid="buy-now-btn"
                    disabled={submitting || checkingPlayer || !activePkg || Boolean(activeBan) || !activeMethod}
                    className="sm:col-span-8 py-3.5 px-4 text-sm font-bold text-white rounded-xl transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                    style={{ backgroundColor: storeConfig.accentColor }}
                  >
                    <span>
                      {!activePkg
                        ? t.stock.outOfStock
                        : submitting || checkingPlayer
                          ? t.checkout.processingPayment
                          : `Review & Confirm (${formatCurrency(breakdown.totalUsd, storeConfig.defaultCurrency)})`}
                    </span>
                    {!submitting && !checkingPlayer && activePkg ? <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" /> : null}
                  </button>
                </div>
              </div>
            </>
          ) : null}

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Need help entering UID?</span>
            <a
              href={buildWhatsAppSupportUrl(
                storeConfig.supportPhone,
                `Hi ${storeConfig.brandName}! I need help ordering ${selectedGame.title} (${activePkg?.label || ''})${composedUid ? ` for ID ${composedUid}` : ''}.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="pdp-whatsapp-help"
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>WhatsApp Help</span>
            </a>
          </div>
        </section>
      </form>

      {/* Product Guide & How to Redeem */}
      <section
        className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-8"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="md:col-span-5 space-y-2">
          <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
            Product Details
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {selectedGame.description ||
              `Fast top-ups sent directly to your ${selectedGame.title} account. Full refund to your eSewa account if an order cannot be delivered.`}
          </p>
        </div>

        <div className="md:col-span-7 space-y-3">
          <h3 className="text-sm font-bold font-display text-slate-900 dark:text-white">
            How to Top Up {selectedGame.title}
          </h3>
          <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
            {howToSteps.map((step, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span
                  className="w-5 h-5 rounded-full text-xs font-bold text-white flex items-center justify-center shrink-0 mt-0.5"
                  style={{ backgroundColor: storeConfig.accentColor }}
                >
                  {idx + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Related Products */}
      {relatedGames.length > 0 ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white">
              Related Products
            </h2>
            <button
              type="button"
              onClick={() => setSelectedGame(null)}
              className="text-xs font-semibold hover:underline cursor-pointer"
              style={{ color: storeConfig.accentColor }}
            >
              View All Products
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {relatedGames.map((item) => {
              const lowest = Math.min(...item.packages.map((p) => p.priceUsd));
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedGame(item)}
                  className="text-left group border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] overflow-hidden hover:-translate-y-0.5 hover:border-slate-300 dark:hover:border-slate-700 transition-all cursor-pointer flex flex-col"
                  style={{ borderRadius: 'var(--brand-radius)' }}
                >
                  <div className="aspect-[4/3] w-full bg-[#090D16] overflow-hidden">
                    <ProductArtwork
                      game={item}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </div>
                  <div className="p-4 space-y-1 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.storeCategory || item.genre}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </div>
                    </div>
                    <div className="pt-2 flex items-center justify-between text-xs">
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        From {formatCurrency(lowest, storeConfig.defaultCurrency)}
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        {item.badgeText || 'Auto Delivery'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <OrderConfirmModal
        open={confirmModalOpen}
        onClose={() => !submitting && setConfirmModalOpen(false)}
        onConfirm={handleConfirmOrder}
        submitting={submitting}
        error={confirmModalError}
        accentColor={storeConfig.accentColor}
        itemLines={
          activePkg && pendingVerifiedAccount
            ? [
                {
                  title: selectedGame.title,
                  subtitle: `${quantity > 1 ? `${quantity}× ` : ''}${activePkg.label}`,
                  playerInfo: `${pendingVerifiedAccount.uid} (${pendingVerifiedAccount.name} · ${serverRegion})`,
                  amountUsd: breakdown.totalUsd,
                },
              ]
            : []
        }
        buyerEmail={buyerEmail.trim()}
        paymentMethodName={activeMethod?.name || 'eSewa'}
        esewaRef={proofRefText.trim().toUpperCase()}
        payerPhone={payerPhone.trim()}
        paymentDate={paymentDate}
        paidAmountNpr={Math.round(Number(paidAmountInput)) || expectedAmountNprRounded}
        hasScreenshot={Boolean(proofImageDataUrl)}
        proofVerdict={proofResult?.verdict}
        totalUsd={breakdown.totalUsd}
        displayCurrency={storeConfig.defaultCurrency}
        merchantQr={merchantQr}
        localMedia={localMedia}
        autoDeliveryReady={Boolean(activePkg && autoDeliveryMap[`${selectedGame.id}:${activePkg.id}`])}
      />
    </div>
  );
}
