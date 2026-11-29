import { HiPhone } from "react-icons/hi2";
import toast from "react-hot-toast";
import { useLanguage } from "../../../i18n";

function DriverHeader({
  busName,
  gpsLive,
  mountedCount,
  totalCount,
  schoolPhone,
}) {
  const { lang, setLang } = useLanguage();
  const isAr = lang === "ar";

  const handleCallSchool = () => {
    if (schoolPhone) {
      window.location.href = `tel:${schoolPhone}`;
      return;
    }
    toast(isAr ? "رقم هاتف المدرسة غير مسجل بعد." : "Numéro de l'école non configuré.");
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 bg-amber-400 px-3 py-2.5 text-slate-950 shadow-sm sm:px-5">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 items-center gap-1.5 rounded-xl bg-slate-950 px-2.5 py-1 shadow-sm">
          <img src="/logo.png" alt="Transpory" className="h-5 w-auto object-contain" />
          <span className="text-xs font-black tracking-tight text-amber-400">Transpory</span>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold text-white shadow-sm ${
            gpsLive ? "bg-emerald-600" : "bg-slate-700"
          }`}
        >
          <span className={`h-2 w-2 rounded-full bg-white ${gpsLive ? "animate-pulse" : "opacity-60"}`} />
          {gpsLive
            ? (isAr ? "GPS مباشر" : "GPS en direct")
            : (isAr ? "GPS متوقف" : "GPS hors ligne")}
        </span>

        {busName ? (
          <span className="text-sm font-black tracking-tight text-slate-950">{busName}</span>
        ) : null}
      </div>

      <div className="text-sm font-extrabold tracking-tight text-slate-950 sm:text-base">
        {isAr
          ? `${mountedCount} / ${totalCount} على متن الحافلة`
          : `${mountedCount} / ${totalCount} à bord`}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setLang(isAr ? "fr" : "ar")}
          className="rounded-full border border-slate-900/20 bg-amber-300/80 px-3 py-1 text-xs font-extrabold text-slate-950 transition hover:bg-amber-200"
        >
          {isAr ? "FR" : "العربية"}
        </button>

        <button
          type="button"
          onClick={handleCallSchool}
          className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-rose-500 active:scale-[0.98]"
        >
          <HiPhone className="text-sm" />
          <span>{isAr ? "اتصل بالمدرسة" : "Appeler l'école"}</span>
        </button>
      </div>
    </header>
  );
}

export default DriverHeader;
