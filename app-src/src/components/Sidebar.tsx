import { Bell, ListChecks, Mic, Plus, Settings2, StickyNote } from "lucide-react";
import Mascot from "./Mascot";
import { num } from "../lib/format";
import { t, useI18n, type I18nKey } from "../lib/i18n";
import { APP_VERSION, APP_VERSION_FA } from "../lib/version";
import type { Tab } from "./TabBar";

interface Props {
  tab: Tab;
  onChange: (tab: Tab) => void;
  taskBadge?: number;
  reminderBadge?: number;
  onRecord: () => void;
  onType: () => void;
  onSettings: () => void;
}

const ITEMS: { id: Tab; labelKey: I18nKey; icon: typeof StickyNote }[] = [
  { id: "notes", labelKey: "tab.notes", icon: StickyNote },
  { id: "todo", labelKey: "tab.todo", icon: ListChecks },
  { id: "reminders", labelKey: "tab.reminders", icon: Bell },
];

/** ناوبری کناری تبلت/دسکتاپ — روی موبایل (< md) مخفی است و همان TabBar پایین می‌ماند.
 *  تبلت (md: 768–1023): ریل جمع‌وجور ۸۴px با آیکون‌ها؛ دسکتاپ (lg: 1024+): سایدبار کامل ۲۵۲px.
 *  همیشه در سمت start قرار می‌گیرد (راست در فارسی RTL، چپ در انگلیسی LTR). */
export default function Sidebar({
  tab,
  onChange,
  taskBadge = 0,
  reminderBadge = 0,
  onRecord,
  onType,
  onSettings,
}: Props) {
  const { lang } = useI18n();
  return (
    <aside
      data-sidebar="true"
      aria-label={t("nav.aria")}
      className="hidden min-h-0 flex-none flex-col border-e border-[#1f1f1f] bg-[#0d0d0d] px-3 md:flex md:w-[84px] lg:w-[252px] lg:px-4"
      style={{ paddingTop: "calc(var(--sat) + 18px)", paddingBottom: "calc(var(--sab) + 16px)" }}
    >
      {/* مسکات + نام Jotty */}
      <div className="flex flex-col items-center gap-1 lg:flex-row lg:gap-3 lg:px-1">
        <div
          data-sidebar-mascot
          data-header-mascot
          data-mascot-anchor="header"
          className="grid shrink-0 place-items-center"
        >
          <Mascot size={58} state="idle" mood="happy" follow />
        </div>
        <div className="hidden min-w-0 lg:block">
          <div className="font-display text-[28px] leading-none">Jotty</div>
        </div>
      </div>

      {/* دکمه‌های اصلی: بزن و بگو + یادداشت جدید */}
      <div className="mt-5 flex flex-col items-center gap-2 lg:items-stretch">
        <button
          type="button"
          data-sidebar-record
          onClick={onRecord}
          aria-label={t("home.record")}
          title={t("home.record")}
          className="flex size-14 items-center justify-center gap-2 rounded-full bg-[#f8a01c] font-bold text-black transition hover:brightness-105 active:scale-95 lg:h-14 lg:w-full lg:px-4"
        >
          <Mic size={24} />
          <span className="hidden text-[15px] lg:inline">{t("home.record")}</span>
        </button>
        <button
          type="button"
          data-sidebar-new-note
          onClick={onType}
          aria-label={t("nav.newNote")}
          title={t("nav.newNote")}
          className="flex size-12 items-center justify-center gap-2 rounded-full bg-[#171717] text-white/80 ring-1 ring-white/10 transition hover:bg-[#1f1f1f] hover:text-white active:scale-95 lg:h-12 lg:w-full lg:px-4"
        >
          <Plus size={22} />
          <span className="hidden text-sm font-bold lg:inline">{t("nav.newNote")}</span>
        </button>
      </div>

      {/* آیتم‌های ناوبری */}
      <nav aria-label={t("tab.aria")} className="mt-6 flex flex-1 flex-col items-center gap-1.5 lg:items-stretch">
        {ITEMS.map(({ id, labelKey, icon: Icon }) => {
          const active = tab === id;
          const badge = id === "todo" ? taskBadge : id === "reminders" ? reminderBadge : 0;
          const label = t(labelKey);
          return (
            <button
              key={id}
              type="button"
              data-sidebar-tab={id}
              onClick={() => onChange(id)}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              title={label}
              className={`relative flex size-12 items-center justify-center gap-3 rounded-2xl transition lg:h-12 lg:w-full lg:justify-start lg:px-4 ${
                active
                  ? "bg-[#1c1c1c] text-[#f8a01c] ring-1 ring-[#f8a01c]/30"
                  : "text-white/55 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              <span className="relative grid place-items-center">
                <Icon size={22} strokeWidth={active ? 2.4 : 1.9} />
                {badge > 0 && (
                  <span
                    data-sidebar-badge={id}
                    aria-label={t("tab.badge", { n: num(badge) })}
                    className="absolute -top-1.5 -end-2.5 min-w-4 rounded-full bg-[#f8a01c] px-1 text-center text-[10px] font-bold leading-4 text-black lg:hidden"
                  >
                    {num(badge)}
                  </span>
                )}
              </span>
              <span className="hidden text-sm font-bold lg:inline">{label}</span>
              {badge > 0 && (
                <span
                  data-sidebar-badge-lg={id}
                  className="ms-auto hidden rounded-full bg-[#f8a01c] px-2 text-[11px] font-bold leading-5 text-black lg:inline-block"
                >
                  {num(badge)}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* پایین: تنظیمات + نسخه */}
      <div className="mt-3 flex flex-col items-center gap-1.5 lg:items-stretch">
        <button
          type="button"
          data-sidebar-settings
          onClick={onSettings}
          aria-label={t("common.settings")}
          title={t("common.settings")}
          className="flex size-12 items-center justify-center gap-3 rounded-2xl text-white/55 transition hover:bg-white/[0.05] hover:text-white lg:h-12 lg:w-full lg:justify-start lg:px-4"
        >
          <Settings2 size={21} />
          <span className="hidden text-sm font-medium lg:inline">{t("common.settings")}</span>
        </button>
        <div data-sidebar-version className="hidden text-center text-[11px] font-medium text-white/25 lg:block">
          {lang === "fa" ? APP_VERSION_FA : APP_VERSION}
        </div>
      </div>
    </aside>
  );
}
