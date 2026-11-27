import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  MapPin,
  PackageCheck,
  Receipt,
  Search,
  Star,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CafeSettings,
  CustomerUser,
  NotificationItem,
  Order,
  OrderStatus,
  PaymentMethod,
} from '../types';
import { api } from '../lib/api';
import { LocationMapView } from './LocationMapView';

interface TrackOrderViewProps {
  initialOrderNumber: string;
  user: CustomerUser | null;
  liveUpdatedOrder: Order | null;
  settings: CafeSettings;
}

const ORDER_STEPS: OrderStatus[] = [
  'Order received',
  'Order confirmed',
  'Preparing food',
  'Ready for pickup / Out for delivery',
  'Delivered / Completed',
];

export function TrackOrderView({
  initialOrderNumber,
  user,
  liveUpdatedOrder,
  settings,
}: TrackOrderViewProps) {
  const [query, setQuery] = useState(initialOrderNumber);
  const [order, setOrder] = useState<Order | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryingPayment, setRetryingPayment] = useState(false);
  const [retrySession, setRetrySession] = useState<{
    provider: PaymentMethod;
    mode: 'live' | 'sandbox';
    paymentReference: string;
    ussdPrompt: string;
    instructions: string;
    verificationSignature: string;
  } | null>(null);
  const [payerPhone, setPayerPhone] = useState('');
  const [customerTxReference, setCustomerTxReference] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submittingProof, setSubmittingProof] = useState(false);
  const [proofNotice, setProofNotice] = useState<string | null>(null);
  const [deliveryVerifyPhone, setDeliveryVerifyPhone] = useState('');
  const [deliveryRating, setDeliveryRating] = useState<number>(5);
  const [deliveryFeedback, setDeliveryFeedback] = useState('');
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);
  const [deliveryNotice, setDeliveryNotice] = useState<string | null>(null);
  const [previewProofUrl, setPreviewProofUrl] = useState<string | null>(null);

  const fetchOrder = async (num: string) => {
    const clean = num.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setRetrySession(null);
    try {
      const res = await api.trackOrder(clean);
      setOrder(res.order);
      setNotifications(res.notifications);
      setPayerPhone(res.order.payer_phone || res.order.customer_phone || '');
      setCustomerTxReference(res.order.customer_tx_reference || '');
      setProofFile(null);
      setProofNotice(null);
      setDeliveryVerifyPhone(user?.phone || '');
      setDeliveryRating(res.order.delivery_rating || 5);
      setDeliveryFeedback(res.order.delivery_feedback || '');
      setDeliveryNotice(null);
    } catch (err) {
      setOrder(null);
      setError(err instanceof Error ? err.message : 'Order not found.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderNumber) {
      setQuery(initialOrderNumber);
      fetchOrder(initialOrderNumber);
    }
  }, [initialOrderNumber]);

  useEffect(() => {
    if (user && user.role === 'customer') {
      api
        .getMyOrders()
        .then((res) => setMyOrders(res.orders))
        .catch(() => {});
    }
  }, [user]);

  useEffect(() => {
    if (liveUpdatedOrder && order && liveUpdatedOrder.order_number === order.order_number) {
      setOrder(liveUpdatedOrder);
      api
        .getNotifications(order.order_number)
        .then((res) => setNotifications(res.notifications))
        .catch(() => {});
    }
  }, [liveUpdatedOrder, order]);

  const handleInitiateRetry = async (provider: PaymentMethod) => {
    if (!order) return;
    setRetryingPayment(true);
    setError(null);
    try {
      const res = await api.initiatePayment(order.order_number, provider);
      setOrder(res.order);
      setRetrySession(res.payment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate payment.');
    } finally {
      setRetryingPayment(false);
    }
  };

  const handleSandboxVerify = async (status: 'Successful' | 'Failed') => {
    if (!order || !retrySession) return;
    setRetryingPayment(true);
    try {
      const res = await api.sendPaymentWebhook(retrySession.provider, {
        orderNumber: order.order_number,
        paymentReference: retrySession.paymentReference,
        status,
        signature: retrySession.verificationSignature,
      });
      setOrder(res.order);
      setRetrySession(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setRetryingPayment(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    if (customerTxReference.trim().length < 4 && !proofFile) {
      setError('Enter a transaction ID (at least 4 characters) or attach a receipt screenshot.');
      return;
    }
    setSubmittingProof(true);
    setError(null);
    setProofNotice(null);
    try {
      const res = await api.submitPaymentProof({
        orderNumber: order.order_number,
        payerPhone: payerPhone.trim() || undefined,
        customerTxReference: customerTxReference.trim(),
        proofImage: proofFile,
      });
      setOrder(res.order);
      setProofFile(null);
      setProofNotice(
        res.order.payment_status === 'Successful'
          ? 'Receipt proof attached and visible to Nati Cafe staff.'
          : 'Payment proof sent. Nati Cafe staff will review and confirm shortly.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit payment proof.');
    } finally {
      setSubmittingProof(false);
    }
  };

  const handleConfirmDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    setConfirmingDelivery(true);
    setError(null);
    setDeliveryNotice(null);
    try {
      const res = await api.confirmDelivery(order.order_number, {
        customerPhone: deliveryVerifyPhone.trim() || undefined,
        rating: deliveryRating,
        feedback: deliveryFeedback.trim() || undefined,
      });
      setOrder(res.order);
      setDeliveryNotice('Thank you! Your delivery confirmation has been sent to Nati Cafe.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm delivery.');
    } finally {
      setConfirmingDelivery(false);
    }
  };

  const currentStepIdx = order ? ORDER_STEPS.indexOf(order.order_status) : -1;

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-[#D95D1E]">
          Live Kitchen &amp; Rider Status
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#231710] mt-1">
          Track Your Order
        </h1>
        <p className="text-sm text-[#5C4537] mt-2">
          Enter your Nati Cafe order number (e.g. <span className="font-mono">NATI-482910</span>) or
          choose a recent order from your account.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          fetchOrder(query);
        }}
        className="flex flex-col sm:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6E5647] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value.toUpperCase())}
            placeholder="Enter order number (NATI-XXXXXX)"
            aria-label="Order number"
            className="w-full pl-10 pr-4 py-3 rounded-xl bg-white border border-[#E8DFD3] font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-3 rounded-xl bg-[#231710] hover:bg-[#D95D1E] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {loading ? 'Searching...' : 'Track Order'}
        </button>
      </form>

      {myOrders.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#6E5647] mb-2.5">
            Your Recent Orders
          </p>
          <div className="flex flex-wrap gap-2">
            {myOrders.slice(0, 6).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => {
                  setQuery(o.order_number);
                  fetchOrder(o.order_number);
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-mono border transition-colors cursor-pointer ${
                  order?.order_number === o.order_number
                    ? 'bg-[#231710] text-white border-[#231710]'
                    : 'bg-white text-[#231710] border-[#E8DFD3] hover:bg-[#F4EFE8]'
                }`}
              >
                {o.order_number} · {o.order_status}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-5 py-4 text-sm">
          {error}
        </div>
      )}

      {order && (
        <div className="bg-white rounded-2xl border border-[#E8DFD3] p-6 sm:p-8 space-y-8">
          {/* Header summary */}
          <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-[#E8DFD3]">
            <div>
              <p className="text-xs text-[#6E5647]">Order Reference</p>
              <h2 className="font-mono text-2xl font-bold text-[#231710] mt-0.5">
                {order.order_number}
              </h2>
              <p className="text-xs text-[#5C4537] mt-1">
                {order.fulfillment_type === 'delivery'
                  ? `Home Delivery · ${order.delivery_address}`
                  : 'Cafe Pickup · Bole Medhanialem'}
              </p>
            </div>

            <div className="text-left sm:text-right">
              <p className="text-xs text-[#6E5647]">Payment ({order.payment_method.toUpperCase()})</p>
              <div className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold">
                {order.payment_status === 'Successful' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                    <span className="text-[#15803D]">Successful</span>
                  </>
                ) : order.payment_status === 'Failed' ? (
                  <>
                    <XCircle className="w-4 h-4 text-[#B91C1C]" />
                    <span className="text-[#B91C1C]">Failed</span>
                  </>
                ) : (
                  <>
                    <Clock className="w-4 h-4 text-[#D97706]" />
                    <span className="text-[#B45309]">Pending</span>
                  </>
                )}
              </div>
              <p className="font-mono text-sm font-bold text-[#231710] mt-1 tabular-nums">
                {order.total_etb.toFixed(0)} ETB
              </p>
            </div>
          </div>

          {order.fulfillment_type === 'delivery' &&
            order.delivery_lat !== null &&
            order.delivery_lng !== null && (
              <div className="bg-[#FAF8F5] rounded-xl border border-[#E8DFD3] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#231710] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#D95D1E]" />
                    <span>Pinned Delivery Location</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5C4537]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#231710] inline-block" />
                      Nati Cafe
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#D95D1E] inline-block" />
                      Your Drop-off Pin
                    </span>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${order.delivery_lat},${order.delivery_lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#D95D1E] hover:underline"
                    >
                      <span>Open in Google Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
                <LocationMapView
                  destination={{
                    lat: order.delivery_lat,
                    lng: order.delivery_lng,
                    label: order.delivery_address || 'Customer Delivery Pin',
                  }}
                  heightClass="h-56 w-full"
                />
              </div>
            )}

          {/* Payment Details Summary */}
          <div className="bg-[#FAF8F5] rounded-xl border border-[#E8DFD3] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#231710] flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#D95D1E]" />
                <span>Payment Details</span>
              </p>
              {order.payment_verified_by && (
                <span className="text-xs text-[#5C4537]">
                  Verified by{' '}
                  <span className="font-mono font-semibold text-[#231710]">
                    {order.payment_verified_by}
                  </span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              <div>
                <p className="text-[#6E5647]">Cafe Payment Ref</p>
                <p className="font-mono text-[#231710] font-medium mt-0.5">
                  {order.payment_reference || '—'}
                </p>
              </div>
              <div>
                <p className="text-[#6E5647]">Customer Submitted TX ID</p>
                <p className="font-mono text-[#231710] font-medium mt-0.5">
                  {order.customer_tx_reference || 'Not submitted yet'}
                </p>
              </div>
              <div>
                <p className="text-[#6E5647]">Gateway / Verified TX ID</p>
                <p className="font-mono text-[#231710] font-medium mt-0.5">
                  {order.gateway_tx_id || '—'}
                </p>
              </div>
              {order.payer_phone && (
                <div>
                  <p className="text-[#6E5647]">Payer Phone</p>
                  <p className="font-mono text-[#231710] font-medium mt-0.5">{order.payer_phone}</p>
                </div>
              )}
              {order.payment_verified_at && (
                <div>
                  <p className="text-[#6E5647]">Verified At</p>
                  <p className="text-[#231710] mt-0.5">
                    {new Date(order.payment_verified_at + 'Z').toLocaleString()}
                  </p>
                </div>
              )}
              <div>
                <p className="text-[#6E5647]">Receipt Screenshot</p>
                {order.payment_proof_url ? (
                  <button
                    type="button"
                    onClick={() => setPreviewProofUrl(order.payment_proof_url)}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#D95D1E] hover:underline mt-0.5 cursor-pointer"
                  >
                    <span>View Uploaded Receipt</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                ) : (
                  <p className="text-[#6E5647] mt-0.5">Not uploaded</p>
                )}
              </div>
            </div>

            {order.payment_note && (
              <p className="text-xs text-[#362419] bg-white rounded-lg border border-[#E8DFD3] px-3 py-2">
                Verification Note: {order.payment_note}
              </p>
            )}
          </div>

          {/* Payment Action & Proof Submission */}
          {order.order_status !== 'Cancelled' &&
            (order.payment_status !== 'Successful' ||
              settings.payment_approval_mode !== 'gateway_only') && (
              <div className="bg-[#FAF8F5] rounded-xl border border-[#E8DFD3] p-5 space-y-4">
                {order.payment_status !== 'Successful' && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#231710]">
                        Payment is {order.payment_status}
                      </p>
                      <p className="text-xs text-[#5C4537] mt-0.5">
                        Send {order.total_etb.toFixed(0)} ETB to{' '}
                        <span className="font-semibold text-[#231710]">
                          {order.payment_method === 'telebirr'
                            ? `${settings.telebirr_account_name} (${settings.telebirr_account_number})`
                            : `${settings.cbebirr_account_name} (${settings.cbebirr_account_number})`}
                        </span>{' '}
                        and submit your transaction ID or receipt screenshot below.
                      </p>
                    </div>
                    {settings.payment_approval_mode !== 'manual_staff' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={retryingPayment}
                          onClick={() => handleInitiateRetry('telebirr')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#231710] text-white text-xs font-semibold hover:bg-[#D95D1E] cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          Pay with Telebirr
                        </button>
                        <button
                          type="button"
                          disabled={retryingPayment}
                          onClick={() => handleInitiateRetry('cbebirr')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E8DFD3] bg-white text-[#231710] text-xs font-semibold hover:bg-[#F4EFE8] cursor-pointer"
                        >
                          Pay with CBE Birr
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {proofNotice && (
                  <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] px-3.5 py-2.5 text-xs font-medium">
                    {proofNotice}
                  </div>
                )}

                {settings.payment_approval_mode !== 'gateway_only' && (
                  <form
                    onSubmit={handleSubmitProof}
                    className={
                      order.payment_status !== 'Successful'
                        ? 'pt-3 border-t border-[#E8DFD3] space-y-3'
                        : 'space-y-3'
                    }
                  >
                    <p className="text-xs font-semibold text-[#231710]">
                      {order.payment_proof_url || order.customer_tx_reference
                        ? 'Update Payment Proof (TX ID or Receipt Screenshot)'
                        : 'Send Payment Proof (TX ID or Receipt Screenshot) to Admin'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="tel"
                        value={payerPhone}
                        onChange={(e) => setPayerPhone(e.target.value)}
                        placeholder="Sender phone (+251 9...)"
                        className="px-3 py-2 rounded-lg bg-white border border-[#E8DFD3] text-xs font-mono"
                      />
                      <input
                        type="text"
                        value={customerTxReference}
                        onChange={(e) => setCustomerTxReference(e.target.value)}
                        placeholder="Telebirr / CBE Birr TX ID (optional if uploading receipt)"
                        className="px-3 py-2 rounded-lg bg-white border border-[#E8DFD3] text-xs font-mono"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E8DFD3] bg-white text-xs font-medium text-[#231710] cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#D95D1E]" />
                        <span>{proofFile ? proofFile.name : 'Upload Receipt Screenshot'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={submittingProof}
                        className="px-4 py-2 rounded-lg bg-[#D95D1E] hover:bg-[#BE4C13] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {submittingProof ? 'Uploading...' : 'Send Payment Proof'}
                      </button>
                    </div>
                  </form>
                )}

                {retrySession &&
                  order.payment_status !== 'Successful' &&
                  settings.payment_approval_mode !== 'manual_staff' && (
                    <div className="pt-3 border-t border-[#E8DFD3] space-y-2.5 text-xs">
                      <p className="font-mono text-[#231710]">
                        Ref: {retrySession.paymentReference} · USSD: {retrySession.ussdPrompt}
                      </p>
                      <p className="text-[#5C4537]">{retrySession.instructions}</p>
                      {retrySession.mode === 'sandbox' && (
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleSandboxVerify('Successful')}
                            className="px-3.5 py-2 rounded-lg bg-[#15803D] text-white font-semibold cursor-pointer"
                          >
                            Confirm Payment via Gateway
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSandboxVerify('Failed')}
                            className="px-3.5 py-2 rounded-lg border border-[#FCA5A5] text-[#B91C1C] font-semibold cursor-pointer"
                          >
                            Simulate Failed
                          </button>
                        </div>
                      )}
                    </div>
                  )}
              </div>
            )}

          {/* Status Timeline */}
          {order.order_status === 'Cancelled' ? (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-5 flex items-start gap-3">
              <XCircle className="w-5 h-5 text-[#B91C1C] mt-0.5 shrink-0" />
              <div>
                <h3 className="text-base font-semibold text-[#B91C1C]">Order Cancelled</h3>
                <p className="text-sm text-[#7F1D1D] mt-1">
                  {order.rejection_reason || 'This order was cancelled.'}
                </p>
              </div>
            </div>
          ) : (
            <div>
              <h3 className="text-sm font-semibold text-[#231710] mb-5">Order Progress</h3>
              <ol className="space-y-4">
                {ORDER_STEPS.map((step, index) => {
                  const completed = index <= currentStepIdx;
                  const isCurrent = index === currentStepIdx;
                  return (
                    <li key={step} className="flex items-center gap-4">
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 border ${
                          completed
                            ? 'bg-[#D95D1E] text-white border-[#D95D1E]'
                            : 'bg-[#FAF8F5] text-[#8C7567] border-[#E8DFD3]'
                        }`}
                      >
                        {completed ? <Check className="w-4 h-4" /> : index + 1}
                      </span>
                      <div className="flex-1">
                        <p
                          className={`text-sm font-semibold ${
                            completed ? 'text-[#231710]' : 'text-[#8C7567]'
                          }`}
                        >
                          {step}
                        </p>
                        {isCurrent && (
                          <p className="text-xs text-[#D95D1E] font-medium">Current stage</p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {/* Customer Delivery Confirmation */}
          {order.payment_status === 'Successful' &&
            (order.order_status === 'Ready for pickup / Out for delivery' ||
              order.order_status === 'Delivered / Completed') && (
              <div className="bg-[#FAF8F5] rounded-xl border border-[#E8DFD3] p-5 space-y-3">
                {order.delivery_confirmed_by_customer ? (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <PackageCheck className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-semibold text-[#15803D]">
                          Delivery Confirmed by Customer
                        </p>
                        <p className="text-xs text-[#362419] mt-0.5">
                          Confirmed on{' '}
                          {order.delivery_confirmed_at
                            ? new Date(order.delivery_confirmed_at + 'Z').toLocaleString()
                            : 'recently'}
                          {order.delivery_rating ? ` · Rated ${order.delivery_rating}/5` : ''}
                        </p>
                        {order.delivery_feedback && (
                          <p className="text-xs text-[#5C4537] mt-1">
                            Your note: “{order.delivery_feedback}”
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleConfirmDelivery} className="space-y-3">
                    <div>
                      <p className="text-sm font-semibold text-[#231710] flex items-center gap-2">
                        <PackageCheck className="w-4 h-4 text-[#D95D1E]" />
                        <span>
                          Did You Receive Your Order? Confirm Delivery for Nati Cafe
                        </span>
                      </p>
                      <p className="text-xs text-[#5C4537] mt-0.5">
                        Tap below once your food arrives safely so Nati Cafe staff know your delivery
                        is completed.
                      </p>
                    </div>

                    {deliveryNotice && (
                      <div className="rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] px-3.5 py-2 text-xs font-medium">
                        {deliveryNotice}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(!user || user.id !== order.user_id) && (
                        <div>
                          <label className="block text-xs font-semibold text-[#362419] mb-1">
                            Verify Order Phone Number *
                          </label>
                          <input
                            type="tel"
                            required
                            value={deliveryVerifyPhone}
                            onChange={(e) => setDeliveryVerifyPhone(e.target.value)}
                            placeholder="Phone used for this order"
                            className="w-full px-3 py-2 rounded-lg bg-white border border-[#E8DFD3] text-xs font-mono"
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-semibold text-[#362419] mb-1">
                          Delivery Rating
                        </label>
                        <div className="flex items-center gap-1.5 py-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setDeliveryRating(star)}
                              aria-label={`Rate ${star} out of 5`}
                              className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                                star <= deliveryRating
                                  ? 'bg-[#FFFBEB] border-[#F59E0B] text-[#D97706]'
                                  : 'bg-white border-[#E8DFD3] text-[#8C7567]'
                              }`}
                            >
                              <Star className="w-3.5 h-3.5 fill-current" />
                            </button>
                          ))}
                          <span className="text-xs font-mono text-[#362419] ml-1">
                            {deliveryRating}/5
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        maxLength={300}
                        value={deliveryFeedback}
                        onChange={(e) => setDeliveryFeedback(e.target.value)}
                        placeholder="Optional feedback (e.g. Food arrived hot and on time)"
                        className="flex-1 px-3 py-2 rounded-lg bg-white border border-[#E8DFD3] text-xs"
                      />
                      <button
                        type="submit"
                        disabled={confirmingDelivery}
                        className="px-4 py-2 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        {confirmingDelivery ? 'Confirming...' : 'Confirm Food Received'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

          {/* Order Items & Notifications */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[#E8DFD3]">
            <div>
              <h3 className="text-sm font-semibold text-[#231710] mb-3">Ordered Items</h3>
              <div className="space-y-2 text-sm">
                {order.items?.map((item) => (
                  <div key={item.id} className="flex justify-between text-[#362419]">
                    <span>
                      {item.quantity} × {item.item_name}
                    </span>
                    <span className="tabular-nums font-mono">
                      {item.line_total_etb.toFixed(0)} ETB
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#231710] mb-3">Order Updates</h3>
              {notifications.length === 0 ? (
                <p className="text-xs text-[#6E5647]">
                  Live updates will appear here as your order progresses.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] p-3 text-xs"
                    >
                      <p className="font-semibold text-[#231710]">{n.title}</p>
                      <p className="text-[#5C4537] mt-0.5">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {previewProofUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#160E09]/80"
          role="dialog"
          aria-modal="true"
          aria-label="Uploaded Receipt Screenshot"
          onClick={() => setPreviewProofUrl(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#E8DFD3] max-w-lg w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#E8DFD3] flex items-center justify-between">
              <p className="text-sm font-semibold text-[#231710]">Uploaded Payment Receipt</p>
              <button
                type="button"
                onClick={() => setPreviewProofUrl(null)}
                className="p-1.5 rounded-lg text-[#5C4537] hover:bg-[#F4EFE8] cursor-pointer"
                aria-label="Close receipt preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#FAF8F5] flex justify-center">
              <img
                src={previewProofUrl}
                alt="Uploaded receipt"
                className="max-h-[70vh] w-auto object-contain rounded-lg border border-[#E8DFD3]"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
