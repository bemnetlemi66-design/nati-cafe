import { useEffect, useState } from 'react';
import { LogOut, Package, User as UserIcon } from 'lucide-react';
import type { CustomerUser, Order } from '../types';
import { api, setAuthToken } from '../lib/api';
import { DeliveryMapPicker } from './DeliveryMapPicker';

interface AuthViewProps {
  user: CustomerUser | null;
  onUserChange: (user: CustomerUser | null) => void;
  onTrackOrder: (orderNumber: string) => void;
}

export function AuthView({ user, onUserChange, onTrackOrder }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [savedAddress, setSavedAddress] = useState('');
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [orders, setOrders] = useState<Order[]>([]);
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileEmail, setProfileEmail] = useState(user?.email || '');
  const [profileAddress, setProfileAddress] = useState(user?.saved_address || '');
  const [profileLat, setProfileLat] = useState<number | null>(user?.saved_lat ?? null);
  const [profileLng, setProfileLng] = useState<number | null>(user?.saved_lng ?? null);
  const [profilePlaceId, setProfilePlaceId] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setProfileName(user.name);
      setProfileEmail(user.email || '');
      setProfileAddress(user.saved_address || '');
      setProfileLat(user.saved_lat ?? null);
      setProfileLng(user.saved_lng ?? null);
      if (user.role === 'customer') {
        api
          .getMyOrders()
          .then((res) => setOrders(res.orders))
          .catch(() => {});
      }
    } else {
      setOrders([]);
    }
  }, [user]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await api.register({
          name,
          phone,
          email: email.trim() || undefined,
          password,
          remember,
          savedAddress: savedAddress.trim() || undefined,
        });
        setAuthToken(res.token);
        onUserChange(res.user);
      } else {
        const res = await api.login({
          identifier: phone,
          password,
          remember,
        });
        setAuthToken(res.token);
        onUserChange(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api.updateProfile({
        name: profileName,
        email: profileEmail.trim() || null,
        saved_address: profileAddress.trim() || null,
        saved_lat: profileLat,
        saved_lng: profileLng,
      });
      onUserChange(res.user);
      setSuccessMsg('Profile and Google Maps delivery pin saved securely.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    }
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setAuthToken(null);
    onUserChange(null);
  };

  if (user) {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E8DFD3]">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#231710] text-[#FAF8F5] flex items-center justify-center">
              <UserIcon className="w-5 h-5 text-[#F49D6E]" />
            </div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#231710]">
                {user.name}
              </h1>
              <p className="text-sm text-[#5C4537] font-mono">{user.phone}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#E8DFD3] bg-white hover:bg-[#F4EFE8] text-sm font-medium text-[#231710] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Saved Details */}
          {user.role === 'customer' && (
            <form
              onSubmit={handleProfileSave}
              className="lg:col-span-5 bg-white rounded-2xl border border-[#E8DFD3] p-6 space-y-4 h-fit"
            >
              <h2 className="font-display text-xl font-semibold text-[#231710]">
                Saved Customer Details
              </h2>
              {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
              {successMsg && <p className="text-xs text-[#15803D]">{successMsg}</p>}
              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1">
                  Email (Optional)
                </label>
                <input
                  type="email"
                  value={profileEmail}
                  onChange={(e) => setProfileEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                />
              </div>
              <DeliveryMapPicker
                address={profileAddress}
                lat={profileLat}
                lng={profileLng}
                placeId={profilePlaceId}
                addressLabel="Default Delivery Address & Map Pin"
                compact={true}
                onChange={(loc) => {
                  setProfileAddress(loc.address);
                  setProfileLat(loc.lat);
                  setProfileLng(loc.lng);
                  setProfilePlaceId(loc.placeId);
                }}
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Update Details
              </button>
            </form>
          )}

          {/* Order History */}
          <div className={user.role === 'customer' ? 'lg:col-span-7' : 'lg:col-span-12'}>
            <div className="bg-white rounded-2xl border border-[#E8DFD3] p-6">
              <div className="flex items-center gap-2 mb-4">
                <Package className="w-5 h-5 text-[#D95D1E]" />
                <h2 className="font-display text-xl font-semibold text-[#231710]">
                  Order History
                </h2>
              </div>

              {orders.length === 0 ? (
                <p className="text-sm text-[#5C4537] py-6">
                  You haven’t placed any orders yet. Explore our menu to get started!
                </p>
              ) : (
                <div className="space-y-3">
                  {orders.map((o) => (
                    <div
                      key={o.id}
                      className="rounded-xl border border-[#E8DFD3] p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[#FAF8F5] transition-colors"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-xs text-[#6E5647]">
                          <span className="font-mono font-bold text-[#231710]">
                            {o.order_number}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{o.order_status}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Payment: {o.payment_status} ({o.payment_method.toUpperCase()})
                          </span>
                        </div>
                        <p className="text-xs text-[#5C4537] mt-1">
                          {o.items?.map((i) => `${i.quantity}× ${i.item_name}`).join(', ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-semibold text-sm text-[#231710] tabular-nums">
                          {o.total_etb.toFixed(0)} ETB
                        </span>
                        <button
                          type="button"
                          onClick={() => onTrackOrder(o.order_number)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white text-xs font-semibold cursor-pointer"
                        >
                          Track
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-md mx-auto px-4 py-12">
      <div className="bg-white rounded-2xl border border-[#E8DFD3] p-8 shadow-sm">
        <div className="flex gap-2 p-1 rounded-lg bg-[#F4EFE8] mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'login' ? 'bg-white text-[#231710] shadow-xs' : 'text-[#5C4537]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'register' ? 'bg-white text-[#231710] shadow-xs' : 'text-[#5C4537]'
            }`}
          >
            Create Account
          </button>
        </div>

        <h1 className="font-display text-2xl font-semibold text-[#231710]">
          {mode === 'login' ? 'Welcome Back to Nati Cafe' : 'Join Nati Cafe'}
        </h1>
        <p className="text-sm text-[#5C4537] mt-1">
          {mode === 'login'
            ? 'Sign in with your phone number or email to view orders and saved addresses.'
            : 'Create an account for faster checkout and complete order history.'}
        </p>

        {error && (
          <div className="mt-4 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-3.5 py-2.5 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-semibold text-[#362419] mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tigist Alemu"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#362419] mb-1">
              {mode === 'login' ? 'Phone Number or Email *' : 'Phone Number *'}
            </label>
            <input
              type="text"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+251 91 123 4567"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
            />
          </div>

          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1">
                  Email Address (Optional)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tigist@example.com"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#362419] mb-1">
                  Delivery Address (Optional)
                </label>
                <input
                  type="text"
                  value={savedAddress}
                  onChange={(e) => setSavedAddress(e.target.value)}
                  placeholder="Kazanchis, Addis Ababa"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#362419] mb-1">
              Password *
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#E8DFD3] text-sm"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#5C4537] cursor-pointer">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="w-4 h-4 accent-[#D95D1E]"
            />
            <span>Remember my session securely</span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-lg bg-[#D95D1E] hover:bg-[#BE4C13] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign In'
              : 'Create Customer Account'}
          </button>
        </form>
      </div>
    </section>
  );
}
