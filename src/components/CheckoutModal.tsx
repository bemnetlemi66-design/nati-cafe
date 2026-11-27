import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Receipt,
  ShieldCheck,
  Store,
  Truck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CafeSettings,
  CartItem,
  CustomerUser,
  FulfillmentType,
  Order,
  PaymentMethod,
} from '../types';
import { api } from '../lib/api';
import { DeliveryMapPicker } from './DeliveryMapPicker';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  settings: CafeSettings;
  user: CustomerUser | null;
  guestCheckoutEnabled: boolean;
  promoCode: string;
  discountAmount: number;
  onOrderCompleted: (order: Order) => void;
  onTrackOrder: (orderNumber: string) => void;
  onRequireSignIn: () => void;
}

interface InitiatedPaymentState {
  provider: PaymentMethod;
  mode: 'live' | 'sandbox';
  paymentReference: string;
  gatewayTxId: string;
  checkoutUrl?: string;
  ussdPrompt: string;
  instructions: string;
  verificationSignature: string;
}

export function CheckoutModal({
  isOpen,
  onClose,
  cart,
  settings,
  user,
  guestCheckoutEnabled,
  promoCode,
  discountAmount,
  onOrderCompleted,
  onTrackOrder,
  onRequireSignIn,
}: CheckoutModalProps) {
  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>('delivery');
  const [deliveryAddress, setDeliveryAddress] = useState(user?.saved_address || '');
  const [deliveryLat, setDeliveryLat] = useState<number | null>(user?.saved_lat ?? null);
  const [deliveryLng, setDeliveryLng] = useState<number | null>(user?.saved_lng ?? null);
  const [deliveryPlaceId, setDeliveryPlaceId] = useState<string | null>(null);
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('telebirr');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [paymentSession, setPaymentSession] = useState<InitiatedPaymentState | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [payerPhone, setPayerPhone] = useState('');
  const [customerTxReference, setCustomerTxReference] = useState('');
  const [proofImageFile, setProofImageFile] = useState<File | null>(null);
  const [submittingProof, setSubmittingProof] = useState(false);
  const [proofMessage, setProofMessage] = useState<string | null>(null);
  const [copiedAccount, setCopiedAccount] = useState(false);

  const handleClose = () => {
    if (createdOrder) {
      setCreatedOrder(null);
      setPaymentSession(null);
      setPayerPhone('');
      setCustomerTxReference('');
      setProofImageFile(null);
      setProofMessage(null);
    }
    setError(null);
    onClose();
  };

  useEffect(() => {
    if (isOpen && user && !createdOrder) {
      setCustomerName((prev) => prev || user.name);
      setCustomerPhone((prev) => prev || user.phone);
      setCustomerEmail((prev) => prev || user.email || '');
      setDeliveryAddress((prev) => prev || user.saved_address || '');
      setDeliveryLat((prev) => (prev !== null ? prev : user.saved_lat ?? null));
      setDeliveryLng((prev) => (prev !== null ? prev : user.saved_lng ?? null));
    }
  }, [isOpen, user, createdOrder]);

  useEffect(() => {
    if (createdOrder && !payerPhone) {
      setPayerPhone(createdOrder.customer_phone || '');
    }
  }, [createdOrder, payerPhone]);

  if (!isOpen) return null;

  const subtotal = cart.reduce((sum, c) => sum + c.menuItem.price_etb * c.quantity, 0);
  const discountedSubtotal = Math.max(0, subtotal - discountAmount);
  const deliveryFee =
    fulfillmentType === 'pickup' || discountedSubtotal >= settings.free_delivery_threshold_etb
      ? 0
      : settings.delivery_fee_etb;
  const total = discountedSubtotal + deliveryFee;

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { order } = await api.createOrder({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        fulfillmentType,
        deliveryAddress: fulfillmentType === 'delivery' ? deliveryAddress.trim() : undefined,
        deliveryLat: fulfillmentType === 'delivery' ? deliveryLat : null,
        deliveryLng: fulfillmentType === 'delivery' ? deliveryLng : null,
        deliveryPlaceId: fulfillmentType === 'delivery' ? deliveryPlaceId : null,
        deliveryInstructions: deliveryInstructions.trim() || undefined,
        paymentMethod,
        promoCode: promoCode || undefined,
        items: cart.map((c) => ({ menuItemId: c.menuItem.id, quantity: c.quantity })),
      });

      const initiated = await api.initiatePayment(order.order_number, paymentMethod);
      setCreatedOrder(initiated.order);
      setPaymentSession(initiated.payment);
      onOrderCompleted(initiated.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete checkout.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProviderCallback = async (status: 'Successful' | 'Failed') => {
    if (!createdOrder || !paymentSession) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await api.sendPaymentWebhook(paymentSession.provider, {
        orderNumber: createdOrder.order_number,
        paymentReference: paymentSession.paymentReference,
        status,
        signature: paymentSession.verificationSignature,
      });
      setCreatedOrder(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment confirmation failed.');
    } finally {
      setVerifying(false);
    }
  };

  const handleRetryPayment = async (provider: PaymentMethod) => {
    if (!createdOrder) return;
    setVerifying(true);
    setError(null);
    try {
      const initiated = await api.initiatePayment(createdOrder.order_number, provider);
      setCreatedOrder(initiated.order);
      setPaymentSession(initiated.payment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate retry.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createdOrder) return;
    if (customerTxReference.trim().length < 4 && !proofImageFile) {
      setError('Enter a transaction ID (at least 4 characters) or attach a receipt screenshot.');
      return;
    }
    setError(null);
    setProofMessage(null);
    setSubmittingProof(true);
    try {
      const res = await api.submitPaymentProof({
        orderNumber: createdOrder.order_number,
        payerPhone: payerPhone.trim() || undefined,
        customerTxReference: customerTxReference.trim(),
        proofImage: proofImageFile,
      });
      setCreatedOrder(res.order);
      setProofImageFile(null);
      setProofMessage(
        res.order.payment_status === 'Successful'
          ? 'Receipt proof attached and visible to Nati Cafe admin.'
          : 'Payment proof sent to Nati Cafe admin. Verification stays pending until confirmed.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit payment details.');
    } finally {
      setSubmittingProof(false);
    }
  };

  const handleCopyAccount = async (accountNo: string) => {
    try {
      await navigator.clipboard.writeText(accountNo);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#160E09]/70 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Checkout and Payment"
    >
      <div className="relative w-full max-w-2xl bg-[#FAF8F5] rounded-2xl border border-[#E8DFD3] shadow-2xl overflow-hidden my-8">
        <div className="px-6 py-5 bg-white border-b border-[#E8DFD3] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-[#D95D1E]">
              Nati Cafe Checkout
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#231710]">
              {createdOrder
                ? `Payment for ${createdOrder.order_number}`
                : 'Delivery & Ethiopian Payment'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-[#5C4537] hover:bg-[#F4EFE8] cursor-pointer"
            aria-label="Close checkout"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 max-h-[80vh] overflow-y-auto">
          {!user && !guestCheckoutEnabled && !createdOrder ? (
            <div className="bg-white rounded-xl border border-[#E8DFD3] p-8 text-center">
              <ShieldCheck className="w-10 h-10 text-[#D95D1E] mx-auto mb-3" />
              <h3 className="font-display text-xl font-semibold text-[#231710]">
                Account Sign-In Required
              </h3>
              <p className="text-sm text-[#5C4537] mt-2 max-w-md mx-auto">
                Guest ordering is currently disabled by Nati Cafe administration. Please sign in or
                create a free customer account to place your order.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequireSignIn();
                }}
                className="mt-5 px-6 py-2.5 rounded-lg bg-[#D95D1E] hover:bg-[#BE4C13] text-white text-sm font-semibold cursor-pointer"
              >
                Sign In or Register
              </button>
            </div>
          ) : createdOrder && paymentSession ? (
            /* Step 2: Payment Verification Gate (Never marked paid until confirmed) */
            <div className="space-y-5">
              <div className="bg-white rounded-xl border border-[#E8DFD3] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#F4EFE8]">
                  <div>
                    <p className="text-xs text-[#6E5647]">Order Number</p>
                    <p className="font-mono text-lg font-bold text-[#231710]">
                      {createdOrder.order_number}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-[#6E5647]">Payment Status</p>
                    <div className="mt-0.5 inline-flex items-center gap-1.5 font-semibold text-sm">
                      {createdOrder.payment_status === 'Successful' ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                          <span className="text-[#15803D]">Successful</span>
                        </>
                      ) : createdOrder.payment_status === 'Failed' ? (
                        <>
                          <XCircle className="w-4 h-4 text-[#B91C1C]" />
                          <span className="text-[#B91C1C]">Failed</span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-4 h-4 text-[#D97706]" />
                          <span className="text-[#B45309]">Pending Provider Confirmation</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs text-[#6E5647]">Payment Method</p>
                    <p className="font-semibold text-[#231710]">
                      {createdOrder.payment_method === 'telebirr' ? 'Telebirr' : 'CBE Birr'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6E5647]">Total Amount</p>
                    <p className="font-mono font-semibold text-[#231710] tabular-nums">
                      {createdOrder.total_etb.toFixed(0)} ETB
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6E5647]">Payment Reference</p>
                    <p className="font-mono text-xs text-[#362419]">
                      {paymentSession.paymentReference}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6E5647]">USSD / Merchant Code</p>
                    <p className="font-mono text-xs text-[#362419]">{paymentSession.ussdPrompt}</p>
                  </div>
                </div>

                <div className="mt-4 bg-[#FAF8F5] rounded-lg p-3.5 border border-[#E8DFD3] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#231710]">
                        Nati Cafe{' '}
                        {createdOrder.payment_method === 'telebirr' ? 'Telebirr' : 'CBE Birr'}{' '}
                        Receiving Account
                      </p>
                      <p className="text-xs text-[#5C4537] mt-0.5">
                        Account Name:{' '}
                        <span className="font-semibold text-[#231710]">
                          {createdOrder.payment_method === 'telebirr'
                            ? settings.telebirr_account_name
                            : settings.cbebirr_account_name}
                        </span>{' '}
                        · Account / Phone:{' '}
                        <span className="font-mono font-bold text-[#231710]">
                          {createdOrder.payment_method === 'telebirr'
                            ? settings.telebirr_account_number
                            : settings.cbebirr_account_number}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyAccount(
                          createdOrder.payment_method === 'telebirr'
                            ? settings.telebirr_account_number
                            : settings.cbebirr_account_number
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-[#E8DFD3] text-xs font-semibold text-[#231710] hover:bg-[#F4EFE8] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedAccount ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="text-xs text-[#5C4537] leading-relaxed">
                    {paymentSession.instructions}
                  </p>
                </div>
              </div>

              {error && (
                <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-4 py-3 text-sm">
                  {error}
                </div>
              )}

              {proofMessage && (
                <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] px-4 py-3 text-xs font-medium">
                  {proofMessage}
                </div>
              )}

              {createdOrder.order_status !== 'Cancelled' &&
                settings.payment_approval_mode !== 'gateway_only' && (
                  <form
                    onSubmit={handleSubmitProof}
                    className="bg-white rounded-xl border border-[#E8DFD3] p-5 space-y-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#231710] flex items-center gap-2">
                          <Receipt className="w-4 h-4 text-[#D95D1E]" />
                          <span>Send Payment Proof to Nati Cafe Admin</span>
                        </p>
                        <p className="text-xs text-[#5C4537] mt-0.5">
                          Enter your Telebirr / CBE Birr transaction ID, upload your receipt
                          screenshot, or both so the admin can view and confirm your payment.
                        </p>
                      </div>
                    </div>

                    {(createdOrder.customer_tx_reference || createdOrder.payment_proof_url) && (
                      <div className="rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] p-3 flex flex-wrap items-center gap-3 text-xs text-[#362419]">
                        {createdOrder.payment_proof_url && (
                          <img
                            src={createdOrder.payment_proof_url}
                            alt="Uploaded payment proof"
                            className="w-14 h-14 object-cover rounded-lg border border-[#E8DFD3] shrink-0"
                          />
                        )}
                        <div className="space-y-0.5">
                          {createdOrder.customer_tx_reference && (
                            <p>
                              Submitted TX ID:{' '}
                              <span className="font-mono font-semibold text-[#231710]">
                                {createdOrder.customer_tx_reference}
                              </span>
                            </p>
                          )}
                          {createdOrder.payer_phone && <p>From: {createdOrder.payer_phone}</p>}
                          {createdOrder.payment_proof_url && (
                            <p className="text-[#15803D] font-semibold">
                              Receipt screenshot saved &amp; visible to admin
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#362419] mb-1">
                          Sender Phone Number
                        </label>
                        <input
                          type="tel"
                          value={payerPhone}
                          onChange={(e) => setPayerPhone(e.target.value)}
                          placeholder="+251 91 ..."
                          className="w-full px-3 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#362419] mb-1">
                          Telebirr / CBE Birr Transaction ID
                        </label>
                        <input
                          type="text"
                          value={customerTxReference}
                          onChange={(e) => setCustomerTxReference(e.target.value)}
                          placeholder="e.g. TXN8942105 or FT26..."
                          className="w-full px-3 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-xs font-mono"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#E8DFD3] bg-[#FAF8F5] hover:bg-[#F4EFE8] text-xs font-semibold text-[#231710] cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#D95D1E]" />
                        <span>
                          {proofImageFile ? proofImageFile.name : 'Attach Receipt Screenshot'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setProofImageFile(e.target.files?.[0] || null)}
                          className="sr-only"
                        />
                      </label>

                      <button
                        type="submit"
                        disabled={submittingProof}
                        className="px-4 py-2 rounded-lg bg-[#D95D1E] hover:bg-[#BE4C13] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {submittingProof
                          ? 'Uploading Proof...'
                          : createdOrder.customer_tx_reference || createdOrder.payment_proof_url
                          ? 'Update Payment Proof'
                          : 'Send Payment Proof to Admin'}
                      </button>
                    </div>
                  </form>
                )}

              {createdOrder.payment_status === 'Pending' &&
                settings.payment_approval_mode !== 'manual_staff' && (
                  <div className="bg-white rounded-xl border border-[#E8DFD3] p-5 space-y-3">
                    <p className="text-sm font-semibold text-[#231710]">
                      {paymentSession.mode === 'live'
                        ? 'Automatic Payment Gateway Confirmation'
                        : 'Gateway Verification Console (Sandbox Mode)'}
                    </p>
                    {paymentSession.checkoutUrl && (
                      <a
                        href={paymentSession.checkoutUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center w-full px-5 py-3 rounded-lg bg-[#D95D1E] hover:bg-[#BE4C13] text-white font-semibold text-sm transition-colors"
                      >
                        Open {paymentSession.provider === 'telebirr' ? 'Telebirr' : 'CBE Birr'} Payment
                      </a>
                    )}
                    {paymentSession.mode === 'sandbox' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => handleProviderCallback('Successful')}
                          className="px-4 py-2.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {verifying ? 'Verifying...' : 'Confirm Payment via Gateway'}
                        </button>
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => handleProviderCallback('Failed')}
                          className="px-4 py-2.5 rounded-lg border border-[#FCA5A5] text-[#B91C1C] hover:bg-[#FEF2F2] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Simulate Declined / Failed
                        </button>
                      </div>
                    )}
                  </div>
                )}

              {createdOrder.payment_status === 'Pending' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onTrackOrder(createdOrder.order_number);
                      handleClose();
                    }}
                    className="text-xs font-semibold text-[#D95D1E] hover:underline cursor-pointer"
                  >
                    Track this order &amp; payment status →
                  </button>
                </div>
              )}

              {createdOrder.payment_status === 'Failed' && (
                <div className="bg-white rounded-xl border border-[#FECACA] p-5 space-y-3">
                  <p className="text-sm font-semibold text-[#B91C1C]">
                    Transaction was not confirmed. Retry with Telebirr or CBE Birr:
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={verifying}
                      onClick={() => handleRetryPayment('telebirr')}
                      className="px-4 py-2.5 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white text-sm font-semibold cursor-pointer"
                    >
                      Retry with Telebirr
                    </button>
                    <button
                      type="button"
                      disabled={verifying}
                      onClick={() => handleRetryPayment('cbebirr')}
                      className="px-4 py-2.5 rounded-lg border border-[#E8DFD3] hover:bg-[#F4EFE8] text-[#231710] text-sm font-semibold cursor-pointer"
                    >
                      Retry with CBE Birr
                    </button>
                  </div>
                </div>
              )}

              {createdOrder.payment_status === 'Successful' && (
                <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#166534]">
                      Payment Confirmed &amp; Order Received!
                    </h3>
                    <p className="text-sm text-[#15803D] mt-1">
                      Save your order number{' '}
                      <span className="font-mono font-bold">{createdOrder.order_number}</span> to
                      track kitchen progress live.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onTrackOrder(createdOrder.order_number);
                      handleClose();
                    }}
                    className="px-5 py-2.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Track Order Live
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Step 1: Customer & Order Form */
            <form onSubmit={handlePlaceOrder} className="space-y-6">
              {error && (
                <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-4 py-3 text-sm">
                  {error}
                </div>
              )}

              {/* Fulfillment Toggle */}
              <div>
                <p className="text-sm font-semibold text-[#231710] mb-2.5">
                  Fulfillment Option
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setFulfillmentType('delivery')}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-3 ${
                      fulfillmentType === 'delivery'
                        ? 'bg-[#231710] text-white border-[#231710]'
                        : 'bg-white text-[#231710] border-[#E8DFD3] hover:bg-[#F4EFE8]'
                    }`}
                  >
                    <Truck className="w-5 h-5 text-[#F49D6E] shrink-0" />
                    <div>
                      <p className="text-sm font-semibold">Home Delivery</p>
                      <p className="text-xs opacity-80">
                        {discountedSubtotal >= settings.free_delivery_threshold_etb
                          ? 'Free delivery'
                          : `${settings.delivery_fee_etb} ETB`}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFulfillmentType('pickup')}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-3 ${
                      fulfillmentType === 'pickup'
                        ? 'bg-[#231710] text-white border-[#231710]'
                        : 'bg-white text-[#231710] border-[#E8DFD3] hover:bg-[#F4EFE8]'
                    }`}
                  >
                    <Store className="w-5 h-5 text-[#F49D6E] shrink-0" />
                    <div>
                      <p className="text-sm font-semibold">Cafe Pickup</p>
                      <p className="text-xs opacity-80">No delivery fee</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Customer Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#362419] mb-1.5">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Abebe Kebede"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#E8DFD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#362419] mb-1.5">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+251 91 123 4567"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#E8DFD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1.5">
                  Email Address (Optional, for receipts)
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="abebe@example.com"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#E8DFD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                />
              </div>

              {fulfillmentType === 'delivery' && (
                <DeliveryMapPicker
                  address={deliveryAddress}
                  lat={deliveryLat}
                  lng={deliveryLng}
                  placeId={deliveryPlaceId}
                  required={true}
                  addressLabel="Delivery Address & Google Map Pin *"
                  onChange={(loc) => {
                    setDeliveryAddress(loc.address);
                    setDeliveryLat(loc.lat);
                    setDeliveryLng(loc.lng);
                    setDeliveryPlaceId(loc.placeId);
                  }}
                />
              )}

              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1.5">
                  Delivery / Kitchen Instructions (Optional)
                </label>
                <textarea
                  rows={2}
                  value={deliveryInstructions}
                  onChange={(e) => setDeliveryInstructions(e.target.value)}
                  placeholder="Extra spice, call on arrival at gate, no sugar in macchiato..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#E8DFD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                />
              </div>

              {/* Payment Method */}
              <div>
                <p className="text-sm font-semibold text-[#231710] mb-2.5">
                  Ethiopian Payment Method
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('telebirr')}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-3 ${
                      paymentMethod === 'telebirr'
                        ? 'bg-[#231710] text-white border-[#231710]'
                        : 'bg-white text-[#231710] border-[#E8DFD3] hover:bg-[#F4EFE8]'
                    }`}
                  >
                    <CreditCard className="w-5 h-5 text-[#F49D6E] shrink-0" />
                    <div>
                      <p className="text-sm font-semibold">Telebirr</p>
                      <p className="text-xs opacity-80">Ethio Telecom Mobile Money</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cbebirr')}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-3 ${
                      paymentMethod === 'cbebirr'
                        ? 'bg-[#231710] text-white border-[#231710]'
                        : 'bg-white text-[#231710] border-[#E8DFD3] hover:bg-[#F4EFE8]'
                    }`}
                  >
                    <CreditCard className="w-5 h-5 text-[#F49D6E] shrink-0" />
                    <div>
                      <p className="text-sm font-semibold">CBE Birr</p>
                      <p className="text-xs opacity-80">Commercial Bank of Ethiopia</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Summary */}
              <div className="bg-white rounded-xl border border-[#E8DFD3] p-4 space-y-2 text-sm">
                <p className="font-semibold text-[#231710] pb-2 border-b border-[#F4EFE8]">
                  Order Summary ({cart.reduce((s, i) => s + i.quantity, 0)} items)
                </p>
                {cart.map(({ menuItem, quantity }) => (
                  <div key={menuItem.id} className="flex justify-between text-xs text-[#5C4537]">
                    <span>
                      {quantity} × {menuItem.name}
                    </span>
                    <span className="tabular-nums font-mono">
                      {(menuItem.price_etb * quantity).toFixed(0)} ETB
                    </span>
                  </div>
                ))}
                <div className="pt-2 border-t border-[#F4EFE8] flex justify-between text-[#5C4537]">
                  <span>Delivery Fee</span>
                  <span className="tabular-nums font-mono">{deliveryFee.toFixed(0)} ETB</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-[#15803D]">
                    <span>Promo Discount ({promoCode})</span>
                    <span className="tabular-nums font-mono">−{discountAmount.toFixed(0)} ETB</span>
                  </div>
                )}
                <div className="pt-2 border-t border-[#E8DFD3] flex justify-between font-bold text-base text-[#231710]">
                  <span>Total Payable</span>
                  <span className="tabular-nums font-mono">{total.toFixed(0)} ETB</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-xl bg-[#D95D1E] hover:bg-[#BE4C13] text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting
                  ? 'Connecting to Payment Gateway...'
                  : `Place Order & Pay ${total.toFixed(0)} ETB`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
