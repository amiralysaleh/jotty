import type { ReactNode } from "react";
import Portal from "./Portal";

interface Props {
  label: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

/** شیت پایینی مشترک (داخل قاب گوشی) — هرگز زیر Dynamic Island نمی‌رود.
 *  از طریق Portal در لایهٔ ریشه (overlay-root) رندر می‌شود تا بالاتر از TabBar و
 *  بیرون از stacking context ویرایشگر/صفحه‌ها باشد؛ دکمهٔ ذخیره هرگز زیر TabBar بریده نمی‌شود. */
export default function Sheet({ label, onClose, children, className }: Props) {
  return (
    <Portal>
      <div
        className="pointer-events-auto absolute inset-0 z-[90] flex items-end bg-black/70 backdrop-blur-[2px]"
        style={{ paddingTop: "var(--sat)" }}
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={label}
          className={`rise no-scrollbar scroll-y max-h-[90%] w-full rounded-t-[32px] bg-[#1b1b1b] p-6 text-white ${className || ""}`}
          style={{ paddingBottom: "calc(var(--sab) + 16px)" }}
          onClick={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      </div>
    </Portal>
  );
}
