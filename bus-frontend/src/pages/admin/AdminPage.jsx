import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { HiCreditCard, HiDatabase, HiHome, HiSparkles, HiTruck, HiUserGroup } from "react-icons/hi";
import { HiClipboardDocumentList, HiCog6Tooth, HiUsers } from "react-icons/hi2";
import { fetchAdminBootstrap } from "../../api/admin";
import AppShell from "../../components/ui/AppShell";
import { useRealtime } from "../../context/useRealtime";
import useNotificationSocket from "../../hooks/useNotificationSocket";
import { useLanguage } from "../../i18n";
import { buildAdminNavigation } from "./utils";
import AdminDashboard from "./pages/AdminDashboard";
import AssignmentsPage from "./pages/AssignmentsPage";
import DashboardPage from "./pages/DashboardPage";
import FleetPage from "./pages/FleetPage";
import ImportPage from "./pages/ImportPage";
import SchoolAdminBilling from "./pages/SchoolAdminBilling";
import SchoolSettingsPage from "./pages/SchoolSettingsPage";
import UsersPage from "./pages/UsersPage";

const MotionDiv = motion.div;
const ADMIN_BOOTSTRAP_CACHE_KEY = "admin_bootstrap_cache";

function readBootstrapCache() {
  try {
    const raw = sessionStorage.getItem(ADMIN_BOOTSTRAP_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function AdminPage() {
  const location = useLocation();
  const { activeTrips, busLocations } = useRealtime();
  const { t } = useLanguage();
  const adminNavigation = useMemo(
    () =>
      buildAdminNavigation(t, {
        HiHome,
        HiUsers,
        HiDatabase,
        HiTruck,
        HiUserGroup,
        HiClipboardDocumentList,
        HiSparkles,
        HiCreditCard,
        HiCog6Tooth,
      }),
    [t]
  );
  const [bootstrap, setBootstrap] = useState(() => readBootstrapCache() || {
    users: {},
    drivers: {},
    parents: {},
    students: {},
    buses: {},
    summary: {},
    notifications: [],
  });
  const [adminNotifications, setAdminNotifications] = useState([]);

  const refreshAdminData = useCallback(async () => {
    try {
      const data = await fetchAdminBootstrap();
      setBootstrap(data);
      sessionStorage.setItem(ADMIN_BOOTSTRAP_CACHE_KEY, JSON.stringify(data));
      setAdminNotifications(data.notifications || []);
    } catch (error) {
      toast.error(error?.response?.data?.message || t("loadError"));
    }
  }, [t]);

  useEffect(() => {
    queueMicrotask(() => {
      refreshAdminData();
    });
  }, [refreshAdminData]);

  useNotificationSocket({
    enabled: true,
    onNotification: useCallback((notification) => {
      setAdminNotifications((current) => [notification, ...current].slice(0, 20));
      if (notification.message) toast(notification.message);
    }, []),
  });

  const users = useMemo(() => Object.entries(bootstrap.users || {}).map(([id, user]) => ({ id, ...user })), [bootstrap.users]);
  const admins = useMemo(() => users.filter((user) => user.role === "admin"), [users]);
  const drivers = useMemo(() => Object.entries(bootstrap.drivers || {}).map(([id, driver]) => ({ id, ...driver })), [bootstrap.drivers]);
  const parents = useMemo(() => Object.entries(bootstrap.parents || {}).map(([id, parent]) => ({ id, ...parent })), [bootstrap.parents]);
  const liveAttendanceByStudent = useMemo(
    () =>
      Object.values(activeTrips).reduce((accumulator, trip) => {
        Object.entries(trip?.live_attendance || {}).forEach(([studentId, attendance]) => {
          accumulator[String(studentId)] = attendance;
        });

        return accumulator;
      }, {}),
    [activeTrips]
  );
  const students = useMemo(
    () =>
      Object.entries(bootstrap.students || {}).map(([id, student]) => ({
        id,
        ...student,
        status: liveAttendanceByStudent[String(id)]?.status || student.status,
      })),
    [bootstrap.students, liveAttendanceByStudent]
  );
  const buses = useMemo(
    () =>
      Object.entries(bootstrap.buses || {}).map(([id, bus]) => ({
        id,
        ...bus,
        location: busLocations[String(id)] || bus.location || null,
      })),
    [bootstrap.buses, busLocations]
  );

  const routeTitle = useMemo(() => {
    const item = adminNavigation.flatMap((group) => group.items).find((entry) => location.pathname.startsWith(entry.to));
    return item?.label || t("dashboard");
  }, [location.pathname, adminNavigation, t]);

  return (
    <AppShell sidebarGroups={adminNavigation} title={routeTitle} topbarProps={{ notifications: adminNotifications }}>
      <AnimatePresence mode="wait">
        <MotionDiv
          key={location.pathname}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
        >
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage buses={buses} students={students} drivers={drivers} parents={parents} admins={admins} summary={bootstrap.summary || {}} />} />
            <Route path="users" element={<UsersPage admins={admins} drivers={drivers} parents={parents} buses={buses} onRefresh={refreshAdminData} setBootstrap={setBootstrap} />} />
            <Route path="import" element={<ImportPage students={students} parents={parents} buses={buses} onRefresh={refreshAdminData} />} />
            <Route path="fleet" element={<FleetPage buses={buses} drivers={drivers} students={students} onRefresh={refreshAdminData} setBootstrap={setBootstrap} />} />
            <Route path="assignments" element={<AssignmentsPage buses={buses} students={students} onRefresh={refreshAdminData} />} />
            <Route path="reports" element={<AdminDashboard buses={buses} students={students} drivers={drivers} parents={parents} notifications={adminNotifications} summary={bootstrap.summary || {}} activeTrips={activeTrips} initialTab="archive" />} />
            <Route path="billing" element={<SchoolAdminBilling />} />
            <Route path="settings" element={<SchoolSettingsPage />} />
            <Route path="*" element={<Navigate to="dashboard" replace />} />
          </Routes>
        </MotionDiv>
      </AnimatePresence>
    </AppShell>
  );
}

export default AdminPage;
