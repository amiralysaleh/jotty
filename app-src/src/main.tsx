import { createRoot } from "react-dom/client";
import "@fontsource-variable/vazirmatn/index.css";
import "@fontsource/lalezar/index.css";
import "./index.css";
import App from "./App";
import { I18nProvider, applyDocumentLang, readStoredLang } from "./lib/i18n";

// زبان ذخیره‌شده (یا پیش‌فرض fa) را پیش از رندر روی سند اعمال کن
applyDocumentLang(readStoredLang());

createRoot(document.getElementById("root")!).render(
  <I18nProvider>
    <App />
  </I18nProvider>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(new URL("sw.js", document.baseURI))
      .catch((err) => console.warn("ثبت Service Worker ناموفق بود:", err));
  });
}
