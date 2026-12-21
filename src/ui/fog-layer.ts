// Fog layer: a Leaflet canvas overlay that draws the fog of war
// band on the day map. Fills the viewport with semi-transparent
// fog and clears the explored band.
//
// Follows the day map's existing layer patterns: the mount receives
// the Leaflet L namespace and the map instance, draws on a canvas
// pane, and exposes update/destroy.

import {
  latlngToCell, cellFromKey, decodeCells,
  BAND_HALF_WIDTH_CELLS, CELLS_PER_EDGE, FOG_ZOOM,
  ACTUAL_CELL_SIZE_M,
} from '../core/fog-grid';

export interface FogLayerHandle {
  /** Update the fog with new cell data. */
  update(cellsEncoded: string): void;
  /** Remove the layer from the map. */
  destroy(): void;
}

/** The fog colour: dark blue-grey at alpha 0.70 (section 9). */
const FOG_COLOR = 'rgba(30, 40, 55, 0.70)';

/** Render resolution factor: 1/3 to 1/2 of full resolution.
 *  The upscale softens the edge. */
const RENDER_SCALE = 0.4;

export function mountFogLayer(
  L: typeof import('leaflet'),
  map: import('leaflet').Map,
  cellsEncoded: string,
): FogLayerHandle {
  let currentCells = cellsEncoded;
  let canvasEl: HTMLCanvasElement | null = null;
  let layerHandle: import('leaflet').Layer | null = null;

  // Create a custom canvas overlay using L.Layer
  const FogOverlay = L.Layer.extend({
    onAdd(this: { _map: import('leaflet').Map }, mapInstance: import('leaflet').Map) {
      this._map = mapInstance;
      canvasEl = document.createElement('canvas');
      canvasEl.className = 'fog-canvas';
      canvasEl.style.position = 'absolute';
      canvasEl.style.top = '0';
      canvasEl.style.left = '0';
      canvasEl.style.pointerEvents = 'none';
      canvasEl.style.zIndex = '400'; // Above tiles, below markers
      canvasEl.style.imageRendering = 'auto'; // Let upscale smooth

      const pane = mapInstance.getPane('overlayPane');
      if (pane) pane.appendChild(canvasEl);

      mapInstance.on('moveend zoomend resize', redraw);
      redraw();
    },

    onRemove(this: { _map: import('leaflet').Map }, mapInstance: import('leaflet').Map) {
      mapInstance.off('moveend zoomend resize', redraw);
      if (canvasEl && canvasEl.parentNode) {
        canvasEl.parentNode.removeChild(canvasEl);
      }
      canvasEl = null;
    },
  });

  function redraw(): void {
    if (!canvasEl || !map) return;

    const size = map.getSize();
    const renderW = Math.round(size.x * RENDER_SCALE);
    const renderH = Math.round(size.y * RENDER_SCALE);

    canvasEl.width = renderW;
    canvasEl.height = renderH;
    canvasEl.style.width = size.x + 'px';
    canvasEl.style.height = size.y + 'px';

    // Position the canvas to match the map's pixel origin
    const topLeft = map.containerPointToLayerPoint([0, 0]);
    canvasEl.style.transform = 'translate(' + Math.round(topLeft.x) + 'px,' + Math.round(topLeft.y) + 'px)';

    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;

    // Fill with fog
    ctx.fillStyle = FOG_COLOR;
    ctx.fillRect(0, 0, renderW, renderH);

    // Clear explored cells
    const cells = decodeCells(currentCells);
    if (cells.size === 0) return;

    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(255, 255, 255, 1)';

    const bounds = map.getBounds();
    const zoom = map.getZoom();

    for (const key of cells) {
      const { cx, cy } = cellFromKey(key);

      // Convert cell back to lat/lng
      const totalCells = Math.pow(2, FOG_ZOOM) * CELLS_PER_EDGE;
      const lng = (cx / totalCells) * 360 - 180;
      const n = Math.PI - (2 * Math.PI * cy) / totalCells;
      const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));

      // Check if cell is in view
      if (lat < bounds.getSouth() - 0.01 || lat > bounds.getNorth() + 0.01) continue;
      if (lng < bounds.getWest() - 0.01 || lng > bounds.getEast() + 0.01) continue;

      // Convert to canvas pixel
      const point = map.latLngToContainerPoint([lat, lng]);
      const px = Math.round(point.x * RENDER_SCALE);
      const py = Math.round(point.y * RENDER_SCALE);

      // Cell size in pixels at current zoom
      const cellSizePx = Math.max(1, Math.round(
        (ACTUAL_CELL_SIZE_M / metersPerPixel(lat, zoom)) * RENDER_SCALE,
      ));

      ctx.fillRect(px - Math.floor(cellSizePx / 2), py - Math.floor(cellSizePx / 2), cellSizePx, cellSizePx);
    }

    ctx.globalCompositeOperation = 'source-over';
  }

  layerHandle = new (FogOverlay as unknown as new () => import('leaflet').Layer)();
  layerHandle.addTo(map);

  return {
    update(cellsEncoded: string) {
      currentCells = cellsEncoded;
      // The day map rebuilds its vector layer group on every render,
      // which appends fresh SVG above this canvas in the overlay
      // pane. Re append the canvas so the fog stays on top, with the
      // track polyline reading through the cleared band only.
      if (canvasEl && canvasEl.parentNode) {
        canvasEl.parentNode.appendChild(canvasEl);
      }
      redraw();
    },
    destroy() {
      if (layerHandle) {
        map.removeLayer(layerHandle);
        layerHandle = null;
      }
    },
  };
}

/** Approximate metres per pixel at a given latitude and zoom level. */
function metersPerPixel(lat: number, zoom: number): number {
  return (40075016.686 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom + 8);
}
