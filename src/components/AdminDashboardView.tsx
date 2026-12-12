import { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { OrderStatus, ReportFilter } from '../types/domain';
import {
  computeSalesMetrics,
  filterOrdersForReport,
  formatCurrency,
} from '../utils/commerce';
import { OwnerAuthGate } from './OwnerAuthGate';

export function AdminDashboardView() {
  const {
    orders,
    games,
    paymentMethods,
    storeConfig,
    t,
    updateOrderStatus,
    clearSalesHistory,
    banUserAccount,
    setActiveReceiptOrder,
  } = useStore();

  const [filter, setFilter] = useState<ReportFilter>({
    status: 'all',
    gameId: 'all',
    paymentMethodId: 'all',
    search: '',
    dateFrom: '',
    dateTo: '',
  });

  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearingSales, setClearingSales] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const handleStatusUpdate = async (orderId: string, nextStatus: OrderStatus) => {
    setStatusError(null);
    try {
      await updateOrderStatus(orderId, nextStatus);
    } catch (err) {
      console.error('Order status update failed:', err);
      setStatusError('Could not update order status in cloud storage. Only the store admin can refund settled orders.');
    }
  };

  const metrics = useMemo(() => computeSalesMetrics(orders), [orders]);
  const filteredOrders = useMemo(
    () => filterOrdersForReport(orders, filter),
    [orders, filter]
  );

  const enabledGateways = useMemo(
    () => paymentMethods.filter((m) => m.enabled).length,
    [paymentMethods]
  );

  const handleClearSalesHistory = async () => {
    setStatusError(null);
    setClearingSales(true);
    try {
      await clearSalesHistory();
      setConfirmingClear(false);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Could not clear sales history.'
      );
    } finally {
      setClearingSales(false);
    }
  };

  const maxGameRevenue = Math.max(
    1,
    ...metrics.byGame.map((g) => g.revenueUsd)
  );
  const maxMethodRevenue = Math.max(
    1,
    ...metrics.byPaymentMethod.map((m) => m.revenueUsd)
  );

  return (
    <OwnerAuthGate
      title="Store Admin Ledger"
      subtitle="Sign in with the store owner Google account or enter your server-verified Admin Passcode to manage orders and refunds."
    >
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            {t.admin.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t.admin.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!confirmingClear ? (
            <button
              type="button"
              data-testid="clear-sales-history-btn"
              disabled={orders.length === 0}
              onClick={() => setConfirmingClear(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Sales History</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-1.5">
              <span className="text-xs font-medium text-rose-800 dark:text-rose-200">
                Delete all {orders.length} sales records?
              </span>
              <button
                type="button"
                data-testid="confirm-clear-sales-btn"
                disabled={clearingSales}
                onClick={() => void handleClearSalesHistory()}
                className="px-3 py-1 text-xs font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {clearingSales ? 'Clearing...' : 'Confirm Clear All'}
              </button>
              <button
                type="button"
                data-testid="cancel-clear-sales-btn"
                disabled={clearingSales}
                onClick={() => setConfirmingClear(false)}
                className="px-2.5 py-1 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.admin.grossVolume}
          </p>
          <p
            data-testid="kpi-gross-volume"
            className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white"
          >
            {formatCurrency(metrics.grossVolumeUsd, storeConfig.defaultCurrency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Fees: {formatCurrency(metrics.gatewayFeesUsd, storeConfig.defaultCurrency)}
          </p>
        </div>

        <div
          className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.admin.completedOrders}
          </p>
          <p
            data-testid="kpi-delivered-count"
            className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white"
          >
            {metrics.deliveredCount} / {metrics.totalOrders}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {metrics.pendingOrProcessingCount} active · {metrics.refundedCount} refunded
          </p>
        </div>

        <div
          className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.admin.successRate}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {metrics.successRatePercent.toFixed(1)}%
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verified UID fulfillment
          </p>
        </div>

        <div
          className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.admin.activeGateways}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {enabledGateways}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {paymentMethods.length} total configured
          </p>
        </div>
      </div>

      {/* Revenue Analytics Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div
          className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <h2 className="text-sm font-bold font-display text-slate-900 dark:text-white">
            {t.admin.revenueByTitle}
          </h2>
          <div className="space-y-3">
            {metrics.byGame.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No active revenue recorded yet.
              </p>
            ) : (
              metrics.byGame.map((row) => {
                const pct = Math.round((row.revenueUsd / maxGameRevenue) * 100);
                return (
                  <div key={row.gameTitle} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {row.gameTitle} · {row.orders} orders
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(row.revenueUsd, storeConfig.defaultCurrency)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: storeConfig.accentColor,
                        }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div
          className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <h2 className="text-sm font-bold font-display text-slate-900 dark:text-white">
            Revenue by Global Payment Rail
          </h2>
          <div className="space-y-3">
            {metrics.byPaymentMethod.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No payment rail revenue recorded yet.
              </p>
            ) : (
              metrics.byPaymentMethod.map((row) => {
                const pct = Math.round((row.revenueUsd / maxMethodRevenue) * 100);
                return (
                  <div key={row.methodName} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {row.methodName} · {row.orders} orders
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(row.revenueUsd, storeConfig.defaultCurrency)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-slate-700 dark:bg-slate-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Custom Report Builder & Filter Controls */}
      <div
        className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 no-print"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-bold font-display text-slate-900 dark:text-white">
            {t.admin.customReports}
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {filteredOrders.length} matching records
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="relative lg:col-span-3">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filter.search}
              onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))}
              placeholder="Search order, UID, email..."
              aria-label="Search transactions"
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          <select
            aria-label={t.admin.statusFilter}
            value={filter.status}
            onChange={(e) =>
              setFilter((f) => ({ ...f, status: e.target.value as OrderStatus | 'all' }))
            }
            className="lg:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="all">{t.admin.allStatuses}</option>
            <option value="pending">Pending</option>
            <option value="processing">Processing</option>
            <option value="delivered">Delivered</option>
            <option value="refunded">Refunded</option>
          </select>

          <select
            aria-label="Filter by game"
            value={filter.gameId}
            onChange={(e) => setFilter((f) => ({ ...f, gameId: e.target.value }))}
            className="lg:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="all">All Games</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by payment method"
            value={filter.paymentMethodId}
            onChange={(e) =>
              setFilter((f) => ({ ...f, paymentMethodId: e.target.value }))
            }
            className="lg:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="all">All Gateways</option>
            {paymentMethods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <div className="lg:col-span-3 grid grid-cols-2 gap-2">
            <input
              type="date"
              aria-label="Date from"
              value={filter.dateFrom}
              onChange={(e) => setFilter((f) => ({ ...f, dateFrom: e.target.value }))}
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <input
              type="date"
              aria-label="Date to"
              value={filter.dateTo}
              onChange={(e) => setFilter((f) => ({ ...f, dateTo: e.target.value }))}
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </div>

      {/* Live Transaction Ledger */}
      <div
        className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <h2 className="text-sm font-bold font-display text-slate-900 dark:text-white">
            {t.admin.liveTransactions}
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {filteredOrders.length} rows
          </span>
        </div>

        {statusError ? (
          <p
            role="alert"
            className="mx-6 mt-3 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2"
          >
            {statusError}
          </p>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950">
                <th className="py-2.5 px-4">Order</th>
                <th className="py-2.5 px-4">Game & Pack</th>
                <th className="py-2.5 px-4">Player UID</th>
                <th className="py-2.5 px-4">Gateway</th>
                <th className="py-2.5 px-4 text-right">Subtotal</th>
                <th className="py-2.5 px-4 text-right">Fee</th>
                <th className="py-2.5 px-4 text-right">Total</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right no-print">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No transactions match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => (
                  <tr
                    key={order.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setActiveReceiptOrder(order)}
                        className="hover:underline cursor-pointer"
                        style={{ color: storeConfig.accentColor }}
                      >
                        {order.orderNumber}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {order.gameTitle}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {order.packageLabel}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                      {order.playerUid}
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {order.paymentMethodName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatCurrency(order.subtotalUsd, storeConfig.defaultCurrency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatCurrency(order.feeUsd, storeConfig.defaultCurrency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {formatCurrency(order.totalUsd, storeConfig.defaultCurrency)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                        {order.status === 'delivered' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                        ) : order.status === 'refunded' ? (
                          <RotateCcw className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                        )}
                        <span className="capitalize">{order.status}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2 no-print">
                      {order.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleStatusUpdate(order.id, 'processing')}
                          className="px-2.5 py-1 rounded border border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer"
                        >
                          Accept
                        </button>
                      )}
                      {(order.status === 'pending' || order.status === 'processing') && (
                        <button
                          type="button"
                          onClick={() => void handleStatusUpdate(order.id, 'delivered')}
                          className="px-2.5 py-1 rounded border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer"
                        >
                          {t.admin.markDelivered}
                        </button>
                      )}
                      {(order.status === 'pending' || order.status === 'processing') && (
                        <button
                          type="button"
                          data-testid={`admin-ban-order-${order.orderNumber}`}
                          onClick={async () => {
                            setStatusError(null);
                            try {
                              await banUserAccount({
                                uid: order.buyerId,
                                email: order.buyerEmail,
                                reason: `Fake eSewa transaction code${order.paymentRef ? ` (${order.paymentRef})` : ''} on order ${order.orderNumber}`,
                                orderId: order.id,
                              });
                            } catch (err) {
                              setStatusError(
                                err instanceof Error ? err.message : 'Failed to ban user account.'
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                        >
                          <Ban className="w-3 h-3" aria-hidden="true" />
                          <span>Ban Fake Pay</span>
                        </button>
                      )}
                      {order.status !== 'refunded' && (
                        <button
                          type="button"
                          onClick={() => void handleStatusUpdate(order.id, 'refunded')}
                          className="px-2.5 py-1 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                        >
                          {t.admin.issueRefund}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
    </OwnerAuthGate>
  );
}
