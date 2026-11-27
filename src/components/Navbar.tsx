import { useState } from 'react';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { NatiLogo } from './NatiLogo';

export type AppView = 'home' | 'menu' | 'track' | 'delivery' | 'account' | 'admin';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  cartCount: number;
  onOpenCart: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'menu', label: 'Menu' },
  { id: 'track', label: 'Track Order' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'account', label: 'Account' },
  { id: 'admin', label: 'Admin' },
];

export function Navbar({ activeView, onNavigate, cartCount, onOpenCart }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (view: AppView) => {
    onNavigate(view);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-[#E8DFD3]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D95D1E] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <NatiLogo />
        </button>

        {/* Zone 2: 6 concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-5 lg:gap-7" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#231710] border-[#D95D1E]'
                    : 'text-[#5C4537] border-transparent hover:text-[#231710] hover:border-[#D7C9B8]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#231710] text-[#FAF8F5] text-sm font-medium hover:bg-[#362419] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D95D1E]"
          >
            <ShoppingBag className="w-4 h-4 text-[#F49D6E]" />
            <span>Order Bag</span>
            <span className="tabular-nums font-mono text-xs text-[#F49D6E]">({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden p-2 rounded-lg text-[#231710] hover:bg-[#F4EFE8] cursor-pointer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#E8DFD3] bg-[#FAF8F5] px-4 py-3 space-y-1">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeView === item.id
                  ? 'bg-[#231710] text-[#FAF8F5]'
                  : 'text-[#362419] hover:bg-[#F4EFE8]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </header>
  );
}
