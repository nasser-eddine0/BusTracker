import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import ActionButton from "../../../components/ui/ActionButton";
import PanelCard from "../../../components/ui/PanelCard";
import SectionHeader from "../../../components/ui/SectionHeader";
import { fetchSchoolSettings, updateSchoolSettings } from "../../../api/admin";
import { useLanguage } from "../../../i18n";

function SchoolSettingsPage() {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [meta, setMeta] = useState({ subdomain: "", maxBuses: 0, subscriptionStatus: "" });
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
    fetchSchoolSettings()
      .then((data) => {
        if (!active || !data?.settings) return;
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
    </div>
  );
}

export default SchoolSettingsPage;
