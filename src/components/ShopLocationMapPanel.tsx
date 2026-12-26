import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  MapMouseEvent,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Save,
  Search,
  X,
} from 'lucide-react';
import { Language } from '../types';

interface ShopLocationMapPanelProps {
  lang: Language;
  shopName: string;
  shopAddress: string;
  pinCode: string;
  savedLat?: number;
  savedLng?: number;
  savedLabel?: string;
  saving: boolean;
  onSaveLocation: (coords: { lat: number; lng: number; label: string }) => Promise<void>;
  onClose?: () => void;
}

interface LatLngPoint {
  lat: number;
  lng: number;
}

interface PlaceSearchCandidate {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: LatLngPoint;
}

// Neutral default viewport center when the shop has not pinned a location yet
const DEFAULT_MAP_CENTER: LatLngPoint = { lat: 16.3067, lng: 80.4365 };

function isQuotaError(err: unknown): boolean {
  const text = err instanceof Error ? `${err.name} ${err.message}` : String(err || '');
  const upper = text.toUpperCase();
  return (
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('QUOTAEXCEEDEDERROR') ||
    upper.includes('OVERQUOTAMAPERROR') ||
    upper.includes('429')
  );
}

interface InteractiveShopLocationMapProps {
  lang: Language;
  shopName: string;
  shopAddress: string;
  pinCode: string;
  pin: LatLngPoint | null;
  viewportTarget: { center: LatLngPoint; zoom: number; nonce: number } | null;
  locationLabel: string;
  onPinChange: (nextPin: LatLngPoint, nextLabel?: string) => void;
  onCandidatesFound: (items: PlaceSearchCandidate[]) => void;
  onSearchStatus: (loading: boolean, error: string | null) => void;
  pendingSearch: { query: string; nonce: number } | null;
}

