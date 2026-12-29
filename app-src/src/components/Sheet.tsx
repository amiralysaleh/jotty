import type { ReactNode } from "react";

interface Props {
  label: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

/** شیت پایینی مشترک (داخل قاب گوشی) */
export default function Sheet({ label, onClose, children, className }: Props) {
  return (
    <div className="absolute inset-0 z-30 flex items-end bg-black/70 backdrop-blur-[2px]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`rise no-scrollbar safe-pb max-h-[92%] w-full overflow-y-auto rounded-t-[32px] bg-[#1b1b1b] p-6 ${className || ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
