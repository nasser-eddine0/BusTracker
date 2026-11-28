import { Link } from "react-router-dom";
import { useLanguage, LangSwitcher } from "../i18n";

function LegalPage({ type = "privacy" }) {
  const { lang } = useLanguage();
  const isPrivacy = type === "privacy";

  const content = lang === "ar"
    ? {
        title: isPrivacy ? "سياسة الخصوصية وحماية المعطيات (قانون 09-08)" : "شروط الاستخدام واشتراك المدارس",
        subtitle: "Transpory — منصة إدارة وتتبع النقل المدرسي",
        sections: isPrivacy
          ? [
              {
                heading: "1. الإطار القانوني (القانون المغربي 09-08 و CNDP)",
                body: "تلتزم Transpory بحماية المعطيات ذات الطابع الشخصي وفقاً للقانون رقم 09-08 المتعلق بحماية الأشخاص الذاتيين تجاه معالجة المعطيات ذات الطابع الشخصي وتوجيهات اللجنة الوطنية لمراقبة حماية المعطيات ذات الطابع الشخصي (CNDP).",
              },
              {
                heading: "2. المعطيات المعالجة والغرض منها",
                body: "تُجمع فقط المعطيات الضرورية لتأمين النقل المدرسي: أسماء التلاميذ، عناوين الالتقاط، بيانات أولياء الأمور، بيانات السائقين، وموقع الحافلة المباشر أثناء الرحلات المصرح بها فقط.",
              },
              {
                heading: "3. أمان المعطيات وعزل المدارس",
                body: "تُعالج بيانات كل مدرسة في فضاء معزول تماماً (Tenant Isolation)، وتُشفّر الاتصالات عبر HTTPS/TLS، وتُقيّد صلاحيات التتبع المباشر بأولياء الأمور والسائقين المصرح لهم فقط.",
              },
              {
                heading: "4. حقوق الولوج والتصحيح والحذف",
                body: "يحق للمدارس وأولياء الأمور طلب الولوج إلى معطياتهم أو تصحيحها أو تصديرها أو حذفها وفق العقد والقانون المعمول به.",
              },
            ]
          : [
              {
                heading: "1. نطاق الخدمة",
                body: "توفر Transpory منصة SaaS للمدارس الخصوصية لتسيير أسطول النقل المدرسي وتتبعه في الوقت الحقيقي.",
              },
              {
                heading: "2. مسؤولية المدرسة والمنصة",
                body: "تتحمل المدرسة مسؤولية صحة بيانات التلاميذ وأولياء الأمور والحصول على موافقتهم القانونية، بينما تلتزم Transpory بتوفير الاستضافة الآمنة والنسخ الاحتياطي وتحديثات الأمان.",
              },
              {
                heading: "3. الاشتراكات وانتهاء العقد",
                body: "يتم احتساب الخدمة حسب الخطة المتفق عليها وحدود الحافلات، مع فترة سماح عند التأخر وإمكانية تصدير البيانات قبل الحذف الآمن.",
              },
            ],
        back: "العودة لتسجيل الدخول",
      }
    : {
        title: isPrivacy ? "Politique de confidentialité (Loi 09-08 / CNDP)" : "Conditions générales d'utilisation",
        subtitle: "Transpory — Plateforme SaaS de transport scolaire",
        sections: isPrivacy
          ? [
              {
                heading: "1. Conformité légale (Loi marocaine 09-08 & CNDP)",
                body: "Transpory s'engage à protéger les données personnelles conformément à la loi n° 09-08 relative à la protection des personnes physiques à l'égard du traitement des données à caractère personnel et aux exigences de la CNDP.",
              },
              {
                heading: "2. Données collectées et finalité",
                body: "Seules les données strictement nécessaires au transport scolaire sont traitées : identité de l'élève, point de ramassage, coordonnées des parents et chauffeurs, et géolocalisation du bus uniquement pendant les trajets actifs autorisés.",
              },
              {
                heading: "3. Sécurité et isolation des écoles",
                body: "Chaque établissement dispose d'un espace isolé (Tenant Isolation). Toutes les communications sont chiffrées via HTTPS/TLS et l'accès GPS est strictement limité aux parents et chauffeurs autorisés.",
              },
              {
                heading: "4. Droits d'accès, de rectification et de suppression",
                body: "Les établissements et les parents peuvent exercer leurs droits d'accès, d'export, de rectification et de suppression conformément au contrat et à la législation en vigueur.",
              },
            ]
          : [
              {
                heading: "1. Objet du service",
                body: "Transpory fournit aux établissements scolaires une plateforme SaaS de gestion et de suivi en temps réel du transport scolaire.",
              },
              {
                heading: "2. Responsabilités",
                body: "L'établissement est responsable de l'exactitude des fiches élèves/parents et des autorisations requises. Transpory assure l'hébergement sécurisé, les sauvegardes et la maintenance applicative.",
              },
              {
                heading: "3. Abonnements et résiliation",
                body: "L'accès est régi par le plan souscrit (limite de bus), avec période de grâce et droit d'export des données avant suppression sécurisée.",
              },
            ],
        back: "Retour à la connexion",
      };

  return (
    <div className="min-h-screen bg-page px-4 py-10 text-main">
      <div className="mx-auto max-w-3xl rounded-[32px] border border-line bg-card p-8 shadow-[var(--shadow-panel)] space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex h-11 items-center justify-center rounded-2xl border border-line bg-white px-3 shadow-[var(--shadow-soft)]">
            <img src="/logo.png" alt="Transpory logo" className="h-7 w-auto object-contain" />
          </div>
          <LangSwitcher />
        </div>

        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-muted">{content.subtitle}</p>
          <h1 className="text-3xl font-extrabold tracking-tight text-main">{content.title}</h1>
        </div>

        <div className="space-y-5">
          {content.sections.map((section) => (
            <section key={section.heading} className="rounded-2xl border border-line bg-card-soft p-5 space-y-2">
              <h2 className="text-base font-extrabold text-main">{section.heading}</h2>
              <p className="text-sm leading-7 text-muted">{section.body}</p>
            </section>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2 text-sm">
          <Link to="/signin" className="font-bold text-main hover:underline">
            {content.back}
          </Link>
          <div className="flex gap-4 text-muted">
            <Link to="/privacy" className="hover:text-main hover:underline">Privacy</Link>
            <Link to="/terms" className="hover:text-main hover:underline">Terms</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default LegalPage;
