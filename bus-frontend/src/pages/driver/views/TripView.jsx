import { useEffect, useState } from "react";
import { HiCheckCircle, HiHome, HiLocationMarker, HiXCircle } from "react-icons/hi";
import { HiBell, HiChevronLeft, HiChevronRight, HiClock, HiMapPin, HiShieldCheck } from "react-icons/hi2";
import { useLanguage } from "../../../i18n";
import DriverMapPanel from "../components/DriverMapPanel";
import { openExternalNavigation } from "../utils";

const STATUS_BADGE = {
  waiting: { label: "waiting", bg: "bg-sky-100", text: "text-sky-700", icon: HiClock },
  ready: { label: "ready", bg: "bg-teal-100", text: "text-teal-700", icon: HiCheckCircle },
  mounted: { label: "mounted", bg: "bg-emerald-100", text: "text-emerald-700", icon: HiCheckCircle },
  in_bus: { label: "mounted", bg: "bg-emerald-100", text: "text-emerald-700", icon: HiCheckCircle },
  absent: { label: "absentLabel", bg: "bg-rose-100", text: "text-rose-600", icon: HiXCircle },
  dropped: { label: "dropped", bg: "bg-accent-soft", text: "text-accent", icon: HiCheckCircle },
};

function getExpiryWarnings(bus) {
  if (!bus) return [];
  const warnings = [];
  const now = Date.now();
  const soonMs = 30 * 24 * 60 * 60 * 1000;
  const checks = [
    { key: "driverLicenseExpiresAt", label: "Permis de conduire" },
    { key: "insuranceExpiresAt", label: "Assurance bus" },
    { key: "inspectionExpiresAt", label: "Visite technique" },
  ];
  for (const item of checks) {
    const val = bus[item.key];
    if (!val) continue;
    const diff = new Date(val).getTime() - now;
    if (diff < 0) warnings.push(`${item.label} expiré(e) (${val})`);
    else if (diff <= soonMs) warnings.push(`${item.label} expire bientôt (${val})`);
  }
  return warnings;
}

