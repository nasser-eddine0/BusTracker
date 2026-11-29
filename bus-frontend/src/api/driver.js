import api from "./axios";

export async function fetchDriverDashboard() {
  const response = await api.get("/driver/dashboard");
  return response.data;
}

export async function fetchDriverNotifications() {
  const response = await api.get("/driver/notifications");
  return response.data.notifications || [];
}

export async function startDriverTrip(busId, payload = {}) {
  const response = await api.post("/driver/trip/start", {
    busId: Number(busId),
    type: payload.type || "aller",
  });

  return response.data;
}

export async function finalizeDriverTrip(tripId, payload) {
  const response = await api.post(`/trips/${tripId}/finalize`, payload);
  return response.data;
}

export async function updateDriverStudentStatus(studentId, payload) {
  const response = await api.post(`/driver/students/${studentId}/status`, {
    busId: Number(payload.busId),
    status: payload.status,
  });

  return response.data;
}

export async function pingDriverLocation(tripId, latitude, longitude, currentTargetId) {
  const capturedAt = new Date().toISOString();
  const idempotencyKey = `${tripId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const response = await api.post("/driver/trip/ping-location", {
    tripId: Number(tripId),
    latitude,
    longitude,
    currentTargetId: currentTargetId ? Number(currentTargetId) : null,
    capturedAt,
    idempotencyKey,
  });

  return response.data;
}

export async function reportDriverIncident(tripId, payload) {
  const response = await api.post("/driver/trip/report-incident", {
    tripId: Number(tripId),
    kind: payload.kind,
    severity: payload.severity,
    reason: payload.reason,
  });

  return response.data;
}

export async function nudgeParent(tripId, studentId) {
  const response = await api.post("/driver/trip/nudge-parent", {
    tripId: Number(tripId),
    studentId: Number(studentId),
  });

  return response.data;
}

export async function markDriverNotificationsRead() {
  const response = await api.post("/driver/notifications/mark-read");
  return response.data;
}

export async function confirmDriverHandover(handoverId, payload) {
  const response = await api.post(`/driver/handovers/${handoverId}/confirm`, payload);
  return response.data;
}

export async function requestDriverBackup(tripId, reason) {
  const response = await api.post("/driver/trip/request-backup", {
    tripId: Number(tripId),
    reason,
  });
  return response.data;
}
