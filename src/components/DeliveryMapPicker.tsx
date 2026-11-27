import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Crosshair, Loader2, MapPin, Search } from 'lucide-react';
import { api } from '../lib/api';
import { ADDIS_ABABA_CENTER, NATI_CAFE_COORDS, useMapsConfig } from '../lib/maps';

export interface SelectedLocationValue {
  address: string;
  lat: number | null;
  lng: number | null;
  placeId: string | null;
}

interface DeliveryMapPickerProps {
  address: string;
  lat: number | null;
  lng: number | null;
  placeId: string | null;
  onChange: (value: SelectedLocationValue) => void;
  required?: boolean;
  addressLabel?: string;
  compact?: boolean;
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err || '');
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('429')
  );
}

function MapViewportSync({ center }: { center: { lat: number; lng: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (map && center) {
      map.panTo(center);
      const currentZoom = map.getZoom() ?? 13;
      if (currentZoom < 15) {
        map.setZoom(15);
      }
    }
  }, [map, center]);
  return null;
}

function InteractiveMapCanvas({
  address,
  lat,
  lng,
  placeId,
  onChange,
  compact,
}: Omit<DeliveryMapPickerProps, 'required' | 'addressLabel'>) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [mapNotice, setMapNotice] = useState<string | null>(null);
  const [panTarget, setPanTarget] = useState<{ lat: number; lng: number } | null>(
    lat !== null && lng !== null ? { lat, lng } : null
  );

  // Debounced Places API (New) AutocompleteSuggestion lookup with session token
  useEffect(() => {
    if (!placesLib) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      setSearchingPlaces(true);
      setMapNotice(null);
      try {
        const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          includedRegionCodes: ['et'],
          locationBias: {
            center: ADDIS_ABABA_CENTER,
            radius: 30000,
          },
        });
        setSuggestions(res.suggestions || []);
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSuggestions([]);
      } finally {
        setSearchingPlaces(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [placesLib, searchQuery]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      setMapNotice(null);
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'id'],
        });
        const loc = place.location;
        const nextLat = loc ? loc.lat() : null;
        const nextLng = loc ? loc.lng() : null;
        const formatted =
          place.formattedAddress ||
          place.displayName ||
          suggestion.placePrediction.text.text;

        setSearchQuery('');
        setSuggestions([]);
        sessionTokenRef.current = null;

        if (nextLat !== null && nextLng !== null) {
          setPanTarget({ lat: nextLat, lng: nextLng });
        }

        onChange({
          address: formatted,
          lat: nextLat,
          lng: nextLng,
          placeId: place.id || null,
        });
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setMapNotice('Could not load details for that place. You can click directly on the map.');
      }
    },
    [onChange]
  );

  const reverseLookupCoordinates = useCallback(
    async (nextLat: number, nextLng: number) => {
      setResolvingAddress(true);
      setMapNotice(null);
      onChange({
        address,
        lat: nextLat,
        lng: nextLng,
        placeId,
      });
      try {
        const result = await api.reverseGeocode(nextLat, nextLng);
        onChange({
          address: result.formattedAddress || address || `${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}`,
          lat: nextLat,
          lng: nextLng,
          placeId: result.placeId,
        });
      } catch (err) {
        setMapNotice(
          err instanceof Error
            ? err.message
            : 'Pinned coordinates saved. Please verify the street name below.'
        );
      } finally {
        setResolvingAddress(false);
      }
    },
    [address, placeId, onChange]
  );

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setMapNotice('Location access is not supported in this browser.');
      return;
    }
    setLocatingGps(true);
    setMapNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = pos.coords.latitude;
        const nextLng = pos.coords.longitude;
        setPanTarget({ lat: nextLat, lng: nextLng });
        setLocatingGps(false);
        void reverseLookupCoordinates(nextLat, nextLng);
      },
      () => {
        setLocatingGps(false);
        setMapNotice(
          'Unable to access your GPS location. Please allow location permission or tap the map.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const markerPosition =
    lat !== null && lng !== null ? { lat, lng } : null;

  return (
    <div className="space-y-2.5">
      {/* Search & GPS Controls */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6E5647] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (suggestions.length > 0) {
                  void handleSelectSuggestion(suggestions[0]);
                }
              }
            }}
            placeholder="Search Addis Ababa street, landmark, or area..."
            aria-label="Search location on Google Maps"
            className="w-full pl-9 pr-8 py-2 rounded-lg bg-white border border-[#E8DFD3] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
          />
          {searchingPlaces && (
            <Loader2 className="w-3.5 h-3.5 text-[#D95D1E] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
          )}

          {suggestions.length > 0 && (
            <ul className="absolute z-30 left-0 right-0 mt-1 bg-white border border-[#E8DFD3] rounded-xl shadow-lg max-h-52 overflow-y-auto divide-y divide-[#F4EFE8]">
              {suggestions.map((s, idx) => (
                <li key={s.placePrediction?.placeId || idx}>
                  <button
                    type="button"
                    onClick={() => void handleSelectSuggestion(s)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-[#FAF8F5] text-xs text-[#231710] flex items-start gap-2 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#D95D1E] shrink-0 mt-0.5" />
                    <span>{s.placePrediction?.text.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locatingGps || resolvingAddress}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#231710] hover:bg-[#D95D1E] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {locatingGps ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Crosshair className="w-3.5 h-3.5 text-[#F49D6E]" />
          )}
          <span>{locatingGps ? 'Locating...' : 'Use My Location'}</span>
        </button>
      </div>

      {/* Interactive Google Map */}
      <div
        className={`relative w-full ${
          compact ? 'h-48' : 'h-60 sm:h-64'
        } rounded-xl overflow-hidden border border-[#E8DFD3] bg-[#F4EFE8]`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={markerPosition || ADDIS_ABABA_CENTER}
          defaultZoom={markerPosition ? 15 : 13}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={(ev) => {
            const clicked = ev.detail.latLng;
            if (!clicked) return;
            setPanTarget({ lat: clicked.lat, lng: clicked.lng });
            void reverseLookupCoordinates(clicked.lat, clicked.lng);
          }}
        >
          <MapViewportSync center={panTarget} />

          {/* Nati Cafe Origin Pin */}
          <AdvancedMarker
            position={NATI_CAFE_COORDS}
            title="Nati Cafe — Bole Medhanialem"
          >
            <Pin background="#231710" borderColor="#FAF8F5" glyphColor="#F49D6E" scale={0.95} />
          </AdvancedMarker>

          {/* Draggable Customer Delivery Pin */}
          {markerPosition && (
            <AdvancedMarker
              position={markerPosition}
              draggable={true}
              title="Delivery Pin (drag to adjust)"
              onDragEnd={(ev) => {
                if (!ev.latLng) return;
                const nextLat = ev.latLng.lat();
                const nextLng = ev.latLng.lng();
                setPanTarget({ lat: nextLat, lng: nextLng });
                void reverseLookupCoordinates(nextLat, nextLng);
              }}
            >
              <Pin background="#D95D1E" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={1.1} />
            </AdvancedMarker>
          )}
        </GoogleMap>

        {resolvingAddress && (
          <div className="absolute bottom-2.5 left-2.5 bg-white/95 border border-[#E8DFD3] px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#231710] flex items-center gap-1.5 shadow-xs">
            <Loader2 className="w-3 h-3 animate-spin text-[#D95D1E]" />
            <span>Finding street address...</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C4537]">
        <span>
          Tap anywhere on the map or drag the orange pin to mark your exact delivery gate.
        </span>
        {markerPosition && (
          <span className="font-mono text-[#15803D] font-semibold">
            Pin: {markerPosition.lat.toFixed(5)}, {markerPosition.lng.toFixed(5)}
          </span>
        )}
      </div>

      {mapNotice && (
        <p className="text-[11px] text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-2.5 py-1.5">
          {mapNotice}
        </p>
      )}
    </div>
  );
}

export function DeliveryMapPicker({
  address,
  lat,
  lng,
  placeId,
  onChange,
  required = false,
  addressLabel = 'Delivery Address *',
  compact = false,
}: DeliveryMapPickerProps) {
  const { mapsReady } = useMapsConfig();

  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-semibold text-[#362419] mb-1.5">
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-[#D95D1E]" />
            {addressLabel}
          </span>
        </label>
        <input
          type="text"
          required={required}
          value={address}
          onChange={(e) =>
            onChange({
              address: e.target.value,
              lat,
              lng,
              placeId,
            })
          }
          placeholder="Search on map above or type Bole Atlas, near Sapphire Hotel, Apt 4B"
          className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#E8DFD3] text-sm focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
        />
      </div>

      {mapsReady ? (
        <InteractiveMapCanvas
          address={address}
          lat={lat}
          lng={lng}
          placeId={placeId}
          onChange={onChange}
          compact={compact}
        />
      ) : (
        <div className="rounded-xl border border-[#E8DFD3] bg-[#FAF8F5] px-3.5 py-3 text-xs text-[#5C4537]">
          Enter your Addis Ababa neighborhood, street, and nearby landmark above for rider dispatch.
        </div>
      )}
    </div>
  );
}
