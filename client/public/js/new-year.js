const NEW_YEAR_FAVORITE_IDS = [
  "596",
  "285",
  "356",
  "370",
  "390",
  "418",
  "432",
  "444"
];

function isNewYearActive() {
  const now = new Date();
  const month = now.getMonth();
  const day = now.getDate();
  const forcePreview = new URLSearchParams(window.location.search).has("nyar");
  return forcePreview || (month === 11 && day === 28) || (month === 0 && day <= 3);
}

export function initNewYearTheme() {
  if (!isNewYearActive()) return;

  const now = new Date();
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  document.body.classList.add("new-year-theme");

  const heroTitle = document.querySelector(".hero-title");
  const heroWelcome = document.querySelector(".intro-welcome");

  if (heroTitle) {
    heroTitle.textContent = `Gott Nytt År! 🥂`;
  }
  if (heroWelcome) {
    heroWelcome.textContent = `Skåla in nyårsfirandet med en festlig drink som sätter guldkant på årets sista kväll. Här är våra nyårsfavoriter`;
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 1. Front-page hero fireworks only
  if (!reducedMotion) {
    const hero = document.querySelector(".hero-wrapper");
    if (hero) attachFireworksCanvas(hero, false);
  }

  // 2. Festive backdrop across the entire site (archive + drink detail):
  //    champagne bubbles, falling gold confetti & twinkling stars
  if (!reducedMotion) {
    const layer = document.createElement("div");
    layer.className = "ny-bubbles-layer";
    layer.setAttribute("aria-hidden", "true");

    // A. Rising champagne bubbles (16)
    for (let i = 0; i < 16; i++) {
      const b = document.createElement("span");
      b.className = "ny-bubble";
      const size = (3.5 + Math.random() * 5.5).toFixed(1);
      b.style.width = `${size}px`;
      b.style.height = `${size}px`;
      b.style.left = `${(Math.random() * 96 + 2).toFixed(1)}%`;
      b.style.setProperty("--dur", `${(11 + Math.random() * 9).toFixed(1)}s`);
      b.style.setProperty("--delay", `${(-Math.random() * 18).toFixed(1)}s`);
      b.style.setProperty("--drift", `${((Math.random() - 0.5) * 36).toFixed(0)}px`);
      b.style.setProperty("--max-opacity", (0.3 + Math.random() * 0.32).toFixed(2));
      layer.appendChild(b);
    }

    // B. Falling metallic gold confetti strips (18)
    const confettiPalettes = [
      "linear-gradient(135deg, #fff6d6, #e6c36a)",
      "linear-gradient(135deg, #f7e29c, #b8892d)",
      "linear-gradient(135deg, #ffe3b3, #d98a4e)",
      "linear-gradient(135deg, #ffffff, #ebd084)",
    ];
    for (let i = 0; i < 18; i++) {
      const c = document.createElement("span");
      c.className = "ny-confetti";
      const w = (4 + Math.random() * 3.5).toFixed(1);
      const h = (8 + Math.random() * 6).toFixed(1);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      c.style.left = `${(Math.random() * 96 + 2).toFixed(1)}%`;
      c.style.setProperty(
        "--confetti-bg",
        confettiPalettes[Math.floor(Math.random() * confettiPalettes.length)]
      );
      c.style.setProperty("--dur", `${(10 + Math.random() * 8).toFixed(1)}s`);
      c.style.setProperty("--delay", `${(-Math.random() * 16).toFixed(1)}s`);
      c.style.setProperty("--drift", `${((Math.random() - 0.5) * 70).toFixed(0)}px`);
      c.style.setProperty("--max-opacity", (0.5 + Math.random() * 0.35).toFixed(2));
      layer.appendChild(c);
    }

    // C. Twinkling 4-point champagne stars (14)
    const starColors = ["#fff8df", "#f7e29c", "#e6c36a", "#ffdca8"];
    for (let i = 0; i < 14; i++) {
      const s = document.createElement("span");
      s.className = "ny-star";
      s.textContent = i % 3 === 0 ? "✦" : "✧";
      s.style.left = `${(Math.random() * 94 + 3).toFixed(1)}%`;
      s.style.top = `${(Math.random() * 92 + 4).toFixed(1)}%`;
      s.style.setProperty("--size", `${(11 + Math.random() * 10).toFixed(0)}px`);
      s.style.setProperty(
        "--star-color",
        starColors[Math.floor(Math.random() * starColors.length)]
      );
      s.style.setProperty("--dur", `${(3.2 + Math.random() * 3.4).toFixed(1)}s`);
      s.style.setProperty("--delay", `${(-Math.random() * 6).toFixed(1)}s`);
      s.style.setProperty("--max-opacity", (0.55 + Math.random() * 0.35).toFixed(2));
      layer.appendChild(s);
    }

    document.body.prepend(layer);
  }

  // 3. Touch-device scroll shimmer on archive cards
  if (window.matchMedia("(hover: none)").matches && !reducedMotion) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const card = entry.target;
          observer.unobserve(card);
          card.classList.add("ny-shimmer");
          setTimeout(() => card.classList.remove("ny-shimmer"), 700);
        });
      },
      { threshold: 0.35 }
    );

    const observeCards = () => {
      document.querySelectorAll(".card:not([data-ny-observed])").forEach((card) => {
        card.dataset.nyObserved = "1";
        observer.observe(card);
      });
    };

    observeCards();
    const grid = document.querySelector("#grid");
    if (grid) {
      new MutationObserver(observeCards).observe(grid, { childList: true });
    }
  }
}

