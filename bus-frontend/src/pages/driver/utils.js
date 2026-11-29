export function normalizeStudentStatus(status) {
  if (status === "ready") return "ready";
  if (status === "mounted" || status === "entered" || status === "on-board" || status === "in_bus") return "mounted";
  if (status === "dropped" || status === "dropped-off") return "dropped";
  if (status === "absent") return "absent";
  return "waiting";
}

export function buildStudentRoute(bus, pickup) {
  if (!bus || !pickup) return [];

  return [
    [bus.lat, bus.lng],
    [(bus.lat + pickup.lat) / 2 + 0.0012, (bus.lng + pickup.lng) / 2 - 0.0011],
    [pickup.lat, pickup.lng],
  ];
}

export function playAlertChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // Ignore autoplay/audio restrictions
  }
}

export function openExternalNavigation(lat, lng, provider = "waze") {
  if (lat == null || lng == null) return;
  const url =
    provider === "google_maps"
      ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
      : `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
  window.open(url, "_blank", "noopener,noreferrer");
}

export function getDistanceInKilometers(a, b) {
  if (!a || !b || a.lat == null || a.lng == null || b.lat == null || b.lng == null) {
    return null;
  }
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * sinLng * sinLng;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
