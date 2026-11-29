import { useMemo, useState } from "react";
import { HiMagnifyingGlass, HiMapPin, HiPhone } from "react-icons/hi2";
import { useLanguage } from "../../../i18n";
import { getDistanceInKilometers } from "../utils";

const STATUS_PILL = {
  ready: { fr: "Prêt", ar: "جاهز", cls: "bg-emerald-100 text-emerald-700" },
  waiting: { fr: "En attente", ar: "في الانتظار", cls: "bg-slate-200 text-slate-700" },
  mounted: { fr: "Monté", ar: "ركب", cls: "bg-emerald-600 text-white" },
  in_bus: { fr: "Monté", ar: "ركب", cls: "bg-emerald-600 text-white" },
  absent: { fr: "Absent", ar: "غائب", cls: "bg-rose-100 text-rose-700" },
  dropped: { fr: "Déposé", ar: "نزل", cls: "bg-sky-100 text-sky-700" },
};

function StudentsView({
  routeStudents,
  busLive,
  currentStudent,
  onSelectNextStudent,
}) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const counts = useMemo(() => ({
    all: routeStudents.length,
    ready: routeStudents.filter((s) => s.status === "ready").length,
    waiting: routeStudents.filter((s) => s.status === "waiting").length,
    mounted: routeStudents.filter((s) => s.status === "mounted" || s.status === "in_bus").length,
  }), [routeStudents]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return routeStudents.filter((s) => {
      if (filter === "ready" && s.status !== "ready") return false;
      if (filter === "waiting" && s.status !== "waiting") return false;
      if (filter === "mounted" && s.status !== "mounted" && s.status !== "in_bus") return false;
      if (q && !`${s.name} ${s.address}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [filter, routeStudents, search]);

  const tabs = [
    { id: "all", label: isAr ? `الكل ${counts.all}` : `Tous ${counts.all}`, activeCls: "bg-slate-900 text-white" },
    { id: "ready", label: isAr ? `جاهز ${counts.ready}` : `Prêts ${counts.ready}`, activeCls: "bg-emerald-600 text-white" },
    { id: "waiting", label: isAr ? `ينتظر ${counts.waiting}` : `En attente ${counts.waiting}`, activeCls: "bg-slate-700 text-white" },
    { id: "mounted", label: isAr ? `ركب ${counts.mounted}` : `Montés ${counts.mounted}`, activeCls: "bg-emerald-700 text-white" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold text-main">
          {isAr ? `لائحة التلاميذ (${routeStudents.length})` : `Liste des élèves (${routeStudents.length})`}
        </h2>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <HiMagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? "بحث عن تلميذ..." : "Rechercher un élève..."}
              className="w-full rounded-xl border border-line bg-white py-2 pl-9 pr-3 text-sm text-main focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  filter === tab.id ? tab.activeCls : "bg-slate-200/80 text-slate-700 hover:bg-slate-300/70"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-line bg-white p-8 text-center text-sm text-muted">
            {isAr ? "لا يوجد تلاميذ مطابقون." : "Aucun élève trouvé."}
          </div>
        ) : (
          filtered.map((student, idx) => {
            const pill = STATUS_PILL[student.status] || STATUS_PILL.waiting;
            const isNext = currentStudent?.id === student.id;
            const isBoarded = student.status === "mounted" || student.status === "in_bus";
            const isAbsent = student.status === "absent";
            const isWaitable = student.status === "waiting" || student.status === "ready";

            const distKm =
              busLive?.location && student.homeLocation
                ? getDistanceInKilometers(busLive.location, student.homeLocation)
                : null;
            const distText =
              distKm !== null
                ? distKm < 1
                  ? `${Math.round(distKm * 1000)} m`
                  : `${distKm.toFixed(1)} km`
                : "—";

            return (
              <div
                key={student.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-xs transition ${
                  isNext ? "border-amber-300 bg-amber-50/40" : "border-line bg-white"
                }`}
              >
                <div className="flex min-w-[180px] flex-1 items-center gap-3">
                  <span className="text-sm font-extrabold text-main">
                    {idx + 1}. {student.name}
                  </span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${pill.cls}`}>
                    {isAr ? pill.ar : pill.fr}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
                  <span className="inline-flex items-center gap-1 font-medium text-main">
                    <HiMapPin className="text-slate-500" />
                    {student.address}
                  </span>
                  <span className="min-w-[54px] font-bold text-main">{distText}</span>
                  {student.parentPhone ? (
                    <a
                      href={`tel:${student.parentPhone}`}
                      className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-main hover:bg-slate-200"
                    >
                      <HiPhone className="text-xs text-slate-600" />
                      {student.parentPhone}
                    </a>
                  ) : null}
                </div>

                <div className="shrink-0">
                  {isBoarded ? (
                    <span className="text-xs font-extrabold text-emerald-600">
                      {isAr ? "على متن الحافلة ✓" : "À bord ✓"}
                    </span>
                  ) : isAbsent ? (
                    <span className="text-xs font-extrabold text-rose-500">
                      {isAr ? "غائب" : "Absent"}
                    </span>
                  ) : isNext ? (
                    <span className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-slate-950">
                      ✓ {isAr ? "المحطة التالية" : "Prochain arrêt"}
                    </span>
                  ) : isWaitable ? (
                    <button
                      type="button"
                      onClick={() => onSelectNextStudent?.(student.id)}
                      className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-800"
                    >
                      {isAr ? "اختيار التالي ←" : "Choisir prochain →"}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default StudentsView;
