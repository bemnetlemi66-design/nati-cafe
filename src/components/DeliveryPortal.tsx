import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  Clock,
  ExternalLink,
  LogOut,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  RefreshCw,
  ShieldCheck,
  Star,
  UserCheck,
} from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import type { CustomerUser, Order } from '../types';
import { LocationMapView } from './LocationMapView';

interface DeliveryPortalProps {
  user: CustomerUser | null;
  liveUpdatedOrder: Order | null;
  onRiderAuthSuccess: (user: CustomerUser) => void;
  onLogout: () => void;
}

type DeliveryTab = 'pickup' | 'active' | 'completed';

export function DeliveryPortal({
  user,
  liveUpdatedOrder,
  onRiderAuthSuccess,
  onLogout,
}: DeliveryPortalProps) {
  const [riderClaimed, setRiderClaimed] = useState<boolean>(true);
  const [statusLoading, setStatusLoading] = useState(true);

  // Login / First-time Claim form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Portal Orders state
  const [tab, setTab] = useState<DeliveryTab>('pickup');
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [actionOrderId, setActionOrderId] = useState<number | null>(null);
  const [deliveryNotes, setDeliveryNotes] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const isAuthorized = user?.role === 'rider' || user?.role === 'admin';
  const isCustomerSignedIn = user?.role === 'customer';

  const checkRiderStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await api.getDeliveryStatus();
      setRiderClaimed(res.riderClaimed);
    } catch {
      // default to login view
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const loadDeliveryOrders = useCallback(async () => {
    if (!isAuthorized) return;
    setLoadingOrders(true);
    setError(null);
    try {
      const res = await api.getDeliveryOrders();
      setOrders(res.orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load delivery orders.');
    } finally {
      setLoadingOrders(false);
    }
  }, [isAuthorized]);

  useEffect(() => {
    checkRiderStatus();
  }, [checkRiderStatus]);

  useEffect(() => {
    if (isAuthorized) {
      loadDeliveryOrders();
    }
  }, [isAuthorized, loadDeliveryOrders]);

  useEffect(() => {
    if (isAuthorized && liveUpdatedOrder && liveUpdatedOrder.fulfillment_type === 'delivery') {
      loadDeliveryOrders();
    }
  }, [isAuthorized, liveUpdatedOrder, loadDeliveryOrders]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleRiderAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      if (!riderClaimed) {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        const res = await api.claimFirstRider({
          name,
          phone,
          password,
          vehicleInfo,
          remember,
        });
        setAuthToken(res.token);
        setRiderClaimed(true);
        onRiderAuthSuccess(res.user);
      } else {
        const res = await api.loginRider({
          phone,
          password,
          remember,
        });
        setAuthToken(res.token);
        onRiderAuthSuccess(res.user);
      }
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Delivery rider sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await api.logout().catch(() => {});
    setAuthToken(null);
    setOrders([]);
    onLogout();
    checkRiderStatus();
  };

  const handlePickup = async (order: Order) => {
    setActionOrderId(order.id);
    setError(null);
    try {
      const res = await api.pickupDeliveryOrder(order.id);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? res.order : o)));
      showToast(`Order ${order.order_number} claimed — marked Out for Delivery.`);
      setTab('active');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not claim order.');
    } finally {
      setActionOrderId(null);
    }
  };

  const handleCompleteDelivery = async (order: Order) => {
    setActionOrderId(order.id);
    setError(null);
    try {
      const note = deliveryNotes[order.id]?.trim() || undefined;
      const res = await api.deliverDeliveryOrder(order.id, note);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? res.order : o)));
      showToast(`Order ${order.order_number} marked Delivered / Completed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete delivery.');
    } finally {
      setActionOrderId(null);
    }
  };

  const { pickupQueue, myActiveDeliveries, completedDeliveries } = useMemo(() => {
    const pickup: Order[] = [];
    const active: Order[] = [];
    const completed: Order[] = [];

    for (const order of orders) {
      if (order.order_status === 'Delivered / Completed') {
        completed.push(order);
        continue;
      }

      const assignedToMe =
        user?.role === 'rider'
          ? order.assigned_rider_id === user.id
          : Boolean(order.assigned_rider_id || order.order_status === 'Ready for pickup / Out for delivery');

      if (
        order.order_status === 'Ready for pickup / Out for delivery' &&
        (assignedToMe || user?.role === 'admin')
      ) {
        active.push(order);
      } else if (
        order.assigned_rider_id &&
        user?.role === 'rider' &&
        order.assigned_rider_id === user.id
      ) {
        active.push(order);
      } else if (!order.assigned_rider_id || user?.role === 'admin') {
        pickup.push(order);
      }
    }

    return {
      pickupQueue: pickup,
      myActiveDeliveries: active,
      completedDeliveries: completed,
    };
  }, [orders, user]);

  if (!isAuthorized) {
    return (
      <section className="max-w-md mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-[#E8DFD3] p-8 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-[#231710] text-[#F49D6E] flex items-center justify-center mb-4">
            <Bike className="w-5 h-5" />
          </div>

          <h1 className="font-display text-2xl font-semibold text-[#231710]">
            {statusLoading
              ? 'Delivery Rider Portal'
              : riderClaimed
              ? 'Delivery Rider Sign In'
              : 'First-Time Rider Setup'}
          </h1>
          <p className="text-sm text-[#5C4537] mt-1.5 leading-relaxed">
            {riderClaimed
              ? 'Sign in with your Nati Cafe rider phone number and password to view paid home deliveries, directions, and handoff controls.'
              : 'Create the first Nati Cafe delivery rider account to start claiming and completing customer deliveries. Additional riders can be added anytime in the Admin Dashboard.'}
          </p>

          {isCustomerSignedIn && (
            <div className="mt-4 rounded-xl bg-[#FAF8F5] border border-[#E8DFD3] p-3.5 text-xs text-[#362419] space-y-2">
              <p>
                You are currently signed in as customer{' '}
                <span className="font-semibold">{user.name}</span>. Sign out first or enter your
                rider credentials below to switch to the Delivery Portal.
              </p>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8DFD3] bg-white hover:bg-[#F4EFE8] font-semibold text-[#231710] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out Customer Session</span>
              </button>
            </div>
          )}

          {authError && (
            <div className="mt-4 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-3.5 py-2.5 text-xs">
              {authError}
            </div>
          )}

          <form onSubmit={handleRiderAuth} className="mt-6 space-y-4">
            {!riderClaimed && (
              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1">
                  Rider Full Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Dawit Bekele"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#362419] mb-1">
                Rider Phone Number *
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0911 234 567"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono"
              />
            </div>

            {!riderClaimed && (
              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1">
                  Vehicle / Plate Info (optional)
                </label>
                <input
                  type="text"
                  value={vehicleInfo}
                  onChange={(e) => setVehicleInfo(e.target.value)}
                  placeholder="Motorbike · AA-B-4120"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#362419] mb-1">
                {riderClaimed ? 'Rider Password *' : 'Create Password (min 8 chars) *'}
              </label>
              <input
                type="password"
                required
                minLength={riderClaimed ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={riderClaimed ? 'Enter your rider password' : 'Minimum 8 characters'}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
              />
            </div>

            {!riderClaimed && (
              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1">
                  Confirm Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-[#5C4537] cursor-pointer">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="w-4 h-4 accent-[#D95D1E]"
              />
              <span>Keep me signed in on this device</span>
            </label>

            <button
              type="submit"
              disabled={authLoading || statusLoading}
              className="w-full py-3 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {authLoading
                ? 'Signing in...'
                : riderClaimed
                ? 'Open Delivery Portal'
                : 'Create First Rider Account'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  const displayedOrders =
    tab === 'pickup'
      ? pickupQueue
      : tab === 'active'
      ? myActiveDeliveries
      : completedDeliveries;

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Rider Header */}
      <div className="bg-white rounded-2xl border border-[#E8DFD3] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#231710] text-[#F49D6E] flex items-center justify-center shrink-0">
            <Bike className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D95D1E]">
              {user.role === 'admin' ? 'Admin Dispatch View' : 'Nati Cafe Delivery Rider'}
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#231710]">
              {user.name}
            </h1>
            <p className="text-xs text-[#5C4537] mt-0.5 flex flex-wrap items-center gap-2">
              <span className="font-mono">{user.phone}</span>
              {user.saved_address && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{user.saved_address}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadDeliveryOrders}
            disabled={loadingOrders}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E8DFD3] bg-[#FAF8F5] hover:bg-[#F4EFE8] text-xs font-semibold text-[#231710] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E8DFD3] bg-white hover:bg-[#F4EFE8] text-xs font-semibold text-[#231710] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] px-4 py-3 text-sm font-medium">
          {toast}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {[
          {
            id: 'pickup' as const,
            label: 'Ready / To Pick Up',
            count: pickupQueue.length,
          },
          {
            id: 'active' as const,
            label: user.role === 'admin' ? 'Out for Delivery' : 'My Active Route',
            count: myActiveDeliveries.length,
          },
          {
            id: 'completed' as const,
            label: 'Completed',
            count: completedDeliveries.length,
          },
        ].map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-3 rounded-xl border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[#231710] border-[#231710] text-white'
                  : 'bg-white border-[#E8DFD3] text-[#231710] hover:bg-[#F4EFE8]'
              }`}
            >
              <p
                className={`font-mono text-lg sm:text-xl font-bold tabular-nums ${
                  active ? 'text-[#F49D6E]' : 'text-[#D95D1E]'
                }`}
              >
                {item.count}
              </p>
              <p className="text-xs font-medium mt-0.5 truncate">{item.label}</p>
            </button>
          );
        })}
      </div>

      {/* Delivery Orders List */}
      {loadingOrders && orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E8DFD3] p-10 text-center text-sm text-[#5C4537]">
          Loading paid delivery orders...
        </div>
      ) : displayedOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E8DFD3] p-10 text-center space-y-2">
          <PackageCheck className="w-8 h-8 text-[#B5A192] mx-auto" />
          <p className="text-sm font-semibold text-[#231710]">
            {tab === 'pickup'
              ? 'No paid delivery orders waiting for pickup right now.'
              : tab === 'active'
              ? 'No active deliveries out on the road.'
              : 'No completed deliveries recorded yet.'}
          </p>
          <p className="text-xs text-[#6E5647]">
            New paid home-delivery orders appear here automatically as soon as payment is confirmed.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {displayedOrders.map((order) => {
            const hasCoordinates =
              order.delivery_lat !== null && order.delivery_lng !== null;
            const mapsHref = hasCoordinates
              ? `https://www.google.com/maps/dir/?api=1&destination=${order.delivery_lat},${order.delivery_lng}`
              : `https://maps.google.com/?q=${encodeURIComponent(
                  order.delivery_address || 'Addis Ababa, Ethiopia'
                )}`;
            const isMine = user.role === 'rider' && order.assigned_rider_id === user.id;
            const canClaim =
              order.order_status !== 'Delivered / Completed' &&
              order.order_status !== 'Order received' &&
              (!order.assigned_rider_id || user.role === 'admin') &&
              (order.order_status !== 'Ready for pickup / Out for delivery' ||
                !order.assigned_rider_id);

            const canDeliver =
              order.order_status !== 'Delivered / Completed' &&
              order.order_status !== 'Order received' &&
              (user.role === 'admin' || isMine || !order.assigned_rider_id);

            return (
              <article
                key={order.id}
                className="bg-white rounded-2xl border border-[#E8DFD3] p-5 sm:p-6 space-y-4"
              >
                {/* Top Summary */}
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-[#F4EFE8]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E5647]">
                      <span className="font-mono font-bold text-base text-[#231710]">
                        {order.order_number}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#D95D1E]">
                        <Clock className="w-3.5 h-3.5" />
                        {order.order_status}
                      </span>
                    </div>
                    <p className="text-xs text-[#6E5647] mt-1">
                      Ordered {new Date(order.created_at + 'Z').toLocaleString()}
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="font-mono text-lg font-bold text-[#231710] tabular-nums">
                      {order.total_etb.toFixed(0)} ETB
                    </p>
                    <p className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{order.payment_method.toUpperCase()} · Paid</span>
                    </p>
                  </div>
                </div>

                {/* Customer & Address Block */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 bg-[#FAF8F5] rounded-xl border border-[#E8DFD3] p-4">
                  <div className="md:col-span-7 space-y-2">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-[#D95D1E] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-semibold text-[#6E5647]">Delivery Address</p>
                        <p className="text-sm font-semibold text-[#231710]">
                          {order.delivery_address || 'Address not provided'}
                        </p>
                      </div>
                    </div>

                    {order.delivery_instructions && (
                      <p className="text-xs text-[#9C3C0E] bg-white rounded-lg border border-[#F3DFC8] px-3 py-2">
                        <span className="font-semibold">Customer Note:</span>{' '}
                        {order.delivery_instructions}
                      </p>
                    )}

                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E8DFD3] hover:bg-[#F4EFE8] text-xs font-semibold text-[#231710]"
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#D95D1E]" />
                      <span>Open Directions in Maps</span>
                      <ExternalLink className="w-3 h-3 text-[#6E5647]" />
                    </a>

                    {hasCoordinates && (
                      <p className="text-[11px] font-mono text-[#6E5647]">
                        GPS Pin: {order.delivery_lat!.toFixed(5)}, {order.delivery_lng!.toFixed(5)}
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-5 space-y-2 md:border-l md:border-[#E8DFD3] md:pl-4">
                    <p className="text-xs font-semibold text-[#6E5647]">Customer Contact</p>
                    <p className="text-sm font-semibold text-[#231710]">{order.customer_name}</p>
                    <a
                      href={`tel:${order.customer_phone}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white text-xs font-semibold font-mono transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Call {order.customer_phone}</span>
                    </a>

                    {order.assigned_rider_name && (
                      <p className="text-xs text-[#5C4537] pt-1 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-[#15803D]" />
                        <span>
                          Assigned: <strong className="text-[#231710]">{order.assigned_rider_name}</strong>
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                {hasCoordinates && (
                  <LocationMapView
                    destination={{
                      lat: order.delivery_lat!,
                      lng: order.delivery_lng!,
                      label: order.delivery_address || 'Customer Drop-off Pin',
                    }}
                    heightClass="h-48 w-full"
                  />
                )}

                {/* Items List */}
                <div className="space-y-1 text-xs text-[#362419]">
                  <p className="font-semibold text-[#6E5647] uppercase tracking-wider text-[11px]">
                    Items to Deliver ({order.items?.reduce((s, i) => s + i.quantity, 0) || 0})
                  </p>
                  <div className="divide-y divide-[#F4EFE8]">
                    {order.items?.map((item) => (
                      <div key={item.id} className="py-1.5 flex justify-between gap-2">
                        <span>
                          <span className="font-mono font-semibold">{item.quantity}×</span>{' '}
                          {item.item_name}
                        </span>
                        <span className="font-mono tabular-nums text-[#5C4537]">
                          {item.line_total_etb.toFixed(0)} ETB
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Rider Actions or Completed Summary */}
                {order.order_status === 'Delivered / Completed' ? (
                  <div className="pt-3 border-t border-[#F4EFE8] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-[#15803D] font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Delivered{' '}
                        {order.delivered_at
                          ? `on ${new Date(order.delivered_at + 'Z').toLocaleString()}`
                          : ''}
                        {order.delivery_confirmed_by ? ` (${order.delivery_confirmed_by})` : ''}
                      </span>
                    </div>
                    {order.delivery_rating && (
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#D97706]">
                        <Star className="w-3.5 h-3.5 fill-current" />
                        Customer rated {order.delivery_rating}/5
                      </span>
                    )}
                    {order.rider_delivery_note && (
                      <p className="w-full text-[#5C4537]">
                        Rider handoff note: “{order.rider_delivery_note}”
                      </p>
                    )}
                  </div>
                ) : order.order_status === 'Order received' ? (
                  <div className="pt-3 border-t border-[#F4EFE8] text-xs text-[#B45309] font-medium">
                    Waiting for kitchen / staff to confirm this order before pickup.
                  </div>
                ) : (
                  <div className="pt-3 border-t border-[#F4EFE8] space-y-3">
                    {canDeliver && (
                      <input
                        type="text"
                        value={deliveryNotes[order.id] ?? ''}
                        onChange={(e) =>
                          setDeliveryNotes((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        placeholder="Optional handoff note (e.g. Handed to customer at gate)"
                        className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-xs"
                      />
                    )}
                    <div className="flex flex-wrap items-center gap-2.5">
                      {canClaim && (
                        <button
                          type="button"
                          disabled={actionOrderId === order.id}
                          onClick={() => handlePickup(order)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D95D1E] hover:bg-[#BE4C13] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Bike className="w-3.5 h-3.5" />
                          <span>
                            {actionOrderId === order.id
                              ? 'Updating...'
                              : 'Claim & Start Delivery'}
                          </span>
                        </button>
                      )}
                      {canDeliver && (
                        <button
                          type="button"
                          disabled={actionOrderId === order.id}
                          onClick={() => handleCompleteDelivery(order)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span>
                            {actionOrderId === order.id
                              ? 'Updating...'
                              : 'Mark Delivered / Completed'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