const InteractiveShopLocationMap: React.FC<InteractiveShopLocationMapProps> = ({
  lang,
  shopName,
  shopAddress,
  pinCode,
  pin,
  viewportTarget,
  locationLabel,
  onPinChange,
  onCandidatesFound,
  onSearchStatus,
  pendingSearch,
}) => {
  const map = useMap();
  const isLoaded = useApiIsLoaded();
  const status = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');

  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(false);

  const onPinChangeRef = useRef(onPinChange);
  const onCandidatesFoundRef = useRef(onCandidatesFound);
  const onSearchStatusRef = useRef(onSearchStatus);
  onPinChangeRef.current = onPinChange;
  onCandidatesFoundRef.current = onCandidatesFound;
  onSearchStatusRef.current = onSearchStatus;

  const lastSearchNonceRef = useRef<number>(0);

  // Pan and zoom smoothly when a search result or GPS coordinate is chosen
  useEffect(() => {
    if (!map || !viewportTarget) return;
    map.panTo(viewportTarget.center);
    map.setZoom(viewportTarget.zoom);
  }, [map, viewportTarget?.nonce, viewportTarget?.center.lat, viewportTarget?.center.lng, viewportTarget?.zoom]);

  // Modern Places API (New): Place.searchByText triggered only by explicit user search actions
  useEffect(() => {
    if (!placesLib || !pendingSearch || !pendingSearch.query.trim()) return;
    if (lastSearchNonceRef.current === pendingSearch.nonce) return;
    lastSearchNonceRef.current = pendingSearch.nonce;

    let cancelled = false;
    onSearchStatusRef.current(true, null);

    (async () => {
      try {
        const PlaceClass = placesLib.Place;
        const { places } = await PlaceClass.searchByText({
          textQuery: pendingSearch.query.trim(),
          fields: ['id', 'displayName', 'formattedAddress', 'location'],
          maxResultCount: 5,
        });

        if (cancelled) return;

        const mapped: PlaceSearchCandidate[] = (places || [])
          .filter((p) => Boolean(p.location))
          .map((p, idx) => ({
            id: p.id || `loc_${idx}`,
            displayName: p.displayName || pendingSearch.query.trim(),
            formattedAddress: p.formattedAddress || '',
            location: {
              lat:
                typeof p.location!.lat === 'function'
                  ? p.location!.lat()
                  : Number(p.location!.lat),
              lng:
                typeof p.location!.lng === 'function'
                  ? p.location!.lng()
                  : Number(p.location!.lng),
            },
          }));

        onCandidatesFoundRef.current(mapped);

        if (mapped.length > 0) {
          const top = mapped[0];
          const label = top.formattedAddress || top.displayName;
          onPinChangeRef.current(top.location, label);
          if (map) {
            map.panTo(top.location);
            map.setZoom(16);
          }
          onSearchStatusRef.current(false, null);
        } else {
          onSearchStatusRef.current(
            false,
            lang === 'te'
              ? 'ఈ చిరునామా కోసం ఫలితాలు దొరకలేదు. మ్యాప్‌పై నేరుగా క్లిక్ చేసి పిన్ చేయండి.'
              : 'No matching places found. Try a broader query or click directly on the map to drop your shop pin.'
          );
        }
      } catch (err) {
        if (cancelled) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onSearchStatusRef.current(
          false,
          err instanceof Error
            ? err.message
            : 'Unable to search places right now. You can still click directly on the map to place your pin.'
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [placesLib, pendingSearch?.nonce, pendingSearch?.query, map, lang]);

  const handleMapClick = useCallback((ev: MapMouseEvent) => {
    const latLng = ev.detail.latLng;
    if (!latLng) return;
    onPinChangeRef.current({
      lat: Number(latLng.lat.toFixed(6)),
      lng: Number(latLng.lng.toFixed(6)),
    });
  }, []);

  const handleMarkerDragEnd = useCallback((ev: google.maps.MapMouseEvent) => {
    const latLng = ev.latLng;
    if (!latLng) return;
    onPinChangeRef.current({
      lat: Number(latLng.lat().toFixed(6)),
      lng: Number(latLng.lng().toFixed(6)),
    });
  }, []);

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="h-[380px] sm:h-[420px] w-full rounded-xl border border-amber-200 bg-amber-50 flex flex-col items-center justify-center p-6 text-center space-y-2">
        <AlertCircle className="w-7 h-7 text-amber-700" />
        <p className="text-sm font-bold text-amber-950">
          {lang === 'te' ? 'Google Maps లోడ్ కాలేదు' : 'Google Maps could not load'}
        </p>
        <p className="text-xs text-amber-800 max-w-md">
          Verify that Maps JavaScript API and Places API (New) are active on your configured Google
          Maps API key.
        </p>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="h-[380px] sm:h-[420px] w-full rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center gap-2 text-sm text-slate-600">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
        <span>{lang === 'te' ? 'Google Maps లోడ్ అవుతోంది...' : 'Loading Google Maps...'}</span>
      </div>
    );
  }

  const initialCenter = pin || DEFAULT_MAP_CENTER;

  return (
    <div className="h-[380px] sm:h-[420px] w-full rounded-xl overflow-hidden border border-slate-200 shadow-xs">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={initialCenter}
        defaultZoom={pin ? 16 : 11}
        gestureHandling="greedy"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        onClick={handleMapClick}
        className="w-full h-full"
      >
        {pin && (
          <AdvancedMarker
            ref={markerRef}
            position={pin}
            draggable
            title={shopName || 'Shop Location'}
            onClick={() => setInfoOpen(true)}
            onDragEnd={handleMarkerDragEnd}
          >
            <Pin background="#4f46e5" borderColor="#312e81" glyphColor="#ffffff" scale={1.15} />
          </AdvancedMarker>
        )}

        {pin && infoOpen && marker && (
          <InfoWindow anchor={marker} onCloseClick={() => setInfoOpen(false)} maxWidth={260}>
            <div className="p-1 space-y-1">
              <p className="text-xs font-bold text-slate-900">{shopName || 'Shop Location'}</p>
              {(locationLabel || shopAddress) && (
                <p className="text-[11px] text-slate-600">
                  {locationLabel || `${shopAddress}${pinCode ? ` - ${pinCode}` : ''}`}
                </p>
              )}
              <p className="text-[11px] font-mono-num text-indigo-700">
                {pin.lat.toFixed(6)}, {pin.lng.toFixed(6)}
              </p>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>
    </div>
  );
};

export const ShopLocationMapPanel: React.FC<ShopLocationMapPanelProps> = ({
  lang,
  shopName,
  shopAddress,
  pinCode,
  savedLat,
  savedLng,
  savedLabel,
  saving,
  onSaveLocation,
  onClose,
}) => {
  const [mapsApiKey, setMapsApiKey] = useState<string>(() =>
    (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim()
  );
  const [keyChecked, setKeyChecked] = useState<boolean>(() =>
    Boolean((import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim())
  );

  const hasSavedPin =
    typeof savedLat === 'number' &&
    typeof savedLng === 'number' &&
    Number.isFinite(savedLat) &&
    Number.isFinite(savedLng);

  const [pin, setPin] = useState<LatLngPoint | null>(
    hasSavedPin ? { lat: savedLat!, lng: savedLng! } : null
  );
  const [locationLabel, setLocationLabel] = useState<string>(savedLabel || '');
  const [searchInput, setSearchInput] = useState<string>(() =>
    [shopAddress, pinCode].filter(Boolean).join(', ')
  );
  const [pendingSearch, setPendingSearch] = useState<{ query: string; nonce: number } | null>(null);
  const [candidates, setCandidates] = useState<PlaceSearchCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [viewportTarget, setViewportTarget] = useState<{
    center: LatLngPoint;
    zoom: number;
    nonce: number;
  } | null>(null);

  // Sync saved coordinates if the shop record changes
  useEffect(() => {
    if (
      typeof savedLat === 'number' &&
      typeof savedLng === 'number' &&
      Number.isFinite(savedLat) &&
      Number.isFinite(savedLng)
    ) {
      setPin({ lat: savedLat, lng: savedLng });
    }
    if (savedLabel !== undefined) {
      setLocationLabel(savedLabel);
    }
  }, [savedLat, savedLng, savedLabel]);

  // Fallback to runtime server config when Vite env var was injected after build
  useEffect(() => {
    if (keyChecked) return;
    let cancelled = false;
    fetch('/api/config/maps')
      .then((r) => (r.ok ? r.json() : { apiKey: '' }))
      .then((data: { apiKey?: string }) => {
        if (!cancelled) {
          setMapsApiKey((data.apiKey || '').trim());
          setKeyChecked(true);
        }
      })
      .catch(() => {
        if (!cancelled) setKeyChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, [keyChecked]);

  const handlePinChange = useCallback((nextPin: LatLngPoint, nextLabel?: string) => {
    setPin(nextPin);
    if (nextLabel !== undefined) {
      setLocationLabel(nextLabel.slice(0, 300));
    }
  }, []);

  const handleSearchStatus = useCallback((loading: boolean, error: string | null) => {
    setSearching(loading);
    setSearchError(error);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    setSearchError(null);
    setPendingSearch({ query: q, nonce: Date.now() });
  };

  const handleLocateFromShopAddress = () => {
    const combined = [shopAddress.trim(), pinCode.trim()].filter(Boolean).join(', ');
    if (!combined) {
      setSearchError(
        lang === 'te'
          ? 'ముందుగా Shop Address ట్యాబ్‌లో చిరునామా నమోదు చేయండి.'
          : 'Enter an address or PIN code in the Shop Address tab first, or type a place above.'
      );
      return;
    }
    setSearchInput(combined);
    setSearchError(null);
    setPendingSearch({ query: combined, nonce: Date.now() });
  };

  // Explicit user-consented browser GPS request
  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setSearchError('Geolocation is not supported in this browser.');
      return;
    }
    setLocatingGps(true);
    setSearchError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextPin: LatLngPoint = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setPin(nextPin);
        setViewportTarget({ center: nextPin, zoom: 17, nonce: Date.now() });
        setLocatingGps(false);
      },
      () => {
        setSearchError(
          lang === 'te'
            ? 'లొకేషన్ అనుమతి నిరాకరించబడింది. మ్యాప్‌పై క్లిక్ చేసి పిన్ చేయండి.'
            : 'Location permission denied. Click directly on the map or search for your area.'
        );
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSelectCandidate = (candidate: PlaceSearchCandidate) => {
    setPin(candidate.location);
    setLocationLabel((candidate.formattedAddress || candidate.displayName).slice(0, 300));
    setViewportTarget({ center: candidate.location, zoom: 17, nonce: Date.now() });
  };

  const handleSave = async () => {
    if (!pin) return;
    await onSaveLocation({
      lat: pin.lat,
      lng: pin.lng,
      label: locationLabel.trim().slice(0, 300),
    });
  };

  const googleMapsExternalUrl = pin
    ? `https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`
    : null;

  return (
    <div className="border border-indigo-200 bg-gradient-to-br from-indigo-50/40 via-white to-white rounded-2xl p-5 sm:p-6 space-y-4 max-w-3xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-indigo-100">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Navigation className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900">
              {lang === 'te' ? 'మ్యాప్ లొకేషన్ సెట్ చేయండి (Google Maps)' : 'Set Map Location'}
            </h2>
            <p className="text-xs text-slate-500">
              {lang === 'te'
                ? 'స్థలాన్ని శోధించండి లేదా మ్యాప్‌పై క్లిక్ చేసి/పిన్ లాగి మీ క్లినిక్ స్థానాన్ని సేవ్ చేయండి'
                : 'Search a place, click anywhere on the map, or drag the pin to mark your exact clinic location'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {googleMapsExternalUrl && (
            <a
              href={googleMapsExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-800 bg-white hover:bg-indigo-50 border border-indigo-200 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{lang === 'te' ? 'Google Maps లో తెరవండి' : 'Open in Google Maps'}</span>
            </a>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Set Map Location"
              className="inline-flex items-center justify-center w-8 h-8 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 border border-slate-200 bg-white transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Search & Quick Action Toolbar */}
      <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              lang === 'te'
                ? 'క్లినిక్ పేరు, వీధి, ఊరు లేదా పిన్ కోడ్ శోధించండి...'
                : 'Search clinic name, street, landmark, town, or PIN code...'
            }
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="submit"
            disabled={searching || !mapsApiKey}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            {searching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            <span>{lang === 'te' ? 'శోధించు' : 'Search Map'}</span>
          </button>
          <button
            type="button"
            onClick={handleLocateFromShopAddress}
            disabled={searching || !mapsApiKey}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-800 bg-white hover:bg-indigo-50 disabled:opacity-50 border border-indigo-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>{lang === 'te' ? 'చిరునామా చూపించు' : 'Locate Address'}</span>
          </button>
          <button
            type="button"
            onClick={handleUseCurrentGps}
            disabled={locatingGps}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            {locatingGps ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Crosshair className="w-3.5 h-3.5" />
            )}
            <span>{lang === 'te' ? 'నా GPS' : 'Use Current GPS'}</span>
          </button>
        </div>
      </form>

      {searchError && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>{searchError}</span>
        </div>
      )}

      {/* Matching Search Candidates */}
      {candidates.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {lang === 'te' ? 'సరిపోలిన ప్రదేశాలు (పిన్ చేయడానికి ఎంచుకోండి)' : 'Search Matches (Click to Pin)'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {candidates.map((item) => {
              const isSelected =
                pin &&
                Math.abs(pin.lat - item.location.lat) < 0.0001 &&
                Math.abs(pin.lng - item.location.lng) < 0.0001;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectCandidate(item)}
                  className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/80 ring-1 ring-indigo-500/30'
                      : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/30'
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900 truncate">{item.displayName}</p>
                  {item.formattedAddress && (
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {item.formattedAddress}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Interactive Google Map Canvas */}
      {!keyChecked ? (
        <div className="h-[380px] sm:h-[420px] w-full rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center gap-2 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          <span>Loading map configuration...</span>
        </div>
      ) : mapsApiKey ? (
        <APIProvider
          apiKey={mapsApiKey}
          libraries={['places', 'marker']}
          language={lang === 'te' ? 'te' : 'en'}
          region="IN"
        >
          <InteractiveShopLocationMap
            lang={lang}
            shopName={shopName}
            shopAddress={shopAddress}
            pinCode={pinCode}
            pin={pin}
            viewportTarget={viewportTarget}
            locationLabel={locationLabel}
            onPinChange={handlePinChange}
            onCandidatesFound={setCandidates}
            onSearchStatus={handleSearchStatus}
            pendingSearch={pendingSearch}
          />
        </APIProvider>
      ) : (
        <div className="h-[320px] w-full rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center p-6 text-center space-y-2">
          <MapPin className="w-7 h-7 text-slate-500" />
          <p className="text-sm font-bold text-slate-800">Google Maps API Key Not Configured</p>
          <p className="text-xs text-slate-500 max-w-md">
            Configure <code className="font-mono-num">VITE_GOOGLE_MAPS_API_KEY</code> to display
            the interactive Google Map here.
          </p>
        </div>
      )}

      {/* Pinned Coordinates & Label Form */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1 text-sm">
        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {lang === 'te' ? 'లొకేషన్ ల్యాండ్‌మార్క్ / లేబుల్' : 'Location Landmark / Label'}
          </label>
          <input
            type="text"
            maxLength={300}
            value={locationLabel}
            onChange={(e) => setLocationLabel(e.target.value)}
            placeholder={
              lang === 'te'
                ? 'ఉదా: మెయిన్ రోడ్, రైతు బజార్ దగ్గర'
                : 'e.g. Main Road, Near Rythu Bazaar'
            }
            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {lang === 'te' ? 'పిన్ కోఆర్డినేట్స్ (Lat, Lng)' : 'Pinned Coordinates'}
          </label>
          <div className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono-num text-xs text-slate-700 flex items-center justify-between h-[38px]">
            {pin ? (
              <span className="truncate">
                {pin.lat.toFixed(6)}, {pin.lng.toFixed(6)}
              </span>
            ) : (
              <span className="text-slate-500">
                {lang === 'te' ? 'మ్యాప్‌పై క్లిక్ చేయండి' : 'Click map to set pin'}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="pt-3 border-t border-indigo-100 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {pin
            ? lang === 'te'
              ? 'పిన్‌ను ఖచ్చితమైన స్థానం కోసం మ్యాప్‌లో లాగవచ్చు.'
              : 'Tip: Drag the pin on the map to fine-tune your storefront entrance.'
            : lang === 'te'
              ? 'మ్యాప్‌పై క్లిక్ చేసి మీ షాప్ పిన్‌ను సెట్ చేయండి.'
              : 'Click on the map, search a place, or use GPS to place your shop pin.'}
        </p>
        <button
          type="button"
          disabled={!pin || saving}
          onClick={handleSave}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 disabled:opacity-50 rounded-xl shadow-xs cursor-pointer transition-all"
        >
          <Save className="w-4 h-4" />
          {saving
            ? lang === 'te'
              ? 'సేవ్ అవుతోంది...'
              : 'Saving...'
            : lang === 'te'
              ? 'లొకేషన్ సేవ్ చేయండి'
              : 'Save Location'}
        </button>
      </div>
    </div>
  );
};
