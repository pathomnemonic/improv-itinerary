// "Point me to my stay": an arrow that turns as the phone does, with the
// distance in words. Needs a location fix; the arrow also needs a compass, and
// without one the words still say which way. Nothing is stored or sent.
import { bearingDeg, pointHomeLine, pointingAt, relativeArrow, unwrapAngle, type Point } from '../core/bearing';

export function mountPointHome(host: HTMLElement, stay: { name: string; coords: Point } | null): void {
  if (!stay || typeof navigator === 'undefined' || !navigator.geolocation) {
    host.replaceChildren();
    return;
  }
  const wrap = document.createElement('div');
  wrap.className = 'point-home';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-secondary point-home__go';
  btn.textContent = 'Point me to ' + stay.name;
  const out = document.createElement('p');
  out.className = 'point-home__line';
  out.setAttribute('aria-live', 'polite');
  const arrow = document.createElement('span');
  arrow.className = 'point-home__arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.hidden = true;
  wrap.append(btn, arrow, out);
  host.replaceChildren(wrap);

  let watch: number | null = null;
  let here: Point | null = null;
  let heading: number | null = null;
  let needle = 0;
  let aligned = false;
  const draw = (): void => {
    if (!here) return;
    out.textContent = pointHomeLine(here, stay.coords, stay.name);
    if (heading !== null) {
      arrow.hidden = false;
      const rel = relativeArrow(bearingDeg(here, stay.coords), heading);
      needle = unwrapAngle(needle, rel);
      arrow.style.setProperty('--needle', needle + 'deg');
      const now = pointingAt(aligned, rel);
      if (now && !aligned) void import('../services/haptics-capacitor').then((m) => m.playHaptic('tick')).catch(() => undefined);
      aligned = now;
      arrow.classList.toggle('point-home__arrow--on', now);
    }
  };
  const onOrient = (e: Event): void => {
    const o = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
    const h = typeof o.webkitCompassHeading === 'number' ? o.webkitCompassHeading : o.alpha != null ? (360 - o.alpha) % 360 : null;
    if (h !== null) {
      heading = h;
      draw();
    }
  };
  const stop = (): void => {
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    watch = null;
    window.removeEventListener('deviceorientationabsolute', onOrient);
    window.removeEventListener('deviceorientation', onOrient);
    btn.textContent = 'Point me to ' + stay.name;
  };
  btn.addEventListener('click', () => {
    if (watch !== null) {
      stop();
      return;
    }
    const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    const ask = typeof D?.requestPermission === 'function' ? D.requestPermission().catch(() => 'denied') : Promise.resolve('granted');
    void ask.then((r) => {
      if (r === 'granted') {
        window.addEventListener('deviceorientationabsolute', onOrient);
        window.addEventListener('deviceorientation', onOrient);
      }
    });
    out.textContent = 'Finding you...';
    btn.textContent = 'Stop';
    // Point me to my stay needs a precise fix to give a meaningful
    // direction and distance, so enableHighAccuracy is true. The
    // runtime permission for fine location is handled by the
    // CapacitorLocateService before this view ever mounts; here we
    // use the browser geolocation API directly (watchPosition) which
    // will use whatever accuracy the granted permission allows.
    watch = navigator.geolocation.watchPosition(
      (p) => {
        here = { lat: p.coords.latitude, lng: p.coords.longitude };
        draw();
      },
      () => {
        out.textContent = 'Location is off for this app, so it cannot say which way. You can still open the address in Maps.';
        stop();
      },
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
  });
}
