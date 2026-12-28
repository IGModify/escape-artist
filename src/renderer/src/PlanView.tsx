import L from 'leaflet';
import { useEffect, useRef } from 'react';
import type { FloorPlan } from '@shared/gridMaps';

/** Room kept free below the picture for the view switch. */
const BAR = 46;

/** A picture of the map to look at: zoom and drag only. It isn't to scale, so nothing is placed on it. */
export function PlanView(p: { plan: FloorPlan; onError: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  const onError = useRef(p.onError);
  onError.current = p.onError;
  useEffect(() => {
    if (!el.current) return;
    const bounds = L.latLngBounds([0, 0], [p.plan.height, p.plan.width]);
    const m = L.map(el.current, { crs: L.CRS.Simple, attributionControl: false, zoomControl: false, zoomSnap: 0, minZoom: -4, maxZoom: 1, maxBounds: bounds.pad(0.3) });
    const img = new Image();
    // no-referrer: Fandom's image server answers other sites' pages with a placeholder.
    img.referrerPolicy = 'no-referrer';
    img.alt = p.plan.alt;
    // A listener, not img.onerror: Leaflet sets that one itself.
    const failed = () => onError.current();
    img.addEventListener('error', failed);
    img.src = p.plan.url;
    // Leaflet takes an element here too; its types only list the URL.
    L.imageOverlay(img as unknown as string, bounds).addTo(m);
    // Stays fitted while the window is resized, until you zoom or drag.
    let touched = false;
    const fit = () => {
      m.invalidateSize({ animate: false });
      if (!touched) m.fitBounds(bounds, { animate: false, paddingBottomRight: [0, BAR] });
    };
    const touch = () => (touched = true);
    const box = el.current;
    box.addEventListener('wheel', touch, { passive: true });
    box.addEventListener('dblclick', touch);
    m.on('dragstart', touch);
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    fit();
    return () => {
      ro.disconnect();
      box.removeEventListener('wheel', touch);
      box.removeEventListener('dblclick', touch);
      img.removeEventListener('error', failed);
      m.remove();
    };
  }, [p.plan]);
  return <div className="map" ref={el} />;
}
