import { HiArrowRightOnRectangle, HiBuildingOffice2, HiMap, HiPhone } from "react-icons/hi2";
import { useLanguage } from "../../../i18n";

function getDocBadge(dateStr, isAr) {
  if (!dateStr) {
    return { label: isAr ? "غير محدد" : "Non renseigné", cls: "bg-slate-100 text-slate-600" };
  }
  const days = Math.ceil((new Date(dateStr).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
  if (days < 0) {
    return { label: isAr ? "منتهي الصلاحية" : "Expiré", cls: "bg-rose-100 text-rose-700" };
  }
  if (days <= 30) {
    return {
      label: isAr ? `باقي ${days} يوم` : `⚠️ ${days} jours restants`,
      cls: "bg-amber-100 text-amber-800",
    };
  }
  return { label: isAr ? "صالح" : "Valide", cls: "bg-emerald-100 text-emerald-700" };
}

function ProfileView({
  user,
  busLive,
  routeStudents,
  mountedCount,
  absentCount,
  waitingCount,
  school,
  onLogout,
  soundEnabled = true,
  onToggleSound,
  navProvider = "waze",
  onChangeNavProvider,
}) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";

  const initials = (user?.name || "DR")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

  const licenseBadge = getDocBadge(busLive?.driverLicenseExpiresAt, isAr);
  const insuranceBadge = getDocBadge(busLive?.insuranceExpiresAt, isAr);
  const inspectionBadge = getDocBadge(busLive?.inspectionExpiresAt, isAr);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold text-main">
          {isAr ? "الملف الشخصي والمركبة" : "Profil & Véhicule"}
        </h2>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-extrabold text-rose-600 transition hover:bg-rose-50"
        >
          <HiArrowRightOnRectangle className="text-base" />
          <span>{isAr ? "تسجيل الخروج" : "Déconnexion"}</span>
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Identité du Chauffeur */}
        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-main">
              {isAr ? "هوية السائق" : "Identité du Chauffeur"}
            </h3>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
              ● {isAr ? "في الخدمة" : "En service"}
            </span>
          </div>

          <div className="mt-4 flex items-center gap-3.5">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-amber-400 text-lg font-black text-slate-950">
              {initials}
            </div>
            <div>
              <p className="text-base font-extrabold text-main">{user?.name || "-"}</p>
              <p className="text-xs text-muted">{isAr ? "السائق الرئيسي" : "Chauffeur principal"}</p>
            </div>
          </div>

          <div className="mt-4 space-y-2 text-xs text-main">
            {user?.phone ? (
              <p className="flex items-center gap-2">
                <HiPhone className="text-muted" />
                <span>{isAr ? "الهاتف:" : "Téléphone :"} {user.phone}</span>
              </p>
            ) : null}
            {school?.name ? (
              <p className="flex items-center gap-2">
                <HiBuildingOffice2 className="text-muted" />
                <span>{isAr ? "المدرسة:" : "École :"} {school.name}</span>
              </p>
            ) : null}
            <p className="flex items-center gap-2">
              <HiMap className="text-muted" />
              <span>{isAr ? "المسار:" : "Circuit :"} {busLive?.routeName || "-"}</span>
            </p>
          </div>
        </div>

        {/* Véhicule assigné */}
        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs">
          <h3 className="text-sm font-extrabold text-main">
            {isAr ? "الحافلة المخصصة" : "Véhicule assigné"}
          </h3>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm font-extrabold text-main">{busLive?.name || "-"}</span>
            {busLive?.plateNumber ? (
              <span className="rounded-lg border border-line bg-slate-100 px-2 py-0.5 text-xs font-bold text-main">
                {busLive.plateNumber}
              </span>
            ) : null}
            {busLive?.capacity ? (
              <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-muted">
                {busLive.capacity} {isAr ? "مقعد" : "places"}
              </span>
            ) : null}
          </div>

          <div className="mt-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-main">{isAr ? "رخصة السياقة" : "Permis de conduire"}</span>
              <span className={`rounded-full px-2.5 py-0.5 font-bold ${licenseBadge.cls}`}>{licenseBadge.label}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-main">{isAr ? "التأمين المدرسي" : "Assurance scolaire"}</span>
              <span className={`rounded-full px-2.5 py-0.5 font-bold ${insuranceBadge.cls}`}>{insuranceBadge.label}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-main">{isAr ? "الفحص التقني" : "Visite technique"}</span>
              <span className={`rounded-full px-2.5 py-0.5 font-bold ${inspectionBadge.cls}`}>{inspectionBadge.label}</span>
            </div>
          </div>
        </div>

        {/* Résumé du jour */}
        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs">
          <h3 className="text-sm font-extrabold text-main">
            {isAr ? "ملخص اليوم" : "Résumé du jour"}
          </h3>
          <div className="mt-3 grid grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-slate-100 p-2.5">
              <p className="text-lg font-black text-main">{routeStudents.length}</p>
              <p className="text-[11px] font-semibold text-muted">{isAr ? "مسجل" : "Assignés"}</p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-2.5">
              <p className="text-lg font-black text-emerald-700">{mountedCount}</p>
              <p className="text-[11px] font-semibold text-emerald-700">{isAr ? "ركب" : "Montés"}</p>
            </div>
            <div className="rounded-xl bg-amber-50 p-2.5">
              <p className="text-lg font-black text-amber-700">{waitingCount}</p>
              <p className="text-[11px] font-semibold text-amber-700">{isAr ? "ينتظر" : "En attente"}</p>
            </div>
            <div className="rounded-xl bg-rose-50 p-2.5">
              <p className="text-lg font-black text-rose-600">{absentCount}</p>
              <p className="text-[11px] font-semibold text-rose-600">{isAr ? "غائب" : "Absents"}</p>
            </div>
          </div>
        </div>

        {/* Préférences */}
        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs">
          <h3 className="text-sm font-extrabold text-main">
            {isAr ? "التفضيلات" : "Préférences"}
          </h3>
          <div className="mt-4 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-main">
                {isAr ? "تنبيهات صوتية للأولياء" : "Alertes sonores parents"}
              </span>
              <button
                type="button"
                onClick={onToggleSound}
                className={`relative h-6 w-11 rounded-full transition ${soundEnabled ? "bg-amber-400" : "bg-slate-300"}`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${
                    soundEnabled ? "left-5" : "left-0.5"
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-main">
                {isAr ? "تطبيق الملاحة الافتراضي" : "Navigation par défaut"}
              </span>
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => onChangeNavProvider?.("waze")}
                  className={`rounded-lg px-3 py-1 font-bold transition ${
                    navProvider === "waze" ? "bg-amber-400 text-slate-950" : "text-muted"
                  }`}
                >
                  Waze
                </button>
                <button
                  type="button"
                  onClick={() => onChangeNavProvider?.("google_maps")}
                  className={`rounded-lg px-3 py-1 font-bold transition ${
                    navProvider === "google_maps" ? "bg-amber-400 text-slate-950" : "text-muted"
                  }`}
                >
                  Google Maps
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ProfileView;
