import { ArrowRight, Clock, MapPin, MessageCircle, Phone, Plus, Star } from 'lucide-react';
import type { CafeSettings, CartItem, MenuItem, Offer } from '../types';
import { LocationMapView } from './LocationMapView';
import { DishImage } from './DishImage';

interface HomeViewProps {
  featuredItems: MenuItem[];
  offers: Offer[];
  settings: CafeSettings;
  cart: CartItem[];
  onAddToCart: (item: MenuItem) => void;
  onUpdateQty: (menuItemId: number, qty: number) => void;
  onOrderNow: () => void;
  onTrackOrder: () => void;
  onApplyOfferCode: (code: string) => void;
}

const REVIEWS = [
  {
    name: 'Selamawit Bekele',
    role: 'Architect, Bole Atlas',
    quote:
      'Nati Cafe’s Yirgacheffe macchiato and morning Chechebsa arrived hot in under 25 minutes. Paying through Telebirr took ten seconds.',
  },
  {
    name: 'Dawit Tadesse',
    role: 'Product Manager, Kazanchis',
    quote:
      'Our studio orders the Beyaynetu platter and wood-fired Margherita pizza every Friday. Consistent portions and live kitchen updates.',
  },
  {
    name: 'Hanna Girma',
    role: 'Medical Resident, Black Lion',
    quote:
      'Being able to choose cafe pickup on my drive home and see the exact moment the food is ready makes evenings effortless.',
  },
];

