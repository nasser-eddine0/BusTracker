import { useLanguage } from "../../../i18n";
import DriverMapPanel from "../components/DriverMapPanel";
import { openExternalNavigation } from "../utils";

function MapView({
  t,
  tripStarted,
  statusText,
  currentStudent,
  routeStudents,
  busLive,
  distanceToTarget,
  navProvider = "waze",
}) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const selectedStudent = currentStudent || routeStudents[0] || null;
  const mountedCount = routeStudents.filter((s) => s.status === "mounted" || s.status === "in_bus").length;
  const readyCount = routeStudents.filter((s) => s.status === "ready").length;
  const waitingCount = routeStudents.filter((s) => s.status === "waiting").length;
  const remainingStops = readyCount + waitingCount;

  const distLabel =
    distanceToTarget !== null && distanceToTarget !== undefined
      ? distanceToTarget >= 1000
        ? `${(distanceToTarget / 1000).toFixed(1)} km`
        : `${distanceToTarget} m`
      : null;

  return (
    <div className="relative overflow-hidden rounded-[24px] border border-line bg-white shadow-sm">
      <div className="[&>div]:min-h-[430px] [&>div]:rounded-none [&>div]:border-0">
        <DriverMapPanel
          busLocation={busLive?.location}
          pickupLocation={selectedStudent?.homeLocation || null}
        />
      </div>

      {/* Top-left next stop dark overlay */}
      <div className="pointer-events-none absolute left-4 top-4 z-[500] max-w-xs rounded-2xl bg-slate-900/90 px-4 py-3 text-white shadow-lg backdrop-blur-sm">
        <p className="text-sm font-extrabold">
          {distLabel ? `${distLabel} • ` : ""}
          {selectedStudent ? selectedStudent.address : (tripStarted ? statusText : t("notStarted"))}
        </p>
        <p className="mt-0.5 text-xs text-slate-300">
          {selectedStudent
            ? `${isAr ? "المحطة التالية:" : "Prochain arrêt :"} ${selectedStudent.name}`
            : (tripStarted ? statusText : t("notStarted"))}
        </p>
      </div>

      {/* Right floating Waze / Maps button */}
      {selectedStudent?.homeLocation ? (
        <button
          type="button"
          onClick={() => openExternalNavigation(selectedStudent.homeLocation.lat, selectedStudent.homeLocation.lng, navProvider)}
          className="absolute right-4 top-28 z-[500] rounded-xl border border-line bg-white px-3 py-2 text-xs font-extrabold text-main shadow-md transition hover:bg-slate-50"
        >
          Waze / Maps
        </button>
      ) : null}

      {/* Bottom telemetry summary bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-white/95 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-3 font-bold text-main">
          <span>
            {remainingStops} {isAr ? "محطات متبقية" : "arrêts restants"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-emerald-600 px-3 py-1 font-bold text-white">
            ● {mountedCount} {isAr ? "ركب" : "Montés"}
          </span>
          <span className="rounded-full bg-emerald-100 px-3 py-1 font-bold text-emerald-700">
            ● {readyCount} {isAr ? "جاهز" : "Prêts"}
          </span>
          <span className="rounded-full bg-slate-200 px-3 py-1 font-bold text-slate-700">
            ● {waitingCount} {isAr ? "في الانتظار" : "En attente"}
          </span>
        </div>
      </div>
    </div>
  );
}

export default MapView;
