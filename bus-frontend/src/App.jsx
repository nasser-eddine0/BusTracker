import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Toaster } from "react-hot-toast";
import { LanguageProvider } from "./i18n";
import Welcome from "./pages/Welcome";
import ErrorBoundary from "./components/ErrorBoundary";
import ProtectedRoute from "./components/ProtectedRoute";
import FloatingChatbot from "./components/FloatingChatbot";

const Driver = lazy(() => import("./pages/Driver"));
const Parent = lazy(() => import("./pages/Parent"));
const Admin = lazy(() => import("./pages/Admin"));
const SuperAdminDashboard = lazy(() => import("./pages/SuperAdminDashboard"));
const SignIn = lazy(() => import("./pages/SignIn"));
const ActivateAccount = lazy(() => import("./pages/ActivateAccount"));
const LegalPage = lazy(() => import("./pages/LegalPage"));
const RoleSelect = lazy(() => import("./pages/RoleSelect"));
const ChatAssistant = lazy(() => import("./pages/ChatAssistant"));
const NotFound = lazy(() => import("./pages/NotFound"));

const pageVariants = {
  initial: { opacity: 0, y: 16, scale: 0.99 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] },
  },
  exit: {
    opacity: 0,
    y: -10,
    scale: 0.995,
    transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] },
  },
};

const MotionDiv = motion.div;

function PageFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-8" role="status" aria-label="Loading">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-amber-400 border-t-transparent" />
    </div>
  );
}

function PageTransition({ children }) {
  return (
    <MotionDiv
      className="page-transition"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
    >
      <Suspense fallback={<PageFallback />}>
        {children}
      </Suspense>
    </MotionDiv>
  );
}

function AnimatedRoutes() {
  const location = useLocation();
  const routeGroupKey = location.pathname.startsWith("/admin")
    ? "/admin"
    : location.pathname.startsWith("/super-admin")
      ? "/super-admin"
    : location.pathname.startsWith("/driver")
      ? "/driver"
    : location.pathname;

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={routeGroupKey}>
        <Route
          path="/"
          element={
            <PageTransition>
              <Welcome />
            </PageTransition>
          }
        />
        <Route
          path="/choose-role"
          element={
            <PageTransition>
              <RoleSelect />
            </PageTransition>
          }
        />
        <Route
          path="/signin"
          element={
            <PageTransition>
              <SignIn />
            </PageTransition>
          }
        />
        <Route path="/signup" element={<Navigate to="/signin" replace />} />
        <Route
          path="/activate"
          element={
            <PageTransition>
              <ActivateAccount />
            </PageTransition>
          }
        />
        <Route
          path="/privacy"
          element={
            <PageTransition>
              <LegalPage type="privacy" />
            </PageTransition>
          }
        />
        <Route
          path="/terms"
          element={
            <PageTransition>
              <LegalPage type="terms" />
            </PageTransition>
          }
        />
        <Route
          path="/chat"
          element={
            <PageTransition>
              <ProtectedRoute allowedRoles={["admin", "driver", "parent"]}>
                <ChatAssistant />
              </ProtectedRoute>
            </PageTransition>
          }
        />
        <Route
          path="/driver/*"
          element={
            <PageTransition>
              <ProtectedRoute allowedRoles={["driver"]}>
                <Driver />
              </ProtectedRoute>
            </PageTransition>
          }
        />
        <Route
          path="/parent"
          element={
            <PageTransition>
              <ProtectedRoute allowedRoles={["parent"]}>
                <Parent />
              </ProtectedRoute>
            </PageTransition>
          }
        />
        <Route
          path="/admin/*"
          element={
            <PageTransition>
              <ProtectedRoute allowedRoles={["admin"]}>
                <Admin />
              </ProtectedRoute>
            </PageTransition>
          }
        />
        <Route
          path="/super-admin"
          element={
            <PageTransition>
              <ProtectedRoute allowedRoles={["super_admin"]}>
                <SuperAdminDashboard />
              </ProtectedRoute>
            </PageTransition>
          }
        />
        <Route
          path="*"
          element={
            <PageTransition>
              <NotFound />
            </PageTransition>
          }
        />
      </Routes>
    </AnimatePresence>
  );
}

function App() {
  return (
    <>
      <LanguageProvider>
      <ErrorBoundary>
        <BrowserRouter>
          <AnimatedRoutes />
          <FloatingChatbot />
        </BrowserRouter>
      </ErrorBoundary>
      <Toaster
        position="top-center"
        containerStyle={{
          top: 18,
        }}
        toastOptions={{
          duration: 4200,
          style: {
            border: "1px solid rgba(17, 24, 39, 0.09)",
            borderRadius: "24px",
            boxShadow: "0 20px 48px rgba(15, 23, 42, 0.16)",
            color: "#111827",
            fontFamily: "Manrope, Segoe UI, ui-sans-serif, system-ui, sans-serif",
            fontSize: "0.95rem",
            fontWeight: 700,
            lineHeight: "1.45",
            maxWidth: "min(92vw, 520px)",
            minHeight: "58px",
            padding: "14px 18px",
            width: "min(92vw, 520px)",
          },
          success: {
            iconTheme: {
              primary: "#16a34a",
              secondary: "#ffffff",
            },
          },
          error: {
            iconTheme: {
              primary: "#fb7185",
              secondary: "#ffffff",
            },
          },
        }}
      />
      </LanguageProvider>
    </>
  );
}

export default App;
