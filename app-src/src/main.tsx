import { createRoot } from "react-dom/client";
import "@fontsource-variable/vazirmatn/index.css";
import "@fontsource/lalezar/index.css";
import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(<App />);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(new URL("sw.js", document.baseURI))
      .catch((err) => console.warn("ثبت Service Worker ناموفق بود:", err));
  });
}
