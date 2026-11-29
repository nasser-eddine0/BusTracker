import api from "./axios";

export async function fetchAdminBootstrap() {
  const response = await api.get("/admin/bootstrap");
  return response.data;
}

export async function createAdminUser(payload) {
  return api.post("/admin/users", payload);
}

export async function updateAdminUser(userId, payload) {
  return api.put(`/admin/users/${userId}`, payload);
}

export async function generateAdminUserInviteLink(userId) {
  return api.post(`/admin/users/${userId}/invite-link`);
}

export async function disableAdminUser(userId) {
  return api.post(`/admin/users/${userId}/disable`);
}

export async function deleteAdminUser(userId) {
  return api.delete(`/admin/users/${userId}`);
}

export async function createAdminStudent(payload) {
  return api.post("/admin/students", payload);
}

export async function updateAdminStudent(studentId, payload) {
  return api.put(`/admin/students/${studentId}`, payload);
}

export async function deleteAdminStudent(studentId) {
  return api.delete(`/admin/students/${studentId}`);
}

export async function bulkDeleteAdminStudents(studentIds) {
  return api.post("/admin/students/bulk-delete", { studentIds });
}

export async function importPreviewStudents(rows) {
  return api.post("/admin/students/import-preview", { rows });
}

export async function parseImportHeaders(file) {
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post("/admin/students/parse-import-headers", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
}

export async function finalizeImport(temporaryFilePath, mapping) {
  return api.post("/admin/students/finalize-import", {
    temporary_file_path: temporaryFilePath,
    mapping,
  });
}

export async function createAdminBus(payload) {
  return api.post("/admin/buses", payload);
}

export async function updateAdminBus(busId, payload) {
  return api.put(`/admin/buses/${busId}`, payload);
}

export async function deleteAdminBus(busId) {
  return api.delete(`/admin/buses/${busId}`);
}

export async function bulkDeleteAdminUsers(userIds) {
  return api.post("/admin/users/bulk-delete", { userIds: userIds.map((id) => Number(id)) });
}

export async function bulkDeleteAdminBuses(busIds) {
  return api.post("/admin/buses/bulk-delete", { busIds: busIds.map((id) => Number(id)) });
}

export async function updateAssignments(studentIds, busId) {
  return api.post("/admin/assignments", {
    studentIds: studentIds.map((id) => Number(id)),
    busId: busId ? Number(busId) : null,
  });
}

export async function fetchBillingStatus() {
  const response = await api.get("/admin/billing/status");
  return response.data;
}

export async function subscribeBillingPlan(payload) {
  const response = await api.post("/admin/billing/subscribe", payload);
  return response.data;
}

export async function openBillingPortal(payload) {
  const response = await api.post("/admin/billing/portal", payload);
  return response.data;
}

export async function fetchSchoolSettings() {
  const response = await api.get("/admin/school-settings");
  return response.data;
}

export async function updateSchoolSettings(payload) {
  const response = await api.put("/admin/school-settings", payload);
  return response.data;
}

export async function exportAdminStudents() {
  const response = await api.get("/admin/students/export", { responseType: "blob" });
  return response.data;
}

export async function fetchAdminReports() {
  const response = await api.get("/admin/reports");
  return response.data;
}

export async function fetchSchoolAuditLogs(params = {}) {
  const response = await api.get("/admin/audit-logs", { params });
  return response.data;
}

export async function fetchSchoolAdmin2faStatus() {
  const response = await api.get("/admin/security/2fa");
  return response.data;
}

export async function setupSchoolAdmin2fa() {
  const response = await api.post("/admin/security/2fa/setup");
  return response.data;
}

export async function confirmSchoolAdmin2fa(code) {
  const response = await api.post("/admin/security/2fa/confirm", { code });
  return response.data;
}

export async function disableSchoolAdmin2fa(payload) {
  const response = await api.post("/admin/security/2fa/disable", payload);
  return response.data;
}

export async function initiateTripHandover(tripId, payload) {
  const response = await api.post(`/admin/trips/${tripId}/handover`, payload);
  return response.data;
}

export async function manualCompleteTripHandover(tripId, reason) {
  const response = await api.post(`/admin/trips/${tripId}/handover/manual-complete`, { reason });
  return response.data;
}

export async function cancelTripHandover(tripId) {
  const response = await api.post(`/admin/trips/${tripId}/handover/cancel`);
  return response.data;
}
