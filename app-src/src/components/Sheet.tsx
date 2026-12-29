import type { ReactNode } from "react";

interface Props {
  label: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

/** شیت پایینی مشترک (داخل قاب گوشی) — هرگز زیر Dynamic Island نمی‌رود */
export default function Sheet({ label, onClose, children, className }: Props) {
  return (
    <div
      className="absolute inset-0 z-30 flex items-end bg-black/70 backdrop-blur-[2px]"
      style={{ paddingTop: "var(--sat)" }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`rise no-scrollbar max-h-full w-full overflow-y-auto rounded-t-[32px] bg-[#1b1b1b] p-6 ${className || ""}`}
        style={{ paddingBottom: "calc(var(--sab) + 1.5rem)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
