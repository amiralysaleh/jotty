import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/** رندر فرزندان در لایهٔ ریشهٔ شیت‌ها/مودال‌ها — بیرون از stacking context صفحه، ویرایشگر و TabBar
 *  تا همیشه بالاتر از همه (z-[80]+) دیده شوند و کلیپ نشوند. */
export default function Portal({ children }: { children: ReactNode }) {
  const host = typeof document !== "undefined" ? document.getElementById("overlay-root") : null;
  if (!host) return <>{children}</>;
  return createPortal(children, host);
}
