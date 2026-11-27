import { useState } from 'react';
import { ShoppingBag, Trash2, X, Tag } from 'lucide-react';
import type { CafeSettings, CartItem, Offer } from '../types';
import { api } from '../lib/api';
import { DishImage } from './DishImage';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  settings: CafeSettings;
  promoCode: string;
  appliedOffer: Offer | null;
  discountAmount: number;
  onSetPromo: (code: string, offer: Offer | null, discount: number) => void;
  onUpdateQty: (menuItemId: number, qty: number) => void;
  onRemoveItem: (menuItemId: number) => void;
  onContinueShopping: () => void;
  onProceedToCheckout: () => void;
}

export function CartDrawer({
  isOpen,
  onClose,
  cart,
  settings,
  promoCode,
  appliedOffer,
  discountAmount,
  onSetPromo,
  onUpdateQty,
  onRemoveItem,
  onContinueShopping,
  onProceedToCheckout,
}: CartDrawerProps) {
  const [codeInput, setCodeInput] = useState(promoCode);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);

  if (!isOpen) return null;

  const subtotal = cart.reduce((sum, item) => sum + item.menuItem.price_etb * item.quantity, 0);
  const discountedSubtotal = Math.max(0, subtotal - discountAmount);
  const deliveryFee =
    subtotal === 0 || discountedSubtotal >= settings.free_delivery_threshold_etb
      ? 0
      : settings.delivery_fee_etb;
  const total = discountedSubtotal + deliveryFee;

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoError(null);
    if (!codeInput.trim()) {
      onSetPromo('', null, 0);
      return;
    }
    setValidating(true);
    try {
      const res = await api.validateOffer(codeInput.trim(), subtotal);
      onSetPromo(res.offer.code, res.offer, res.discountAmount);
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : 'Invalid promo code');
      onSetPromo('', null, 0);
    } finally {
      setValidating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping Cart">
      <div
        className="fixed inset-0 bg-[#160E09]/60 backdrop-blur-xs"
        onClick={onClose}
      />

      <aside className="relative w-full max-w-md bg-[#FAF8F5] h-full flex flex-col shadow-2xl border-l border-[#E8DFD3]">
        <div className="px-6 py-5 border-b border-[#E8DFD3] flex items-center justify-between bg-white">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#D95D1E]" />
            <h2 className="font-display text-xl font-semibold text-[#231710]">
              Your Order Bag
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#5C4537] hover:bg-[#F4EFE8] cursor-pointer"
            aria-label="Close bag"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {cart.length === 0 ? (
            <div className="py-16 text-center">
              <ShoppingBag className="w-10 h-10 text-[#C5B4A5] mx-auto mb-3" />
              <p className="font-display text-lg font-semibold text-[#231710]">
                Your bag is empty
              </p>
              <p className="text-sm text-[#5C4537] mt-1">
                Explore Nati Cafe’s freshly roasted coffee and kitchen specialties.
              </p>
              <button
                type="button"
                onClick={onContinueShopping}
                className="mt-6 px-5 py-2.5 rounded-lg bg-[#231710] text-white text-sm font-semibold hover:bg-[#D95D1E] transition-colors cursor-pointer"
              >
                Explore Menu
              </button>
            </div>
          ) : (
            cart.map(({ menuItem, quantity }) => (
              <div
                key={menuItem.id}
                className="bg-white rounded-xl border border-[#E8DFD3] p-3.5 flex gap-3.5 items-center"
              >
                <div className="w-20 h-16 rounded-lg overflow-hidden bg-[#F4EFE8] shrink-0">
                  <DishImage
                    src={menuItem.image_url}
                    alt={menuItem.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-semibold text-[#231710] truncate">
                    {menuItem.name}
                  </h3>
                  <p className="text-xs text-[#6E5647] tabular-nums font-mono mt-0.5">
                    {menuItem.price_etb.toFixed(0)} ETB each
                  </p>
                  <div className="mt-2 flex items-center justify-between">
                    <div className="inline-flex items-center gap-2 bg-[#F4EFE8] rounded-md px-1.5 py-0.5">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(menuItem.id, quantity - 1)}
                        className="w-6 h-6 rounded bg-white text-[#231710] text-xs font-semibold hover:bg-[#E8DFD3] cursor-pointer"
                        aria-label={`Decrease ${menuItem.name}`}
                      >
                        −
                      </button>
                      <span className="tabular-nums font-mono text-xs font-semibold w-4 text-center">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(menuItem.id, quantity + 1)}
                        className="w-6 h-6 rounded bg-[#231710] text-white text-xs font-semibold hover:bg-[#362419] cursor-pointer"
                        aria-label={`Increase ${menuItem.name}`}
                      >
                        +
                      </button>
                    </div>
                    <span className="tabular-nums font-mono text-sm font-semibold text-[#231710]">
                      {(menuItem.price_etb * quantity).toFixed(0)} ETB
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveItem(menuItem.id)}
                  className="p-1.5 text-[#8C7567] hover:text-[#B91C1C] cursor-pointer"
                  aria-label={`Remove ${menuItem.name}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>

        {cart.length > 0 && (
          <div className="bg-white border-t border-[#E8DFD3] px-6 py-5 space-y-4">
            <form onSubmit={handleApplyPromo} className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-[#6E5647] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="Promo code (e.g. BUNA15)"
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-[#E8DFD3] bg-[#FAF8F5] text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                />
              </div>
              <button
                type="submit"
                disabled={validating}
                className="px-3.5 py-2 rounded-lg bg-[#F4EFE8] hover:bg-[#E8DFD3] text-[#231710] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                {validating ? 'Checking...' : 'Apply'}
              </button>
            </form>

            {promoError && <p className="text-xs text-[#B91C1C]">{promoError}</p>}
            {appliedOffer && (
              <p className="text-xs text-[#15803D] font-medium">
                {appliedOffer.code} applied ({appliedOffer.discount_percent}% off)
              </p>
            )}

            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#5C4537]">
                <span>Subtotal</span>
                <span className="tabular-nums font-mono">{subtotal.toFixed(0)} ETB</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-[#15803D]">
                  <span>Discount ({appliedOffer?.code})</span>
                  <span className="tabular-nums font-mono">−{discountAmount.toFixed(0)} ETB</span>
                </div>
              )}
              <div className="flex justify-between text-[#5C4537]">
                <span>
                  Delivery Fee{' '}
                  {deliveryFee === 0 && (
                    <span className="text-xs text-[#15803D]">(Free over {settings.free_delivery_threshold_etb} ETB or Pickup)</span>
                  )}
                </span>
                <span className="tabular-nums font-mono">{deliveryFee.toFixed(0)} ETB</span>
              </div>
              <div className="pt-2 border-t border-[#E8DFD3] flex justify-between font-semibold text-base text-[#231710]">
                <span>Estimated Total</span>
                <span className="tabular-nums font-mono">{total.toFixed(0)} ETB</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={onContinueShopping}
                className="px-4 py-2.5 rounded-lg border border-[#E8DFD3] text-[#231710] text-sm font-medium hover:bg-[#F4EFE8] transition-colors cursor-pointer"
              >
                Continue Shopping
              </button>
              <button
                type="button"
                onClick={onProceedToCheckout}
                className="px-4 py-2.5 rounded-lg bg-[#D95D1E] hover:bg-[#BE4C13] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Checkout
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
