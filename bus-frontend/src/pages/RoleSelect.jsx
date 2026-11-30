import { Link } from "react-router-dom";
import { useLanguage } from "../i18n";

function RoleSelect() {
  const { lang, setLang } = useLanguage();
  const isAr = lang === "ar";

  const cards = [
    {
      id: "admin",
      title: isAr ? "الإدارة" : "Administrateur",
      icon: "/images/school-icon.png",
      dark: false,
      desktopPos: "md:left-4 md:top-[42%] lg:left-8",
    },
    {
      id: "driver",
      title: isAr ? "السائق" : "Chauffeur",
      icon: "/images/driver-icon.png",
      dark: true,
      desktopPos: "md:left-[56%] md:bottom-2 lg:left-[58%]",
    },
    {
      id: "parent",
      title: isAr ? "ولي الأمر" : "Parent",
      icon: "/images/parent-icon.png",
      dark: false,
      desktopPos: "md:right-4 md:top-[48%] lg:right-8",
    },
  ];

  return (
    <div
      className="flex min-h-screen flex-col bg-[#FBF7EF] text-slate-900"
      dir={isAr ? "rtl" : "ltr"}
    >
      {/* Top Bar */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 pt-5 sm:px-8">
        <Link
          to="/"
          className="inline-flex h-13 items-center rounded-full bg-[#141D2E] px-5 shadow-md transition hover:opacity-95"
        >
          <img src="/logo.png" alt="Transpory" className="h-8 w-auto object-contain" />
        </Link>

        <button
          type="button"
          onClick={() => setLang(isAr ? "fr" : "ar")}
          className="rounded-full border border-slate-300/80 bg-white/90 px-6 py-2.5 text-sm font-extrabold text-slate-800 shadow-xs transition hover:bg-white"
        >
          {isAr ? "Français" : "العربية"}
        </button>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 py-6 sm:px-8">
        <h2 className="mb-2 text-center text-xs font-extrabold uppercase tracking-[0.22em] text-amber-700">
          {isAr ? "نقل مدرسي" : "Transport scolaire"}
        </h2>
        <h1 className="text-center text-3xl font-black tracking-tight text-[#141D2E] sm:text-5xl">
          {isAr ? "اختر فضاءك." : "Choisissez votre espace."}
        </h1>

        {/* Desktop Diorama + Floating Role Cards */}
        <div className="relative mt-6 w-full max-w-4xl">
          <div className="mx-auto flex justify-center">
            <img
              src="/images/isometric-bus-city.png"
              alt="Transpory school bus ecosystem"
              className="w-full max-w-[340px] select-none object-contain drop-shadow-xl sm:max-w-[540px] md:max-w-[660px]"
            />
          </div>

          {/* Desktop Floating Cards */}
          <div className="hidden md:block">
            {cards.map((card) => (
              <Link
                key={card.id}
                to={`/signin?role=${card.id}`}
                className={`group absolute z-10 flex w-44 flex-col items-center rounded-2xl px-5 py-4 shadow-[0_14px_34px_rgba(20,29,46,0.14)] transition duration-200 hover:-translate-y-1.5 ${card.desktopPos} ${
                  card.dark
                    ? "bg-[#141D2E] text-white"
                    : "border border-slate-200/70 bg-white/95 text-[#141D2E] backdrop-blur-sm"
                }`}
              >
                <img
                  src={card.icon}
                  alt={card.title}
                  className="h-16 w-16 object-contain transition-transform duration-200 group-hover:scale-105"
                />
                <span className="mt-2 text-base font-extrabold tracking-tight">{card.title}</span>
              </Link>
            ))}
          </div>

          {/* Mobile Stacked Cards */}
          <div className="mt-4 grid grid-cols-2 gap-3 md:hidden">
            <Link
              to="/signin?role=admin"
              className="col-span-2 mx-auto flex w-52 flex-col items-center rounded-2xl border border-slate-200/70 bg-white px-5 py-4 shadow-md"
            >
              <img src="/images/school-icon.png" alt={cards[0].title} className="h-14 w-14 object-contain" />
              <span className="mt-2 text-sm font-extrabold text-[#141D2E]">{cards[0].title}</span>
            </Link>
            <Link
              to="/signin?role=driver"
              className="flex flex-col items-center rounded-2xl bg-[#141D2E] px-4 py-4 text-white shadow-md"
            >
              <img src="/images/driver-icon.png" alt={cards[1].title} className="h-14 w-14 object-contain" />
              <span className="mt-2 text-sm font-extrabold">{cards[1].title}</span>
            </Link>
            <Link
              to="/signin?role=parent"
              className="flex flex-col items-center rounded-2xl border border-slate-200/70 bg-white px-4 py-4 text-[#141D2E] shadow-md"
            >
              <img src="/images/parent-icon.png" alt={cards[2].title} className="h-14 w-14 object-contain" />
              <span className="mt-2 text-sm font-extrabold">{cards[2].title}</span>
            </Link>
          </div>
        </div>

        <div className="mt-6 text-center">
          <Link
            to="/signin?role=super_admin"
            className="text-xs font-semibold text-slate-400 transition hover:text-slate-700"
          >
            {isAr ? "دخول إدارة المنصة (Super Admin)" : "Accès Super Admin"}
          </Link>
        </div>
      </main>
    </div>
  );
}

export default RoleSelect;
