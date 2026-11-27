import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { api } from './api';

export const NATI_CAFE_COORDS = { lat: 8.9974, lng: 38.7892 };
export const ADDIS_ABABA_CENTER = { lat: 9.0054, lng: 38.7636 };

interface MapsContextValue {
  apiKey: string;
  mapsReady: boolean;
}

const MapsContext = createContext<MapsContextValue>({
  apiKey: '',
  mapsReady: false,
});

export function useMapsConfig(): MapsContextValue {
  return useContext(MapsContext);
}

const LIBRARIES: string[] = ['places', 'marker'];

export function MapsProvider({ children }: { children: ReactNode }) {
  const buildTimeKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const [apiKey, setApiKey] = useState<string>(buildTimeKey);

  useEffect(() => {
    if (buildTimeKey) return;
    let cancelled = false;
    api
      .getMapsConfig()
      .then((cfg) => {
        if (!cancelled && cfg.apiKey) {
          setApiKey(cfg.apiKey.trim());
        }
      })
      .catch(() => {
        // remain gracefully without key
      });
    return () => {
      cancelled = true;
    };
  }, [buildTimeKey]);

  const value: MapsContextValue = {
    apiKey,
    mapsReady: Boolean(apiKey),
  };

  if (!apiKey) {
    return <MapsContext.Provider value={value}>{children}</MapsContext.Provider>;
  }

  return (
    <MapsContext.Provider value={value}>
      <APIProvider apiKey={apiKey} language="en" region="ET" libraries={LIBRARIES}>
        {children}
      </APIProvider>
    </MapsContext.Provider>
  );
}
