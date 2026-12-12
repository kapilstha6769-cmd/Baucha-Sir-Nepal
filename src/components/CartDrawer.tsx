import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { CartItem } from '../types/domain';
import {
  calculateCartSummary,
  convertFromUsd,
  formatCurrency,
  resolveMediaSrc,
} from '../utils/commerce';
import {
  formatCompactProofSummary,
  type PaymentVerificationResult,
} from '../utils/paymentVerification';
import { isValidEmailAddress } from '../utils/playerValidation';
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

function CartItemThumb({
  item,
  localMedia,
}: {
  item: CartItem;
  localMedia: Record<string, string>;
}) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = resolveMediaSrc(item.imageUrl, localMedia);

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  if (resolvedSrc && !failed) {
    return (
      <img
        src={resolvedSrc}
        alt={item.gameTitle}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-14 h-14 rounded-lg object-cover shrink-0 bg-[#090D16] border border-slate-200 dark:border-slate-800"
      />
    );
  }

  return (
    <div
      className="w-14 h-14 rounded-lg flex items-center justify-center p-1.5 text-center shrink-0 border border-slate-200 dark:border-slate-800"
      style={{
        background: `linear-gradient(135deg, #090D16 0%, ${item.accentHex}55 100%)`,
      }}
    >
      <span className="text-[10px] font-bold text-white leading-tight line-clamp-2">
        {item.gameTitle}
      </span>
    </div>
  );
}

