import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MessageSquare,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { TopUpOrder } from '../types/domain';
import {
  buildWhatsAppSupportUrl,
  formatCurrency,
  getOrderStatusMeta,
  isExactOrderTrackingCode,
} from '../utils/commerce';
import { maskIdentifierForPublic } from '../utils/qrGenerator';

type TrackerStatusFilter = 'all' | 'delivered' | 'processing' | 'attention' | 'refunded';

export function OrderTrackerView() {
  const {
    myOrders,
    setActiveReceiptOrder,
    reorderFromOrder,
    setSupportOpen,
    storeConfig,
    t,
  } = useStore();
  const [queryText, setQueryText] = useState('');
  const [statusFilter, setStatusFilter] = useState<TrackerStatusFilter>('all');
  const [copiedPinId, setCopiedPinId] = useState<string | null>(null);
  const [remoteOrders, setRemoteOrders] = useState<TopUpOrder[]>([]);

  useEffect(() => {
    const q = queryText.trim();
    if (!isExactOrderTrackingCode(q)) {
      setRemoteOrders([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/orders/track?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          orders?: Array<{
            id: string;
            orderNumber: string;
            gameId: string;
            gameTitle: string;
            packageLabel: string;
            playerUidMasked: string;
            serverRegion: string;
            paymentMethodName: string;
            totalUsd: number;
            displayCurrency: TopUpOrder['displayCurrency'];
            status: TopUpOrder['status'];
            fulfillmentNote?: string;
            createdAt: string;
            updatedAt?: string;
          }>;
        };
        if (Array.isArray(data.orders)) {
          setRemoteOrders(
            data.orders.map((o) => ({
              id: o.id,
              orderNumber: o.orderNumber,
              buyerId: 'remote-track',
              buyerEmail: '',
              gameId: o.gameId,
              gameTitle: o.gameTitle,
              packageId: o.gameId,
              packageLabel: o.packageLabel,
              currencyAmount: 0,
              bonusAmount: 0,
              playerUid: o.playerUidMasked,
              serverRegion: o.serverRegion,
              paymentMethodId: 'pm-esewa',
              paymentMethodName: o.paymentMethodName,
              subtotalUsd: o.totalUsd,
              feeUsd: 0,
              totalUsd: o.totalUsd,
              displayCurrency: o.displayCurrency || storeConfig.defaultCurrency,
              status: o.status,
              receiptHash: 'CROSS-DEVICE',
              fulfillmentNote: o.fulfillmentNote || '',
              createdAt: o.createdAt,
              updatedAt: o.updatedAt || o.createdAt,
            }))
          );
        }
      } catch {
        // Ignore abort/offline errors
      }
    }, 260);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [queryText, storeConfig.defaultCurrency]);

  const counts = useMemo(() => {
    let delivered = 0;
    let processing = 0;
    let attention = 0;
    let refunded = 0;
    for (const o of myOrders) {
      if (o.status === 'delivered') delivered += 1;
      else if (o.status === 'flagged') attention += 1;
      else if (o.status === 'refunded') refunded += 1;
      else processing += 1;
    }
    return { all: myOrders.length, delivered, processing, attention, refunded };
  }, [myOrders]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const seen = new Set(myOrders.map((o) => o.id));
    const merged = isExactOrderTrackingCode(queryText)
      ? [...myOrders, ...remoteOrders.filter((r) => !seen.has(r.id))]
      : myOrders;
    return merged.filter((o) => {
      if (statusFilter === 'delivered' && o.status !== 'delivered') return false;
      if (statusFilter === 'refunded' && o.status !== 'refunded') return false;
      if (statusFilter === 'attention' && o.status !== 'flagged') return false;
      if (
        statusFilter === 'processing' &&
        o.status !== 'pending' &&
        o.status !== 'processing'
      ) {
        return false;
      }
      if (!q) return true;
      return [
        o.orderNumber,
        o.playerUid,
        o.gameTitle,
        o.receiptHash,
        o.paymentMethodName,
        o.voucherPin || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [myOrders, remoteOrders, queryText, statusFilter]);

  const handleCopyPin = async (orderId: string, pin: string) => {
    try {
      await navigator.clipboard.writeText(pin);
      setCopiedPinId(orderId);
      window.setTimeout(() => setCopiedPinId(null), 1800);
    } catch {}
  };

  const tabs: Array<{ id: TrackerStatusFilter; label: string; count: number }> = [
    { id: 'all', label: 'My Orders', count: counts.all },
    { id: 'delivered', label: 'Completed', count: counts.delivered },
    { id: 'processing', label: 'Processing', count: counts.processing },
    { id: 'attention', label: 'Action Needed', count: counts.attention },
    { id: 'refunded', label: 'Refunded', count: counts.refunded },
  ];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            {t.tracker.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Track only your own top-up orders placed from your account or device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="tracker-search-input"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search your Order ID (e.g. KP-...)"
              aria-label="Search your Order ID"
              className="pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-full sm:w-80 focus-visible:outline-2 focus-visible:outline-indigo-600"
            />
          </div>

          <button
            type="button"
            onClick={() => setSupportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {t.support.buttonLabel}: {storeConfig.supportPhone}
            </span>
          </button>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter tracked orders by status"
        className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-[#0B101B] border border-slate-200 dark:border-slate-800 rounded-lg w-fit max-w-full overflow-x-auto"
      >
        {tabs.map((tab) => {
          const active = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              data-testid={`tracker-filter-${tab.id}`}
              aria-selected={active}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label} (<span className="font-mono tabular-nums">{tab.count}</span>)
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div
          data-testid="tracker-empty-state"
          className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          No top-ups found for your account yet. Only your own orders appear here.
        </div>
      ) : (
        <div
          className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950">
                  <th className="py-3 px-4">Order ID</th>
                  <th className="py-3 px-4">Title & Package</th>
                  <th className="py-3 px-4">Player UID</th>
                  <th className="py-3 px-4">Gateway</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((order) => {
                  const statusMeta = getOrderStatusMeta(order.status);
                  return (
                  <tr
                    key={order.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono tabular-nums font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {order.orderNumber}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {order.gameTitle}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {order.packageLabel}
                      </div>
                      {order.voucherPin ? (
                        <button
                          type="button"
                          onClick={() => handleCopyPin(order.id, order.voucherPin!)}
                          className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {copiedPinId === order.id ? (
                            <Check className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3 h-3" aria-hidden="true" />
                          )}
                          <span>
                            {copiedPinId === order.id ? 'Copied PIN' : `PIN: ${order.voucherPin}`}
                          </span>
                        </button>
                      ) : null}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                      <div>
                        {order.buyerId !== 'remote-track'
                          ? order.playerUid
                          : maskIdentifierForPublic(order.playerUid)}
                        <span className="text-slate-400"> · {order.serverRegion}</span>
                      </div>
                      {order.playerNickname ? (
                        <div className="font-sans text-[11px] text-emerald-700 dark:text-emerald-400">
                          {order.playerNickname}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {order.paymentMethodName}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {formatCurrency(order.totalUsd, storeConfig.defaultCurrency)}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
                          statusMeta.tone === 'emerald'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : statusMeta.tone === 'amber'
                              ? 'text-amber-700 dark:text-amber-400'
                              : statusMeta.tone === 'rose'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {order.status === 'delivered' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : order.status === 'flagged' ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : order.status === 'refunded' ? (
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>{statusMeta.label}</span>
                      </span>
                      {order.fulfillmentNote ? (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 max-w-xs truncate">
                          {order.fulfillmentNote}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-3">
                        <a
                          href={buildWhatsAppSupportUrl(
                            storeConfig.supportPhone,
                            `Hi ${storeConfig.brandName}! Checking Order ${order.orderNumber} (${order.gameTitle} · ${order.packageLabel}).`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          <MessageSquare className="w-3 h-3" aria-hidden="true" />
                          <span>WhatsApp</span>
                        </a>
                        <button
                          type="button"
                          data-testid={`buy-again-${order.id}`}
                          onClick={() => reorderFromOrder(order)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:underline cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" aria-hidden="true" />
                          <span>Buy Again</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveReceiptOrder(order)}
                          className="text-xs font-semibold hover:underline cursor-pointer"
                          style={{ color: storeConfig.accentColor }}
                        >
                          {t.tracker.viewReceipt}
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
