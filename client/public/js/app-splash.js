(() => {
  if (window.navigator.standalone !== true && !window.matchMedia("(display-mode: standalone)").matches) return;

  document.documentElement.classList.add("is-standalone");
  const splashStartedAt = performance.now();
  let dismissScheduled = false;
  const dismissSplash = () => {
    if (dismissScheduled) return;
    const splash = document.getElementById("app-splash");
    if (!splash) return;
    dismissScheduled = true;
    splash.classList.add("is-dismissing");
    window.setTimeout(() => splash.remove(), 350);
  };

  document.addEventListener("app:initial-render", () => {
    window.setTimeout(
      dismissSplash,
      Math.max(0, 1100 - (performance.now() - splashStartedAt)),
    );
  }, { once: true });
  window.setTimeout(dismissSplash, 2500);
})();
