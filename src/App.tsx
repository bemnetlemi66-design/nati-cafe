import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getAuthToken } from './lib/api';
import type {
  CafeSettings,
  CartItem,
  Category,
  CustomerUser,
  MenuItem,
  NotificationItem,
  Offer,
  Order,
} from './types';
import { Navbar, type AppView } from './components/Navbar';
import { HomeView } from './components/HomeView';
import { MenuView } from './components/MenuView';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { TrackOrderView } from './components/TrackOrderView';
import { AuthView } from './components/AuthView';
import { AdminDashboard } from './components/AdminDashboard';
import { DeliveryPortal } from './components/DeliveryPortal';
import { Footer } from './components/Footer';
import { NotificationBar } from './components/NotificationBar';
import { MapsProvider } from './lib/maps';

const DEFAULT_SETTINGS: CafeSettings = {
  guest_checkout_enabled: true,
  delivery_fee_etb: 80,
  free_delivery_threshold_etb: 1200,
  phone: '+251 11 667 4490',
  whatsapp: '+251 91 124 8890',
  address: 'Bole Medhanialem, Cameroon Street, Addis Ababa, Ethiopia',
  maps_url: 'https://maps.google.com/?q=Bole+Medhanialem+Addis+Ababa+Ethiopia',
  opening_hours: 'Mon – Sun · 6:30 AM – 10:30 PM',
  instagram_url: 'https://instagram.com/naticafe.et',
  facebook_url: 'https://facebook.com/naticafe.et',
  tiktok_url: 'https://tiktok.com/@naticafe.et',
  telebirr_account_name: 'Nati Cafe',
  telebirr_account_number: '+251 91 124 8890',
  cbebirr_account_name: 'Nati Cafe PLC',
  cbebirr_account_number: '1000482910384',
  payment_approval_mode: 'both',
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('home');
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [settings, setSettings] = useState<CafeSettings>(DEFAULT_SETTINGS);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [user, setUser] = useState<CustomerUser | null>(null);
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [guestCheckoutEnabled, setGuestCheckoutEnabled] = useState(true);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [promoCode, setPromoCode] = useState('');
  const [appliedOffer, setAppliedOffer] = useState<Offer | null>(null);
  const [discountAmount, setDiscountAmount] = useState(0);

  const [trackedOrderNumber, setTrackedOrderNumber] = useState('');
  const [liveUpdatedOrder, setLiveUpdatedOrder] = useState<Order | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      const data = await api.getCatalog();
      setCategories(data.categories);
      setItems(data.items);
      setOffers(data.offers);
      setSettings(data.settings);
      setGuestCheckoutEnabled(data.settings.guest_checkout_enabled);
    } catch {
      // keep fallback gracefully
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const loadAuthState = useCallback(async () => {
    try {
      const me = await api.getMe();
      setUser(me.user);
      setAdminClaimed(me.adminClaimed);
      setGuestCheckoutEnabled(me.guestCheckoutEnabled);
    } catch {
      // unauthenticated
    }
  }, []);

  useEffect(() => {
    loadCatalog();
    loadAuthState();
  }, [loadCatalog, loadAuthState]);

  // Real-time Server-Sent Events connection for live order status & notifications
  useEffect(() => {
    const params = new URLSearchParams();
    if (trackedOrderNumber) params.set('orderNumber', trackedOrderNumber);
    const token = getAuthToken();
    if (token) params.set('token', token);

    const es = new EventSource(`/api/events?${params.toString()}`);

    es.addEventListener('order:updated', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as Order;
        setLiveUpdatedOrder(updated);
      } catch {
        // ignore malformed event
      }
    });

    es.addEventListener('notification', (ev) => {
      try {
        const note = JSON.parse((ev as MessageEvent).data) as NotificationItem;
        setNotifications((prev) => {
          if (prev.some((n) => n.id === note.id)) return prev;
          return [note, ...prev];
        });
      } catch {
        // ignore malformed event
      }
    });

    return () => {
      es.close();
    };
  }, [user, trackedOrderNumber]);

  const subtotal = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.menuItem.price_etb * entry.quantity, 0),
    [cart]
  );

  useEffect(() => {
    if (appliedOffer) {
      if (subtotal >= appliedOffer.min_order_etb) {
        setDiscountAmount(Math.round((subtotal * appliedOffer.discount_percent) / 100));
      } else {
        setDiscountAmount(0);
      }
    }
  }, [subtotal, appliedOffer]);

  const addToCart = (menuItem: MenuItem) => {
    if (!menuItem.is_available) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.menuItem.id === menuItem.id);
      if (existing) {
        return prev.map((c) =>
          c.menuItem.id === menuItem.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { menuItem, quantity: 1 }];
    });
  };

  const updateCartQty = (menuItemId: number, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((c) => c.menuItem.id !== menuItemId));
      return;
    }
    setCart((prev) =>
      prev.map((c) => (c.menuItem.id === menuItemId ? { ...c, quantity: qty } : c))
    );
  };

  const removeFromCart = (menuItemId: number) => {
    setCart((prev) => prev.filter((c) => c.menuItem.id !== menuItemId));
  };

  const handleApplyOfferFromHome = async (code: string) => {
    setPromoCode(code);
    const matching = offers.find((o) => o.code.toUpperCase() === code.toUpperCase());
    if (matching) {
      setAppliedOffer(matching);
    }
    setActiveView('menu');
    setIsCartOpen(true);
  };

  const handleOrderCompleted = (order: Order) => {
    setTrackedOrderNumber(order.order_number);
    setCart([]);
    setPromoCode('');
    setAppliedOffer(null);
    setDiscountAmount(0);
  };

  const handleDismissNotification = (id: number) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
    api.markNotificationRead(id, trackedOrderNumber || undefined).catch(() => {});
  };

  const cartCount = cart.reduce((sum, c) => sum + c.quantity, 0);
  const featuredItems = useMemo(() => {
    const featured = items.filter((i) => i.is_featured);
    return featured.length > 0 ? featured : items.slice(0, 6);
  }, [items]);

  return (
    <MapsProvider>
      <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#231710]">
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
        <Navbar
          activeView={activeView}
          onNavigate={setActiveView}
          cartCount={cartCount}
          onOpenCart={() => setIsCartOpen(true)}
        />

      <main className="flex-1">
        {loadingCatalog && activeView === 'home' && items.length === 0 ? (
          <div className="max-w-7xl mx-auto px-4 py-20 text-center text-sm text-[#5C4537]">
            Brewing Nati Cafe menu...
          </div>
        ) : activeView === 'home' ? (
          <HomeView
            featuredItems={featuredItems}
            offers={offers}
            settings={settings}
            cart={cart}
            onAddToCart={addToCart}
            onUpdateQty={updateCartQty}
            onOrderNow={() => setActiveView('menu')}
            onTrackOrder={() => setActiveView('track')}
            onApplyOfferCode={handleApplyOfferFromHome}
          />
        ) : activeView === 'menu' ? (
          <MenuView
            categories={categories}
            items={items}
            cart={cart}
            onAddToCart={addToCart}
            onUpdateQty={updateCartQty}
          />
        ) : activeView === 'track' ? (
          <TrackOrderView
            initialOrderNumber={trackedOrderNumber}
            user={user}
            liveUpdatedOrder={liveUpdatedOrder}
            settings={settings}
          />
        ) : activeView === 'delivery' ? (
          <DeliveryPortal
            user={user}
            liveUpdatedOrder={liveUpdatedOrder}
            onRiderAuthSuccess={(u) => setUser(u)}
            onLogout={() => setUser(null)}
          />
        ) : activeView === 'account' ? (
          <AuthView
            user={user}
            onUserChange={setUser}
            onTrackOrder={(orderNumber) => {
              setTrackedOrderNumber(orderNumber);
              setActiveView('track');
            }}
          />
        ) : (
          <AdminDashboard
            user={user}
            adminClaimed={adminClaimed}
            onAdminAuthSuccess={(u, claimed) => {
              setUser(u);
              setAdminClaimed(claimed);
            }}
            onAdminLogout={() => setUser(null)}
            onCatalogRefresh={loadCatalog}
            liveUpdatedOrder={liveUpdatedOrder}
          />
        )}
      </main>

      <Footer settings={settings} onNavigate={setActiveView} />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        cart={cart}
        settings={settings}
        promoCode={promoCode}
        appliedOffer={appliedOffer}
        discountAmount={discountAmount}
        onSetPromo={(code, offer, discount) => {
          setPromoCode(code);
          setAppliedOffer(offer);
          setDiscountAmount(discount);
        }}
        onUpdateQty={updateCartQty}
        onRemoveItem={removeFromCart}
        onContinueShopping={() => {
          setIsCartOpen(false);
          setActiveView('menu');
        }}
        onProceedToCheckout={() => {
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        cart={cart}
        settings={settings}
        user={user}
        guestCheckoutEnabled={guestCheckoutEnabled}
        promoCode={promoCode}
        discountAmount={discountAmount}
        onOrderCompleted={handleOrderCompleted}
        onTrackOrder={(orderNumber) => {
          setTrackedOrderNumber(orderNumber);
          setActiveView('track');
        }}
        onRequireSignIn={() => setActiveView('account')}
      />

      <NotificationBar
        notifications={notifications}
        onDismiss={handleDismissNotification}
        onSelectOrder={(orderNumber) => {
          setTrackedOrderNumber(orderNumber);
          setActiveView(
            user?.role === 'admin'
              ? 'admin'
              : user?.role === 'rider'
              ? 'delivery'
              : 'track'
          );
        }}
      />
      </div>
    </MapsProvider>
  );
}
