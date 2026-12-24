'use client';
// Leaflet touches `window`, so this module is only ever loaded via next/dynamic({ ssr: false }).
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useMemo, useState } from 'react';
import { MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { BATHING_BOUNDS } from '@/lib/bathing';
import { CONFLUENCE } from '@/lib/geo';
import type { Status } from '@/lib/quality';
import type { BathingSite, Station } from '@/lib/types';

export interface MapStation {
  station: Station;
  status: Status;
  stale: boolean;
}

export interface MapBathingSite {
  site: BathingSite;
  status: Status;
}

const GLYPH: Record<Status, string> = { safe: '✓', caution: '!', danger: '✕', unknown: '?' };
/** Below this zoom (a whole region in view) pins shrink, so dozens of them don't wall off the map. */
const SMALL_BELOW_ZOOM = 11;
const iconCache = new Map<string, L.DivIcon>();
function pinIcon(status: Status, stale: boolean, selected: boolean, small: boolean) {
  const key = `${status}-${stale}-${selected}-${small}`;
  if (!iconCache.has(key)) {
    const size = small ? 18 : 26;
    iconCache.set(key, L.divIcon({
      className: '',
      html: `<div class="nw-pin nw-pin--${status}${small ? ' nw-pin--small' : ''}${stale ? ' nw-pin--stale' : ''}${selected ? ' nw-pin--selected' : ''}">${GLYPH[status]}</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    }));
  }
  return iconCache.get(key)!;
}

/**
 * Bathing sites are square signs whose tip points at the place, so they differ from the round station
 * pins by shape and both stay clickable where a station and a bathing site share the same bridge.
 */
const signCache = new Map<string, L.DivIcon>();
function signIcon(status: Status, selected: boolean, small: boolean) {
  const key = `${status}-${selected}-${small}`;
  if (!signCache.has(key)) {
    const size = small ? 18 : 26;
    signCache.set(key, L.divIcon({
      className: '',
      html: `<div class="nw-pin nw-pin--site nw-pin--${status}${small ? ' nw-pin--small' : ''}${selected ? ' nw-pin--selected' : ''}">${GLYPH[status]}</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size + 8],
    }));
  }
  return signCache.get(key)!;
}

const confluenceIcon = L.divIcon({
  className: '',
  html: `<div class="nw-confluence">◆ ${CONFLUENCE.label}</div>`,
  iconSize: [0, 0],
  iconAnchor: [-10, 6],
});

// "You are here" dot; colors come from the theme tokens (.nw-userpos in globals.css).
const userPosIcon = L.divIcon({ className: '', html: '<div class="nw-userpos"></div>', iconSize: [16, 16], iconAnchor: [8, 8] });

export type FlyTarget =
  | { kind: 'bounds'; bounds: [[number, number], [number, number]] }
  | { kind: 'point'; lat: number; lng: number; zoom?: number };

/** Room for the search box and filters above, so no pin hides behind them. */
const BOUNDS_PADDING = { paddingTopLeft: [16, 130] as [number, number], paddingBottomRight: [16, 24] as [number, number] };

function Controller({ target, onMapClick, onZoom }: { target: FlyTarget | null; onMapClick: () => void; onZoom: (z: number) => void }) {
  const map = useMap();
  // The opening zoom depends on the screen size, so the map reports it once it is ready.
  useEffect(() => onZoom(map.getZoom()), [map, onZoom]);
  useEffect(() => {
    if (!target) return;
    if (target.kind === 'bounds') map.flyToBounds(target.bounds, { duration: 0.8, ...BOUNDS_PADDING });
    else map.flyTo([target.lat, target.lng], target.zoom ?? Math.max(map.getZoom(), 12), { duration: 0.8 });
  }, [map, target]);
  useMapEvents({ click: onMapClick, zoomend: () => onZoom(map.getZoom()) });
  return null;
}

export default function StreamMap({
  items,
  sites,
  selectedId,
  onSelect,
  flyTo,
  userPos,
  layer = 'street',
}: {
  items: MapStation[];
  sites: MapBathingSite[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  flyTo: FlyTarget | null;
  userPos: { lat: number; lng: number } | null;
  layer?: 'street' | 'satellite';
}) {
  // Draw danger last so red pins sit on top of green ones.
  const ordered = useMemo(() => {
    const rank: Record<Status, number> = { unknown: 0, safe: 1, caution: 2, danger: 3 };
    return [...items].sort((a, b) => Number(!a.stale) - Number(!b.stale) || rank[a.status] - rank[b.status]);
  }, [items]);
  const [zoom, setZoom] = useState(SMALL_BELOW_ZOOM - 1);
  const small = zoom < SMALL_BELOW_ZOOM;

  return (
    <MapContainer
      bounds={BATHING_BOUNDS}
      boundsOptions={BOUNDS_PADDING}
      zoomSnap={0.5}
      minZoom={7}
      maxZoom={17}
      zoomControl={false}
      className={`h-full w-full ${layer === 'street' ? 'nw-street' : ''}`}
      attributionControl
    >
      {layer === 'satellite' ? (
        <TileLayer
          key="sat"
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
          attribution="Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics"
          maxNativeZoom={17}
        />
      ) : (
        <TileLayer
          key="osm"
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          maxNativeZoom={19}
        />
      )}
      <Controller target={flyTo} onMapClick={() => onSelect(null)} onZoom={setZoom} />
      {!small && <Marker position={[CONFLUENCE.lat, CONFLUENCE.lng]} icon={confluenceIcon} interactive={false} />}
      {userPos && (
        <Marker
          position={[userPos.lat, userPos.lng]}
          icon={userPosIcon}
          interactive={false}
        />
      )}
      {ordered.map(({ station, status, stale }) => (
        <Marker
          key={station.id}
          position={[station.lat, station.lng]}
          icon={pinIcon(status, stale, station.id === selectedId, small && station.id !== selectedId)}
          zIndexOffset={station.id === selectedId ? 1000 : 0}
          eventHandlers={{ click: () => onSelect(station.id) }}
          keyboard
          title={`${station.stream} — ${station.name}`}
        >
          <Tooltip direction="top" offset={[0, small ? -10 : -14]} className="nw-tip">
            {station.stream} · {station.name}
          </Tooltip>
        </Marker>
      ))}
      {sites.map(({ site, status }) => {
        const selected = site.id === selectedId;
        return (
          <Marker
            key={site.id}
            position={[site.lat, site.lng]}
            icon={signIcon(status, selected, small && !selected)}
            zIndexOffset={selected ? 1000 : 0}
            eventHandlers={{ click: () => onSelect(site.id) }}
            keyboard
            title={`אתר רחצה: ${site.stream} — ${site.name}`}
          >
            <Tooltip direction="top" offset={[0, small ? -26 : -34]} className="nw-tip">
              {site.stream} · {site.name}
            </Tooltip>
          </Marker>
        );
      })}
    </MapContainer>
  );
}
