import { useEffect, useState } from 'react';
import {
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
// Leaflet's stylesheet, imported here rather than from a <link> in index.html.
//
// It used to be a render-blocking <link> in the document head, which meant every
// page - sign-in, menu, orders, theme builder - waited on it, and fetched it from
// a third-party CDN, even though only four pages draw a map. Now it travels with
// this module, and Vite emits it into the lazily-imported chunk: a page without a
// map never requests it, and a page with one has the styles applied by the time
// the component renders.
import 'leaflet/dist/leaflet.css';
import { MAP } from '../../utils/constants';

/**
 * Leaflet's default marker PNGs break under Vite, so every pin is drawn with
 * an inline divIcon instead - no image files to import.
 *
 * To use the artwork in src/assets/icons (customer-pin.png / rider-bike.png)
 * later, import the file and swap `html` for `<img src={...} />`:
 *
 *   import customerPin from '../../assets/icons/customer-pin.png';
 *   L.divIcon({ className: 'map-pin', html: `<img src="${customerPin}" alt="" />` })
 */
export const pinIcon = (variant = 'customer') =>
  L.divIcon({
    className: `map-pin map-pin--${variant}`,
    html: '<i></i>',
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -28],
  });

/** Turns a map click into the lat/lng the parent cares about. */
function ClickToPick({ onPick }) {
  useMapEvents({
    click(event) {
      onPick(event.latlng);
    },
  });
  return null;
}

/** Moves the view only when the "use my location" button is pressed. */
function FlyTo({ target }) {
  const map = useMap();

  useEffect(() => {
    if (!target) return;
    map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 16));
  }, [target, map]);

  return null;
}

export default function AddressPickerMap({ value, onChange, height = 340 }) {
  const [status, setStatus] = useState('');
  const [flyTarget, setFlyTarget] = useState(null);

  const hasPoint = Number.isFinite(value?.lat) && Number.isFinite(value?.lng);
  const position = hasPoint ? [value.lat, value.lng] : MAP.DEFAULT_CENTER;

  const pick = (latlng) => {
    setFlyTarget(null);
    onChange?.({
      lat: Number(latlng.lat.toFixed(6)),
      lng: Number(latlng.lng.toFixed(6)),
      source: 'map',
    });
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setStatus('This browser cannot read your location.');
      return;
    }

    // Browsers only expose geolocation in secure contexts. Render serves HTTPS,
    // but a deployment opened through an HTTP/custom URL can still look like a
    // permissions problem even when the user granted access on the HTTPS site.
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setStatus('Location requires a secure HTTPS connection. Open the HTTPS site and try again.');
      return;
    }

    setStatus('Finding you…');

    const acceptPosition = (result) => {
      const point = {
        lat: Number(result.coords.latitude.toFixed(6)),
        lng: Number(result.coords.longitude.toFixed(6)),
        source: 'gps',
      };
      setFlyTarget(point);
      setStatus('Location found — drag the pin to fine-tune it.');
      onChange?.(point);
    };

    const showLocationError = (error) => {
      if (error?.code === 1) {
        setStatus(
          'The browser blocked location access for this site. Check this site’s location permission, then try again or drag the pin.',
        );
      } else if (error?.code === 2) {
        setStatus(
          'Your device could not determine your location. Turn on device location services or drag the pin.',
        );
      } else if (error?.code === 3) {
        setStatus(
          'Finding your location took too long. Check device location services and try again, or drag the pin.',
        );
      } else {
        setStatus('Could not get your location. Try again or drag the pin to your drop-off point.');
      }
    };

    // Start with the quicker network-assisted fix. If the browser cannot find
    // one, retry with GPS before asking the customer to place the pin manually.
    navigator.geolocation.getCurrentPosition(
      acceptPosition,
      (error) => {
        if (error?.code !== 2 && error?.code !== 3) {
          showLocationError(error);
          return;
        }
        setStatus('Trying GPS for your location…');
        navigator.geolocation.getCurrentPosition(
          acceptPosition,
          showLocationError,
          { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 },
        );
      },
      { enableHighAccuracy: false, timeout: 20000, maximumAge: 30000 },
    );
  };

  return (
    <div className="map-wrap">
      <MapContainer
        center={position}
        zoom={hasPoint ? 16 : MAP.DEFAULT_ZOOM}
        style={{ height }}
        scrollWheelZoom
      >
        <TileLayer url={MAP.TILE_URL} attribution={MAP.ATTRIBUTION} />

        <Marker
          position={position}
          icon={pinIcon('customer')}
          draggable
          eventHandlers={{
            dragend: (event) => pick(event.target.getLatLng()),
          }}
        />

        <ClickToPick onPick={pick} />
        <FlyTo target={flyTarget} />
      </MapContainer>

      <div className="map-tools">
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={useMyLocation}
        >
           Use my current location
        </button>
        <span className="map-hint">
          Tap the map or drag the pin to set the drop-off point.
        </span>
      </div>

      {status ? <p className="map-status">{status}</p> : null}

      <p className="map-coords">
        {hasPoint
          ? `${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}`
          : 'No point selected yet'}
      </p>
    </div>
  );
}
