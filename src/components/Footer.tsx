import { NatiLogo } from './NatiLogo';
import type { CafeSettings } from '../types';
import type { AppView } from './Navbar';

interface FooterProps {
  settings: CafeSettings;
  onNavigate: (view: AppView) => void;
}

export function Footer({ settings, onNavigate }: FooterProps) {
  return (
    <footer className="bg-[#231710] text-[#E8DFD3] mt-16 border-t border-[#362419]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
        <div className="md:col-span-5 space-y-3">
          <NatiLogo inverted />
          <p className="text-sm text-[#C5B4A5] max-w-sm leading-relaxed">
            Fresh Taste, Happy Moments. Specialty Ethiopian coffee and freshly prepared meals
            delivered across Addis Ababa or ready for cafe pickup.
          </p>
        </div>

        <div className="md:col-span-3 space-y-2 text-sm">
          <p className="font-semibold text-[#FAF8F5]">Explore</p>
          <div className="flex flex-col items-start gap-1.5 text-[#C5B4A5]">
            <button type="button" onClick={() => onNavigate('home')} className="hover:text-white cursor-pointer">
              Home
            </button>
            <button type="button" onClick={() => onNavigate('menu')} className="hover:text-white cursor-pointer">
              Food Menu
            </button>
            <button type="button" onClick={() => onNavigate('track')} className="hover:text-white cursor-pointer">
              Track Order
            </button>
            <button type="button" onClick={() => onNavigate('delivery')} className="hover:text-white cursor-pointer">
              Delivery Portal
            </button>
            <button type="button" onClick={() => onNavigate('account')} className="hover:text-white cursor-pointer">
              Customer Account
            </button>
          </div>
        </div>

        <div className="md:col-span-4 space-y-2 text-sm">
          <p className="font-semibold text-[#FAF8F5]">Visit &amp; Contact</p>
          <p className="text-[#C5B4A5]">{settings.address}</p>
          <p className="text-[#C5B4A5]">{settings.opening_hours}</p>
          <p className="text-[#C5B4A5] font-mono tabular-nums">{settings.phone}</p>
        </div>
      </div>

      <div className="border-t border-[#362419] py-5 px-4 text-center text-xs text-[#9C8B7E]">
        © {new Date().getFullYear()} Nati Cafe · Addis Ababa, Ethiopia · Telebirr &amp; CBE Birr Ready
      </div>
    </footer>
  );
}
