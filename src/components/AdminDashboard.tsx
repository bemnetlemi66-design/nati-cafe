import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bike,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  LogOut,
  PackageCheck,
  Plus,
  Receipt,
  Settings,
  Shield,
  Star,
  Tag,
  Trash2,
  Upload,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CafeSettings,
  Category,
  CustomerUser,
  MenuItem,
  NotificationItem,
  Offer,
  Order,
  OrderStatus,
  PaymentApprovalMode,
  Rider,
  SalesReport,
} from '../types';
import { api, setAuthToken } from '../lib/api';
import { DishImage } from './DishImage';

interface AdminDashboardProps {
  user: CustomerUser | null;
  adminClaimed: boolean;
  onAdminAuthSuccess: (user: CustomerUser, claimed: boolean) => void;
  onAdminLogout: () => void;
  onCatalogRefresh: () => void;
  liveUpdatedOrder: Order | null;
}

type AdminTab = 'orders' | 'riders' | 'menu' | 'offers' | 'reports' | 'settings';

export function AdminDashboard({
  user,
  adminClaimed,
  onAdminAuthSuccess,
  onAdminLogout,
  onCatalogRefresh,
  liveUpdatedOrder,
}: AdminDashboardProps) {
  const [adminUsernameInput, setAdminUsernameInput] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [generatedRecoveryKey, setGeneratedRecoveryKey] = useState<string | null>(null);
  const [copiedRecoveryKey, setCopiedRecoveryKey] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Admin Security Settings State
  const [securityUsername, setSecurityUsername] = useState('');
  const [envOverrideActive, setEnvOverrideActive] = useState(false);
  const [currentAdminPw, setCurrentAdminPw] = useState('');
  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminPw, setNewAdminPw] = useState('');
  const [settingsRecoveryKey, setSettingsRecoveryKey] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('orders');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [orders, setOrders] = useState<Order[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [settings, setSettings] = useState<CafeSettings | null>(null);
  const [reports, setReports] = useState<SalesReport | null>(null);
  const [riders, setRiders] = useState<Rider[]>([]);

  // Delivery Riders Management State
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [riderVehicle, setRiderVehicle] = useState('');
  const [riderPassword, setRiderPassword] = useState('');
  const [creatingRider, setCreatingRider] = useState(false);
  const [assigningOrderId, setAssigningOrderId] = useState<number | null>(null);
  const [resetRiderPwInputs, setResetRiderPwInputs] = useState<Record<number, string>>({});

  // Menu Editor Form State
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemCategoryId, setItemCategoryId] = useState<number>(0);
  const [itemDescription, setItemDescription] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemPrepMinutes, setItemPrepMinutes] = useState('15');
  const [itemImageUrl, setItemImageUrl] = useState(
    '/src/assets/images/dish_coffee_macchiato_1795596848251.jpg'
  );
  const [itemFeatured, setItemFeatured] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  // Offer Form State
  const [offerTitle, setOfferTitle] = useState('');
  const [offerSubtitle, setOfferSubtitle] = useState('');
  const [offerCode, setOfferCode] = useState('');
  const [offerDiscount, setOfferDiscount] = useState('10');
  const [offerMinOrder, setOfferMinOrder] = useState('300');
  const [offerValidUntil, setOfferValidUntil] = useState('2026-12-31');

  const [rejectOrderId, setRejectOrderId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Payment Verification & Approval State
  const [paymentFilter, setPaymentFilter] = useState<
    'all' | 'needs_approval' | 'has_proof' | 'Successful' | 'Delivered' | 'Failed'
  >('all');
  const [paymentTxInputs, setPaymentTxInputs] = useState<Record<number, string>>({});
  const [paymentNoteInputs, setPaymentNoteInputs] = useState<Record<number, string>>({});
  const [reviewingPaymentId, setReviewingPaymentId] = useState<number | null>(null);
  const [adminAlerts, setAdminAlerts] = useState<NotificationItem[]>([]);
  const [inspectedProofOrder, setInspectedProofOrder] = useState<Order | null>(null);

  const isAdmin = user?.role === 'admin';

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, alertRes] = await Promise.all([
        api.adminGetOverview(),
        api.getNotifications().catch(() => ({ notifications: [] as NotificationItem[] })),
      ]);
      setOrders(data.orders);
      setCategories(data.categories);
      setItems(data.items);
      setOffers(data.offers);
      setSettings(data.settings);
      setReports(data.reports);
      setRiders(data.riders || []);
      setAdminAlerts(alertRes.notifications);
      if (data.categories.length > 0 && itemCategoryId === 0) {
        setItemCategoryId(data.categories[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [itemCategoryId]);

  useEffect(() => {
    if (isAdmin) {
      loadOverview();
      api
        .adminGetSecurity()
        .then((sec) => {
          setSecurityUsername(sec.adminUsername);
          setNewAdminUsername(sec.adminUsername);
          setEnvOverrideActive(sec.envOverrideActive);
        })
        .catch(() => {});
    }
  }, [isAdmin, loadOverview]);

  useEffect(() => {
    if (isAdmin && liveUpdatedOrder) {
      loadOverview();
    }
  }, [isAdmin, liveUpdatedOrder, loadOverview]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      if (recoveryMode) {
        if (passcode !== confirmPasscode) {
          throw new Error('New passwords do not match.');
        }
        const res = await api.recoverAdmin(adminUsernameInput, recoveryKeyInput, passcode);
        setAuthToken(res.token);
        setGeneratedRecoveryKey(res.newRecoveryKey);
        onAdminAuthSuccess(res.user, true);
        setRecoveryMode(false);
        setRecoveryKeyInput('');
      } else if (!adminClaimed) {
        if (passcode !== confirmPasscode) {
          throw new Error('Passwords do not match.');
        }
        const res = await api.claimAdmin(adminUsernameInput, passcode);
        setAuthToken(res.token);
        setGeneratedRecoveryKey(res.recoveryKey);
        onAdminAuthSuccess(res.user, true);
      } else {
        const res = await api.loginAdmin(adminUsernameInput, passcode);
        setAuthToken(res.token);
        onAdminAuthSuccess(res.user, true);
      }
      setPasscode('');
      setConfirmPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCopyKey = async (keyText: string) => {
    try {
      await navigator.clipboard.writeText(keyText);
      setCopiedRecoveryKey(true);
      setTimeout(() => setCopiedRecoveryKey(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleAdminLogout = async () => {
    await api.logout().catch(() => {});
    setAuthToken(null);
    setGeneratedRecoveryKey(null);
    onAdminLogout();
  };

  if (isAdmin && generatedRecoveryKey) {
    return (
      <section className="max-w-lg mx-auto px-4 py-14">
        <div className="bg-white rounded-2xl border border-[#E8DFD3] p-8 shadow-sm space-y-5">
          <div className="w-11 h-11 rounded-xl bg-[#231710] text-[#F49D6E] flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#231710]">
              Save Your Admin Recovery Key
            </h1>
            <p className="text-sm text-[#5C4537] mt-1.5 leading-relaxed">
              Store this one-time recovery key somewhere safe. If you ever forget your admin
              password, you can use your username and this key to reset it immediately.
            </p>
          </div>

          <div className="bg-[#FAF8F5] border border-[#E8DFD3] rounded-xl p-4 flex items-center justify-between gap-3">
            <code className="font-mono text-base font-bold text-[#231710] tracking-wider">
              {generatedRecoveryKey}
            </code>
            <button
              type="button"
              onClick={() => handleCopyKey(generatedRecoveryKey)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E8DFD3] text-xs font-semibold text-[#231710] hover:bg-[#F4EFE8] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedRecoveryKey ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setGeneratedRecoveryKey(null)}
            className="w-full py-3 rounded-lg bg-[#D95D1E] hover:bg-[#BE4C13] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            I Have Saved My Recovery Key — Open Dashboard
          </button>
        </div>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="max-w-md mx-auto px-4 py-14">
        <div className="bg-white rounded-2xl border border-[#E8DFD3] p-8 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-[#231710] text-[#F49D6E] flex items-center justify-center mb-4">
            <Shield className="w-5 h-5" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-[#231710]">
            {recoveryMode
              ? 'Recover Admin Access'
              : adminClaimed
              ? 'Staff & Admin Portal'
              : 'First-Time Admin Setup'}
          </h1>
          <p className="text-sm text-[#5C4537] mt-1.5 leading-relaxed">
            {recoveryMode
              ? 'Enter your administrator username and your saved recovery key to set a new password.'
              : adminClaimed
              ? 'Sign in with your Nati Cafe administrator username and password to manage orders, menu items, offers, and reports.'
              : 'Create your administrator username and password (at least 8 characters) to lock and protect the Nati Cafe management console.'}
          </p>

          {authError && (
            <div className="mt-4 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-3.5 py-2.5 text-xs">
              {authError}
            </div>
          )}

          <form onSubmit={handleAdminAuth} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#362419] mb-1">
                Administrator Username *
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={adminUsernameInput}
                onChange={(e) => setAdminUsernameInput(e.target.value)}
                placeholder="nati_admin"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
              />
            </div>

            {recoveryMode && (
              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1">
                  Recovery Key *
                </label>
                <input
                  type="text"
                  required
                  value={recoveryKeyInput}
                  onChange={(e) => setRecoveryKeyInput(e.target.value.toUpperCase())}
                  placeholder="NATI-XXXX-XXXX-XXXX"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono uppercase"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#362419] mb-1">
                {recoveryMode ? 'New Password *' : 'Administrator Password *'}
              </label>
              <input
                type="password"
                required
                minLength={!adminClaimed || recoveryMode ? 8 : 1}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={!adminClaimed || recoveryMode ? 'Minimum 8 characters' : 'Enter admin password'}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
              />
            </div>

            {(!adminClaimed || recoveryMode) && (
              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1">
                  {recoveryMode ? 'Confirm New Password *' : 'Confirm Password *'}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {authLoading
                ? 'Verifying...'
                : recoveryMode
                ? 'Reset Password & Sign In'
                : adminClaimed
                ? 'Enter Admin Dashboard'
                : 'Claim & Generate Recovery Key'}
            </button>

            {adminClaimed && (
              <div className="pt-2 text-center space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode((prev) => !prev);
                    setAuthError(null);
                    setPasscode('');
                    setConfirmPasscode('');
                  }}
                  className="text-xs font-semibold text-[#D95D1E] hover:underline cursor-pointer"
                >
                  {recoveryMode
                    ? 'Back to Admin Sign In'
                    : 'Lost password? Recover with recovery key'}
                </button>
                {recoveryMode && (
                  <p className="text-[11px] text-[#6E5647] leading-relaxed">
                    If you lost both your password and recovery key, set{' '}
                    <code className="font-mono">ADMIN_PASSCODE</code> and{' '}
                    <code className="font-mono">ADMIN_USERNAME</code> in Settings → Secrets to
                    regain access.
                  </p>
                )}
              </div>
            )}
          </form>
        </div>
      </section>
    );
  }

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setError(null);
    try {
      const res = await api.adminUploadImage(file);
      setItemImageUrl(res.imageUrl);
      showToast('Food image uploaded successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImage(false);
    }
  };

  const resetItemForm = () => {
    setEditingItemId(null);
    setItemName('');
    setItemDescription('');
    setItemPrice('');
    setItemPrepMinutes('15');
    setItemFeatured(false);
    setItemImageUrl('/src/assets/images/dish_coffee_macchiato_1795596848251.jpg');
  };

  const handleSaveMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        category_id: itemCategoryId || categories[0]?.id,
        name: itemName,
        description: itemDescription,
        price_etb: Number(itemPrice),
        prep_minutes: Number(itemPrepMinutes) || 15,
        image_url: itemImageUrl,
        is_featured: itemFeatured ? 1 : 0,
      };
      if (editingItemId) {
        await api.adminUpdateMenuItem(editingItemId, payload);
        showToast('Menu item updated.');
      } else {
        await api.adminCreateMenuItem(payload);
        showToast('New food item added to menu.');
      }
      resetItemForm();
      await loadOverview();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save menu item.');
    }
  };

  const handleToggleAvailability = async (item: MenuItem) => {
    try {
      await api.adminUpdateMenuItem(item.id, { is_available: item.is_available ? 0 : 1 });
      await loadOverview();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDeleteItem = async (id: number) => {
    try {
      await api.adminDeleteMenuItem(id);
      showToast('Menu item removed.');
      await loadOverview();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      await api.adminCreateCategory(newCategoryName.trim());
      setNewCategoryName('');
      showToast('Category added.');
      await loadOverview();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add category.');
    }
  };

  const handleOrderStatusChange = async (orderId: number, status: OrderStatus, reason?: string) => {
    setError(null);
    try {
      await api.adminUpdateOrderStatus(orderId, status, reason);
      setRejectOrderId(null);
      setRejectReason('');
      showToast(`Order updated to "${status}".`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update order.');
    }
  };

  const handlePaymentDecision = async (orderId: number, action: 'approve' | 'decline') => {
    setError(null);
    setReviewingPaymentId(orderId);
    try {
      await api.adminReviewOrderPayment(orderId, {
        action,
        verifiedTxId: paymentTxInputs[orderId]?.trim() || undefined,
        note: paymentNoteInputs[orderId]?.trim() || undefined,
      });
      showToast(
        action === 'approve'
          ? 'Payment approved and order status updated to Paid.'
          : 'Payment marked as failed and customer notified.'
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update payment verification.');
    } finally {
      setReviewingPaymentId(null);
    }
  };

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.adminCreateOffer({
        title: offerTitle,
        subtitle: offerSubtitle,
        code: offerCode,
        discount_percent: Number(offerDiscount),
        min_order_etb: Number(offerMinOrder) || 0,
        valid_until: offerValidUntil,
      });
      setOfferTitle('');
      setOfferSubtitle('');
      setOfferCode('');
      showToast('Special offer created.');
      await loadOverview();
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create offer.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setError(null);
    try {
      await api.adminUpdateSettings(settings);
      showToast('Cafe settings updated.');
      onCatalogRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const handleCreateRider = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatingRider(true);
    try {
      await api.adminCreateRider({
        name: riderName,
        phone: riderPhone,
        password: riderPassword,
        vehicleInfo: riderVehicle,
      });
      setRiderName('');
      setRiderPhone('');
      setRiderVehicle('');
      setRiderPassword('');
      showToast('Delivery rider account created.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create rider.');
    } finally {
      setCreatingRider(false);
    }
  };

  const handleAssignRider = async (orderId: number, riderIdValue: string) => {
    setError(null);
    setAssigningOrderId(orderId);
    try {
      const nextRiderId = riderIdValue ? Number(riderIdValue) : null;
      await api.adminAssignRider(orderId, nextRiderId);
      showToast(nextRiderId ? 'Delivery rider assigned to order.' : 'Rider unassigned from order.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign rider.');
    } finally {
      setAssigningOrderId(null);
    }
  };

  const sidebarItems: Array<{ id: AdminTab; label: string; icon: typeof ClipboardList }> = [
    { id: 'orders', label: 'Orders', icon: ClipboardList },
    { id: 'riders', label: 'Delivery Riders', icon: Bike },
    { id: 'menu', label: 'Menu & Categories', icon: UtensilsCrossed },
    { id: 'offers', label: 'Special Offers', icon: Tag },
    { id: 'reports', label: 'Sales Reports', icon: BarChart3 },
    { id: 'settings', label: 'Cafe Settings', icon: Settings },
  ];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E8DFD3]">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[#D95D1E]">
            Operations Console
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#231710]">
            Nati Cafe Staff Dashboard
          </h1>
        </div>

        <button
          type="button"
          onClick={handleAdminLogout}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#E8DFD3] bg-white hover:bg-[#F4EFE8] text-xs font-semibold text-[#231710] cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out Admin</span>
        </button>
      </div>

      {toast && (
        <div className="mt-4 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] px-4 py-3 text-sm font-medium">
          {toast}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Sidebar */}
        <aside className="lg:col-span-3">
          <nav className="bg-white rounded-xl border border-[#E8DFD3] p-2 space-y-1">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#231710] text-white'
                      : 'text-[#4E3628] hover:bg-[#F4EFE8]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-[#F49D6E]' : 'text-[#6E5647]'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content */}
        <div className="lg:col-span-9">
          {loading && orders.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E8DFD3] p-8 text-sm text-[#5C4537]">
              Loading Nati Cafe operations data...
            </div>
          ) : tab === 'orders' ? (
            (() => {
              const needsApprovalOrders = orders.filter(
                (o) => o.payment_status !== 'Successful' && o.order_status !== 'Cancelled'
              );
              const proofOrders = orders.filter(
                (o) => Boolean(o.payment_proof_url || o.customer_tx_reference)
              );
              const paidOrders = orders.filter((o) => o.payment_status === 'Successful');
              const deliveredOrders = orders.filter(
                (o) => o.order_status === 'Delivered / Completed'
              );
              const failedOrders = orders.filter((o) => o.payment_status === 'Failed');
              const filteredOrders =
                paymentFilter === 'needs_approval'
                  ? needsApprovalOrders
                  : paymentFilter === 'has_proof'
                  ? proofOrders
                  : paymentFilter === 'Successful'
                  ? paidOrders
                  : paymentFilter === 'Delivered'
                  ? deliveredOrders
                  : paymentFilter === 'Failed'
                  ? failedOrders
                  : orders;

              const unreadAlerts = adminAlerts.filter((a) => !a.is_read).slice(0, 5);

              return (
                <div className="space-y-4">
                  {unreadAlerts.length > 0 && (
                    <div className="bg-white rounded-xl border border-[#E8DFD3] p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#D95D1E] flex items-center gap-1.5">
                          <Bell className="w-3.5 h-3.5" />
                          <span>Recent Delivery &amp; Payment Alerts ({unreadAlerts.length})</span>
                        </p>
                      </div>
                      <div className="space-y-2">
                        {unreadAlerts.map((alert) => (
                          <div
                            key={alert.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-[#231710]">{alert.title}</p>
                              <p className="text-[#5C4537] mt-0.5">{alert.message}</p>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await api.markNotificationRead(alert.id).catch(() => {});
                                setAdminAlerts((prev) =>
                                  prev.map((a) => (a.id === alert.id ? { ...a, is_read: 1 } : a))
                                );
                              }}
                              className="px-2.5 py-1 rounded border border-[#E8DFD3] bg-white hover:bg-[#F4EFE8] text-[11px] font-semibold text-[#231710] cursor-pointer shrink-0"
                            >
                              Dismiss
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-display text-xl font-semibold text-[#231710]">
                      Incoming &amp; Active Orders ({filteredOrders.length})
                    </h2>

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'all' as const, label: `All (${orders.length})` },
                        {
                          id: 'needs_approval' as const,
                          label: `Needs Payment Approval (${needsApprovalOrders.length})`,
                        },
                        {
                          id: 'has_proof' as const,
                          label: `Has Proof (${proofOrders.length})`,
                        },
                        { id: 'Successful' as const, label: `Paid (${paidOrders.length})` },
                        {
                          id: 'Delivered' as const,
                          label: `Delivered (${deliveredOrders.length})`,
                        },
                        { id: 'Failed' as const, label: `Failed (${failedOrders.length})` },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setPaymentFilter(f.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            paymentFilter === f.id
                              ? 'bg-[#231710] text-white border-[#231710]'
                              : 'bg-white text-[#4E3628] border-[#E8DFD3] hover:bg-[#F4EFE8]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredOrders.length === 0 ? (
                    <div className="bg-white rounded-xl border border-[#E8DFD3] p-10 text-center text-sm text-[#5C4537]">
                      No orders match this filter.
                    </div>
                  ) : (
                    filteredOrders.map((order) => (
                      <div
                        key={order.id}
                        className="bg-white rounded-xl border border-[#E8DFD3] p-5 space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-[#F4EFE8]">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E5647]">
                              <span className="font-mono font-bold text-sm text-[#231710]">
                                {order.order_number}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {order.fulfillment_type === 'delivery'
                                  ? 'Home Delivery'
                                  : 'Cafe Pickup'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{new Date(order.created_at + 'Z').toLocaleString()}</span>
                            </div>
                            <p className="text-sm font-semibold text-[#231710] mt-1">
                              {order.customer_name} ·{' '}
                              <span className="font-mono">{order.customer_phone}</span>
                            </p>
                            {order.delivery_address && (
                              <p className="text-xs text-[#5C4537] mt-0.5">
                                Address: {order.delivery_address}
                              </p>
                            )}
                            {order.delivery_instructions && (
                              <p className="text-xs text-[#9C3C0E] mt-0.5">
                                Note: {order.delivery_instructions}
                              </p>
                            )}
                          </div>

                          <div className="text-left sm:text-right">
                            <p className="font-mono font-bold text-base text-[#231710] tabular-nums">
                              {order.total_etb.toFixed(0)} ETB
                            </p>
                            <div className="mt-0.5 inline-flex items-center gap-1.5 text-xs">
                              <span className="text-[#5C4537] font-medium">
                                {order.payment_method.toUpperCase()} ·
                              </span>
                              {order.payment_status === 'Successful' ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-[#15803D]">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Paid
                                </span>
                              ) : order.payment_status === 'Failed' ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-[#B91C1C]">
                                  <XCircle className="w-3.5 h-3.5" />
                                  Failed
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-[#B45309]">
                                  <Clock className="w-3.5 h-3.5" />
                                  Pending Verification
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-semibold text-[#D95D1E] mt-0.5">
                              Status: {order.order_status}
                            </p>
                          </div>
                        </div>

                        <div className="text-xs text-[#362419] space-y-1">
                          {order.items?.map((item) => (
                            <div key={item.id} className="flex justify-between">
                              <span>
                                {item.quantity} × {item.item_name}
                              </span>
                              <span className="font-mono tabular-nums">
                                {item.line_total_etb.toFixed(0)} ETB
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Payment Details & Verification Box */}
                        <div className="rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#231710] flex items-center gap-1.5">
                              <Receipt className="w-3.5 h-3.5 text-[#D95D1E]" />
                              <span>Payment Details &amp; Verification</span>
                            </p>
                            {order.customer_tx_reference && order.payment_status !== 'Successful' && (
                              <span className="text-[11px] font-semibold text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 rounded">
                                Customer submitted TX reference
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                            <div>
                              <span className="text-[#6E5647]">Cafe Payment Ref:</span>{' '}
                              <span className="font-mono font-medium text-[#231710]">
                                {order.payment_reference || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#6E5647]">Customer TX ID:</span>{' '}
                              <span className="font-mono font-semibold text-[#231710]">
                                {order.customer_tx_reference || 'Not submitted'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#6E5647]">Payer Phone:</span>{' '}
                              <span className="font-mono text-[#231710]">
                                {order.payer_phone || order.customer_phone}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#6E5647]">Gateway / Verified TX:</span>{' '}
                              <span className="font-mono text-[#231710]">
                                {order.gateway_tx_id || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#6E5647]">Verified By:</span>{' '}
                              <span className="font-mono text-[#231710]">
                                {order.payment_verified_by || 'Awaiting verification'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#6E5647]">Verified At:</span>{' '}
                              <span className="text-[#231710]">
                                {order.payment_verified_at
                                  ? new Date(order.payment_verified_at + 'Z').toLocaleString()
                                  : '—'}
                              </span>
                            </div>
                          </div>

                          <div className="pt-1">
                            {order.payment_proof_url ? (
                              <div className="flex flex-wrap items-center gap-3 bg-white rounded-lg border border-[#E8DFD3] p-2.5">
                                <button
                                  type="button"
                                  onClick={() => setInspectedProofOrder(order)}
                                  className="shrink-0 rounded-md overflow-hidden border border-[#E8DFD3] hover:opacity-90 cursor-pointer"
                                  aria-label={`Open receipt proof for ${order.order_number}`}
                                >
                                  <img
                                    src={order.payment_proof_url}
                                    alt={`Receipt for ${order.order_number}`}
                                    className="w-16 h-16 object-cover"
                                  />
                                </button>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-semibold text-[#15803D]">
                                    Customer Receipt Screenshot Attached
                                  </p>
                                  <p className="text-[11px] text-[#5C4537] mt-0.5">
                                    Click below to inspect the full-size Telebirr / CBE Birr receipt.
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => setInspectedProofOrder(order)}
                                    className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#231710] hover:bg-[#D95D1E] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    <span>View Payment Proof</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p className="text-xs text-[#6E5647]">
                                Receipt Screenshot:{' '}
                                <span className="font-medium text-[#5C4537]">
                                  Not uploaded by customer
                                </span>
                              </p>
                            )}
                          </div>

                          {order.payment_note && (
                            <p className="text-xs text-[#5C4537]">
                              Payment Note: <span className="text-[#231710]">{order.payment_note}</span>
                            </p>
                          )}

                          {order.payment_status !== 'Successful' &&
                            order.order_status !== 'Cancelled' && (
                              <div className="pt-2.5 border-t border-[#E8DFD3] space-y-2.5">
                                {settings?.payment_approval_mode === 'gateway_only' ? (
                                  <p className="text-xs text-[#B45309] font-medium">
                                    Manual staff approval is disabled (Cafe Settings is set to
                                    Automatic Gateway Only). Switch approval mode in Cafe Settings
                                    to allow manual verification.
                                  </p>
                                ) : !order.payment_proof_url ? (
                                  <p className="text-xs text-[#6E5647] font-medium">
                                    Waiting for customer to upload payment proof before approval.
                                  </p>
                                ) : (
                                  <>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                      <input
                                        type="text"
                                        value={
                                          paymentTxInputs[order.id] ??
                                          order.customer_tx_reference ??
                                          ''
                                        }
                                        onChange={(e) =>
                                          setPaymentTxInputs((prev) => ({
                                            ...prev,
                                            [order.id]: e.target.value,
                                          }))
                                        }
                                        placeholder="Verified Telebirr / CBE TX ID (optional)"
                                        className="px-3 py-1.5 rounded-lg bg-white border border-[#E8DFD3] text-xs font-mono"
                                      />
                                      <input
                                        type="text"
                                        value={paymentNoteInputs[order.id] ?? ''}
                                        onChange={(e) =>
                                          setPaymentNoteInputs((prev) => ({
                                            ...prev,
                                            [order.id]: e.target.value,
                                          }))
                                        }
                                        placeholder="Verification note (e.g. Confirmed in CBE app)"
                                        className="px-3 py-1.5 rounded-lg bg-white border border-[#E8DFD3] text-xs"
                                      />
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        disabled={reviewingPaymentId === order.id}
                                        onClick={() => handlePaymentDecision(order.id, 'approve')}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>
                                          {reviewingPaymentId === order.id
                                            ? 'Processing...'
                                            : 'Approve Payment'}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={reviewingPaymentId === order.id}
                                        onClick={() => handlePaymentDecision(order.id, 'decline')}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#FCA5A5] bg-white text-[#B91C1C] hover:bg-[#FEF2F2] text-xs font-semibold cursor-pointer disabled:opacity-50"
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                        <span>Decline Payment</span>
                                      </button>
                                    </div>
                                  </>
                                )}
                              </div>
                            )}
                        </div>

                        {/* Delivery Rider & Confirmation Status */}
                        {(order.fulfillment_type === 'delivery' ||
                          order.order_status === 'Ready for pickup / Out for delivery' ||
                          order.order_status === 'Delivered / Completed') && (
                          <div className="rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] p-3.5 text-xs space-y-2.5">
                            {order.fulfillment_type === 'delivery' && (
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E8DFD3]">
                                <div className="flex items-center gap-2 text-[#231710]">
                                  <Bike className="w-4 h-4 text-[#D95D1E] shrink-0" />
                                  <span>
                                    Delivery Rider:{' '}
                                    {order.assigned_rider_name ? (
                                      <strong className="font-semibold">
                                        {order.assigned_rider_name} ({order.assigned_rider_phone})
                                      </strong>
                                    ) : (
                                      <span className="text-[#6E5647]">Unassigned</span>
                                    )}
                                  </span>
                                </div>
                                {order.payment_status === 'Successful' &&
                                  order.order_status !== 'Delivered / Completed' &&
                                  order.order_status !== 'Cancelled' && (
                                    <select
                                      aria-label={`Assign delivery rider for ${order.order_number}`}
                                      disabled={assigningOrderId === order.id}
                                      value={order.assigned_rider_id ?? ''}
                                      onChange={(e) => handleAssignRider(order.id, e.target.value)}
                                      className="px-2.5 py-1 rounded-md bg-white border border-[#E8DFD3] text-xs font-medium text-[#231710]"
                                    >
                                      <option value="">Unassigned (any rider can claim)</option>
                                      {riders
                                        .filter((r) => r.is_active)
                                        .map((r) => (
                                          <option key={r.id} value={r.id}>
                                            {r.name} ({r.phone})
                                          </option>
                                        ))}
                                    </select>
                                  )}
                              </div>
                            )}

                            {order.rider_delivery_note && (
                              <p className="text-[#362419]">
                                Rider Handoff Note: “{order.rider_delivery_note}”
                              </p>
                            )}

                            {order.delivery_confirmed_by_customer ? (
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="flex items-start gap-2">
                                  <PackageCheck className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                                  <div>
                                    <p className="font-semibold text-[#15803D]">
                                      Customer Confirmed Delivery
                                    </p>
                                    <p className="text-[#362419] mt-0.5">
                                      Confirmed by customer on{' '}
                                      {order.delivery_confirmed_at
                                        ? new Date(
                                            order.delivery_confirmed_at + 'Z'
                                          ).toLocaleString()
                                        : 'recently'}
                                    </p>
                                    {order.delivery_feedback && (
                                      <p className="text-[#5C4537] mt-1">
                                        Customer feedback: “{order.delivery_feedback}”
                                      </p>
                                    )}
                                  </div>
                                </div>
                                {order.delivery_rating && (
                                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#D97706]">
                                    <Star className="w-3.5 h-3.5 fill-current" />
                                    {order.delivery_rating}/5
                                  </span>
                                )}
                              </div>
                            ) : order.order_status === 'Delivered / Completed' ? (
                              <div className="flex items-center gap-2 text-[#362419]">
                                <PackageCheck className="w-4 h-4 text-[#D95D1E] shrink-0" />
                                <span>
                                  Marked Delivered by{' '}
                                  <span className="font-mono font-semibold">
                                    {order.delivery_confirmed_by || 'staff'}
                                  </span>
                                  {order.delivered_at
                                    ? ` at ${new Date(order.delivered_at + 'Z').toLocaleString()}`
                                    : ''}{' '}
                                  · Awaiting customer receipt confirmation
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 text-[#5C4537]">
                                <PackageCheck className="w-4 h-4 text-[#6E5647] shrink-0" />
                                <span>
                                  {order.fulfillment_type === 'pickup'
                                    ? 'Ready for customer pickup — staff can mark completed or customer can confirm receipt on Track Order.'
                                    : 'Delivery riders can claim and mark completed on the Delivery page, or staff can update here.'}
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        {order.order_status !== 'Delivered / Completed' &&
                          order.order_status !== 'Cancelled' && (
                            <div className="pt-3 border-t border-[#F4EFE8] flex flex-wrap items-center gap-2">
                              {order.payment_status !== 'Successful' ? (
                                <span className="text-xs text-[#B45309] font-medium">
                                  Approve payment above or wait for gateway confirmation before kitchen
                                  preparation.
                                </span>
                              ) : (
                                <>
                                  {order.order_status === 'Order received' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOrderStatusChange(order.id, 'Order confirmed')
                                      }
                                      className="px-3.5 py-1.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold cursor-pointer"
                                    >
                                      Accept Order
                                    </button>
                                  )}
                                  {order.order_status === 'Order confirmed' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOrderStatusChange(order.id, 'Preparing food')
                                      }
                                      className="px-3.5 py-1.5 rounded-lg bg-[#231710] text-white text-xs font-semibold cursor-pointer"
                                    >
                                      Start Preparing
                                    </button>
                                  )}
                                  {order.order_status === 'Preparing food' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOrderStatusChange(
                                          order.id,
                                          'Ready for pickup / Out for delivery'
                                        )
                                      }
                                      className="px-3.5 py-1.5 rounded-lg bg-[#D95D1E] text-white text-xs font-semibold cursor-pointer"
                                    >
                                      Mark Ready / Out for Delivery
                                    </button>
                                  )}
                                  {order.order_status === 'Ready for pickup / Out for delivery' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOrderStatusChange(order.id, 'Delivered / Completed')
                                      }
                                      className="px-3.5 py-1.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold cursor-pointer"
                                    >
                                      Mark Completed
                                    </button>
                                  )}
                                </>
                              )}

                              {rejectOrderId === order.id ? (
                                <div className="flex items-center gap-2 ml-auto">
                                  <input
                                    type="text"
                                    value={rejectReason}
                                    onChange={(e) => setRejectReason(e.target.value)}
                                    placeholder="Reason for cancellation..."
                                    className="px-2.5 py-1 rounded border border-[#E8DFD3] text-xs"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOrderStatusChange(order.id, 'Cancelled', rejectReason)
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Confirm Reject
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRejectOrderId(null)}
                                    className="p-1 text-[#6E5647] cursor-pointer"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setRejectOrderId(order.id)}
                                  className="ml-auto px-3.5 py-1.5 rounded-lg border border-[#FCA5A5] text-[#B91C1C] hover:bg-[#FEF2F2] text-xs font-semibold cursor-pointer"
                                >
                                  Reject / Cancel
                                </button>
                              )}
                            </div>
                          )}
                      </div>
                    ))
                  )}
                </div>
              );
            })()
          ) : tab === 'riders' ? (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateRider}
                className="bg-white rounded-xl border border-[#E8DFD3] p-6 space-y-4"
              >
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#231710]">
                    Add Delivery Rider Account
                  </h2>
                  <p className="text-xs text-[#5C4537] mt-0.5">
                    Riders sign in on the <strong>Delivery</strong> page using their phone number and
                    password to view paid home-delivery orders, open maps, and mark handoffs completed.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Rider Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={riderName}
                      onChange={(e) => setRiderName(e.target.value)}
                      placeholder="Dawit Bekele"
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Phone Number *
                    </label>
                    <input
                      type="tel"
                      required
                      value={riderPhone}
                      onChange={(e) => setRiderPhone(e.target.value)}
                      placeholder="0911 234 567"
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Vehicle / Plate Info (optional)
                    </label>
                    <input
                      type="text"
                      value={riderVehicle}
                      onChange={(e) => setRiderVehicle(e.target.value)}
                      placeholder="Motorbike · AA-B-4120"
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Rider Password (min 6 chars) *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={riderPassword}
                      onChange={(e) => setRiderPassword(e.target.value)}
                      placeholder="Create rider login password"
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={creatingRider}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D95D1E] hover:bg-[#BE4C13] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{creatingRider ? 'Adding Rider...' : 'Create Rider Account'}</span>
                </button>
              </form>

              <div className="bg-white rounded-xl border border-[#E8DFD3] overflow-hidden">
                <div className="px-6 py-4 border-b border-[#E8DFD3]">
                  <h3 className="font-display text-lg font-semibold text-[#231710]">
                    Registered Delivery Riders ({riders.length})
                  </h3>
                </div>
                {riders.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#5C4537]">
                    No delivery riders registered yet. Create one above or let your first rider
                    complete setup on the Delivery page.
                  </div>
                ) : (
                  <div className="divide-y divide-[#F4EFE8]">
                    {riders.map((r) => (
                      <div
                        key={r.id}
                        className="p-5 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[#231710]">{r.name}</p>
                          <p className="text-xs text-[#5C4537] mt-0.5">
                            <span className="font-mono">{r.phone}</span>
                            {r.vehicle_info ? ` · ${r.vehicle_info}` : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="password"
                            minLength={6}
                            value={resetRiderPwInputs[r.id] ?? ''}
                            onChange={(e) =>
                              setResetRiderPwInputs((prev) => ({
                                ...prev,
                                [r.id]: e.target.value,
                              }))
                            }
                            placeholder="New password (6+ chars)"
                            className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-xs w-40"
                          />
                          <button
                            type="button"
                            disabled={(resetRiderPwInputs[r.id] ?? '').length < 6}
                            onClick={async () => {
                              setError(null);
                              try {
                                await api.adminUpdateRider(r.id, {
                                  password: resetRiderPwInputs[r.id],
                                });
                                setResetRiderPwInputs((prev) => ({ ...prev, [r.id]: '' }));
                                showToast(`Password updated for ${r.name}.`);
                              } catch (err) {
                                setError(
                                  err instanceof Error ? err.message : 'Could not update password.'
                                );
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg border border-[#E8DFD3] bg-white hover:bg-[#F4EFE8] text-xs font-semibold text-[#231710] cursor-pointer disabled:opacity-40"
                          >
                            Reset Password
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              try {
                                await api.adminUpdateRider(r.id, { is_active: !r.is_active });
                                showToast(
                                  r.is_active
                                    ? `${r.name} deactivated.`
                                    : `${r.name} reactivated.`
                                );
                                await loadOverview();
                              } catch (err) {
                                setError(
                                  err instanceof Error ? err.message : 'Could not update rider.'
                                );
                              }
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              r.is_active
                                ? 'bg-[#F0FDF4] text-[#15803D]'
                                : 'bg-[#FEF2F2] text-[#B91C1C]'
                            }`}
                          >
                            {r.is_active ? 'Active' : 'Disabled'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'menu' ? (
            <div className="space-y-8">
              {/* Add / Edit Food Form */}
              <form
                onSubmit={handleSaveMenuItem}
                className="bg-white rounded-xl border border-[#E8DFD3] p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-semibold text-[#231710]">
                    {editingItemId ? 'Edit Food Item' : 'Add New Food Item'}
                  </h2>
                  {editingItemId && (
                    <button
                      type="button"
                      onClick={resetItemForm}
                      className="text-xs font-semibold text-[#D95D1E] cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Food / Drink Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={itemName}
                      onChange={(e) => setItemName(e.target.value)}
                      placeholder="Special Kitfo Platter"
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Category *
                    </label>
                    <select
                      value={itemCategoryId}
                      onChange={(e) => setItemCategoryId(Number(e.target.value))}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#362419] mb-1">
                    Description *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={itemDescription}
                    onChange={(e) => setItemDescription(e.target.value)}
                    placeholder="Freshly prepared ingredients and flavor profile..."
                    className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Price (ETB) *
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      step="1"
                      value={itemPrice}
                      onChange={(e) => setItemPrice(e.target.value)}
                      placeholder="350"
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Prep Time (min)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={itemPrepMinutes}
                      onChange={(e) => setItemPrepMinutes(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-sm text-[#231710] pb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={itemFeatured}
                      onChange={(e) => setItemFeatured(e.target.checked)}
                      className="w-4 h-4 accent-[#D95D1E]"
                    />
                    <span>Feature on Home Page</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                  <div className="sm:col-span-7">
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Upload Food Photo (JPG, PNG, WEBP)
                    </label>
                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#E8DFD3] bg-[#FAF8F5] hover:bg-[#F4EFE8] text-xs font-semibold text-[#231710] cursor-pointer">
                      <Upload className="w-4 h-4 text-[#D95D1E]" />
                      <span>{uploadingImage ? 'Uploading...' : 'Choose Image File'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleImageUpload}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  <div className="sm:col-span-5 flex items-center gap-3">
                    <div className="w-16 h-12 rounded-lg overflow-hidden border border-[#E8DFD3] bg-[#F4EFE8] shrink-0">
                      <DishImage
                        src={itemImageUrl}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span className="text-xs text-[#6E5647] truncate">{itemImageUrl}</span>
                  </div>
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D95D1E] hover:bg-[#BE4C13] text-white text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingItemId ? 'Save Changes' : 'Add Product to Menu'}</span>
                </button>
              </form>

              {/* Category Manager */}
              <div className="bg-white rounded-xl border border-[#E8DFD3] p-6 space-y-4">
                <h3 className="font-display text-lg font-semibold text-[#231710]">
                  Manage Categories
                </h3>
                <form onSubmit={handleAddCategory} className="flex gap-2">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="New category name..."
                    className="flex-1 px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#231710] text-white text-xs font-semibold cursor-pointer"
                  >
                    Add Category
                  </button>
                </form>
                <div className="flex flex-wrap gap-2">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={async () => {
                        await api.adminUpdateCategory(cat.id, { is_active: !cat.is_active });
                        await loadOverview();
                        onCatalogRefresh();
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                        cat.is_active
                          ? 'bg-[#FAF8F5] border-[#E8DFD3] text-[#231710]'
                          : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                      }`}
                    >
                      {cat.name} ({cat.is_active ? 'Active' : 'Hidden'})
                    </button>
                  ))}
                </div>
              </div>

              {/* Existing Products Table */}
              <div className="bg-white rounded-xl border border-[#E8DFD3] overflow-hidden">
                <div className="px-6 py-4 border-b border-[#E8DFD3]">
                  <h3 className="font-display text-lg font-semibold text-[#231710]">
                    Current Menu Items ({items.length})
                  </h3>
                </div>
                <div className="divide-y divide-[#F4EFE8]">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-[#FAF8F5]"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-12 h-10 rounded-md overflow-hidden bg-[#F4EFE8] shrink-0">
                          <DishImage
                            src={item.image_url}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#231710] truncate">
                            {item.name}
                          </p>
                          <p className="text-xs text-[#6E5647]">
                            {item.category_name} ·{' '}
                            <span className="font-mono tabular-nums">
                              {item.price_etb.toFixed(0)} ETB
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleAvailability(item)}
                          className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                            item.is_available
                              ? 'bg-[#F0FDF4] text-[#15803D]'
                              : 'bg-[#FEF2F2] text-[#B91C1C]'
                          }`}
                        >
                          {item.is_available ? 'Available' : 'Unavailable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItemId(item.id);
                            setItemName(item.name);
                            setItemCategoryId(item.category_id);
                            setItemDescription(item.description);
                            setItemPrice(String(item.price_etb));
                            setItemPrepMinutes(String(item.prep_minutes));
                            setItemImageUrl(item.image_url);
                            setItemFeatured(Boolean(item.is_featured));
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="px-3 py-1 rounded-md border border-[#E8DFD3] text-xs font-medium text-[#231710] hover:bg-[#F4EFE8] cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-1.5 text-[#8C7567] hover:text-[#B91C1C] cursor-pointer"
                          aria-label={`Delete ${item.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : tab === 'offers' ? (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateOffer}
                className="bg-white rounded-xl border border-[#E8DFD3] p-6 space-y-4"
              >
                <h2 className="font-display text-xl font-semibold text-[#231710]">
                  Create Special Offer / Discount Code
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="text"
                    required
                    value={offerTitle}
                    onChange={(e) => setOfferTitle(e.target.value)}
                    placeholder="Offer Title (e.g. Weekend Brunch 20%)"
                    className="px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={offerCode}
                    onChange={(e) => setOfferCode(e.target.value.toUpperCase())}
                    placeholder="Promo Code (e.g. BRUNCH20)"
                    className="px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono uppercase"
                  />
                </div>
                <input
                  type="text"
                  value={offerSubtitle}
                  onChange={(e) => setOfferSubtitle(e.target.value)}
                  placeholder="Short description for customers..."
                  className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs text-[#6E5647] mb-1">Discount %</label>
                    <input
                      type="number"
                      min="1"
                      max="80"
                      required
                      value={offerDiscount}
                      onChange={(e) => setOfferDiscount(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#6E5647] mb-1">Min Order (ETB)</label>
                    <input
                      type="number"
                      min="0"
                      value={offerMinOrder}
                      onChange={(e) => setOfferMinOrder(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#6E5647] mb-1">Valid Until</label>
                    <input
                      type="date"
                      value={offerValidUntil}
                      onChange={(e) => setOfferValidUntil(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#D95D1E] text-white text-sm font-semibold cursor-pointer"
                >
                  Publish Offer
                </button>
              </form>

              <div className="bg-white rounded-xl border border-[#E8DFD3] divide-y divide-[#F4EFE8]">
                {offers.map((o) => (
                  <div key={o.id} className="p-5 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#231710]">
                        {o.title} · <span className="font-mono text-[#D95D1E]">{o.code}</span>
                      </p>
                      <p className="text-xs text-[#5C4537] mt-0.5">
                        {o.discount_percent}% off orders above {o.min_order_etb} ETB · Valid until{' '}
                        {o.valid_until}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.adminToggleOffer(o.id, !o.is_active);
                          await loadOverview();
                          onCatalogRefresh();
                        }}
                        className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                          o.is_active
                            ? 'bg-[#F0FDF4] text-[#15803D]'
                            : 'bg-[#F4EFE8] text-[#6E5647]'
                        }`}
                      >
                        {o.is_active ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.adminDeleteOffer(o.id);
                          await loadOverview();
                          onCatalogRefresh();
                        }}
                        className="p-1.5 text-[#8C7567] hover:text-[#B91C1C] cursor-pointer"
                        aria-label={`Delete ${o.code}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : tab === 'reports' && reports ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Today Revenue', data: reports.daily },
                  { label: 'Weekly (7 Days)', data: reports.weekly },
                  { label: 'Monthly (30 Days)', data: reports.monthly },
                  { label: 'All-Time Revenue', data: reports.all_time },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="bg-white rounded-xl border border-[#E8DFD3] p-5"
                  >
                    <p className="text-xs text-[#6E5647]">{metric.label}</p>
                    <p className="font-mono text-2xl font-bold text-[#231710] mt-1 tabular-nums">
                      {metric.data.revenue_etb.toFixed(0)} ETB
                    </p>
                    <p className="text-xs text-[#5C4537] mt-1 tabular-nums">
                      {metric.data.orders} paid orders
                    </p>
                  </div>
                ))}
              </div>

              <div className="bg-white rounded-xl border border-[#E8DFD3] p-6">
                <h2 className="font-display text-xl font-semibold text-[#231710] mb-4">
                  Most Popular Food &amp; Drink Items
                </h2>
                {reports.popular_items.length === 0 ? (
                  <p className="text-sm text-[#5C4537]">
                    No order item sales recorded yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[#E8DFD3] text-left text-xs text-[#6E5647]">
                          <th className="py-2.5 font-medium">Menu Item</th>
                          <th className="py-2.5 font-medium text-right">Units Ordered</th>
                          <th className="py-2.5 font-medium text-right">Revenue (ETB)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F4EFE8]">
                        {reports.popular_items.map((item) => (
                          <tr key={item.item_name}>
                            <td className="py-3 font-medium text-[#231710]">{item.item_name}</td>
                            <td className="py-3 text-right font-mono tabular-nums">
                              {item.total_quantity}
                            </td>
                            <td className="py-3 text-right font-mono tabular-nums font-semibold">
                              {item.total_revenue_etb.toFixed(0)} ETB
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'settings' && settings ? (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white rounded-xl border border-[#E8DFD3] p-6 space-y-5"
            >
              <h2 className="font-display text-xl font-semibold text-[#231710]">
                Cafe Operations &amp; Contact Settings
              </h2>

              <label className="flex items-center justify-between p-4 rounded-xl bg-[#FAF8F5] border border-[#E8DFD3] cursor-pointer">
                <div>
                  <p className="text-sm font-semibold text-[#231710]">Allow Guest Ordering</p>
                  <p className="text-xs text-[#5C4537]">
                    When disabled, customers must register or sign in before placing an order.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.guest_checkout_enabled}
                  onChange={(e) =>
                    setSettings({ ...settings, guest_checkout_enabled: e.target.checked })
                  }
                  className="w-5 h-5 accent-[#D95D1E]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#362419] mb-1">
                    Standard Delivery Fee (ETB)
                  </label>
                  <input
                    type="number"
                    value={settings.delivery_fee_etb}
                    onChange={(e) =>
                      setSettings({ ...settings, delivery_fee_etb: Number(e.target.value) })
                    }
                    className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#362419] mb-1">
                    Free Delivery Threshold (ETB)
                  </label>
                  <input
                    type="number"
                    value={settings.free_delivery_threshold_etb}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        free_delivery_threshold_etb: Number(e.target.value),
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#362419] mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={settings.phone}
                    onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#362419] mb-1">
                    WhatsApp Number
                  </label>
                  <input
                    type="text"
                    value={settings.whatsapp}
                    onChange={(e) => setSettings({ ...settings, whatsapp: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1">
                  Cafe Street Address
                </label>
                <input
                  type="text"
                  value={settings.address}
                  onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#362419] mb-1">
                    Opening Hours
                  </label>
                  <input
                    type="text"
                    value={settings.opening_hours}
                    onChange={(e) => setSettings({ ...settings, opening_hours: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#362419] mb-1">
                    Google Maps URL
                  </label>
                  <input
                    type="url"
                    value={settings.maps_url}
                    onChange={(e) => setSettings({ ...settings, maps_url: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                  />
                </div>
              </div>

              {/* Payment Receiving Accounts & Approval Methods */}
              <div className="pt-4 border-t border-[#E8DFD3] space-y-4">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#231710]">
                    Payment Receiving Accounts &amp; Approval Methods
                  </h3>
                  <p className="text-xs text-[#5C4537] mt-0.5">
                    Configure where customers send Telebirr &amp; CBE Birr payments and how cafe
                    staff approve incoming transactions.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#362419] mb-1">
                    Payment Approval Method
                  </label>
                  <select
                    value={settings.payment_approval_mode}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        payment_approval_mode: e.target.value as PaymentApprovalMode,
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                  >
                    <option value="both">
                      Both Automatic Gateway Webhook &amp; Manual Staff Approval (Recommended)
                    </option>
                    <option value="manual_staff">
                      Manual Staff Verification Only (Customer TX ID &amp; Receipt Screenshot)
                    </option>
                    <option value="gateway_only">
                      Automatic Gateway Webhook Only (Disable Manual Staff Approval)
                    </option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Telebirr Account Name
                    </label>
                    <input
                      type="text"
                      value={settings.telebirr_account_name}
                      onChange={(e) =>
                        setSettings({ ...settings, telebirr_account_name: e.target.value })
                      }
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Telebirr Phone / Merchant Number
                    </label>
                    <input
                      type="text"
                      value={settings.telebirr_account_number}
                      onChange={(e) =>
                        setSettings({ ...settings, telebirr_account_number: e.target.value })
                      }
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      CBE Birr Account Name
                    </label>
                    <input
                      type="text"
                      value={settings.cbebirr_account_name}
                      onChange={(e) =>
                        setSettings({ ...settings, cbebirr_account_name: e.target.value })
                      }
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      CBE Birr Account / Merchant Number
                    </label>
                    <input
                      type="text"
                      value={settings.cbebirr_account_number}
                      onChange={(e) =>
                        setSettings({ ...settings, cbebirr_account_number: e.target.value })
                      }
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm font-mono"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white text-sm font-semibold cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Save Settings</span>
              </button>
            </form>
          ) : null}

          {tab === 'settings' && (
            <div className="mt-6 bg-white rounded-xl border border-[#E8DFD3] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-xl font-semibold text-[#231710]">
                    Administrator Credentials &amp; Recovery
                  </h3>
                  <p className="text-xs text-[#5C4537] mt-0.5">
                    Current admin username:{' '}
                    <span className="font-mono font-semibold text-[#231710]">
                      {securityUsername || user?.name}
                    </span>
                  </p>
                </div>
                {!envOverrideActive && (
                  <button
                    type="button"
                    onClick={async () => {
                      setError(null);
                      try {
                        const res = await api.adminGenerateRecoveryCode();
                        setSettingsRecoveryKey(res.recoveryKey);
                        showToast('New recovery key generated. Save it securely.');
                      } catch (err) {
                        setError(
                          err instanceof Error ? err.message : 'Could not generate recovery key.'
                        );
                      }
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#E8DFD3] bg-[#FAF8F5] hover:bg-[#F4EFE8] text-xs font-semibold text-[#231710] cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4 text-[#D95D1E]" />
                    <span>Generate New Recovery Key</span>
                  </button>
                )}
              </div>

              {settingsRecoveryKey && (
                <div className="bg-[#FAF8F5] border border-[#E8DFD3] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#231710]">
                      New One-Time Recovery Key (replaces previous key):
                    </p>
                    <code className="font-mono text-sm font-bold text-[#D95D1E]">
                      {settingsRecoveryKey}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyKey(settingsRecoveryKey)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E8DFD3] text-xs font-semibold text-[#231710] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedRecoveryKey ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              )}

              {envOverrideActive ? (
                <p className="text-xs text-[#5C4537] bg-[#FAF8F5] rounded-lg p-3 border border-[#E8DFD3]">
                  Administrator credentials are currently controlled by{' '}
                  <code className="font-mono">ADMIN_PASSCODE</code> in server Secrets. Update it in
                  Settings → Secrets to change or recover your password.
                </p>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setError(null);
                    try {
                      const res = await api.adminUpdateCredentials({
                        currentPassword: currentAdminPw,
                        newUsername: newAdminUsername.trim() || undefined,
                        newPassword: newAdminPw || undefined,
                      });
                      setSecurityUsername(res.adminUsername);
                      setCurrentAdminPw('');
                      setNewAdminPw('');
                      showToast('Administrator credentials updated.');
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : 'Failed to update credentials.'
                      );
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#F4EFE8]"
                >
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Current Password *
                    </label>
                    <input
                      type="password"
                      required
                      value={currentAdminPw}
                      onChange={(e) => setCurrentAdminPw(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      Admin Username
                    </label>
                    <input
                      type="text"
                      minLength={3}
                      value={newAdminUsername}
                      onChange={(e) => setNewAdminUsername(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#362419] mb-1">
                      New Password (optional)
                    </label>
                    <input
                      type="password"
                      minLength={8}
                      value={newAdminPw}
                      onChange={(e) => setNewAdminPw(e.target.value)}
                      placeholder="Leave blank to keep"
                      className="w-full px-3 py-2 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white text-xs font-semibold cursor-pointer"
                    >
                      Update Admin Credentials
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {inspectedProofOrder && inspectedProofOrder.payment_proof_url && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#160E09]/80"
          role="dialog"
          aria-modal="true"
          aria-label="Customer Payment Proof"
          onClick={() => setInspectedProofOrder(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#E8DFD3] max-w-2xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E8DFD3] flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#D95D1E]">
                  Customer Payment Proof
                </p>
                <h3 className="font-mono text-base font-bold text-[#231710]">
                  {inspectedProofOrder.order_number} · {inspectedProofOrder.customer_name} (
                  {inspectedProofOrder.total_etb.toFixed(0)} ETB)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedProofOrder(null)}
                className="p-2 rounded-lg text-[#5C4537] hover:bg-[#F4EFE8] cursor-pointer"
                aria-label="Close payment proof viewer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 bg-[#FAF8F5] flex flex-col items-center gap-4 max-h-[75vh] overflow-y-auto">
              <img
                src={inspectedProofOrder.payment_proof_url}
                alt={`Payment proof for ${inspectedProofOrder.order_number}`}
                className="max-h-[55vh] w-auto object-contain rounded-xl border border-[#E8DFD3] bg-white"
              />
              <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-white rounded-xl border border-[#E8DFD3] p-3.5">
                <div>
                  <span className="text-[#6E5647]">Method:</span>{' '}
                  <span className="font-semibold text-[#231710]">
                    {inspectedProofOrder.payment_method.toUpperCase()}
                  </span>
                </div>
                <div>
                  <span className="text-[#6E5647]">Customer TX ID:</span>{' '}
                  <span className="font-mono font-semibold text-[#231710]">
                    {inspectedProofOrder.customer_tx_reference || 'Not entered'}
                  </span>
                </div>
                <div>
                  <span className="text-[#6E5647]">Payer Phone:</span>{' '}
                  <span className="font-mono text-[#231710]">
                    {inspectedProofOrder.payer_phone || inspectedProofOrder.customer_phone}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-[#E8DFD3] flex flex-wrap items-center justify-between gap-3">
              <a
                href={inspectedProofOrder.payment_proof_url}
                download
                className="text-xs font-semibold text-[#5C4537] hover:text-[#231710] underline"
              >
                Download Original Image
              </a>
              <div className="flex items-center gap-2">
                {inspectedProofOrder.payment_status !== 'Successful' &&
                  inspectedProofOrder.order_status !== 'Cancelled' &&
                  settings?.payment_approval_mode !== 'gateway_only' && (
                    <button
                      type="button"
                      disabled={reviewingPaymentId === inspectedProofOrder.id}
                      onClick={async () => {
                        await handlePaymentDecision(inspectedProofOrder.id, 'approve');
                        setInspectedProofOrder(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve Payment</span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setInspectedProofOrder(null)}
                  className="px-4 py-2 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#231710] hover:bg-[#F4EFE8] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