export function CartDrawer() {
  const {
    cartItems,
    cartOpen,
    setCartOpen,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    checkoutCart,
    autoDeliveryMap,
    paymentMethods,
    merchantQr,
    activeBan,
    storeConfig,
    localMedia,
    setActiveView,
    setSelectedGame,
    user,
  } = useStore();

  const enabledMethods = useMemo(
    () => paymentMethods.filter((m) => m.enabled),
    [paymentMethods]
  );

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [selectedMethodId, setSelectedMethodId] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [esewaRef, setEsewaRef] = useState('');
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
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  useEffect(() => {
    if (!cartOpen) return;
    setCheckoutError(null);
    setProofError(null);
    const defaultEmail =
      user?.email ||
      cartItems.find((i) => i.buyerEmail && isValidEmailAddress(i.buyerEmail))?.buyerEmail ||
      '';
    setBuyerEmail((prev) => prev || defaultEmail);
    setPaymentDate((prev) => prev || getTodayIsoDateNpt());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmOpen) {
        setCartOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cartOpen, confirmOpen, setCartOpen, user?.email, cartItems]);

  useEffect(() => {
    if (enabledMethods.length > 0 && !enabledMethods.some((m) => m.id === selectedMethodId)) {
      setSelectedMethodId(enabledMethods[0].id);
    }
  }, [enabledMethods, selectedMethodId]);

  const activeMethod =
    enabledMethods.find((m) => m.id === selectedMethodId) ?? enabledMethods[0] ?? null;

  const feePercent = activeMethod?.feePercent ?? 0;
  const summary = useMemo(
    () => calculateCartSummary(cartItems, feePercent, appliedPromo),
    [cartItems, feePercent, appliedPromo]
  );

  const amountNpr = convertFromUsd(summary.totalUsd, 'NPR');
  const expectedAmountNprRounded = Math.round(amountNpr);

  useEffect(() => {
    if (!paidAmountDirty && expectedAmountNprRounded > 0) {
      setPaidAmountInput(String(expectedAmountNprRounded));
    }
  }, [expectedAmountNprRounded, paidAmountDirty]);

  useEffect(() => {
    if (appliedPromo && cartItems.length > 0 && !summary.promoCodeApplied) {
      setAppliedPromo('');
      setPromoFeedback({
        ok: false,
        text: summary.promoError || 'Promo cleared for updated cart subtotal.',
      });
    } else if (cartItems.length === 0 && (appliedPromo || promoFeedback)) {
      setAppliedPromo('');
      setPromoInput('');
      setPromoFeedback(null);
    }
  }, [cartItems.length, appliedPromo, summary.promoCodeApplied, summary.promoError, promoFeedback]);

  if (!cartOpen) return null;

  const merchantConfigured = isMerchantQrConfigured(merchantQr);

  const handleApplyPromo = () => {
    const raw = promoInput.trim().toUpperCase();
    if (!raw) {
      setAppliedPromo('');
      setPromoFeedback(null);
      return;
    }
    const test = calculateCartSummary(cartItems, feePercent, raw);
    if (!test.promoCodeApplied) {
      setAppliedPromo('');
      setPromoFeedback({
        ok: false,
        text: test.promoError || 'Promo code could not be applied.',
      });
      return;
    }
    setPromoInput(test.promoCodeApplied);
    setAppliedPromo(test.promoCodeApplied);
    setPromoFeedback({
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
        if (checkoutError) setCheckoutError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const runVerifyProofRequest = async (): Promise<PaymentVerificationResult | null> => {
    if (!activeMethod || !proofImageDataUrl) return null;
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
          expectedAmountDisplay: formatCurrency(summary.totalUsd, storeConfig.defaultCurrency),
          expectedAmountNpr: expectedAmountNprRounded,
          referenceText: esewaRef,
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
        setProofError(typed.summary || 'Receipt appears fake or mismatched. Real payment required.');
      }
      return typed;
    } catch {
      setProofError('Network error while checking payment screenshot.');
      return null;
    } finally {
      setVerifyingProof(false);
    }
  };

  const handleVerifyProof = async () => {
    await runVerifyProofRequest();
  };

  const handleOpenConfirm = () => {
    if (cartItems.length === 0) return;
    if (activeBan) {
      setCheckoutError(activeBan.reason || 'Your account is permanently banned.');
      return;
    }
    if (!isValidEmailAddress(buyerEmail)) {
      setCheckoutError('Enter a valid contact email address for receipt updates.');
      return;
    }
    if (!activeMethod) {
      setCheckoutError('No eSewa payment gateway is currently enabled.');
      return;
    }
    if (!merchantConfigured) {
      setCheckoutError('Store owner must configure their real eSewa QR in Developer Mode first.');
      return;
    }
    const refCheck = validateEsewaRef(esewaRef);
    if (!refCheck.valid) {
      setCheckoutError(refCheck.error || 'Enter a valid eSewa Transaction Code.');
      document.getElementById('cart-esewa-ref')?.focus();
      return;
    }
    const phoneCheck = validateEsewaPhone(payerPhone);
    if (!phoneCheck.valid) {
      setCheckoutError(phoneCheck.error || 'Enter a valid 10-digit eSewa phone number.');
      document.getElementById('cart-payer-phone')?.focus();
      return;
    }
    const dateCheck = validatePaymentDate(paymentDate);
    if (!dateCheck.valid) {
      setCheckoutError(dateCheck.error || 'Select a valid recent payment date.');
      document.getElementById('cart-payment-date')?.focus();
      return;
    }
    const amtCheck = validatePaidAmountNpr(Number(paidAmountInput), expectedAmountNprRounded);
    if (!amtCheck.valid) {
      setCheckoutError(amtCheck.error || `Paid amount must be Rs. ${expectedAmountNprRounded}.`);
      document.getElementById('cart-paid-amount')?.focus();
      return;
    }
    if (!proofImageDataUrl) {
      setCheckoutError('Upload your real eSewa payment receipt screenshot before confirming.');
      return;
    }
    if (proofResult?.verdict === 'fake') {
      setCheckoutError('Receipt check flagged fake or mismatched proof. Real payment required.');
      return;
    }

    setCheckoutError(null);
    setConfirmError(null);
    setConfirmOpen(true);
  };

  const handleConfirmCartCheckout = async () => {
    if (cartItems.length === 0) return;
    const method = activeMethod ?? enabledMethods[0] ?? paymentMethods[0];
    if (!method) return;

    const normalizedRef = validateEsewaRef(esewaRef).normalized;
    const normalizedPhone = validateEsewaPhone(payerPhone).normalized;
    const normalizedDate = validatePaymentDate(paymentDate).normalized;
    const paidNpr = Math.round(Number(paidAmountInput)) || expectedAmountNprRounded;

    setConfirmError(null);
    setSubmitting(true);
    try {
      let activeProof = proofResult;
      if (!activeProof && proofImageDataUrl) {
        activeProof = await runVerifyProofRequest();
        if (activeProof?.verdict === 'fake') {
          setConfirmError(
            activeProof.summary || 'Receipt appears fake or mismatched. Real payment required.'
          );
          setConfirmOpen(false);
          return;
        }
      }

      const note = formatCompactProofSummary({
        esewaRef: normalizedRef,
        payerPhone: normalizedPhone,
        paymentDate: normalizedDate,
        paidAmountNpr: paidNpr,
        verdict: activeProof?.verdict,
        screenshotAttached: Boolean(proofImageDataUrl),
        summary: activeProof?.summary,
      });

      await checkoutCart({
        paymentMethod: method,
        buyerEmail: buyerEmail.trim(),
        promoCode: appliedPromo,
        esewaRef: normalizedRef,
        payerPhone: normalizedPhone,
        paymentDate: normalizedDate,
        paidAmountNpr: paidNpr,
        proofVerdict: activeProof?.verdict,
        proofToken: activeProof?.proofToken,
        hasScreenshot: Boolean(proofImageDataUrl),
        confirmed: true,
        banPolicyAccepted: true,
        fulfillmentNote: note,
      });
      setConfirmOpen(false);
      setAppliedPromo('');
      setPromoInput('');
      setPromoFeedback(null);
      setEsewaRef('');
      setPayerPhone('');
      setPaidAmountDirty(false);
      setProofImageDataUrl('');
      setProofResult(null);
      setProofError(null);
    } catch (err) {
      setConfirmError(
        err instanceof Error ? err.message : 'Could not complete cart checkout. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex justify-end bg-slate-950/65 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-drawer-title"
        data-testid="cart-drawer"
        onClick={(e) => {
          if (e.target === e.currentTarget && !confirmOpen) {
            setCartOpen(false);
          }
        }}
      >
        <div className="w-full max-w-md h-full bg-white dark:bg-[#0B101B] border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
          {/* Drawer Header */}
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShoppingBag
                className="w-5 h-5"
                style={{ color: storeConfig.accentColor }}
                aria-hidden="true"
              />
              <div>
                <h2
                  id="cart-drawer-title"
                  className="text-base font-bold font-display text-slate-900 dark:text-white"
                >
                  Top-Up Cart
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">{summary.itemCount}</span>{' '}
                  {summary.itemCount === 1 ? 'pack ready' : 'packs ready'} for eSewa checkout
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {cartItems.length > 0 ? (
                <button
                  type="button"
                  data-testid="cart-clear-btn"
                  onClick={clearCart}
                  className="text-xs font-medium text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer px-2 py-1"
                >
                  Clear
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close cart drawer"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {activeBan ? (
              <div
                role="alert"
                className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{activeBan.reason}</span>
              </div>
            ) : null}

            {cartItems.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center space-y-4 px-4">
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center text-slate-500 dark:text-slate-400">
                  <ShoppingBag className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Your cart is empty
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                    Add multiple game top-ups or memberships to review and pay together with eSewa QR.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCartOpen(false);
                    setSelectedGame(null);
                    setActiveView('storefront');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
                  style={{ backgroundColor: storeConfig.accentColor }}
                >
                  Browse All Products
                </button>
              </div>
            ) : (
              <>
                <ul className="space-y-3" data-testid="cart-items-list">
                  {cartItems.map((item) => (
                    <li
                      key={item.id}
                      data-testid={`cart-item-${item.gameId}`}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911] flex gap-3"
                    >
                      <CartItemThumb item={item} localMedia={localMedia} />
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {item.gameTitle}
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                              {item.packageLabel}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.id)}
                            aria-label={`Remove ${item.packageLabel}`}
                            className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {item.playerUid}
                          {item.playerNickname ? ` (${item.playerNickname})` : ''} · {item.serverRegion}
                        </div>
                        {autoDeliveryMap[`${item.gameId}:${item.packageId}`] ? (
                          <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {autoDeliveryMap[`${item.gameId}:${item.packageId}`].mode === 'vault'
                              ? `Auto Delivery (${autoDeliveryMap[`${item.gameId}:${item.packageId}`].stockCount} left)`
                              : 'Auto Delivery (API)'}
                          </div>
                        ) : null}

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="inline-flex items-center border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-[#0B101B]">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${item.packageLabel}`}
                              onClick={() => updateCartQuantity(item.id, item.quantity - 1)}
                              className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <span className="px-2 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${item.packageLabel}`}
                              disabled={item.quantity >= 20}
                              onClick={() => updateCartQuantity(item.id, item.quantity + 1)}
                              className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>

                          <span className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                            {formatCurrency(
                              item.unitPriceUsd * item.quantity,
                              storeConfig.defaultCurrency
                            )}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Contact Email */}
                <div className="space-y-1.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <label
                    htmlFor="cart-buyer-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Receipt & Delivery Email (Required)
                  </label>
                  <input
                    id="cart-buyer-email"
                    data-testid="cart-buyer-email"
                    type="email"
                    value={buyerEmail}
                    onChange={(e) => {
                      setBuyerEmail(e.target.value);
                      if (checkoutError) setCheckoutError(null);
                    }}
                    placeholder="bauchasir1@gmail.com"
                    required
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                  />
                </div>

                {/* Cart Promo Code */}
                <div className="space-y-1.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <label
                    htmlFor="cart-promo-input"
                    className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Promo Code (Try BAUCHA10, NEPAL5, VIP20)</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="cart-promo-input"
                      data-testid="cart-promo-input"
                      type="text"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      placeholder="BAUCHA10"
                      className="flex-1 min-w-0 px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      data-testid="cart-apply-promo-btn"
                      onClick={handleApplyPromo}
                      className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                  {promoFeedback ? (
                    <p
                      data-testid="cart-promo-feedback"
                      className={`text-[11px] font-medium ${
                        promoFeedback.ok
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {promoFeedback.text}
                    </p>
                  ) : null}
                </div>

                {/* Direct eSewa QR Payment & Strict Proof */}
                <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <QrCodeDisplay
                    compact
                    merchantId={merchantQr.merchantId}
                    merchantName={merchantQr.merchantName}
                    qrPayload={merchantQr.qrPayload}
                    qrImageUrl={merchantQr.qrImageUrl || activeMethod?.qrCodeUrl}
                    qrNote={merchantQr.qrNote || activeMethod?.qrNote}
                    amountNpr={amountNpr}
                    amountLabel={formatCurrency(summary.totalUsd, storeConfig.defaultCurrency)}
                    localMedia={localMedia}
                  />

                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911]/80 space-y-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="cart-esewa-ref"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        eSewa Transaction Code (Required)
                      </label>
                      <input
                        id="cart-esewa-ref"
                        data-testid="cart-esewa-ref"
                        type="text"
                        maxLength={64}
                        value={esewaRef}
                        onChange={(e) => {
                          setEsewaRef(e.target.value);
                          if (proofResult) setProofResult(null);
                          if (checkoutError) setCheckoutError(null);
                        }}
                        placeholder="e.g. ESW8829103 or Reference ID"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label
                          htmlFor="cart-payer-phone"
                          className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Sender eSewa Phone
                        </label>
                        <input
                          id="cart-payer-phone"
                          data-testid="cart-payer-phone"
                          type="tel"
                          maxLength={15}
                          value={payerPhone}
                          onChange={(e) => {
                            setPayerPhone(e.target.value);
                            if (proofResult) setProofResult(null);
                            if (checkoutError) setCheckoutError(null);
                          }}
                          placeholder="98XXXXXXXX"
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="cart-payment-date"
                          className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Payment Date
                        </label>
                        <input
                          id="cart-payment-date"
                          data-testid="cart-payment-date"
                          type="date"
                          value={paymentDate}
                          onChange={(e) => {
                            setPaymentDate(e.target.value);
                            if (proofResult) setProofResult(null);
                            if (checkoutError) setCheckoutError(null);
                          }}
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="cart-paid-amount"
                        className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Exact Paid Amount (NPR)
                      </label>
                      <input
                        id="cart-paid-amount"
                        data-testid="cart-paid-amount"
                        type="number"
                        min={1}
                        step={1}
                        value={paidAmountInput}
                        onChange={(e) => {
                          setPaidAmountDirty(true);
                          setPaidAmountInput(e.target.value);
                          if (proofResult) setProofResult(null);
                          if (checkoutError) setCheckoutError(null);
                        }}
                        placeholder={String(expectedAmountNprRounded)}
                        className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <label
                        htmlFor="cart-proof-file"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {proofImageDataUrl ? 'Receipt Attached' : 'Upload Receipt (Required)'}
                        </span>
                        <input
                          id="cart-proof-file"
                          data-testid="cart-proof-file"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleProofFileChange}
                          className="sr-only"
                        />
                      </label>

                      <button
                        type="button"
                        data-testid="cart-verify-proof-btn"
                        disabled={verifyingProof || !proofImageDataUrl}
                        onClick={handleVerifyProof}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{verifyingProof ? 'Checking...' : 'Check Proof'}</span>
                      </button>
                    </div>

                    {proofError ? (
                      <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        {proofError}
                      </p>
                    ) : null}

                    {proofResult && proofResult.verdict !== 'fake' ? (
                      <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        {proofResult.verified
                          ? 'Receipt verified (numbers, QR receiver & date matched)'
                          : proofResult.summary || 'Receipt checked — ready for owner review'}
                      </p>
                    ) : null}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Drawer Footer */}
          {cartItems.length > 0 ? (
            <div className="p-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911] space-y-3">
              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Subtotal ({summary.itemCount} packs)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(summary.grossSubtotalUsd, storeConfig.defaultCurrency)}
                  </span>
                </div>
                {summary.discountUsd > 0 ? (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
                    <span>Promo ({summary.promoCodeApplied})</span>
                    <span className="font-mono tabular-nums">
                      -{formatCurrency(summary.discountUsd, storeConfig.defaultCurrency)}
                    </span>
                  </div>
                ) : null}
                {summary.feeUsd > 0 ? (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Fee</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(summary.feeUsd, storeConfig.defaultCurrency)}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between items-baseline pt-2 border-t border-slate-200 dark:border-slate-800 text-base font-extrabold text-slate-900 dark:text-white">
                  <span>Cart Total</span>
                  <span data-testid="cart-total-due" className="font-mono tabular-nums">
                    {formatCurrency(summary.totalUsd, storeConfig.defaultCurrency)}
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

              <button
                type="button"
                data-testid="cart-checkout-btn"
                disabled={submitting || Boolean(activeBan) || !activeMethod}
                onClick={handleOpenConfirm}
                className="w-full py-3 px-4 text-sm font-bold text-white rounded-xl transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                style={{ backgroundColor: storeConfig.accentColor }}
              >
                <span>
                  Review & Confirm ({formatCurrency(summary.totalUsd, storeConfig.defaultCurrency)})
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <OrderConfirmModal
        open={confirmOpen}
        onClose={() => !submitting && setConfirmOpen(false)}
        onConfirm={handleConfirmCartCheckout}
        submitting={submitting}
        error={confirmError}
        accentColor={storeConfig.accentColor}
        itemLines={cartItems.map((item) => ({
          title: item.gameTitle,
          subtitle: `${item.quantity}× ${item.packageLabel}`,
          playerInfo: `${item.playerUid}${item.playerNickname ? ` (${item.playerNickname})` : ''} · ${item.serverRegion}`,
          amountUsd: item.unitPriceUsd * item.quantity,
        }))}
        buyerEmail={buyerEmail.trim()}
        paymentMethodName={activeMethod?.name || 'eSewa'}
        esewaRef={esewaRef.trim().toUpperCase()}
        payerPhone={payerPhone.trim()}
        paymentDate={paymentDate}
        paidAmountNpr={Math.round(Number(paidAmountInput)) || expectedAmountNprRounded}
        hasScreenshot={Boolean(proofImageDataUrl)}
        proofVerdict={proofResult?.verdict}
        totalUsd={summary.totalUsd}
        displayCurrency={storeConfig.defaultCurrency}
        merchantQr={merchantQr}
        localMedia={localMedia}
        autoDeliveryReady={
          cartItems.length > 0 &&
          cartItems.every((item) => Boolean(autoDeliveryMap[`${item.gameId}:${item.packageId}`]))
        }
      />
    </>
  );
}

