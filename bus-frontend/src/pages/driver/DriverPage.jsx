import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation, useNavigate } from "react-router-dom";
import { HiBell, HiMap, HiTruck, HiUser, HiUsers } from "react-icons/hi2";
import toast from "react-hot-toast";
import { confirmDriverHandover, finalizeDriverTrip, fetchDriverDashboard, fetchDriverNotifications, startDriverTrip, updateDriverStudentStatus, pingDriverLocation, nudgeParent, reportDriverIncident, requestDriverBackup, markDriverNotificationsRead } from "../../api/driver";
import { useAuth } from "../../context/AuthContextObject";
import { useActiveTripById, useRealtime } from "../../context/useRealtime";
import useNotificationSocket from "../../hooks/useNotificationSocket";
import { useLanguage } from "../../i18n";
import DriverHeader from "./components/DriverHeader";
import MapView from "./views/MapView";
import NotificationsView from "./views/NotificationsView";
import ProfileView from "./views/ProfileView";
import StudentsView from "./views/StudentsView";
import TripView from "./views/TripView";
import { normalizeStudentStatus, playAlertChime } from "./utils";

const MotionDiv = motion.div;

function DriverPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, schoolId, signOut } = useAuth();
  const { t, lang } = useLanguage();
  const isAr = lang === "ar";
  const { busLocations: liveLocations } = useRealtime();
  const [school, setSchool] = useState({ name: "", phone: "" });
  const [bus, setBus] = useState(null);
  const [pendingHandover, setPendingHandover] = useState(null);
  const [studentsMap, setStudentsMap] = useState({});
  const [driverEvents, setDriverEvents] = useState([]);
  const [activeTripId, setActiveTripId] = useState(null);
  const [tripStarted, setTripStarted] = useState(false);
  const [tripCompleted, setTripCompleted] = useState(false);
  const [tripBusy, setTripBusy] = useState(false);
  const [statusStage, setStatusStage] = useState("heading");
  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem("driver_sound_enabled") !== "false");
  const [navProvider, setNavProvider] = useState(() => localStorage.getItem("driver_nav_provider") || "waze");
  const activeTripState = useActiveTripById(activeTripId);

  const applyNotificationStatus = useCallback((notification) => {
    const studentId = notification?.studentId ? String(notification.studentId) : null;
    if (!studentId) return;

    let nextStatus = null;
    if (notification.type === "absence_declared") nextStatus = "absent";
    if (notification.type === "child_ready") nextStatus = "ready";
    if (!nextStatus) return;

    setStudentsMap((current) => (
      current[studentId]
        ? {
            ...current,
            [studentId]: {
              ...current[studentId],
              status: nextStatus,
            },
          }
        : current
    ));

  }, []);

  const refreshDriverDashboard = useCallback(async () => {
    try {
      const data = await fetchDriverDashboard();
      const isInProgress = ["in_progress", "delayed", "emergency"].includes(data.bus?.tripStatus) && Boolean(data.bus?.activeTripId);
      setSchool(data.school || { name: "", phone: "" });
      setBus(data.bus || null);
      setPendingHandover(data.pendingHandover || null);
      setStudentsMap(data.students || {});
      setDriverEvents(data.notifications || []);
      setActiveTripId(data.bus?.activeTripId || null);
      setTripStarted(isInProgress);
      setTripCompleted(false);
    } catch (error) {
      toast.error(error?.response?.data?.message || t("loadError"));
    }
  }, [t]);

  useEffect(() => {
    refreshDriverDashboard();
  }, [refreshDriverDashboard]);

  useEffect(() => {
    if (location.pathname === "/driver" || location.pathname === "/driver/") {
      navigate("/driver/trip", { replace: true });
    }
  }, [location.pathname, navigate]);

  useNotificationSocket({
    enabled: Boolean(user),
    onNotification: useCallback((notification) => {
      applyNotificationStatus(notification);
      if (soundEnabled && ["child_ready", "absence_declared"].includes(notification?.type)) {
        playAlertChime();
      }
      setDriverEvents((current) => [
        { id: notification.id, type: notification.type, title: notification.title, helper: notification.message, read: false, createdAt: notification.createdAt || new Date().toISOString() },
        ...current,
      ].slice(0, 20));
      if (notification.message) toast(notification.message);
    }, [applyNotificationStatus, soundEnabled]),
  });

  const unreadDriverCount = useMemo(
    () => driverEvents.filter((e) => e.read === false).length,
    [driverEvents]
  );

  const handleMarkDriverRead = useCallback(async () => {
    try {
      await markDriverNotificationsRead();
      setDriverEvents((current) => current.map((e) => ({ ...e, read: true })));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (!tripStarted) return undefined;
    const pollNotifs = async () => {
      try {
        const freshNotifs = await fetchDriverNotifications();
        setDriverEvents((current) => {
          const currentIds = new Set(current.map((e) => e.id));
          const newOnes = freshNotifs.filter((n) => !currentIds.has(n.id));
          if (newOnes.length > 0) {
            newOnes.forEach(applyNotificationStatus);
            setTimeout(() => {
              newOnes.forEach((n) => {
                if (n.read === false) toast(n.helper || n.title, { id: `notif-${n.id}` });
              });
            }, 0);
            return [...newOnes, ...current].slice(0, 30);
          }
          return current;
        });
      } catch { /* ignore */ }
    };
    const intervalId = window.setInterval(pollNotifs, 15000);
    return () => window.clearInterval(intervalId);
  }, [applyNotificationStatus, tripStarted]);

  const busLive = useMemo(
    () => (bus ? { ...bus, location: activeTripState?.live_location || liveLocations[String(bus.id)] || bus.location || null } : null),
    [activeTripState?.live_location, bus, liveLocations]
  );

  const routeStudents = useMemo(
    () =>
      Object.entries(studentsMap).map(([id, student]) => ({
        id,
        name: student.name || id,
        address: student.address || t("addressNotDefined"),
        parentPhone: student.parentPhone || "",
        status: normalizeStudentStatus(activeTripState?.live_attendance?.[String(id)]?.status || student.status),
        homeLocation: student.homeLocation || null,
      })),
    [activeTripState?.live_attendance, studentsMap, t]
  );

  const waitingStudents = useMemo(() => routeStudents.filter((s) => s.status === "waiting" || s.status === "ready"), [routeStudents]);
  const mountedCount = useMemo(() => routeStudents.filter((student) => ["mounted", "in_bus"].includes(student.status)).length, [routeStudents]);
  const absentCount = useMemo(() => routeStudents.filter((student) => student.status === "absent").length, [routeStudents]);
  const waitingCount = waitingStudents.length;

  const [currentTargetId, setCurrentTargetId] = useState(null);

  useEffect(() => {
    if (!tripStarted) return;
    const currentStudentStillWaiting = waitingStudents.some((s) => s.id === currentTargetId);
    if (!currentStudentStillWaiting && waitingStudents.length > 0) {
      setCurrentTargetId(waitingStudents[0].id);
    }
  }, [waitingStudents, currentTargetId, tripStarted]);

  const currentStudent = routeStudents.find((s) => s.id === currentTargetId && (s.status === "waiting" || s.status === "ready")) || waitingStudents[0] || null;
  const currentStudentId = currentStudent?.id || null;

  const handleSelectStudent = useCallback((studentId) => {
    setCurrentTargetId(studentId);
  }, []);

  const [distanceToTarget, setDistanceToTarget] = useState(null);

  useEffect(() => {
    if (!tripStarted || !currentStudent) return;
    setStatusStage("heading");
  }, [currentStudent, tripStarted]);

  useEffect(() => {
    if (distanceToTarget === null) {
      setStatusStage("heading");
    } else if (distanceToTarget <= 50) {
      setStatusStage("door");
    } else if (distanceToTarget <= 2000) {
      setStatusStage("near");
    } else {
      setStatusStage("heading");
    }
  }, [distanceToTarget]);

  const statusText = statusStage === "door" ? t("atDoor") : statusStage === "near" ? t("arrivingPickup") : t("headingNext");

  useEffect(() => {
    if (!schoolId || !tripStarted || !activeTripId) return undefined;
    if (!("geolocation" in navigator)) return undefined;

    let cancelled = false;

    const writeLocation = () => {
      if (!navigator.onLine || cancelled) return;

      navigator.geolocation.getCurrentPosition(
        async ({ coords }) => {
          if (!navigator.onLine || cancelled) return;

          try {
            const pingResult = await pingDriverLocation(
              activeTripId,
              coords.latitude,
              coords.longitude,
              currentStudentId
            );
            if (pingResult.distance !== null && pingResult.distance !== undefined) {
              setDistanceToTarget(pingResult.distance);
            }
          } catch { /* next GPS tick will retry */ }
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
      );
    };

    writeLocation();
    const intervalId = window.setInterval(writeLocation, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [activeTripId, tripStarted, currentStudentId, schoolId]);

  const handleNudgeParent = async () => {
    if (!currentStudent?.id || !activeTripId) return;
    try {
      await nudgeParent(activeTripId, currentStudent.id);
      toast.success(t("nudgeSent") || "المرجو الإسراع — تم الإرسال");
    } catch {
      toast.error(t("saveError"));
    }
  };

  const activeView = useMemo(() => {
    const pathname = location.pathname.toLowerCase();
    if (pathname.endsWith("/profile")) return "profile";
    if (pathname.endsWith("/map")) return "map";
    if (pathname.endsWith("/students")) return "students";
    if (pathname.endsWith("/notifications")) return "notifications";
    return "trip";
  }, [location.pathname]);

  const handleStartTrip = async (type) => {
    if (!schoolId || !bus?.id) return;

    setTripStarted(true);
    setTripCompleted(false);
    setTripBusy(true);

    try {
      const data = await startDriverTrip(bus.id, { type });
      setActiveTripId(data.tripId);
      toast.success(t("tripStarted"));
    } catch (error) {
      setTripStarted(false);
      toast.error(error?.response?.data?.message || t("saveError"));
    } finally {
      setTripBusy(false);
    }
  };

  const handleStudentAction = async (status) => {
    if (!currentStudent || !bus?.id || tripBusy) return;

    const studentIdStr = String(currentStudent.id);
    const oldStatus = studentsMap[studentIdStr]?.status;

    setStudentsMap((current) => ({
      ...current,
      [studentIdStr]: {
        ...current[studentIdStr],
        status,
      },
    }));
    setCurrentTargetId(null);
    setDistanceToTarget(null);

    setTripBusy(true);
    try {
      await updateDriverStudentStatus(currentStudent.id, {
        busId: bus.id,
        status,
      });

      toast.success(["mounted", "in_bus"].includes(status) ? t("studentMounted") : t("studentAbsent"));
    } catch (error) {
      setStudentsMap((current) => ({
        ...current,
        [studentIdStr]: {
          ...current[studentIdStr],
          status: oldStatus,
        },
      }));
      toast.error(error?.response?.data?.message || error?.message || t("saveError"));
    } finally {
      setTripBusy(false);
    }
  };

  const handleDrop = async () => {
    if (!bus?.id || !activeTripId || tripBusy || tripCompleted) return;

    setTripBusy(true);
    try {
      const tripType = activeTripState?.type || "aller";
      const liveAttendance = activeTripState?.live_attendance || {};

      const attendance = Object.entries(studentsMap).map(([studentId, student]) => {
        const liveEntry = liveAttendance[String(studentId)] || {};
        const rawStatus = liveEntry.status || student.status;
        const normalizedStatus = normalizeStudentStatus(rawStatus);

        let finalStatus = normalizedStatus;
        if (tripType === "aller" && normalizedStatus === "mounted") finalStatus = "dropped";
        if (tripType === "retour" && normalizedStatus === "mounted") finalStatus = "dropped";

        return {
          student_id: Number(studentId),
          status: finalStatus,
          recorded_at: liveEntry.updated_at || new Date().toISOString(),
        };
      });

      await finalizeDriverTrip(activeTripId, {
        attendance,
        final_location: busLive?.location ? { lat: busLive.location.lat, lng: busLive.location.lng } : null,
      });

      setActiveTripId(null);
      setTripCompleted(true);
      toast.success(t("dropCompleted"));
      await refreshDriverDashboard();
    } catch (error) {
      toast.error(error?.response?.data?.message || t("saveError"));
    } finally {
      setTripBusy(false);
    }
  };

  const handleReportIncident = async ({ kind, severity, reason }) => {
    if (!activeTripId || !reason?.trim()) return false;
    setTripBusy(true);
    try {
      await reportDriverIncident(activeTripId, { kind, severity, reason: reason.trim() });
      toast.success(t("incidentReported") || "Incident signalé.");
      await refreshDriverDashboard();
      return true;
    } catch (error) {
      toast.error(error?.response?.data?.message || t("saveError"));
      return false;
    } finally {
      setTripBusy(false);
    }
  };

  const handleConfirmHandover = async (payload) => {
    if (!pendingHandover?.id) return false;
    setTripBusy(true);
    try {
      await confirmDriverHandover(pendingHandover.id, payload);
      toast.success("Relève confirmée.");
      await refreshDriverDashboard();
      return true;
    } catch (error) {
      toast.error(error?.response?.data?.message || t("saveError"));
      await refreshDriverDashboard();
      return false;
    } finally {
      setTripBusy(false);
    }
  };

  const handleRequestBackup = async (reason) => {
    if (!activeTripId || !reason?.trim()) return false;
    setTripBusy(true);
    try {
      await requestDriverBackup(activeTripId, reason.trim());
      toast.success(t("backupRequested") || "Demande de relève envoyée à l'école.");
      await refreshDriverDashboard();
      return true;
    } catch (error) {
      toast.error(error?.response?.data?.message || t("saveError"));
      return false;
    } finally {
      setTripBusy(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate("/signin", { replace: true });
  };

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem("driver_sound_enabled", String(next));
      return next;
    });
  };

  const handleChangeNavProvider = (provider) => {
    setNavProvider(provider);
    localStorage.setItem("driver_nav_provider", provider);
  };

  const navTabs = [
    { id: "trip", to: "/driver/trip", label: isAr ? "الرحلة" : "Trajet", icon: HiTruck },
    { id: "map", to: "/driver/map", label: isAr ? "الخريطة" : "Carte", icon: HiMap },
    { id: "students", to: "/driver/students", label: isAr ? "التلاميذ" : "Élèves", icon: HiUsers },
    { id: "notifications", to: "/driver/notifications", label: isAr ? "التنبيهات" : "Alertes", icon: HiBell, badge: unreadDriverCount },
    { id: "profile", to: "/driver/profile", label: isAr ? "الحساب" : "Profil", icon: HiUser },
  ];

  const renderView = () => {
    switch (activeView) {
      case "profile":
        return (
          <ProfileView
            t={t} user={user} busLive={busLive} routeStudents={routeStudents}
            mountedCount={mountedCount} absentCount={absentCount} waitingCount={waitingCount}
            school={school} onLogout={handleLogout}
            soundEnabled={soundEnabled} onToggleSound={handleToggleSound}
            navProvider={navProvider} onChangeNavProvider={handleChangeNavProvider}
          />
        );
      case "notifications":
        return (
          <NotificationsView
            t={t} driverEvents={driverEvents} onMarkRead={handleMarkDriverRead}
            soundEnabled={soundEnabled} onToggleSound={handleToggleSound}
            onOpenMap={() => navigate("/driver/map")}
          />
        );
      case "students":
        return (
          <StudentsView
            routeStudents={routeStudents}
            busLive={busLive}
            currentStudent={currentStudent}
            onSelectNextStudent={(studentId) => {
              handleSelectStudent(studentId);
              navigate("/driver/trip");
            }}
          />
        );
      case "map":
        return (
          <MapView
            t={t} tripStarted={tripStarted} statusText={statusText}
            currentStudent={currentStudent} routeStudents={routeStudents} busLive={busLive}
            distanceToTarget={distanceToTarget} navProvider={navProvider}
          />
        );
      default:
        return (
          <TripView
            t={t} busLive={busLive} routeStudents={routeStudents} waitingStudents={waitingStudents} waitingCount={waitingCount}
            mountedCount={mountedCount} absentCount={absentCount} tripBusy={tripBusy} tripStarted={tripStarted}
            tripCompleted={tripCompleted} currentStudent={currentStudent} handleStartTrip={handleStartTrip}
            handleDrop={handleDrop} handleStudentAction={handleStudentAction} handleSelectStudent={handleSelectStudent}
            handleNudgeParent={handleNudgeParent} handleReportIncident={handleReportIncident} distanceToTarget={distanceToTarget} statusText={statusText}
            statusStage={statusStage} bus={bus} pendingHandover={pendingHandover} driverName={user?.name || ""}
            handleConfirmHandover={handleConfirmHandover} handleRequestBackup={handleRequestBackup}
            navProvider={navProvider} onOpenStudents={() => navigate("/driver/students")}
          />
        );
    }
  };

  const gpsLive = Boolean(tripStarted && typeof navigator !== "undefined" && navigator.onLine);

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-main" dir={isAr ? "rtl" : "ltr"}>
      <DriverHeader
        busName={busLive?.name || ""}
        gpsLive={gpsLive}
        mountedCount={mountedCount}
        totalCount={routeStudents.length}
        schoolPhone={school.phone}
      />
      <div className="flex min-h-0 flex-1">
        {/* Left Amber Navigation Rail (Tablet / Desktop) */}
        <aside className="hidden w-20 shrink-0 flex-col items-center gap-2 bg-amber-400 px-2 py-3 md:flex">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate(tab.to)}
                className={`relative flex w-full flex-col items-center gap-1 rounded-2xl py-2.5 text-[11px] font-bold transition ${
                  active ? "bg-slate-900 text-white shadow-sm" : "text-slate-950 hover:bg-amber-300"
                }`}
              >
                <Icon className="text-xl" />
                <span>{tab.label}</span>
                {tab.badge > 0 ? (
                  <span className="absolute right-2 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold text-white">
                    {Math.min(tab.badge, 9)}
                  </span>
                ) : null}
              </button>
            );
          })}
        </aside>

        <main className="min-w-0 flex-1 p-3 pb-20 md:p-5 md:pb-5">
          <AnimatePresence mode="wait">
            <MotionDiv
              key={activeView} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}
            >
              {renderView()}
            </MotionDiv>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-amber-500/30 bg-amber-400 px-1 py-1.5 md:hidden">
        {navTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate(tab.to)}
              className={`relative flex flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-bold ${
                active ? "bg-slate-900 text-white" : "text-slate-950"
              }`}
            >
              <Icon className="text-lg" />
              <span>{tab.label}</span>
              {tab.badge > 0 ? (
                <span className="absolute right-3 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-600 px-1 text-[9px] font-extrabold text-white">
                  {Math.min(tab.badge, 9)}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default DriverPage;