export function attachNewYearFilter(filters) {
  if (!isNewYearActive() || !filters?.filterByIds) return;

  const introCopy = document.querySelector(".intro-copy");
  if (!introCopy || document.getElementById("ny-favorites-btn")) return;

  const nyBtn = document.createElement("button");
  nyBtn.type = "button";
  nyBtn.id = "ny-favorites-btn";
  nyBtn.className = "btn ny-favorites-btn";
  nyBtn.setAttribute("aria-pressed", "false");
  nyBtn.innerHTML = `<span>Nyårsfavoriter</span>`;

  nyBtn.addEventListener("click", () => {
    if (filters.hasActiveIdFilter?.()) {
      filters.filterByIds(null);
    } else {
      filters.filterByIds(NEW_YEAR_FAVORITE_IDS, "Nyårsfavoriter");
      document.getElementById("grid")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });

  const syncNyBtn = () => {
    const active = Boolean(filters.hasActiveIdFilter?.());
    nyBtn.classList.toggle("active", active);
    nyBtn.setAttribute("aria-pressed", String(active));
  };

  const activeFiltersEl = document.getElementById("active-filters");
  if (activeFiltersEl) {
    new MutationObserver(syncNyBtn).observe(activeFiltersEl, {
      attributes: true,
      childList: true,
      subtree: true,
    });
  }

  introCopy.append(nyBtn);
}
function attachFireworksCanvas(container, isFixed = false) {
  if (!container || container.querySelector(".ny-fireworks-canvas")) return;

  const canvas = document.createElement("canvas");
  canvas.className = isFixed
    ? "ny-fireworks-canvas ny-fireworks-fixed"
    : "ny-fireworks-canvas";
  canvas.setAttribute("aria-hidden", "true");
  container.prepend(canvas);

  const ctx = canvas.getContext("2d");
  const colors = ["#f7e29c", "#e6c36a", "#fff6df", "#d98a4e", "#f2b866"];
  let particles = [];
  let rockets = [];
  let width = 0;
  let height = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = isFixed ? window.innerWidth : container.clientWidth;
    height = isFixed ? window.innerHeight : container.clientHeight;
    if (!width || !height) return;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resize();
  window.addEventListener("resize", resize);
  if (!isFixed) new ResizeObserver(resize).observe(container);
  new MutationObserver(resize).observe(container, {
    attributes: true,
    attributeFilter: ["hidden", "class", "style"],
  });

  function spawnRocket() {
    if (!width || !height) return;
    const effectiveHeight = Math.min(height, 750);
    rockets.push({
      x: width * (0.08 + Math.random() * 0.84),
      y: effectiveHeight + 10,
      vx: (Math.random() - 0.5) * 1.4,
      vy: -(effectiveHeight * (0.014 + Math.random() * 0.006)),
      targetY: effectiveHeight * (0.1 + Math.random() * 0.35),
      color: colors[Math.floor(Math.random() * colors.length)],
    });
  }

  function explode(x, y, baseColor) {
    const count = 42;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.2;
      const speed = 1.2 + Math.random() * 3.4;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        alpha: 1,
        decay: 0.012 + Math.random() * 0.01,
        size: 1.5 + Math.random() * 1.8,
        color: Math.random() < 0.7 ? baseColor : "#fff8e7",
      });
    }
  }

  let lastLaunch = performance.now();

  function tick(nowTime) {
    if (document.hidden || container.hidden) {
      requestAnimationFrame(tick);
      return;
    }

    if (width === 0 || height === 0) {
      resize();
      if (width > 0 && height > 0 && rockets.length === 0) {
        spawnRocket();
        setTimeout(spawnRocket, 300);
      }
    }

    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "lighter";

    if (nowTime - lastLaunch > 750 + Math.random() * 750) {
          spawnRocket();
          if (Math.random() < 0.3) {
            setTimeout(spawnRocket, 140 + Math.random() * 160);
          }
          lastLaunch = nowTime;
        }

    rockets = rockets.filter((r) => {
      r.x += r.vx;
      r.y += r.vy;
      r.vy *= 0.985;

      ctx.beginPath();
      ctx.arc(r.x, r.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = r.color;
      ctx.fill();

      if (r.y <= r.targetY || r.vy >= -0.8) {
        explode(r.x, r.y, r.color);
        return false;
      }
      return true;
    });

    particles = particles.filter((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.045;
      p.vx *= 0.98;
      p.alpha -= p.decay;

      if (p.alpha <= 0) return false;

      ctx.globalAlpha = p.alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      return true;
    });

    ctx.globalAlpha = 1;
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}