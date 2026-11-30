import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { FiArrowLeft, FiArrowRight, FiEye, FiEyeOff, FiLock, FiMail } from "react-icons/fi";
import { useAuth } from "../context/AuthContextObject";
import { useLanguage } from "../i18n";

function SignIn() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { signIn, verifyTwoFactor } = useAuth();
  const { t, lang, setLang } = useLanguage();
  const isAr = lang === "ar";
  const initialRole = searchParams.get("role") || "parent";

  const roleOptions = useMemo(
    () => ({
      super_admin: {
        title: isAr ? "إدارة المنصة" : "Super Admin",
        subtitle: isAr ? "الدخول إلى لوحة تحكم المنصة" : "Connectez-vous à la console plateforme",
        icon: "/images/school-icon.png",
        placeholder: "superadmin@transpory.ma",
        redirect: "/super-admin",
      },
      admin: {
        title: isAr ? "فضاء الإدارة" : "Espace Administrateur",
        subtitle: isAr ? "سجّل الدخول إلى مؤسستك" : "Connectez-vous à votre établissement",
        icon: "/images/school-icon.png",
        placeholder: "admin@ecole.com",
        redirect: "/admin/dashboard",
      },
      driver: {
        title: isAr ? "فضاء السائق" : "Espace Chauffeur",
        subtitle: isAr ? "سجّل الدخول إلى رحلتك" : "Connectez-vous à votre tournée",
        icon: "/images/driver-icon.png",
        placeholder: "chauffeur@ecole.com",
        redirect: "/driver/trip",
      },
      parent: {
        title: isAr ? "فضاء ولي الأمر" : "Espace Parent",
        subtitle: isAr ? "تابع مسار أطفالك لحظياً" : "Suivez le trajet de vos enfants",
        icon: "/images/parent-icon.png",
        placeholder: "parent@ecole.com",
        redirect: "/parent",
      },
    }),
    [isAr]
  );

  const selectedRoleKey = roleOptions[initialRole] ? initialRole : "parent";
  const [form, setForm] = useState({
    email: "",
    password: "",
    role: selectedRoleKey,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [twoFactorChallenge, setTwoFactorChallenge] = useState("");
  const [twoFactorCode, setTwoFactorCode] = useState("");

  const activeRoleKey = roleOptions[initialRole] ? initialRole : form.role;
  const currentRole = roleOptions[activeRoleKey] || roleOptions.parent;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (twoFactorChallenge) {
      if (!/^\d{6}$/.test(twoFactorCode.trim())) {
        toast.error(isAr ? "يرجى إدخال رمز التحقق المكوّن من 6 أرقام." : "Veuillez entrer le code à 6 chiffres.");
        return;
      }
      setSubmitting(true);
      try {
        const user = await verifyTwoFactor(twoFactorChallenge, twoFactorCode.trim());
        const redirect = roleOptions[user.role]?.redirect || currentRole.redirect;
        toast.success(t("loginSuccess"));
        navigate(redirect, { replace: true });
      } catch (error) {
        toast.error(error?.response?.data?.message || t("saveError"));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!form.email.trim() || !form.password.trim()) {
      toast.error(t("fillLogin"));
      return;
    }

    setSubmitting(true);
    try {
      const result = await signIn({
        email: form.email.trim(),
        password: form.password,
        role: activeRoleKey,
      });
      if (result?.requiresTwoFactor) {
        setTwoFactorChallenge(result.challengeToken);
        toast.success(isAr ? "أدخل رمز المصادقة الثنائية (6 أرقام)." : "Entrez votre code 2FA à 6 chiffres.");
        return;
      }
      const redirect = roleOptions[result.role]?.redirect || currentRole.redirect;
      toast.success(t("loginSuccess"));
      navigate(redirect, { replace: true });
    } catch (error) {
      toast.error(error?.response?.data?.message || t("saveError"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="flex min-h-screen flex-col bg-[#FBF7EF] text-[#141D2E] lg:flex-row"
      dir={isAr ? "rtl" : "ltr"}
    >
      {/* Left / Top Curved Amber Hero */}
      <div className="relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#D59B08] to-[#E6AE14] px-6 pb-16 pt-8 text-center lg:w-[48%] lg:px-12 lg:py-12">
        {/* Desktop right-edge organic curve */}
        <svg
          aria-hidden="true"
          viewBox="0 0 120 800"
          preserveAspectRatio="none"
          className="pointer-events-none absolute -right-1 top-0 hidden h-full w-24 lg:block"
        >
          <path
            d="M 120 0 L 120 800 L 10 800 C 85 580, 95 220, 10 0 Z"
            fill="#FBF7EF"
          />
        </svg>
        {/* Mobile bottom organic wave */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 90"
          preserveAspectRatio="none"
          className="pointer-events-none absolute -bottom-1 left-0 h-12 w-full lg:hidden"
        >
          <path
            d="M 0 0 Q 400 100 800 0 L 800 90 L 0 90 Z"
            fill="#FBF7EF"
          />
        </svg>
        {/* Subtle dashed road arc */}
        <svg
          aria-hidden="true"
          viewBox="0 0 400 200"
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 opacity-25"
        >
          <path
            d="M -40 120 Q 200 10 440 120"
            fill="none"
            stroke="#141D2E"
            strokeWidth="22"
          />
          <path
            d="M -40 120 Q 200 10 440 120"
            fill="none"
            stroke="#FBF7EF"
            strokeWidth="3"
            strokeDasharray="12 12"
          />
        </svg>

        {/* Mobile Top Bar inside Amber Hero */}
        <div className="relative z-10 mb-6 flex w-full items-center justify-between lg:hidden">
          <Link to="/" className="inline-flex items-center rounded-xl bg-white/95 px-2.5 py-1 shadow-xs">
            <img src="/logo.png" alt="Transpory" className="h-6 w-auto object-contain" />
          </Link>
          <button
            type="button"
            onClick={() => setLang(isAr ? "fr" : "ar")}
            className="rounded-full bg-white/25 px-3.5 py-1 text-xs font-extrabold text-white backdrop-blur-xs"
          >
            {isAr ? "FR" : "العربية"}
          </button>
        </div>

        {/* White Circular Role Icon Badge */}
        <div className="relative z-10 grid h-36 w-36 place-items-center rounded-full bg-white p-5 shadow-[0_18px_40px_rgba(20,29,46,0.18)] sm:h-44 sm:w-44">
          <img
            src={currentRole.icon}
            alt={currentRole.title}
            className="h-full w-full object-contain"
          />
        </div>

        <h1 className="relative z-10 mt-6 text-3xl font-black tracking-tight text-white drop-shadow-xs sm:text-4xl">
          {currentRole.title}
        </h1>
        <p className="relative z-10 mt-2 text-sm font-medium text-white/90 sm:text-base">
          {currentRole.subtitle}
        </p>
      </div>

      {/* Right / Bottom Form Panel */}
      <div className="relative flex flex-1 flex-col justify-between px-5 py-6 sm:px-10 lg:px-16 lg:py-8">
        {/* Desktop Top Bar */}
        <div className="hidden items-center justify-between lg:flex">
          <div className="w-24" />
          <Link to="/" className="inline-flex items-center">
            <img src="/logo.png" alt="Transpory" className="h-14 w-auto object-contain" />
          </Link>
          <button
            type="button"
            onClick={() => setLang(isAr ? "fr" : "ar")}
            className="rounded-full bg-[#E5A90E] px-6 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#D59B08]"
          >
            {isAr ? "Français" : "العربية"}
          </button>
        </div>

        {/* Cream Login Card */}
        <div className="mx-auto my-auto w-full max-w-md py-4">
          <form
            onSubmit={handleSubmit}
            className="rounded-[24px] border-t-4 border-[#E5A90E] bg-[#FFF8E6] p-6 shadow-[0_18px_44px_rgba(20,29,46,0.08)] sm:p-8"
          >
            {twoFactorChallenge ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    {isAr ? "رمز المصادقة الثنائية (2FA)" : "Code d'authentification (2FA)"}
                  </label>
                  <div className="relative mt-2">
                    <span className="pointer-events-none absolute left-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-[#E5A90E] text-[#141D2E]">
                      <FiLock className="text-sm" />
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={twoFactorCode}
                      onChange={(e) => setTwoFactorCode(e.target.value)}
                      placeholder="000000"
                      className="w-full rounded-full border border-[#D9A726]/60 bg-[#FBF0CE] py-3 pl-12 pr-4 text-center text-base font-extrabold tracking-[0.25em] text-[#141D2E] focus:border-[#D59B08] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="relative flex h-12 w-full items-center justify-center rounded-full bg-gradient-to-r from-[#E5A90E] to-[#D59B08] text-sm font-extrabold text-[#141D2E] shadow-md transition hover:brightness-105 disabled:opacity-60"
                >
                  <span>{submitting ? t("loading") : (isAr ? "تأكيد الرمز" : "Vérifier le code")}</span>
                  <span className="absolute right-1.5 grid h-9 w-9 place-items-center rounded-full bg-[#141D2E] text-amber-400">
                    <FiArrowRight />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTwoFactorChallenge("");
                    setTwoFactorCode("");
                  }}
                  className="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  {isAr ? "العودة لتسجيل الدخول" : "Retour à la connexion"}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    {isAr ? "البريد الإلكتروني" : "Email"}
                  </label>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute left-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-[#E5A90E] text-[#141D2E]">
                      <FiMail className="text-sm" />
                    </span>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm((c) => ({ ...c, email: e.target.value }))}
                      placeholder={currentRole.placeholder}
                      className="w-full rounded-full border border-[#D9A726]/60 bg-[#FBF0CE] py-3 pl-12 pr-4 text-sm font-medium text-[#141D2E] placeholder:text-slate-500 focus:border-[#D59B08] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    {isAr ? "كلمة المرور" : "Mot de passe"}
                  </label>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute left-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-[#E5A90E] text-[#141D2E]">
                      <FiLock className="text-sm" />
                    </span>
                    <input
                      type={showPassword ? "text" : "password"}
                      value={form.password}
                      onChange={(e) => setForm((c) => ({ ...c, password: e.target.value }))}
                      placeholder="••••••••"
                      className="w-full rounded-full border border-[#D9A726]/60 bg-[#FBF0CE] py-3 pl-12 pr-11 text-sm font-medium text-[#141D2E] placeholder:text-slate-500 focus:border-[#D59B08] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label="Toggle password visibility"
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-900"
                    >
                      {showPassword ? <FiEyeOff /> : <FiEye />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="relative mt-2 flex h-12 w-full items-center justify-center rounded-full bg-gradient-to-r from-[#E5A90E] to-[#D59B08] text-sm font-extrabold text-[#141D2E] shadow-md transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
                >
                  <span>{submitting ? t("loading") : (isAr ? "تسجيل الدخول" : "Se connecter")}</span>
                  <span className="absolute right-1.5 grid h-9 w-9 place-items-center rounded-full bg-[#141D2E] text-amber-400">
                    <FiArrowRight />
                  </span>
                </button>
              </div>
            )}
          </form>

          <div className="mt-5 text-center">
            <Link
              to="/choose-role"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-[#141D2E]"
            >
              <FiArrowLeft className="text-sm" />
              <span>{isAr ? "تغيير الفضاء" : "Changer d'espace"}</span>
            </Link>
          </div>
        </div>

        <div className="hidden h-4 lg:block" />
      </div>
    </div>
  );
}

export default SignIn;
