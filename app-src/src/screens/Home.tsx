import { useEffect, useState } from "react";
import { Bell, Check, ChevronLeft, Heart, Mic, Plus, Search, Settings2, X } from "lucide-react";
import Mascot from "../components/Mascot";
import CategoryIcon from "../components/CategoryIcon";
import { CATEGORIES, clock, dayGroup, fa, lines, reminderLabel, when } from "../lib/format";
import type { Category, Note } from "../lib/types";

type Filter = "all" | "favorite" | "archived" | Category;

interface Props {
  notes: Note[];
  onOpen: (id: string) => void;
  onRecord: () => void;
  onType: () => void;
  onSettings: () => void;
  onUpdate: (id: string, p: Partial<Note>) => void;
}

export default function Home({ notes, onOpen, onRecord, onType, onSettings, onUpdate }: Props) {
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [typing, setTyping] = useState(false);
  const [cheer, setCheer] = useState(false);

  useEffect(() => {
    if (!q) return setTyping(false);
    setTyping(true);
    const t = setTimeout(() => setTyping(false), 900);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(false), 3000);
    return () => clearTimeout(t);
  }, [cheer]);

  const active = notes.filter((n) => !n.archived);
  const shown = (filter === "archived" ? notes.filter((n) => n.archived) : active)
    .filter((n) => filter === "all" || filter === "archived" || (filter === "favorite" ? n.favorite : n.category === filter))
    .filter((n) => (n.title + " " + n.body).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.createdAt - a.createdAt);

  const featured = filter === "all" && !q ? shown.find((n) => n.isList) : undefined;
  const rest = shown.filter((n) => n !== featured);
  const groups = ["امروز", "دیروز", "قبلاً"]
    .map((label) => ({ label, items: rest.filter((n) => dayGroup(n.createdAt) === label) }))
    .filter((g) => g.items.length);

  const mascotState = cheer
    ? "done"
    : typing
      ? "thinking"
      : q && !shown.length
        ? "blocked"
        : !notes.length
          ? "waiting"
          : "idle";

  const chips: [Filter, string, number?][] = [
    ["all", "همه", active.length],
    ["favorite", "مهم"],
    ...(Object.entries(CATEGORIES) as [Category, string][]),
    ["archived", "بایگانی"],
  ];

  const toggle = (n: Note, item: string) =>
    onUpdate(n.id, { done: n.done.includes(item) ? n.done.filter((d) => d !== item) : [...n.done, item] });

  const emptyAll = !notes.length && filter === "all" && !q;
  const emptyShown = shown.length === 0 && !emptyAll;

  return (
    <div className="relative h-full">
      <div className="no-scrollbar safe-pt h-full overflow-y-auto px-5 pb-36">
        <header className="flex items-center gap-2">
          <button onClick={() => setCheer(true)} aria-label="سلام به مسکات">
            <Mascot size={76} state={mascotState} mood={cheer || (q && shown.length) ? "happy" : "neutral"} follow />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold">یادداشت‌های من</h1>
            <p className="text-xs text-white/45">{fa(active.length)} یادداشت</p>
          </div>
          <button onClick={onSettings} className="btn-round bg-[#171717]" aria-label="تنظیمات">
            <Settings2 size={20} />
          </button>
        </header>

        <label className="mt-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-[#171717] px-4 py-3.5 focus-within:border-[#f8a01c]">
          <Search size={20} className="text-white/50" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو در حرف‌هات…"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-white/40"
          />
          {q && (
            <button onClick={() => setQ("")} aria-label="پاک کردن جستجو">
              <X size={18} />
            </button>
          )}
        </label>

        <div className="no-scrollbar -mx-5 mt-4 flex gap-2 overflow-x-auto px-5">
          {chips.map(([key, label, count]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm transition ${
                filter === key ? "border-white bg-white text-black" : "border-white/20 text-white/60"
              }`}
            >
              {label}
              {count !== undefined && (
                <span className={`rounded-full px-2 text-xs ${filter === key ? "bg-black/10" : "bg-white/10"}`}>
                  {fa(count)}
                </span>
              )}
            </button>
          ))}
        </div>

        {emptyAll && (
          <div className="mt-12 flex flex-col items-center text-center">
            <Mascot size={112} state="waiting" mood="happy" follow />
            <p className="mt-2 text-base font-bold">هنوز چیزی این‌جا نیست</p>
            <p className="mt-1 max-w-60 text-xs leading-6 text-white/45">
              دکمهٔ نارنجی «بزن و بگو» رو بزن و هرچی تو ذهنته بگو؛ Jotty خودش می‌نویسه.
            </p>
          </div>
        )}

        {featured && (
          <section className="mt-5 rounded-2xl border border-white/10 bg-[#171717] p-4">
            <button onClick={() => onOpen(featured.id)} className="flex w-full items-center justify-between gap-2 text-right">
              <span className="min-w-0">
                <span className="block truncate font-bold">{featured.title || "چک‌لیست"}</span>
                <span className="block text-[11px] text-white/40">
                  {fa(lines(featured.body).filter((l) => featured.done.includes(l)).length)} از{" "}
                  {fa(lines(featured.body).length)} انجام شده
                </span>
              </span>
              <ChevronLeft size={18} className="shrink-0 text-white/40" />
            </button>
            <ul className="mt-2 border-t border-white/10 pt-2">
              {lines(featured.body)
                .slice(0, 3)
                .map((item, i) => {
                  const done = featured.done.includes(item);
                  return (
                    <li key={i}>
                      <button
                        onClick={() => toggle(featured, item)}
                        aria-pressed={done}
                        className="flex w-full items-center gap-3 py-1.5 text-right text-sm"
                      >
                        <span
                          className={`grid size-5 shrink-0 place-items-center rounded-md border ${
                            done ? "border-[#f8a01c] bg-[#f8a01c]" : "border-white/30"
                          }`}
                        >
                          {done && <Check size={13} strokeWidth={4} className="text-black" />}
                        </span>
                        <span className={`truncate ${done ? "text-white/35 line-through" : ""}`}>{item}</span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          </section>
        )}

        {groups.map((g) => (
          <section key={g.label} className="mt-5">
            <h2 className="mb-2 text-xs font-medium text-white/40">{g.label}</h2>
            <ul className="divide-y divide-white/[0.07] overflow-hidden rounded-2xl border border-white/10 bg-[#171717]">
              {g.items.map((n) => (
                <li key={n.id}>
                  <button
                    onClick={() => onOpen(n.id)}
                    className="flex h-[92px] w-full items-center gap-3 px-4 text-right transition hover:bg-white/[0.03] active:bg-white/[0.07]"
                  >
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-[#f8a01c]">
                      <CategoryIcon category={n.category} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold">{n.title || "بدون عنوان"}</span>
                        {n.favorite && <Heart size={12} className="shrink-0 text-[#f8a01c]" fill="currentColor" />}
                      </span>
                      <span className="mt-1 block truncate text-xs text-white/50">{lines(n.body).join("، ") || "خالی"}</span>
                      <span className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-white/35">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0">{when(n.createdAt)}</span>
                          {n.reminderAt && (
                            <span className="flex min-w-0 items-center gap-1 text-[#f8a01c]">
                              <Bell size={10} className="shrink-0" />
                              <span className="truncate">{reminderLabel(n.reminderAt)}</span>
                            </span>
                          )}
                        </span>
                        {n.duration > 0 && (
                          <span className="flex shrink-0 items-center gap-1">
                            <Mic size={11} />
                            {clock(n.duration)}
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {emptyShown && (
          <p className="mt-16 text-center text-sm text-white/50">
            {q ? "چیزی با این عبارت پیدا نشد." : filter === "archived" ? "بایگانی خالی است." : "چیزی این‌جا نیست."}
          </p>
        )}
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black via-black/85 to-transparent pt-10 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div
          className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/10 bg-white/10 p-2 backdrop-blur-xl"
          dir="ltr"
        >
          <button onClick={onType} className="btn-round size-14! bg-black" aria-label="یادداشت تایپی">
            <Plus size={24} />
          </button>
          <button
            onClick={onRecord}
            className="flex h-16 items-center gap-2 rounded-full bg-[#f8a01c] px-9 font-bold text-black transition active:scale-95"
          >
            <span dir="rtl">بزن و بگو</span>
            <Mic size={26} />
          </button>
        </div>
      </div>
    </div>
  );
}