function TripView({
  t,
  busLive,
  routeStudents,
  waitingCount,
  mountedCount,
  absentCount,
  tripBusy,
  tripStarted,
  tripCompleted,
  currentStudent,
  handleStartTrip,
  handleDrop,
  handleStudentAction,
  handleSelectStudent,
  handleNudgeParent,
  handleReportIncident,
  distanceToTarget,
  statusText,
  bus,
  pendingHandover,
  driverName,
  handleConfirmHandover,
  handleRequestBackup,
  navProvider = "waze",
  onOpenStudents,
}) {
  // panelCollapsed toggles the left operational drawer in split-view
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [emptyBusConfirmed, setEmptyBusConfirmed] = useState(false);
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [incidentKind, setIncidentKind] = useState("delayed");
  const [incidentSeverity, setIncidentSeverity] = useState("medium");
  const [incidentReason, setIncidentReason] = useState("");
  const [mismatchMode, setMismatchMode] = useState(false);
  const [checkedIds, setCheckedIds] = useState([]);
  const [extraCount, setExtraCount] = useState(0);
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const [gpsPermission, setGpsPermission] = useState("unknown");
  const expiryWarnings = getExpiryWarnings(bus);

  useEffect(() => {
    if (!pendingHandover) return undefined;
    if (typeof navigator === "undefined" || !navigator.permissions?.query) return undefined;
    let active = true;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((status) => {
        if (!active) return;
        setGpsPermission(status.state);
        status.onchange = () => {
          if (active) setGpsPermission(status.state);
        };
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pendingHandover]);

  const requestGpsPermission = () => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsPermission("unsupported");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => setGpsPermission("granted"),
      () => setGpsPermission("denied"),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  if (pendingHandover) {
    const expectedList = pendingHandover.expectedStudents || [];
    return (
      <div className="grid min-h-[calc(100vh-120px)] place-items-center" dir={isAr ? "rtl" : "ltr"}>
        <div className="w-full max-w-md space-y-4 rounded-[28px] border border-amber-200 bg-white p-6 shadow-[var(--shadow-panel)]">
          <div className={`rounded-2xl bg-amber-50 p-4 ${isAr ? "text-right" : "text-left"}`}>
            <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
              {isAr ? "تم تكليفك باستلام رحلة" : "Relève de trajet assignée"}
            </p>
            <h2 className="mt-1 text-xl font-extrabold text-main">{driverName || t("driver")}</h2>
            <p className="mt-1 text-sm text-muted">
              {pendingHandover.busName} • {pendingHandover.routeName} ({pendingHandover.tripType})
            </p>
            <p className="mt-2 text-xs font-semibold text-amber-900">
              {isAr ? "السبب:" : "Motif :"} {pendingHandover.reason}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-card-soft p-4 text-center">
            <p className="text-sm font-extrabold text-main">
              {isAr
                ? `النظام يسجل ${pendingHandover.expectedMountedCount} أطفال على متن الحافلة`
                : `Le système enregistre ${pendingHandover.expectedMountedCount} enfant(s) à bord`}
            </p>
            <p className="mt-1 text-xs text-muted">
              {isAr
                ? "قم بعدّ الأطفال فعلياً داخل حافلتك قبل تأكيد الاستلام."
                : "Comptez les enfants dans votre véhicule avant de confirmer la relève."}
            </p>
          </div>

          <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs ${
            gpsPermission === "granted"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : gpsPermission === "denied"
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : "border-sky-200 bg-sky-50 text-sky-800"
          }`}>
            <span className="font-bold">
              {gpsPermission === "granted"
                ? (isAr ? "✓ إذن الموقع (GPS) مفعّل" : "✓ Permission GPS activée")
                : gpsPermission === "denied"
                  ? (isAr ? "⚠️ إذن الموقع مرفوض — فعّله من إعدادات المتصفح" : "⚠️ GPS refusé — autorisez-le dans le navigateur")
                  : (isAr ? "📍 تأكد من تفعيل إذن الموقع قبل الاستلام" : "📍 Activez le GPS avant de confirmer")}
            </span>
            {gpsPermission !== "granted" ? (
              <button
                type="button"
                onClick={requestGpsPermission}
                className="rounded-xl bg-white px-3 py-1 font-extrabold text-main shadow-sm hover:bg-slate-50"
              >
                {isAr ? "تفعيل GPS الآن" : "Activer GPS"}
              </button>
            ) : null}
          </div>

          {!mismatchMode ? (
            <div className="grid gap-3">
              <button
                type="button"
                disabled={tripBusy}
                onClick={() =>
                  handleConfirmHandover?.({
                    confirmedStudentIds: expectedList.map((s) => Number(s.id)),
                    extraCount: 0,
                  })
                }
                className="h-14 w-full rounded-[18px] bg-emerald-500 text-sm font-extrabold text-white shadow-lg transition hover:bg-emerald-400 disabled:opacity-60"
              >
                {isAr
                  ? `✓ تأكيد: ${pendingHandover.expectedMountedCount} أطفال`
                  : `✓ Confirmer : ${pendingHandover.expectedMountedCount} enfant(s)`}
              </button>
              <button
                type="button"
                disabled={tripBusy}
                onClick={() => {
                  setCheckedIds(expectedList.map((s) => String(s.id)));
                  setExtraCount(0);
                  setMismatchMode(true);
                }}
                className="h-12 w-full rounded-[18px] border border-amber-300 bg-amber-50 text-sm font-bold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60"
              >
                {isAr ? "العدد مختلف" : "Le nombre est différent"}
              </button>
            </div>
          ) : (
            <div className={`space-y-3 ${isAr ? "text-right" : "text-left"}`}>
              <p className="text-xs font-bold text-main">
                {isAr ? "حدد أسماء الأطفال الموجودين معك:" : "Cochez les enfants présents avec vous :"}
              </p>
              <div className="max-h-56 space-y-2 overflow-y-auto rounded-2xl border border-line p-3">
                {expectedList.map((s) => {
                  const sid = String(s.id);
                  const checked = checkedIds.includes(sid);
                  return (
                    <label key={sid} className="flex items-center gap-2 text-sm font-semibold text-main">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setCheckedIds((prev) =>
                            prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]
                          )
                        }
                      />
                      <span>{s.name}</span>
                    </label>
                  );
                })}
              </div>
              <label className="block text-xs font-bold text-muted">
                {isAr
                  ? `أطفال إضافيون غير مدرجين (إذا كان العدد > ${pendingHandover.expectedMountedCount}):`
                  : `Enfants supplémentaires non listés (si > ${pendingHandover.expectedMountedCount}) :`}
                <input
                  type="number"
                  min={0}
                  value={extraCount}
                  onChange={(e) => setExtraCount(Math.max(0, Number(e.target.value) || 0))}
                  className="app-input mt-1"
                />
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={tripBusy}
                  onClick={() =>
                    handleConfirmHandover?.({
                      confirmedStudentIds: checkedIds.map((id) => Number(id)),
                      extraCount,
                    })
                  }
                  className="h-12 flex-1 rounded-2xl bg-amber-500 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
                >
                  {isAr ? "إبلاغ الإدارة بالاختلاف" : "Signaler l'écart à l'école"}
                </button>
                <button
                  type="button"
                  onClick={() => setMismatchMode(false)}
                  className="h-12 rounded-2xl border border-line px-4 text-xs font-bold text-muted"
                >
                  {isAr ? "رجوع" : "Retour"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const submitIncident = async (event) => {
    event.preventDefault();
    if (!handleReportIncident) return;
    const ok = await handleReportIncident({
      kind: incidentKind,
      severity: incidentSeverity,
      reason: incidentReason,
    });
    if (ok) {
      setIncidentReason("");
      setIncidentOpen(false);
    }
  };

  /* ── Phase 1: Pre-trip — "Ready to start" screen ── */
  if (!tripStarted) {
    return (
      <div className="grid min-h-[calc(100vh-120px)] place-items-center">
        <div className="w-full max-w-md rounded-[28px] border border-line bg-white p-7 text-center shadow-[var(--shadow-panel)]">
          {expiryWarnings.length > 0 ? (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-xs font-semibold text-amber-800">
              {expiryWarnings.map((w) => (
                <p key={w}>⚠️ {w}</p>
              ))}
            </div>
          ) : null}
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-accent-soft">
            <HiHome className="text-3xl text-accent" />
          </div>
          <h1 className="mt-5 text-2xl font-extrabold text-main">{t("readyToStart")}</h1>
          <p className="mt-2 text-sm text-muted">
            {t("bus")}: {busLive?.name || t("notAssigned")} • {routeStudents.length} {t("studentsLabel")}
          </p>
          <div className="mt-5 grid grid-cols-3 gap-3">
            <div className="rounded-[16px] bg-card-soft p-3">
              <p className="text-xs text-muted">{t("waiting")}</p>
              <p className="mt-1 text-xl font-extrabold text-main">{waitingCount}</p>
            </div>
            <div className="rounded-[16px] bg-card-soft p-3">
              <p className="text-xs text-muted">{t("mounted")}</p>
              <p className="mt-1 text-xl font-extrabold text-main">{mountedCount}</p>
            </div>
            <div className="rounded-[16px] bg-card-soft p-3">
              <p className="text-xs text-muted">{t("absentLabel")}</p>
              <p className="mt-1 text-xl font-extrabold text-rose-500">{absentCount}</p>
            </div>
          </div>
          <div className="mt-6 grid gap-3">
            <button
              type="button"
              onClick={() => handleStartTrip("aller")}
              disabled={tripBusy || !bus?.id}
              className="h-14 w-full rounded-[18px] bg-accent text-sm font-extrabold text-slate-900 shadow-[var(--shadow-accent)] transition hover:bg-accent-strong disabled:opacity-60"
            >
              {t("startTripAller")}
            </button>
            <button
              type="button"
              onClick={() => handleStartTrip("retour")}
              disabled={tripBusy || !bus?.id}
              className="h-14 w-full rounded-[18px] border border-line bg-white text-sm font-extrabold text-main shadow-sm transition hover:bg-card-soft disabled:opacity-60"
            >
              {t("startTripRetour")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ── All students processed OR driver clicked Terminer — Empty Bus Safety Check ── */
  if (!currentStudent || showEndConfirm) {
    return (
      <div className="grid min-h-[calc(100vh-140px)] place-items-center">
        <div className="w-full max-w-md rounded-[28px] border border-line bg-white p-7 text-center shadow-[var(--shadow-panel)]">
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-emerald-50">
            <HiShieldCheck className="text-4xl text-emerald-600" />
          </div>
          <h2 className="mt-4 text-2xl font-extrabold text-main">
            {currentStudent
              ? (isAr ? "إنهاء الرحلة وفحص الحافلة" : "Terminer le trajet")
              : t("allProcessed")}
          </h2>
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            <div className="rounded-[16px] bg-emerald-50 p-3">
              <p className="text-[11px] font-bold text-emerald-600">{t("mounted")}</p>
              <p className="mt-1 text-xl font-extrabold text-emerald-600">{mountedCount}</p>
            </div>
            <div className="rounded-[16px] bg-sky-50 p-3">
              <p className="text-[11px] font-bold text-sky-600">{t("waiting")}</p>
              <p className="mt-1 text-xl font-extrabold text-sky-600">{waitingCount}</p>
            </div>
            <div className="rounded-[16px] bg-rose-50 p-3">
              <p className="text-[11px] font-bold text-rose-500">{t("absentLabel")}</p>
              <p className="mt-1 text-xl font-extrabold text-rose-500">{absentCount}</p>
            </div>
          </div>

          <label className="mt-5 flex cursor-pointer items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-left text-xs font-extrabold text-emerald-900">
            <input
              type="checkbox"
              checked={emptyBusConfirmed}
              onChange={(e) => setEmptyBusConfirmed(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            <span>
              {isAr
                ? "أؤكد فحص الحافلة بالكامل: 0 أطفال بالداخل"
                : "Vérification bus vide : je confirme 0 enfant restant à bord"}
            </span>
          </label>

          <div className="mt-5 flex gap-2.5">
            {currentStudent ? (
              <button
                type="button"
                onClick={() => setShowEndConfirm(false)}
                className="h-12 rounded-2xl border border-line px-4 text-xs font-bold text-muted"
              >
                {isAr ? "رجوع" : "Retour"}
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleDrop}
              disabled={tripBusy || tripCompleted || !emptyBusConfirmed}
              className="h-12 flex-1 rounded-2xl bg-slate-900 text-sm font-extrabold text-white shadow-md transition hover:bg-slate-800 disabled:opacity-50"
            >
              {tripCompleted ? `✓ ${t("tripCompleted")}` : t("dropStudents")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const distLabel =
    distanceToTarget !== null && distanceToTarget !== undefined
      ? distanceToTarget >= 1000
        ? `${(distanceToTarget / 1000).toFixed(1)} km`
        : `${distanceToTarget} m`
      : null;

  /* ── Active Trip Split View: Left Operational Panel + Right Live Map ── */
  return (
    <div className="relative flex flex-col gap-4 lg:flex-row lg:items-stretch">
      {!panelCollapsed ? (
        <div className="flex w-full shrink-0 flex-col gap-3 lg:w-[370px]">
          {expiryWarnings.length > 0 ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800">
              {expiryWarnings.map((w) => (
                <p key={w}>⚠️ {w}</p>
              ))}
            </div>
          ) : null}

          <div className="rounded-[22px] border border-line bg-white p-4 shadow-sm">
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-extrabold ${
                currentStudent.status === "ready"
                  ? "bg-emerald-500 text-white"
                  : "bg-slate-900 text-white"
              }`}
            >
              <HiBell className="text-sm" />
              {currentStudent.status === "ready"
                ? (isAr ? "ولي الأمر: جاهز عند الباب" : "Parent : Prêt à la porte")
                : statusText}
            </span>

            <h2 className="mt-3 text-xl font-black text-main">{currentStudent.name}</h2>
            <p className="mt-0.5 text-xs font-medium text-muted">
              {currentStudent.address}
              {distLabel ? ` • ${distLabel}` : ""}
            </p>

            {currentStudent.homeLocation ? (
              <button
                type="button"
                onClick={() =>
                  openExternalNavigation(
                    currentStudent.homeLocation.lat,
                    currentStudent.homeLocation.lng,
                    navProvider
                  )
                }
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl border border-line bg-slate-50 px-3 py-1.5 text-xs font-bold text-main transition hover:bg-slate-100"
              >
                <HiMapPin className="text-slate-600" />
                {isAr ? "فتح في Maps / Waze" : "Ouvrir dans Maps / Waze"}
              </button>
            ) : null}

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleStudentAction("mounted")}
                disabled={tripBusy}
                className="h-12 rounded-xl bg-emerald-500 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-60"
              >
                ✓ {t("mounted")}
              </button>
              <button
                type="button"
                onClick={() => handleStudentAction("absent")}
                disabled={tripBusy}
                className="h-12 rounded-xl bg-rose-500 text-sm font-extrabold text-white shadow-sm transition hover:bg-rose-400 active:scale-[0.98] disabled:opacity-60"
              >
                ✗ {t("absent")}
              </button>
            </div>

            <button
              type="button"
              onClick={handleNudgeParent}
              disabled={tripBusy}
              className="mt-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-400 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-300 active:scale-[0.98] disabled:opacity-60"
            >
              <HiBell className="text-sm" />
              {isAr ? "تنبيه ولي الأمر (أنا بالباب)" : "Alerter le parent (À la porte)"}
            </button>
          </div>

          <div className="rounded-[22px] border border-line bg-white p-3.5 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-extrabold text-main">
                {isAr ? "لائحة التلاميذ" : "Liste des élèves"}
              </p>
              {onOpenStudents ? (
                <button
                  type="button"
                  onClick={onOpenStudents}
                  className="text-[11px] font-bold text-amber-600 hover:underline"
                >
                  {isAr ? "عرض الكل" : "Voir tout"}
                </button>
              ) : null}
            </div>
            <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
              {routeStudents.slice(0, 6).map((student, idx) => {
                const badge = STATUS_BADGE[student.status] || STATUS_BADGE.waiting;
                const isWaitable = student.status === "waiting" || student.status === "ready";
                const isSelected = currentStudent?.id === student.id;
                return (
                  <button
                    key={student.id}
                    type="button"
                    disabled={!isWaitable}
                    onClick={() => { if (isWaitable) handleSelectStudent(student.id); }}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition ${
                      isSelected ? "bg-amber-50 ring-1 ring-amber-400" : "hover:bg-slate-50"
                    }`}
                  >
                    <span className="truncate font-bold text-main">
                      {idx + 1}. {student.name}
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.bg} ${badge.text}`}>
                      {t(badge.label)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setIncidentOpen((prev) => !prev)}
              disabled={tripBusy}
              className="h-10 rounded-xl border border-amber-300 bg-amber-50 px-2 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60"
            >
              ⚠️ {isAr ? "تأخير / حادث" : "Retard / Incident"}
            </button>
            <button
              type="button"
              disabled={tripBusy || !handleRequestBackup}
              onClick={() =>
                handleRequestBackup?.(
                  isAr
                    ? "لا أستطيع المتابعة — أحتاج سائقاً بديلاً فوراً"
                    : "Impossible de continuer — besoin urgent d'un chauffeur de secours"
                )
              }
              className="h-10 rounded-xl border border-rose-300 bg-rose-50 px-2 text-[11px] font-extrabold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
            >
              🚨 {isAr ? "سائق بديل" : "Remplaçant"}
            </button>
            <button
              type="button"
              onClick={() => setShowEndConfirm(true)}
              disabled={tripBusy}
              className="h-10 rounded-xl bg-slate-900 px-2 text-[11px] font-extrabold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {isAr ? "إنهاء" : "Terminer"}
            </button>
          </div>

          {incidentOpen ? (
            <form onSubmit={submitIncident} className="space-y-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-left">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={incidentKind}
                  onChange={(e) => setIncidentKind(e.target.value)}
                  className="rounded-xl border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-main"
                >
                  <option value="delayed">{isAr ? "تأخير" : "Retard"}</option>
                  <option value="emergency">{isAr ? "طارئ" : "Urgence"}</option>
                </select>
                <select
                  value={incidentSeverity}
                  onChange={(e) => setIncidentSeverity(e.target.value)}
                  className="rounded-xl border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-main"
                >
                  <option value="low">{isAr ? "منخفض" : "Faible"}</option>
                  <option value="medium">{isAr ? "متوسط" : "Moyen"}</option>
                  <option value="high">{isAr ? "عاجل" : "Critique"}</option>
                </select>
              </div>
              <textarea
                rows={2}
                required
                value={incidentReason}
                onChange={(e) => setIncidentReason(e.target.value)}
                placeholder={isAr ? "سبب التأخير أو الحادث..." : "Raison du retard ou de l'incident..."}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-main"
              />
              <button
                type="submit"
                disabled={tripBusy || !incidentReason.trim()}
                className="h-9 w-full rounded-xl bg-amber-500 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
              >
                {isAr ? "إرسال التنبيه" : "Envoyer l'alerte"}
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      <div className="relative min-h-[420px] flex-1 overflow-hidden rounded-[24px] border border-line bg-white shadow-sm">
        <button
          type="button"
          onClick={() => setPanelCollapsed((prev) => !prev)}
          aria-label="Toggle panel"
          className="absolute left-3 top-1/2 z-[500] hidden h-12 w-7 -translate-y-1/2 place-items-center rounded-xl border border-line bg-white text-main shadow-md hover:bg-slate-50 lg:grid"
        >
          {panelCollapsed ? <HiChevronRight /> : <HiChevronLeft />}
        </button>

        <div className="h-full [&>div]:h-full [&>div]:min-h-[420px] [&>div]:rounded-none [&>div]:border-0">
          <DriverMapPanel busLocation={busLive?.location} pickupLocation={currentStudent.homeLocation} />
        </div>

        <button
          type="button"
          onClick={() => setShowEndConfirm(true)}
          className="absolute bottom-4 right-4 z-[500] inline-flex items-center gap-2 rounded-2xl border border-emerald-200 bg-white/95 px-4 py-2 text-xs font-extrabold text-emerald-800 shadow-md backdrop-blur-sm transition hover:bg-emerald-50"
        >
          <HiShieldCheck className="text-base text-emerald-600" />
          <span>
            {isAr
              ? "فحص خلو الحافلة (0 طفل) عند النهاية ✓"
              : "Vérification bus vide (0 enfant) à la fin ✓"}
          </span>
        </button>
      </div>
    </div>
  );
}

export default TripView;
