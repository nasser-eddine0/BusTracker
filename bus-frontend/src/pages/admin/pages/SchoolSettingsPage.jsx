import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import ActionButton from "../../../components/ui/ActionButton";
import PanelCard from "../../../components/ui/PanelCard";
import SectionHeader from "../../../components/ui/SectionHeader";
import {
  confirmSchoolAdmin2fa,
  disableSchoolAdmin2fa,
  fetchSchoolAdmin2faStatus,
  fetchSchoolAuditLogs,
  fetchSchoolSettings,
  setupSchoolAdmin2fa,
  updateSchoolSettings,
} from "../../../api/admin";
import { useLanguage } from "../../../i18n";

function SchoolSettingsPage() {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [meta, setMeta] = useState({ subdomain: "", maxBuses: 0, subscriptionStatus: "" });
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorSetup, setTwoFactorSetup] = useState(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [auditLogs, setAuditLogs] = useState([]);
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    schoolHours: "",
    holidays: "",
    primaryColor: "#f59e0b",
    logoPath: "",
  });

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchSchoolSettings(),
      fetchSchoolAdmin2faStatus().catch(() => ({ two_factor_enabled: false })),
      fetchSchoolAuditLogs({ per_page: 15 }).catch(() => ({ logs: [] })),
    ])
      .then(([data, twoFaData, logsData]) => {
        if (!active) return;
        setTwoFactorEnabled(Boolean(twoFaData?.two_factor_enabled));
        setAuditLogs(logsData?.logs || []);
        if (!data?.settings) return;
        const s = data.settings;
        setMeta({
          subdomain: s.subdomain || "",
          maxBuses: s.maxBuses ?? 0,
          subscriptionStatus: s.subscriptionStatus || "inactive",
        });
        setForm({
          name: s.name || "",
          email: s.email || "",
          phone: s.phone || "",
          address: s.address || "",
          schoolHours: s.schoolHours || "",
          holidays: s.holidays || "",
          primaryColor: s.primaryColor || "#f59e0b",
          logoPath: s.logoPath || "",
        });
      })
      .catch(() => toast.error(t("loadError")))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [t]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await updateSchoolSettings(form);
      toast.success(t("saved"));
    } catch (error) {
      toast.error(error?.response?.data?.message || t("saveError"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <PanelCard>
        <p className="text-sm font-medium text-muted">{t("loading")}</p>
      </PanelCard>
    );
  }

  return (
    <div className="space-y-6">
      <PanelCard className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <SectionHeader
            eyebrow={t("settings")}
            title="School Settings"
            description="Manage your school profile, contact details, schedule hours, and holidays."
          />
          <div className="flex flex-wrap gap-2 text-xs font-bold">
            <span className="rounded-full border border-line bg-card-soft px-3 py-1.5 text-muted">
              Subdomain: {meta.subdomain || "-"}
            </span>
            <span className="rounded-full border border-line bg-card-soft px-3 py-1.5 text-muted">
              Max Buses: {meta.maxBuses}
            </span>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-emerald-700">
              {meta.subscriptionStatus}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">School Name</span>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((c) => ({ ...c, name: e.target.value }))}
              className="app-input"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">{t("email")}</span>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm((c) => ({ ...c, email: e.target.value }))}
              className="app-input"
              placeholder="contact@school.ma"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">{t("phone")}</span>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm((c) => ({ ...c, phone: e.target.value }))}
              className="app-input"
              placeholder="+212 5XX XX XX XX"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">School Hours</span>
            <input
              type="text"
              value={form.schoolHours}
              onChange={(e) => setForm((c) => ({ ...c, schoolHours: e.target.value }))}
              className="app-input"
              placeholder="08:00 - 16:30"
            />
          </label>

          <label className="block space-y-1.5 md:col-span-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">Address</span>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm((c) => ({ ...c, address: e.target.value }))}
              className="app-input"
            />
          </label>

          <label className="block space-y-1.5 md:col-span-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">Holidays & Closures</span>
            <textarea
              rows={3}
              value={form.holidays}
              onChange={(e) => setForm((c) => ({ ...c, holidays: e.target.value }))}
              className="app-input min-h-[88px] py-3"
              placeholder="List school holidays or special schedule notes..."
            />
          </label>

          <div className="md:col-span-2 flex justify-end pt-2">
            <ActionButton type="submit" disabled={saving}>
              {saving ? t("loading") : t("save")}
            </ActionButton>
          </div>
        </form>
      </PanelCard>

      <PanelCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-extrabold text-main">Sécurité &amp; 2FA (Optionnel)</h3>
            <p className="text-xs text-muted">
              Protégez votre compte administrateur d&apos;école avec une authentification à deux facteurs (TOTP).
            </p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${
            twoFactorEnabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
          }`}>
            {twoFactorEnabled ? "2FA Activée" : "2FA Désactivée"}
          </span>
        </div>

        {!twoFactorEnabled && !twoFactorSetup ? (
          <div className="mt-4">
            <ActionButton
              type="button"
              disabled={twoFactorBusy}
              onClick={async () => {
                setTwoFactorBusy(true);
                try {
                  const res = await setupSchoolAdmin2fa();
                  setTwoFactorSetup(res);
                } catch (err) {
                  toast.error(err?.response?.data?.message || t("saveError"));
                } finally {
                  setTwoFactorBusy(false);
                }
              }}
            >
              Activer 2FA
            </ActionButton>
          </div>
        ) : null}

        {!twoFactorEnabled && twoFactorSetup ? (
          <form
            className="mt-4 space-y-3 rounded-2xl border border-line bg-card-soft p-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setTwoFactorBusy(true);
              try {
                await confirmSchoolAdmin2fa(twoFactorCode.trim());
                setTwoFactorEnabled(true);
                setTwoFactorSetup(null);
                setTwoFactorCode("");
                toast.success("2FA activée.");
              } catch (err) {
                toast.error(err?.response?.data?.message || t("saveError"));
              } finally {
                setTwoFactorBusy(false);
              }
            }}
          >
            <p className="text-xs font-semibold text-main">
              Clé secrète (Google Authenticator / Authy) : <code className="rounded bg-white px-2 py-0.5 font-mono">{twoFactorSetup.secret}</code>
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(e.target.value)}
                placeholder="Code à 6 chiffres"
                className="rounded-xl border border-line bg-white px-3 py-2 text-sm text-main"
              />
              <ActionButton type="submit" disabled={twoFactorBusy}>
                Confirmer 2FA
              </ActionButton>
            </div>
          </form>
        ) : null}

        {twoFactorEnabled ? (
          <form
            className="mt-4 flex flex-wrap gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              setTwoFactorBusy(true);
              try {
                await disableSchoolAdmin2fa({ current_password: disablePassword, code: twoFactorCode.trim() });
                setTwoFactorEnabled(false);
                setDisablePassword("");
                setTwoFactorCode("");
                toast.success("2FA désactivée.");
              } catch (err) {
                toast.error(err?.response?.data?.message || t("saveError"));
              } finally {
                setTwoFactorBusy(false);
              }
            }}
          >
            <input
              type="password"
              required
              value={disablePassword}
              onChange={(e) => setDisablePassword(e.target.value)}
              placeholder="Mot de passe actuel"
              className="rounded-xl border border-line bg-white px-3 py-2 text-sm text-main"
            />
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={twoFactorCode}
              onChange={(e) => setTwoFactorCode(e.target.value)}
              placeholder="Code 2FA"
              className="rounded-xl border border-line bg-white px-3 py-2 text-sm text-main"
            />
            <ActionButton type="submit" variant="danger" disabled={twoFactorBusy}>
              Désactiver 2FA
            </ActionButton>
          </form>
        ) : null}
      </PanelCard>

      <PanelCard>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-extrabold text-main">Journal d&apos;audit de l&apos;école</h3>
            <p className="text-xs text-muted">Dernières actions sensibles enregistrées pour votre établissement.</p>
          </div>
        </div>
        <div className="mt-4 space-y-2">
          {auditLogs.length === 0 ? (
            <p className="text-sm text-muted">Aucune entrée enregistrée pour le moment.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-card-soft px-4 py-2.5 text-xs">
                <div className="min-w-0">
                  <span className="font-bold text-main">{log.action}</span>
                  <span className="mx-2 text-muted">•</span>
                  <span className="text-muted">{log.description}</span>
                </div>
                <div className="text-right text-[11px] text-muted">
                  {log.actorName} • {log.createdAt ? new Date(log.createdAt).toLocaleString() : ""}
                </div>
              </div>
            ))
          )}
        </div>
      </PanelCard>
    </div>
  );
}

export default SchoolSettingsPage;
