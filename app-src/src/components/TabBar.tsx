import { Bell, ListChecks, StickyNote } from "lucide-react";
import { num } from "../lib/format";
import { t, useI18n, type I18nKey } from "../lib/i18n";

export type Tab = "notes" | "todo" | "reminders";

interface Props {
  tab: Tab;
  onChange: (tab: Tab) => void;
  taskBadge?: number;
  reminderBadge?: number;
}

const ITEMS: { id: Tab; labelKey: I18nKey; icon: typeof StickyNote }[] = [
  { id: "notes", labelKey: "tab.notes", icon: StickyNote },
  { id: "todo", labelKey: "tab.todo", icon: ListChecks },
  { id: "reminders", labelKey: "tab.reminders", icon: Bell },
];

export default function TabBar({ tab, onChange, taskBadge = 0, reminderBadge = 0 }: Props) {
  useI18n();
  return (
    <nav
      aria-label={t("tab.aria")}
      data-tabbar="true"
      className="tabbar relative z-30 flex flex-none items-stretch justify-around border-t border-white/10 bg-[#0d0d0d] md:hidden"
      style={{ paddingBottom: "var(--sab)" }}
    >
      {ITEMS.map(({ id, labelKey, icon: Icon }) => {
        const active = tab === id;
        const badge = id === "todo" ? taskBadge : id === "reminders" ? reminderBadge : 0;
        const label = t(labelKey);
        return (
          <button
            key={id}
            type="button"
            data-tab={id}
            onClick={() => onChange(id)}
            aria-current={active ? "page" : undefined}
            aria-label={label}
            className={`relative flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition ${
              active ? "text-[#f8a01c]" : "text-white/45"
            }`}
          >
            <span className="relative grid place-items-center">
              <Icon size={22} strokeWidth={active ? 2.4 : 1.9} />
              {badge > 0 && (
                <span
                  data-badge={id}
                  aria-label={t("tab.badge", { n: num(badge) })}
                  className="absolute -top-1.5 -end-3 min-w-4 rounded-full bg-[#f8a01c] px-1 text-center text-[10px] font-bold leading-4 text-black"
                >
                  {num(badge)}
                </span>
              )}
            </span>
            {label}
            {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-[#f8a01c]" />}
          </button>
        );
      })}
    </nav>
  );
}
