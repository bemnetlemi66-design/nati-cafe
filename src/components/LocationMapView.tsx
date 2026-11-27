import { useEffect } from 'react';
import { AdvancedMarker, Map as GoogleMap, Pin, useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin } from 'lucide-react';
import { NATI_CAFE_COORDS, useMapsConfig } from '../lib/maps';

interface LocationMapViewProps {
  destination?: {
    lat: number;
    lng: number;
    label?: string;
  } | null;
  showCafeMarker?: boolean;
  heightClass?: string;
  zoom?: number;
  fallbackText?: string;
}

function FitMarkersBounds({
  destination,
  showCafeMarker,
}: {
  destination?: { lat: number; lng: number } | null;
  showCafeMarker: boolean;
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core');

  useEffect(() => {
    if (!map || !destination) return;
    if (!showCafeMarker) {
      map.panTo(destination);
      map.setZoom(15);
      return;
    }
    if (!coreLib) return;
    const bounds = new coreLib.LatLngBounds();
    bounds.extend(NATI_CAFE_COORDS);
    bounds.extend(destination);
    map.fitBounds(bounds, 48);
  }, [map, coreLib, destination, showCafeMarker]);

  return null;
}

export function LocationMapView({
  destination = null,
  showCafeMarker = true,
  heightClass = 'h-64 w-full',
  zoom = 15,
  fallbackText = 'Bole Medhanialem, Addis Ababa, Ethiopia',
}: LocationMapViewProps) {
  const { mapsReady } = useMapsConfig();

  if (!mapsReady) {
    return (
      <div
        className={`${heightClass} rounded-xl border border-[#E8DFD3] bg-[#F4EFE8] flex flex-col items-center justify-center p-4 text-center text-xs text-[#5C4537] gap-2`}
      >
        <MapPin className="w-5 h-5 text-[#D95D1E]" />
        <p className="font-medium text-[#231710]">{destination?.label || fallbackText}</p>
        {destination && (
          <p className="font-mono text-[11px] text-[#6E5647]">
            {destination.lat.toFixed(5)}, {destination.lng.toFixed(5)}
          </p>
        )}
      </div>
    );
  }

  const center = destination || NATI_CAFE_COORDS;

  return (
    <div
      className={`${heightClass} rounded-xl overflow-hidden border border-[#E8DFD3] bg-[#F4EFE8]`}
    >
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={center}
        defaultZoom={zoom}
        gestureHandling="cooperative"
        streetViewControl={false}
        mapTypeControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      >
        <FitMarkersBounds destination={destination} showCafeMarker={showCafeMarker} />

        {showCafeMarker && (
          <AdvancedMarker
            position={NATI_CAFE_COORDS}
            title="Nati Cafe — Bole Medhanialem"
          >
            <Pin background="#231710" borderColor="#FAF8F5" glyphColor="#F49D6E" scale={1} />
          </AdvancedMarker>
        )}

        {destination && (
          <AdvancedMarker
            position={{ lat: destination.lat, lng: destination.lng }}
            title={destination.label || 'Customer Delivery Pin'}
          >
            <Pin background="#D95D1E" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={1.1} />
          </AdvancedMarker>
        )}
      </GoogleMap>
    </div>
  );
}
