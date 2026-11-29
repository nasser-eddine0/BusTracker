import { useState } from "react";
import toast from "react-hot-toast";
import { HiPencilSquare, HiTrash, HiUserPlus } from "react-icons/hi2";
import {
  bulkDeleteAdminBuses,
  cancelTripHandover,
  createAdminBus,
  deleteAdminBus,
  initiateTripHandover,
  manualCompleteTripHandover,
  updateAdminBus,
} from "../../../api/admin";
import ActionButton from "../../../components/ui/ActionButton";
import PanelCard from "../../../components/ui/PanelCard";
import SectionHeader from "../../../components/ui/SectionHeader";
import { useLanguage } from "../../../i18n";
import { emptyBusForm } from "../constants";
import { matchesSmartSearch } from "../utils";
import BusForm from "../components/BusForm";
import ModalShell from "../components/ModalShell";

function FleetPage({ buses, drivers, students, onRefresh, setBootstrap }) {
  const { t } = useLanguage();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(emptyBusForm);
  const [editingBus, setEditingBus] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [handoverBus, setHandoverBus] = useState(null);
  const [handoverForm, setHandoverForm] = useState({
    driverId: "",
    reason: "",
    emergencyOverride: false,
    overrideReason: "",
    manualReason: "",
  });

  const filteredBuses = buses.filter((bus) =>
    matchesSmartSearch(search, [bus.name, bus.routeName, bus.plateNumber, bus.driverName])
  );

  const handleDelete = async (busId) => {
    if (!window.confirm(t("deleteConfirm"))) return;
    
    // Optimistic Update: Remove from local state immediately
    setBootstrap((prev) => {
      const newBuses = { ...prev.buses };
      delete newBuses[busId];
      return { ...prev, buses: newBuses };
    });

    try {
      await deleteAdminBus(busId);
      await onRefresh();
      toast.success(t("busDeleted"));
      setSelectedIds((prev) => prev.filter((id) => id !== busId));
    } catch (error) {
      toast.error(error?.response?.data?.message || t("saveError"));
      await onRefresh(); // Rollback
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`${t("deleteConfirm")} (${selectedIds.length})`)) return;
    try {
      await bulkDeleteAdminBuses(selectedIds);
      await onRefresh();
      toast.success(`${selectedIds.length} ${t("busDeleted")}`);
      setSelectedIds([]);
    } catch (error) {
      toast.error(error?.response?.data?.message || t("saveError"));
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredBuses.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredBuses.map((b) => b.id));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        routeName: form.routeName.trim(),
        plateNumber: form.plateNumber.trim(),
        capacity: Number(form.capacity || 24),
        driverId: form.driverId ? Number(form.driverId) : null,
        insuranceExpiresAt: form.insuranceExpiresAt || null,
        inspectionExpiresAt: form.inspectionExpiresAt || null,
      };

      if (editingBus) {
        await updateAdminBus(editingBus.id, payload);
        toast.success(t("busUpdated"));
      } else {
        await createAdminBus(payload);
        toast.success(t("busCreated"));
      }

      await onRefresh();
      setEditingBus(null);
      setShowForm(false);
      setForm(emptyBusForm);
    } catch (error) {
      toast.error(error?.response?.data?.message || t("saveError"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PanelCard className="space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader eyebrow={t("fleet")} title={t("fleetTitle")} description={t("fleetDesc")} />
          <div className="flex flex-wrap gap-3">
            <input className="app-input h-10 w-full sm:w-[260px]" placeholder={t("searchPlaceholder")} value={search} onChange={(event) => setSearch(event.target.value)} />
            <ActionButton onClick={() => { setEditingBus(null); setForm(emptyBusForm); setShowForm(true); }}>
              <HiUserPlus />
              {t("addBus")}
            </ActionButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {filteredBuses.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectAll}
              className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold text-muted transition hover:border-accent hover:text-main"
            >
              {selectedIds.length === filteredBuses.length ? t("deselectAll") : t("selectAll")}
            </button>
          )}
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={handleBulkDelete}
              className="flex items-center gap-1.5 rounded-full bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-500 transition hover:bg-red-500/20"
            >
              <HiTrash className="text-sm" />
              {t("delete")} ({selectedIds.length})
            </button>
          )}
        </div>

        <div className="space-y-3">
          {filteredBuses.map((bus) => (
            <div key={bus.id} className={`rounded-[24px] border p-4 transition ${selectedIds.includes(bus.id) ? "border-accent bg-accent/5" : "border-line bg-card-soft"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(bus.id)}
                    onChange={() => toggleSelect(bus.id)}
                    className="mt-1.5 h-4 w-4 rounded border-gray-300 accent-[#71d9cd]"
                  />
                  <div>
                    <h3 className="text-lg font-bold text-main">{bus.name}</h3>
                    <p className="mt-1 text-sm text-muted">{bus.routeName}</p>
                    <div className="mt-3 flex flex-wrap gap-3 text-sm text-muted">
                      <span>{bus.plateNumber}</span>
                      <span>{students.filter((student) => student.busId === bus.id).length}/{bus.capacity} {t("seats")}</span>
                      <span>{bus.driverName || t("withoutDriver")}</span>
                      {bus.isLocationStale ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                          GPS Stale
                        </span>
                      ) : null}
                      {bus.insuranceExpiresAt && new Date(bus.insuranceExpiresAt).getTime() < Date.now() ? (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
                          ⚠️ Assurance expirée
                        </span>
                      ) : null}
                      {bus.inspectionExpiresAt && new Date(bus.inspectionExpiresAt).getTime() < Date.now() ? (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
                          ⚠️ Visite expirée
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBus(bus);
                      setForm({
                        name: bus.name || "",
                        routeName: bus.routeName || "",
                        plateNumber: bus.plateNumber || "",
                        capacity: String(bus.capacity || 24),
                        driverId: drivers.find((driver) => driver.busId === bus.id)?.id || "",
                        insuranceExpiresAt: bus.insuranceExpiresAt || "",
                        inspectionExpiresAt: bus.inspectionExpiresAt || "",
                      });
                      setShowForm(true);
                    }}
                    className="grid h-10 w-10 place-items-center rounded-2xl border border-line bg-white text-main transition hover:border-accent hover:bg-accent-soft"
                  >
                    <HiPencilSquare className="text-lg" />
                  </button>
                  {bus.activeTripId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setHandoverBus(bus);
                        setHandoverForm({ driverId: "", reason: "", emergencyOverride: false, overrideReason: "", manualReason: "" });
                      }}
                      className={`rounded-2xl border px-3 py-2 text-xs font-bold transition ${
                        bus.activeHandover?.status === "mismatch_frozen"
                          ? "border-rose-300 bg-rose-50 text-rose-700"
                          : "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                      }`}
                    >
                      {bus.activeHandover ? `Relève (${bus.activeHandover.status})` : "Relève"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => handleDelete(bus.id)}
                    className="grid h-10 w-10 place-items-center rounded-2xl border border-line bg-white text-red-500 transition hover:border-red-400 hover:bg-red-50"
                  >
                    <HiTrash className="text-lg" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </PanelCard>

      {showForm ? (
        <ModalShell
          title={editingBus ? `${t("edit")} ${editingBus.name}` : t("addBus")}
          description={t("fleetDesc")}
          onClose={() => setShowForm(false)}
        >
          <BusForm form={form} setForm={setForm} onSubmit={handleSubmit} isSaving={isSaving} drivers={drivers} />
        </ModalShell>
      ) : null}

      {handoverBus ? (
        <ModalShell
          title={`Relève : ${handoverBus.name}`}
          description="Assigner un chauffeur de secours ou finaliser une relève en cours."
          onClose={() => setHandoverBus(null)}
        >
          {handoverBus.activeHandover ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <p className="font-bold">Statut : {handoverBus.activeHandover.status}</p>
                <p className="mt-1">Chauffeur de secours : {handoverBus.activeHandover.toDriverName}</p>
                <p className="mt-1">Motif : {handoverBus.activeHandover.reason}</p>
                {handoverBus.activeHandover.unaccountedStudentIds?.length > 0 ? (
                  <p className="mt-2 font-extrabold text-rose-700">
                    ⚠️ Élèves non comptabilisés : {handoverBus.activeHandover.unaccountedStudentIds
                      .map((id) => students.find((s) => s.id === id)?.name || `#${id}`)
                      .join(", ")}
                  </p>
                ) : null}
              </div>
              <textarea
                rows={2}
                value={handoverForm.manualReason}
                onChange={(e) => setHandoverForm((prev) => ({ ...prev, manualReason: e.target.value }))}
                placeholder="Motif écrit pour finalisation manuelle..."
                className="app-input"
              />
              <div className="flex flex-wrap justify-end gap-2">
                <ActionButton
                  type="button"
                  variant="danger"
                  disabled={isSaving}
                  onClick={async () => {
                    setIsSaving(true);
                    try {
                      await cancelTripHandover(handoverBus.activeTripId);
                      toast.success("Relève annulée.");
                      setHandoverBus(null);
                      await onRefresh();
                    } catch (err) {
                      toast.error(err?.response?.data?.message || t("saveError"));
                    } finally {
                      setIsSaving(false);
                    }
                  }}
                >
                  Annuler relève
                </ActionButton>
                <ActionButton
                  type="button"
                  disabled={isSaving || !handoverForm.manualReason.trim()}
                  onClick={async () => {
                    setIsSaving(true);
                    try {
                      await manualCompleteTripHandover(handoverBus.activeTripId, handoverForm.manualReason.trim());
                      toast.success("Relève complétée manuellement.");
                      setHandoverBus(null);
                      await onRefresh();
                    } catch (err) {
                      toast.error(err?.response?.data?.message || t("saveError"));
                    } finally {
                      setIsSaving(false);
                    }
                  }}
                >
                  Compléter manuellement
                </ActionButton>
              </div>
            </div>
          ) : (
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setIsSaving(true);
                try {
                  await initiateTripHandover(handoverBus.activeTripId, {
                    driverId: Number(handoverForm.driverId),
                    reason: handoverForm.reason.trim(),
                    emergencyOverride: handoverForm.emergencyOverride,
                    overrideReason: handoverForm.overrideReason.trim() || undefined,
                  });
                  toast.success("Chauffeur de secours assigné (pending).");
                  setHandoverBus(null);
                  await onRefresh();
                } catch (err) {
                  toast.error(err?.response?.data?.message || t("saveError"));
                } finally {
                  setIsSaving(false);
                }
              }}
            >
              <select
                required
                className="app-input"
                value={handoverForm.driverId}
                onChange={(e) => setHandoverForm((prev) => ({ ...prev, driverId: e.target.value }))}
              >
                <option value="">Sélectionner un chauffeur de secours</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.licenseExpiresAt && new Date(d.licenseExpiresAt) < new Date() ? "(Permis expiré)" : ""}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                required
                value={handoverForm.reason}
                onChange={(e) => setHandoverForm((prev) => ({ ...prev, reason: e.target.value }))}
                placeholder="Motif de la relève (panne, urgence...)"
                className="app-input"
              />
              <label className="flex items-center gap-2 text-xs font-bold text-amber-800">
                <input
                  type="checkbox"
                  checked={handoverForm.emergencyOverride}
                  onChange={(e) => setHandoverForm((prev) => ({ ...prev, emergencyOverride: e.target.checked }))}
                />
                Emergency Override (si permis expiré)
              </label>
              {handoverForm.emergencyOverride ? (
                <input
                  required
                  className="app-input"
                  value={handoverForm.overrideReason}
                  onChange={(e) => setHandoverForm((prev) => ({ ...prev, overrideReason: e.target.value }))}
                  placeholder="Justification écrite obligatoire pour l'audit"
                />
              ) : null}
              <div className="flex justify-end">
                <ActionButton type="submit" disabled={isSaving}>
                  Assigner (pending)
                </ActionButton>
              </div>
            </form>
          )}
        </ModalShell>
      ) : null}
    </div>
  );
}

export default FleetPage;
