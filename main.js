/* afilmbyjshn: navigation, reveals, video facades and the Connect form. */
(() => {
  "use strict";

  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------- nav: solid once the lens has played out ---------- */
  const nav = document.querySelector("[data-nav]");
  const lens = document.querySelector("[data-lens]");
  let navTick = false;
  const updateNav = () => {
    navTick = false;
    const edge = lens ? lens.getBoundingClientRect().bottom - innerHeight * 0.5 : 0;
    nav.classList.toggle("is-solid", edge <= 0 || scrollY > (lens ? lens.offsetHeight : 0));
  };
  addEventListener("scroll", () => { if (!navTick) { navTick = true; requestAnimationFrame(updateNav); } }, { passive: true });
  updateNav();

  /* ---------- reveals ---------- */
  const reveal = [...document.querySelectorAll("[data-reveal]")];
  if ("IntersectionObserver" in window && !reduce.matches) {
    // stagger siblings that enter together
    const io = new IntersectionObserver((entries) => {
      let i = 0;
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.style.setProperty("--d", `${Math.min(i++ * 0.08, 0.32)}s`);
        e.target.classList.add("is-in");
        io.unobserve(e.target);
      }
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.12 });
    reveal.forEach((el) => io.observe(el));
  } else {
    reveal.forEach((el) => el.classList.add("is-in"));
  }

  /* ---------- plates: a slow settle as each still scrolls through ---------- */
  const plates = [...document.querySelectorAll("[data-plate]")];
  if (plates.length && !reduce.matches) {
    const live = new Set();
    let raf = 0;
    const tick = () => {
      raf = 0;
      for (const el of live) {
        const r = el.getBoundingClientRect();
        const t = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height * 0.6)));
        el.style.setProperty("--pp", t.toFixed(3));
      }
    };
    const kick = () => { if (!raf && live.size) raf = requestAnimationFrame(tick); };
    const po = new IntersectionObserver((entries) => {
      for (const e of entries) e.isIntersecting ? live.add(e.target) : live.delete(e.target);
      kick();
    });
    plates.forEach((p) => po.observe(p));
    addEventListener("scroll", kick, { passive: true });
  }

  /* ---------- portfolio: thumbnail facade, YouTube loads only on click ---------- */
  let warmed = false;
  const warm = () => {
    if (warmed) return;
    warmed = true;
    for (const href of ["https://www.youtube-nocookie.com", "https://www.google.com", "https://i.ytimg.com"]) {
      const l = document.createElement("link");
      l.rel = "preconnect"; l.href = href; l.crossOrigin = "";
      document.head.appendChild(l);
    }
  };

  document.querySelectorAll("[data-yt]").forEach((link) => {
    const id = link.dataset.yt;
    if (!/^[\w-]{11}$/.test(id)) return;

    // Swap in the high-resolution still when YouTube has one (it serves a 120px placeholder when not).
    const thumb = link.querySelector(".film-thumb");
    if (thumb && thumb.dataset.hi) {
      const hi = new Image();
      hi.decoding = "async";
      hi.onload = () => { if (hi.naturalWidth > 320) thumb.src = hi.src; };
      const load = () => { hi.src = thumb.dataset.hi; };
      if ("IntersectionObserver" in window) {
        const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { load(); o.disconnect(); } }, { rootMargin: "400px" });
        o.observe(link);
      } else load();
    }

    link.addEventListener("pointerenter", warm, { once: true });
    link.addEventListener("focus", warm, { once: true });
    link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; // let people open YouTube in a new tab
      e.preventDefault();
      warm();
      const wrap = document.createElement("div");
      wrap.className = "film-embed";
      const frame = document.createElement("iframe");
      const params = new URLSearchParams({ autoplay: "1", rel: "0", playsinline: "1", modestbranding: "1" });
      frame.src = `https://www.youtube-nocookie.com/embed/${id}?${params}`;
      frame.title = `${link.dataset.title || "Video"} (YouTube video player)`;
      frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      frame.allowFullscreen = true;
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      wrap.appendChild(frame);
      link.replaceWith(wrap);
      frame.focus({ preventScroll: true });
    });
  });

  /* ---------- Connect form (Netlify Forms) ---------- */
  const form = document.querySelector("[data-connect-form]");
  if (form) {
    form.noValidate = true; // JS takes over validation; without JS the browser's own checks apply
    const status = form.querySelector("[data-status]");
    const button = form.querySelector('button[type="submit"]');
    const success = document.querySelector("[data-success]");
    const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

    const rules = {
      "first-name": (f) => (f.value.trim() ? "" : "Please add your first name."),
      email: (f) => (!f.value.trim() ? "Please add your email so Jashan can reply." : emailOk(f.value.trim()) ? "" : "That email doesn’t look quite right."),
      "project-type": () => (form.querySelector('input[name="project-type"]:checked') ? "" : "Pick the option closest to your project."),
      message: (f) => (f.value.trim().length >= 10 ? "" : "A sentence or two is plenty. What are you planning?"),
    };

    const fieldOf = (name) => {
      const input = form.elements[name];
      const el = input && (input.length && !input.tagName ? input[0] : input);
      return el ? el.closest("[data-field]") : null;
    };

    const check = (name, show = true) => {
      const box = fieldOf(name);
      const input = form.elements[name];
      const msg = rules[name](input);
      if (box && show) {
        box.classList.toggle("is-invalid", !!msg);
        box.querySelector("[data-error]").textContent = msg;
        const targets = input.length && !input.tagName ? [...input] : [input];
        targets.forEach((t) => t.setAttribute("aria-invalid", msg ? "true" : "false"));
      }
      return !msg;
    };

    // validate on leave, re-validate live once a field has shown an error
    Object.keys(rules).forEach((name) => {
      const input = form.elements[name];
      const list = input.length && !input.tagName ? [...input] : [input];
      list.forEach((el) => {
        el.addEventListener("blur", () => { if (el.value || fieldOf(name).classList.contains("is-invalid")) check(name); });
        el.addEventListener("input", () => { if (fieldOf(name).classList.contains("is-invalid")) check(name); });
        el.addEventListener("change", () => { if (name === "project-type") check(name); });
      });
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      status.textContent = "";
      status.classList.remove("is-error");

      const bad = Object.keys(rules).filter((n) => !check(n));
      if (bad.length) {
        const first = form.elements[bad[0]];
        (first.length && !first.tagName ? first[0] : first).focus();
        status.textContent = bad.length === 1 ? "One thing needs a look." : `${bad.length} things need a look.`;
        status.classList.add("is-error");
        return;
      }

      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      try {
        const body = new URLSearchParams(new FormData(form)).toString();
        const res = await fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
        if (!res.ok) throw new Error(String(res.status));
        const name = form.elements["first-name"].value.trim();
        success.querySelector("[data-success-name]").textContent = name ? `, ${name}` : "";
        form.hidden = true;
        success.hidden = false;
        requestAnimationFrame(() => success.classList.add("is-in"));
        success.focus();
      } catch {
        status.textContent = "That didn’t send. Check your connection and try again.";
        status.classList.add("is-error");
      } finally {
        button.disabled = false;
        button.removeAttribute("aria-busy");
      }
    });
  }

  /* ---------- footer year ---------- */
  const year = document.querySelector("[data-year]");
  if (year) year.textContent = String(new Date().getFullYear());
})();
