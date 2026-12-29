import { Bell, ListChecks, StickyNote } from "lucide-react";
import { fa } from "../lib/format";

export type Tab = "notes" | "todo" | "reminders";

interface Props {
  tab: Tab;
  onChange: (tab: Tab) => void;
  taskBadge?: number;
  reminderBadge?: number;
}

const ITEMS: { id: Tab; label: string; icon: typeof StickyNote }[] = [
  { id: "notes", label: "یادداشت‌ها", icon: StickyNote },
  { id: "todo", label: "کارها", icon: ListChecks },
  { id: "reminders", label: "یادآورها", icon: Bell },
];

export default function TabBar({ tab, onChange, taskBadge = 0, reminderBadge = 0 }: Props) {
  return (
    <nav
      aria-label="بخش‌های Jotty"
      data-tabbar="true"
      className="tabbar relative z-30 flex flex-none items-stretch justify-around border-t border-white/10 bg-[#0d0d0d]"
      style={{ paddingBottom: "var(--sab)" }}
    >
      {ITEMS.map(({ id, label, icon: Icon }) => {
        const active = tab === id;
        const badge = id === "todo" ? taskBadge : id === "reminders" ? reminderBadge : 0;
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
                  aria-label={`${fa(badge)} مورد`}
                  className="absolute -top-1.5 -right-3 min-w-4 rounded-full bg-[#f8a01c] px-1 text-center text-[10px] font-bold leading-4 text-black"
                >
                  {fa(badge)}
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
