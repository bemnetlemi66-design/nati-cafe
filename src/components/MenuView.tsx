import { useMemo, useState } from 'react';
import { Plus, Search, SlidersHorizontal } from 'lucide-react';
import type { CartItem, Category, MenuItem } from '../types';
import { DishImage } from './DishImage';

interface MenuViewProps {
  categories: Category[];
  items: MenuItem[];
  cart: CartItem[];
  onAddToCart: (item: MenuItem) => void;
  onUpdateQty: (menuItemId: number, qty: number) => void;
}

type PriceFilter = 'all' | 'under-250' | '250-500' | 'above-500';

export function MenuView({
  categories,
  items,
  cart,
  onAddToCart,
  onUpdateQty,
}: MenuViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all');
  const [availableOnly, setAvailableOnly] = useState(false);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCategory !== 'all' && item.category_slug !== selectedCategory) {
        return false;
      }
      if (availableOnly && !item.is_available) {
        return false;
      }
      if (priceFilter === 'under-250' && item.price_etb >= 250) return false;
      if (priceFilter === '250-500' && (item.price_etb < 250 || item.price_etb > 500))
        return false;
      if (priceFilter === 'above-500' && item.price_etb <= 500) return false;

      if (q) {
        const hay = `${item.name} ${item.description} ${item.category_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, selectedCategory, searchQuery, priceFilter, availableOnly]);

  const getQty = (id: number) => cart.find((c) => c.menuItem.id === id)?.quantity || 0;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E8DFD3]">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[#D95D1E]">
            Freshly Prepared Menu
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#231710] mt-1">
            Explore Nati Cafe Kitchen &amp; Roastery
          </h1>
        </div>
        <p className="text-sm text-[#5C4537] tabular-nums">
          Showing {filteredItems.length} of {items.length} dishes &amp; drinks
        </p>
      </div>

      {/* Search & Price Filters */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        <div className="md:col-span-5 relative">
          <Search className="w-4 h-4 text-[#6E5647] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Ethiopian food, coffee, pizza, juices..."
            aria-label="Search food menu"
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white border border-[#E8DFD3] text-sm text-[#231710] placeholder:text-[#8C7567] focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
          />
        </div>

        <div className="md:col-span-4 flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[#6E5647] shrink-0" />
          <select
            value={priceFilter}
            onChange={(e) => setPriceFilter(e.target.value as PriceFilter)}
            aria-label="Filter by price range"
            className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#E8DFD3] text-sm text-[#231710] focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
          >
            <option value="all">All Prices (ETB)</option>
            <option value="under-250">Under 250 ETB</option>
            <option value="250-500">250 – 500 ETB</option>
            <option value="above-500">Above 500 ETB</option>
          </select>
        </div>

        <div className="md:col-span-3 flex items-center md:justify-end">
          <label className="inline-flex items-center gap-2.5 text-sm text-[#362419] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={availableOnly}
              onChange={(e) => setAvailableOnly(e.target.checked)}
              className="w-4 h-4 accent-[#D95D1E] rounded"
            />
            <span>Available items only</span>
          </label>
        </div>
      </div>

      {/* Category Filter Buttons */}
      <div
        className="mt-5 flex items-center gap-2 overflow-x-auto pb-2"
        role="tablist"
        aria-label="Menu categories"
      >
        <button
          type="button"
          onClick={() => setSelectedCategory('all')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            selectedCategory === 'all'
              ? 'bg-[#231710] text-white'
              : 'bg-[#F4EFE8] text-[#4E3628] hover:bg-[#E8DFD3]'
          }`}
        >
          All Categories
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setSelectedCategory(cat.slug)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === cat.slug
                ? 'bg-[#231710] text-white'
                : 'bg-[#F4EFE8] text-[#4E3628] hover:bg-[#E8DFD3]'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Menu Grid */}
      {filteredItems.length === 0 ? (
        <div className="mt-12 bg-white rounded-2xl border border-[#E8DFD3] p-12 text-center">
          <h2 className="font-display text-xl font-semibold text-[#231710]">
            No matching dishes found
          </h2>
          <p className="text-sm text-[#5C4537] mt-2">
            Try clearing your search query or selecting a different price range.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('all');
              setSearchQuery('');
              setPriceFilter('all');
              setAvailableOnly(false);
            }}
            className="mt-5 px-5 py-2.5 rounded-lg bg-[#231710] text-white text-sm font-medium hover:bg-[#D95D1E] transition-colors cursor-pointer"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredItems.map((item) => {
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
                    <div className="flex items-center gap-2 text-xs text-[#6E5647]">
                      <span>{item.category_name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.prep_minutes} min</span>
                    </div>
                    <h2 className="font-display text-lg font-semibold text-[#231710] mt-1.5 leading-snug">
                      {item.name}
                    </h2>
                    <p className="text-sm text-[#5C4537] mt-1.5 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-[#F4EFE8] flex items-center justify-between gap-3">
                    <div>
                      <span className="tabular-nums font-mono text-base font-semibold text-[#231710]">
                        {item.price_etb.toFixed(0)} ETB
                      </span>
                      <p
                        className={`text-xs font-medium mt-0.5 ${
                          item.is_available ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {item.is_available ? 'Available' : 'Sold Out'}
                      </p>
                    </div>

                    {!item.is_available ? (
                      <button
                        type="button"
                        disabled
                        className="px-4 py-2 rounded-lg bg-[#F4EFE8] text-[#8C7567] text-xs font-semibold cursor-not-allowed whitespace-nowrap shrink-0"
                      >
                        Unavailable
                      </button>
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
      )}
    </section>
  );
}
