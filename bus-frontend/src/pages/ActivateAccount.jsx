import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { HiLockClosed, HiCheckCircle } from "react-icons/hi2";
import api from "../api/axios";
import { useLanguage, LangSwitcher } from "../i18n";

function ActivateAccount() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const email = searchParams.get("email") || "";

  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const hasValidParams = Boolean(token && email);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!hasValidParams) {
      toast.error(t("activateInvalidLink"));
      return;
    }

    if (password.length < 8) {
      toast.error(t("passwordMinLength"));
      return;
    }

    if (password !== passwordConfirmation) {
      toast.error(t("passwordMismatch"));
      return;
    }

    setSubmitting(true);
    try {
      await api.post("/activate-account", {
        email,
        token,
        password,
        password_confirmation: passwordConfirmation,
      });
      toast.success(t("activateSuccess"));
      navigate("/signin", { replace: true });
    } catch (error) {
      toast.error(error?.response?.data?.message || t("activateInvalidLink"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-page px-4 py-8 text-main flex items-center justify-center">
      <div className="w-full max-w-md rounded-[32px] border border-line bg-card p-8 shadow-[var(--shadow-panel)] space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex h-12 items-center justify-center rounded-2xl border border-line bg-white px-3 shadow-[var(--shadow-soft)]">
            <img src="/logo.png" alt="Transpory logo" className="h-7 w-auto object-contain" />
          </div>
          <LangSwitcher />
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl font-extrabold tracking-tight text-main">{t("activateTitle")}</h1>
          <p className="text-sm leading-6 text-muted">{t("activateDesc")}</p>
        </div>

        {!hasValidParams ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-700">
            {t("activateInvalidLink")}
          </div>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-[0.14em] text-muted">
                {t("email")}
              </label>
              <input
                type="email"
                value={email}
                readOnly
                className="w-full rounded-2xl border border-line bg-card-soft px-4 py-3 text-sm text-muted outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-[0.14em] text-muted">
                {t("newPassword")}
              </label>
              <div className="flex items-center gap-2 rounded-2xl border border-line bg-white px-4 py-3">
                <HiLockClosed className="text-muted" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-transparent text-sm text-main outline-none"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-[0.14em] text-muted">
                {t("confirmPassword")}
              </label>
              <div className="flex items-center gap-2 rounded-2xl border border-line bg-white px-4 py-3">
                <HiCheckCircle className="text-muted" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={passwordConfirmation}
                  onChange={(e) => setPasswordConfirmation(e.target.value)}
                  className="w-full bg-transparent text-sm text-main outline-none"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-accent px-6 py-3.5 text-sm font-bold text-slate-950 shadow-sm transition hover:brightness-95 disabled:opacity-60"
            >
              {submitting ? t("activating") : t("activateBtn")}
            </button>
          </form>
        )}

        <div className="text-center text-sm text-muted">
          <Link to="/signin" className="font-semibold text-main hover:underline">
            {t("signIn")}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default ActivateAccount;