export function HomeView({
  featuredItems,
  offers,
  settings,
  cart,
  onAddToCart,
  onUpdateQty,
  onOrderNow,
  onTrackOrder,
  onApplyOfferCode,
}: HomeViewProps) {
  const getQty = (id: number) => cart.find((c) => c.menuItem.id === id)?.quantity || 0;

  return (
    <div>
      {/* 1. Asymmetric Editorial Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12 lg:pt-12 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between bg-[#231710] text-[#FAF8F5] rounded-2xl p-8 sm:p-10 lg:p-12">
            <div>
              <p className="text-xs font-medium tracking-wider uppercase text-[#F49D6E] mb-4">
                Addis Ababa · Single-Origin Coffee &amp; Kitchen
              </p>
              <h1
                className="font-display font-semibold leading-[1.1] tracking-tight text-[#FAF8F5]"
                style={{ fontSize: 'clamp(2.1rem, 3.8vw, 3.35rem)' }}
              >
                Welcome to Nati Cafe – Fresh Taste, Happy Moments.
              </h1>
              <p className="mt-5 text-[#E8DFD3] text-base sm:text-lg leading-relaxed max-w-xl">
                From traditional jebena coffee ceremonies and teff injera platters to wood-fired
                pizzas, gourmet burgers, and cold-pressed juices — prepared fresh to order.
              </p>
            </div>

            <div className="mt-8 pt-6 border-t border-[#3E2B20] flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onOrderNow}
                className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-[#D95D1E] hover:bg-[#BE4C13] text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F49D6E]"
              >
                <span>Order Now</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onTrackOrder}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-[#4E3628] text-[#FAF8F5] hover:bg-[#362419] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Track Live Order</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 min-h-[280px] sm:min-h-[360px] lg:min-h-[460px] rounded-2xl overflow-hidden bg-[#E8DFD3]">
            <DishImage
              src="/src/assets/images/hero_nati_cafe_table_1795596908509.jpg"
              alt="Nati Cafe freshly brewed coffee, jebena pot, flaky croissants, and breakfast spread"
              className="w-full h-full lg:h-full object-cover"
            />
          </div>
        </div>

        {/* 4-Column Hospitality Strip below hero split */}
        <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-b border-[#E8DFD3] py-5">
          <div>
            <p className="text-xs text-[#6E5647]">Roast &amp; Kitchen</p>
            <p className="text-sm font-semibold text-[#231710] mt-0.5">
              100% Ethiopian Highland Beans
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E5647]">Fulfillment</p>
            <p className="text-sm font-semibold text-[#231710] mt-0.5">
              Home Delivery &amp; Cafe Pickup
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E5647]">Verified Payments</p>
            <p className="text-sm font-semibold text-[#231710] mt-0.5">
              Telebirr &amp; CBE Birr Accepted
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E5647]">Opening Hours</p>
            <p className="text-sm font-semibold text-[#231710] mt-0.5">{settings.opening_hours}</p>
          </div>
        </div>
      </section>

      {/* 2. Featured Meals & Popular Drinks */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-[#D95D1E]">
              House Favorites
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#231710] mt-1">
              Featured Meals &amp; Popular Drinks
            </h2>
          </div>
          <button
            type="button"
            onClick={onOrderNow}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#D95D1E] hover:text-[#9C3C0E] cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Explore Full Menu</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {featuredItems.slice(0, 6).map((item) => {
            const qty = getQty(item.id);
            return (
              <article
                key={item.id}
                className="bg-white rounded-xl border border-[#E8DFD3] overflow-hidden flex flex-col hover:shadow-md transition-shadow"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-[#F4EFE8]">
                  <DishImage
                    src={item.image_url}
                    alt={item.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#6E5647]">
                      <span>{item.category_name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.prep_minutes} min</span>
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#231710] mt-1.5 leading-snug">
                      {item.name}
                    </h3>
                    <p className="text-sm text-[#5C4537] mt-1.5 line-clamp-2 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-[#F4EFE8] flex items-center justify-between gap-3">
                    <div>
                      <span className="tabular-nums font-mono text-base font-semibold text-[#231710]">
                        {item.price_etb.toFixed(0)} ETB
                      </span>
                      <p className="text-xs text-[#15803D] font-medium mt-0.5">
                        {item.is_available ? 'Available' : 'Sold Out'}
                      </p>
                    </div>

                    {!item.is_available ? (
                      <span className="text-xs font-medium text-[#8C7567]">Unavailable</span>
                    ) : qty > 0 ? (
                      <div className="inline-flex items-center gap-2 bg-[#F4EFE8] rounded-lg px-2 py-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.id, qty - 1)}
                          className="w-7 h-7 rounded-md bg-white text-[#231710] font-semibold hover:bg-[#E8DFD3] cursor-pointer"
                          aria-label={`Decrease ${item.name} quantity`}
                        >
                          −
                        </button>
                        <span className="tabular-nums font-mono text-sm font-semibold w-5 text-center">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.id, qty + 1)}
                          className="w-7 h-7 rounded-md bg-[#231710] text-white font-semibold hover:bg-[#362419] cursor-pointer"
                          aria-label={`Increase ${item.name} quantity`}
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddToCart(item)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add to Cart</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 3. Special Offers & Customer Reviews */}
      <section className="bg-[#F4EFE8] border-t border-b border-[#E8DFD3] py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Special Offers */}
          <div className="lg:col-span-5">
            <p className="text-xs font-medium uppercase tracking-wider text-[#D95D1E]">
              Seasonal Value
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#231710] mt-1">
              Special Offers &amp; Discounts
            </h2>
            <p className="text-sm text-[#5C4537] mt-2 leading-relaxed">
              Apply any active promo code directly to your order bag at checkout.
            </p>

            <div className="mt-6 space-y-4">
              {offers.length === 0 ? (
                <p className="text-sm text-[#6E5647]">
                  No active promo codes right now. Check back soon!
                </p>
              ) : (
                offers.map((offer) => (
                  <div
                    key={offer.id}
                    className="bg-white rounded-xl border border-[#E8DFD3] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs text-[#6E5647]">
                        <span className="font-mono font-semibold text-[#D95D1E]">
                          {offer.code}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{offer.discount_percent}% Off</span>
                        {offer.min_order_etb > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              Min {offer.min_order_etb.toFixed(0)} ETB
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-[#231710] mt-1">
                        {offer.title}
                      </h3>
                      <p className="text-xs text-[#5C4537] mt-1 leading-relaxed">
                        {offer.subtitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onApplyOfferCode(offer.code)}
                      className="px-4 py-2 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      Apply Code
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Customer Reviews */}
          <div className="lg:col-span-7">
            <p className="text-xs font-medium uppercase tracking-wider text-[#D95D1E]">
              Guest Stories
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#231710] mt-1">
              Loved Across Addis Ababa
            </h2>
            <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
              {REVIEWS.map((review) => (
                <blockquote
                  key={review.name}
                  className="bg-white rounded-xl border border-[#E8DFD3] p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-0.5 text-[#D95D1E] mb-3" aria-label="5 out of 5 stars">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-current" />
                      ))}
                    </div>
                    <p className="text-sm text-[#362419] leading-relaxed">“{review.quote}”</p>
                  </div>
                  <footer className="mt-4 pt-3 border-t border-[#F4EFE8]">
                    <p className="text-sm font-semibold text-[#231710]">{review.name}</p>
                    <p className="text-xs text-[#6E5647]">{review.role}</p>
                  </footer>
                </blockquote>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4. Contact, Opening Hours & Location */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14" id="contact">
        <div className="bg-white rounded-2xl border border-[#E8DFD3] p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-[#D95D1E]">
                Visit or Reach Us
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#231710] mt-1">
                Nati Cafe Flagship Lounge
              </h2>
            </div>

            <div className="space-y-3 text-sm text-[#362419]">
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-[#D95D1E] mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold text-[#231710]">Cafe Address</p>
                  <p className="text-[#5C4537]">{settings.address}</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-[#D95D1E] mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold text-[#231710]">Opening Hours</p>
                  <p className="text-[#5C4537]">{settings.opening_hours}</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Phone className="w-4 h-4 text-[#D95D1E] mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold text-[#231710]">Telephone &amp; Orders</p>
                  <a
                    href={`tel:${settings.phone.replace(/\s+/g, '')}`}
                    className="text-[#5C4537] hover:text-[#D95D1E] tabular-nums"
                  >
                    {settings.phone}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <MessageCircle className="w-4 h-4 text-[#D95D1E] mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold text-[#231710]">WhatsApp Direct</p>
                  <a
                    href={`https://wa.me/${settings.whatsapp.replace(/[^\d]/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#5C4537] hover:text-[#D95D1E] tabular-nums"
                  >
                    {settings.whatsapp}
                  </a>
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-4 text-sm font-medium">
              <a
                href={settings.maps_url}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white transition-colors"
              >
                Open in Google Maps
              </a>
              <a
                href={settings.instagram_url}
                target="_blank"
                rel="noreferrer"
                className="text-[#5C4537] hover:text-[#231710]"
              >
                Instagram
              </a>
              <a
                href={settings.facebook_url}
                target="_blank"
                rel="noreferrer"
                className="text-[#5C4537] hover:text-[#231710]"
              >
                Facebook
              </a>
              <a
                href={settings.tiktok_url}
                target="_blank"
                rel="noreferrer"
                className="text-[#5C4537] hover:text-[#231710]"
              >
                TikTok
              </a>
            </div>
          </div>

          <div className="lg:col-span-6 h-72 sm:h-80 rounded-xl overflow-hidden border border-[#E8DFD3] bg-[#F4EFE8]">
            <LocationMapView
              showCafeMarker={true}
              heightClass="h-full w-full"
              zoom={15}
              fallbackText={settings.address}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
