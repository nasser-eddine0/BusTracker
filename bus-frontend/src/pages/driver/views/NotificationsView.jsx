import { useMemo, useState } from "react";
import { HiBell, HiCheck, HiExclamationTriangle, HiInformationCircle, HiSpeakerWave, HiXMark } from "react-icons/hi2";
import { useLanguage } from "../../../i18n";

function NotificationsView({
  driverEvents,
  onMarkRead,
  soundEnabled = true,
  onToggleSound,
  onOpenMap,
}) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const [filter, setFilter] = useState("all");

  const unreadCount = useMemo(
    () => driverEvents.filter((e) => e.read === false).length,
    [driverEvents]
  );

  const filtered = useMemo(() => {
    return driverEvents.filter((item) => {
      if (filter === "unread") return item.read === false;
      if (filter === "parents") return ["child_ready", "absence_declared"].includes(item.type);
      if (filter === "school") return !["child_ready", "absence_declared"].includes(item.type);
      return true;
    });
  }, [driverEvents, filter]);

  const tabs = [
    { id: "all", label: isAr ? `الكل ${driverEvents.length}` : `Toutes ${driverEvents.length}` },
    { id: "unread", label: isAr ? `غير مقروء ${unreadCount}` : `Non lues ${unreadCount}` },
    { id: "parents", label: isAr ? "الأولياء" : "Parents" },
    { id: "school", label: isAr ? "المدرسة" : "École" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold text-main">
          {isAr ? "التنبيهات والإشعارات" : "Alertes & Notifications"}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {onToggleSound ? (
            <button
              type="button"
              onClick={onToggleSound}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                soundEnabled ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"
              }`}
            >
              <HiSpeakerWave className="text-sm" />
              <span>
                {soundEnabled
                  ? (isAr ? "الصوت مفعّل" : "Son activé")
                  : (isAr ? "الصوت صامت" : "Son coupé")}
              </span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onMarkRead}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold text-main hover:bg-slate-50"
          >
            <HiCheck className="text-sm" />
            <span>{isAr ? "تحديد الكل كمقروء" : "Tout marquer comme lu"}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              filter === tab.id ? "bg-slate-900 text-white" : "bg-slate-200/80 text-slate-700 hover:bg-slate-300/70"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-line bg-white p-8 text-center text-sm text-muted">
            {isAr ? "لا توجد تنبيهات حالياً." : "Aucune alerte pour le moment."}
          </div>
        ) : (
          filtered.map((item) => {
            const isReady = item.type === "child_ready";
            const isAbsent = item.type === "absence_declared";
            const isWarn = ["delayed", "emergency", "handover_assigned", "handover_requested"].includes(item.type);

            const cardCls = isReady
              ? "border-emerald-200 bg-emerald-50/70"
              : isAbsent
                ? "border-rose-200 bg-rose-50/70"
                : isWarn
                  ? "border-amber-200 bg-amber-50/70"
                  : "border-line bg-white";

            const iconCls = isReady
              ? "bg-emerald-500 text-white"
              : isAbsent
                ? "bg-rose-500 text-white"
                : isWarn
                  ? "bg-amber-500 text-white"
                  : "bg-slate-400 text-white";

            const Icon = isReady ? HiBell : isAbsent ? HiXMark : isWarn ? HiExclamationTriangle : HiInformationCircle;

            return (
              <div key={item.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${cardCls}`}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${iconCls}`}>
                    <Icon className="text-lg" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-main">{item.title}</p>
                    <p className="truncate text-xs text-muted">{item.helper}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-semibold text-muted">
                    {item.createdAt
                      ? new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                      : ""}
                  </span>
                  {isReady && onOpenMap ? (
                    <button
                      type="button"
                      onClick={onOpenMap}
                      className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      {isAr ? "عرض على الخريطة ←" : "Voir sur carte →"}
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

export default NotificationsView;
