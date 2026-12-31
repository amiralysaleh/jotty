import { useEffect, type ReactNode } from "react";
import Portal from "./Portal";

interface Props {
  label: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** اندازهٔ دیالوگ مرکزی در تبلت/دسکتاپ (md+) */
  size?: "md" | "xl";
}

/** شیت پایینی مشترک (داخل قاب گوشی) — هرگز زیر Dynamic Island نمی‌رود.
 *  از طریق Portal در لایهٔ ریشه (overlay-root) رندر می‌شود تا بالاتر از TabBar و
 *  بیرون از stacking context ویرایشگر/صفحه‌ها باشد؛ دکمهٔ ذخیره هرگز زیر TabBar بریده نمی‌شود.
 *  در تبلت/دسکتاپ (md+) به دیالوگ مرکزی با گوشه‌های گرد و حاشیهٔ نازک تبدیل می‌شود. */
export default function Sheet({ label, onClose, children, className, size = "md" }: Props) {
  // روی دسکتاپ Escape شیت را می‌بندد (App وقتی شیتی باز است Escape را به شیت واگذار می‌کند)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <Portal>
      <div
        className="pointer-events-auto absolute inset-0 z-[90] flex items-end justify-center bg-black/70 pt-[var(--sat)] backdrop-blur-[2px] md:items-center md:px-6 md:pb-6 md:pt-6"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={label}
          data-sheet="true"
          className={`sheet-dialog rise no-scrollbar scroll-y max-h-[90%] w-full rounded-t-[32px] bg-[#1b1b1b] p-6 text-white md:max-h-[85dvh] md:rounded-t-[28px] md:rounded-b-[28px] md:border md:border-[#262626] md:p-6 ${
            size === "xl" ? "md:max-w-xl" : "md:max-w-lg"
          } ${className || ""}`}
          style={{ paddingBottom: "calc(var(--sab) + 16px)" }}
          onClick={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      </div>
    </Portal>
  );
}
