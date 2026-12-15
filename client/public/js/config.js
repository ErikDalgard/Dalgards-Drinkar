const isLocal =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1";

const isDev =
  window.location.hostname === "dev.dalgardsdrinkar.com" ||
  window.location.hostname === "dalgardsdrinkar-dev.dalgard-erik.workers.dev";

const API_BASE = isLocal
  ? "http://localhost:8787"
  : isDev
    ? "https://dalgardsdrinkar-api-dev.dalgard-erik.workers.dev"
    : "https://dalgardsdrinkar-api.dalgard-erik.workers.dev";

const R2_BASE_URL =
  isLocal || isDev
    ? "https://pub-83faa7a86a754e4cb75268aefbb4d7c9.r2.dev/"
    : "https://pub-bc043636a580470b9ca005f040b69b9c.r2.dev/";


if (isDev || isLocal) {
  const initDevBanner = () => {
    const banner = document.getElementById("dev-banner");
    if (!banner) return;
    banner.hidden = false;
    banner.querySelector(".dev-banner-close")?.addEventListener("click", () => {
      banner.hidden = true;
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDevBanner);
  } else {
    initDevBanner();
  }
}