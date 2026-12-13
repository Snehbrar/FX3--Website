/* afilmbyjshn: the lens.
   A cinema lens drawn in Canvas 2D (no WebGL needed). Scrolling opens a nine-blade iris,
   then carries the viewer through the glass into the frame behind it.
   Without JavaScript or canvas, the still behind it shows instead. */
(() => {
  "use strict";

  const section = document.querySelector("[data-lens]");
  if (!section) return;
  const canvas = section.querySelector(".lens-canvas");
  const ctx = canvas && canvas.getContext && canvas.getContext("2d", { alpha: false });
  const plate = section.querySelector(".lens-plate img");
  const intro = section.querySelector("[data-lens-intro]");
  const outro = section.querySelector("[data-lens-outro]");
  if (!ctx || !plate) return;

  const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(pointer: fine)").matches;

  const TAU = Math.PI * 2;
  const BLADES = 9;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  const state = { w: 0, h: 0, dpr: 1, p: 0, target: 0, mx: 0, my: 0, tmx: 0, tmy: 0, raf: 0, ready: false, reduced: motionQuery.matches };
  let image = null;

  /* ---------- sizing ---------- */
  function resize() {
    const r = canvas.getBoundingClientRect();
    const maxDpr = innerWidth < 760 ? 1.75 : 2;
    state.dpr = Math.min(devicePixelRatio || 1, maxDpr);
    state.w = Math.max(1, Math.round(r.width));
    state.h = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(state.w * state.dpr);
    canvas.height = Math.round(state.h * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    request();
  }

  /* ---------- scroll ---------- */
  function progress() {
    if (state.reduced) return 0.42;
    const r = section.getBoundingClientRect();
    const travel = r.height - state.h;
    return travel > 0 ? clamp(-r.top / travel) : 0;
  }

  /* ---------- drawing helpers ---------- */
  // Draw the plate image to cover the whole viewport, so the final frame is seamless.
  function drawCover(alpha) {
    const iw = image.naturalWidth, ih = image.naturalHeight;
    const s = Math.max(state.w / iw, state.h / ih);
    const dw = iw * s, dh = ih * s;
    ctx.globalAlpha = alpha;
    ctx.drawImage(image, (state.w - dw) / 2, (state.h - dh) / 2, dw, dh);
    ctx.globalAlpha = 1;
  }

  // Rounded nine-sided aperture: each side bows outward slightly, like real curved blades.
  function aperturePath(cx, cy, a, rot) {
    ctx.beginPath();
    for (let i = 0; i <= BLADES; i++) {
      const t0 = rot + (i / BLADES) * TAU;
      const x = cx + Math.cos(t0) * a, y = cy + Math.sin(t0) * a;
      if (i === 0) { ctx.moveTo(x, y); continue; }
      const tm = t0 - (0.5 / BLADES) * TAU;
      ctx.quadraticCurveTo(cx + Math.cos(tm) * a * 1.085, cy + Math.sin(tm) * a * 1.085, x, y);
    }
    ctx.closePath();
  }

  function ring(cx, cy, r0, r1) {
    ctx.beginPath();
    ctx.arc(cx, cy, r1, 0, TAU);
    ctx.arc(cx, cy, r0, 0, TAU, true);
  }

  function engrave(cx, cy, r, text, start, size, color, under = false) {
    // under: text along the bottom arc, kept readable left to right
    ctx.save();
    ctx.font = `500 ${size}px Inter, -apple-system, "Segoe UI", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let a = start;
    for (const ch of text) {
      const w = ctx.measureText(ch).width + size * 0.12;
      const da = w / r;
      const step = under ? -da : da;
      a += step / 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.rotate(under ? a - Math.PI / 2 : a + Math.PI / 2);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
      a += step / 2;
    }
    ctx.restore();
  }

  /* ---------- the frame ---------- */
  function draw() {
    state.raf = 0;
    // ease toward the scroll target for a weighted, filmic feel
    const k = state.reduced ? 1 : 0.14;
    state.p += (state.target - state.p) * k;
    if (Math.abs(state.target - state.p) < 0.0004) state.p = state.target;
    state.mx += (state.tmx - state.mx) * 0.08;
    state.my += (state.tmy - state.my) * 0.08;

    const { w, h } = state;
    const p = state.p;
    const open = easeInOut(smooth(0.06, 0.56, p));      // iris: f/16 -> wide open
    const push = Math.pow(smooth(0.5, 0.96, p), 2.2);   // dolly through the glass
    const diag = Math.hypot(w, h) / 2;

    const base = Math.min(w, h * 0.9) * (w < 640 ? 0.42 : 0.36);
    const glassK = 0.66;                                  // glass radius as a share of the lens radius
    const endScale = (diag * 1.12) / (base * glassK);
    const R = base * (1 + (endScale - 1) * push);
    const cx = w / 2;
    const cy = h * (0.42 + 0.08 * push) - (w < 640 ? h * 0.04 : 0) * (1 - push);
    const G = R * glassK;
    const a = G * (0.13 + 0.92 * open);
    const rot = -0.35 + open * 0.55 + p * 0.25;
    const light = -2.2 + state.mx * 0.5;                 // key light angle, nudged by the pointer

    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);

    if (a < diag * 1.05 || push < 0.999) {
      /* barrel */
      const barrel = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.35, R * 0.1, cx, cy, R);
      barrel.addColorStop(0, "#232327");
      barrel.addColorStop(0.75, "#0f0f11");
      barrel.addColorStop(1, "#050506");
      ctx.fillStyle = barrel;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();

      // a soft key light rim along the outer edge
      const rim = ctx.createLinearGradient(cx + Math.cos(light) * R, cy + Math.sin(light) * R, cx - Math.cos(light) * R, cy - Math.sin(light) * R);
      rim.addColorStop(0, "rgba(255,255,255,.42)");
      rim.addColorStop(0.35, "rgba(255,255,255,.06)");
      rim.addColorStop(1, "rgba(255,255,255,0)");
      ctx.strokeStyle = rim; ctx.lineWidth = Math.max(1, R * 0.006);
      ctx.beginPath(); ctx.arc(cx, cy, R - ctx.lineWidth, 0, TAU); ctx.stroke();

      /* knurled focus ring, grouped by brightness to keep draw calls low */
      const r1 = R * 0.975, r0 = R * 0.84, teeth = 180, spin = p * 1.4 + state.mx * 0.05;
      const buckets = [[], [], [], []];
      for (let i = 0; i < teeth; i++) {
        const t = (i / teeth) * TAU + spin;
        const lit = (Math.cos(t - light) + 1) / 2;
        buckets[Math.min(3, (lit * 4) | 0)].push(t);
      }
      ctx.lineWidth = Math.max(0.6, (TAU * R * 0.9) / teeth * 0.42);
      buckets.forEach((list, b) => {
        ctx.strokeStyle = `rgba(255,255,255,${0.025 + b * 0.05})`;
        ctx.beginPath();
        for (const t of list) {
          const c = Math.cos(t), s = Math.sin(t);
          ctx.moveTo(cx + c * r0, cy + s * r0);
          ctx.lineTo(cx + c * r1, cy + s * r1);
        }
        ctx.stroke();
      });
      ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = Math.max(1, R * 0.008);
      ctx.beginPath(); ctx.arc(cx, cy, r0, 0, TAU); ctx.stroke();

      /* front ring with engraving */
      const fr = ctx.createRadialGradient(cx, cy, R * 0.68, cx, cy, R * 0.84);
      fr.addColorStop(0, "#050506"); fr.addColorStop(0.6, "#151518"); fr.addColorStop(1, "#0a0a0b");
      ctx.fillStyle = fr; ring(cx, cy, R * 0.68, R * 0.84); ctx.fill("evenodd");
      if (R < Math.max(w, h) * 1.6) {
        const size = Math.max(7, R * 0.034);
        const engraveA = clamp(1 - push * 3);
        if (engraveA > 0) {
          engrave(cx, cy, R * 0.775, "∞   10   5   3   2   1.5   1.2   1 m", -Math.PI * 0.86 + p * 0.3, size, `rgba(245,245,247,${0.62 * engraveA})`);
          engrave(cx, cy, R * 0.775, "afilmbyjshn   ·   Vancouver", Math.PI * 0.78 + p * 0.3, size, `rgba(245,245,247,${0.42 * engraveA})`, true);
          // the one warm index mark
          const im = -Math.PI / 2;
          ctx.fillStyle = `rgba(255,170,95,${0.9 * engraveA})`;
          ctx.beginPath(); ctx.arc(cx + Math.cos(im) * R * 0.905, cy + Math.sin(im) * R * 0.905, Math.max(1.5, R * 0.012), 0, TAU); ctx.fill();
        }
      }

      /* glass housing */
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, G, 0, TAU); ctx.clip();

      // iris blades, dark anodized metal with a faint sheen
      const blade = ctx.createRadialGradient(cx, cy, a * 0.9, cx, cy, G);
      blade.addColorStop(0, "#1a1a1d"); blade.addColorStop(1, "#08080a");
      ctx.fillStyle = blade; ctx.fillRect(cx - G, cy - G, G * 2, G * 2);
      if (a < G * 1.02) {
        // each blade as its own curved plate, shaded by the key light, so the iris reads as metal leaves
        const sweep = 1.05;
        const edge = (t0) => {
          const tm = t0 + sweep * 0.48;
          return [cx + Math.cos(tm) * (a + G) * 0.52, cy + Math.sin(tm) * (a + G) * 0.52, cx + Math.cos(t0 + sweep) * G * 1.03, cy + Math.sin(t0 + sweep) * G * 1.03];
        };
        for (let i = 0; i < BLADES; i++) {
          const t0 = rot + (i / BLADES) * TAU;
          const t1 = rot + ((i + 1) / BLADES) * TAU;
          const lit = (Math.cos(t0 + 0.9 - light) + 1) / 2;
          const e0 = edge(t0), e1 = edge(t1);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(t0) * a, cy + Math.sin(t0) * a);
          ctx.quadraticCurveTo(e0[0], e0[1], e0[2], e0[3]);
          ctx.arc(cx, cy, G * 1.03, t0 + sweep, t1 + sweep);
          ctx.quadraticCurveTo(e1[0], e1[1], cx + Math.cos(t1) * a, cy + Math.sin(t1) * a);
          const tm = t0 - (0.5 / BLADES) * TAU + TAU / BLADES;
          ctx.quadraticCurveTo(cx + Math.cos(tm) * a * 1.085, cy + Math.sin(tm) * a * 1.085, cx + Math.cos(t0) * a, cy + Math.sin(t0) * a);
          ctx.closePath();
          const shade = 14 + Math.round(lit * 16);
          ctx.fillStyle = `rgb(${shade},${shade},${shade + 3})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(255,255,255,${0.05 + lit * 0.12})`;
          ctx.lineWidth = Math.max(1, G * 0.005);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(t1) * a, cy + Math.sin(t1) * a);
          ctx.quadraticCurveTo(e1[0], e1[1], e1[2], e1[3]);
          ctx.stroke();
        }
      }

      // the world, seen through the aperture
      ctx.save();
      aperturePath(cx, cy, a, rot);
      ctx.clip();
      drawCover(1);
      // stopped down, the frame reads darker; opening the iris brings the exposure up
      ctx.fillStyle = `rgba(0,0,0,${0.62 * (1 - open) + 0.12 * (1 - push)})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();

      // a thin shadow line along the blade edges
      if (a < G) {
        aperturePath(cx, cy, a, rot);
        ctx.strokeStyle = "rgba(0,0,0,.65)"; ctx.lineWidth = Math.max(1, G * 0.01); ctx.stroke();
      }

      /* coatings and reflections on the front element; they fade as we pass through */
      const refl = 1 - smooth(0.0, 0.55, push);
      if (refl > 0) {
        ctx.globalCompositeOperation = "lighter";
        const ox = state.mx * G * 0.12, oy = state.my * G * 0.08;
        const g1 = ctx.createRadialGradient(cx - G * 0.35 + ox, cy - G * 0.4 + oy, 0, cx - G * 0.35 + ox, cy - G * 0.4 + oy, G * 0.9);
        g1.addColorStop(0, `rgba(120,150,255,${0.16 * refl})`);
        g1.addColorStop(0.5, `rgba(80,40,140,${0.08 * refl})`);
        g1.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g1; ctx.fillRect(cx - G, cy - G, G * 2, G * 2);
        const g2 = ctx.createRadialGradient(cx + G * 0.45 - ox, cy + G * 0.38 - oy, 0, cx + G * 0.45 - ox, cy + G * 0.38 - oy, G * 0.55);
        g2.addColorStop(0, `rgba(60,200,140,${0.1 * refl})`);
        g2.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g2; ctx.fillRect(cx - G, cy - G, G * 2, G * 2);
        // a soft window-shaped highlight curving across the glass
        ctx.save();
        ctx.translate(cx + ox * 0.6, cy + oy * 0.6);
        ctx.rotate(light + Math.PI);
        const hl = ctx.createLinearGradient(-G, 0, G, 0);
        hl.addColorStop(0, "rgba(255,255,255,0)");
        hl.addColorStop(0.5, `rgba(255,255,255,${0.06 * refl})`);
        hl.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = hl;
        ctx.lineCap = "butt";
        ctx.lineWidth = G * 0.06;
        ctx.beginPath(); ctx.arc(0, 0, G * 0.82, -0.6, 0.6); ctx.stroke();
        ctx.restore();
        // small specular points from the key light
        const sx = cx + Math.cos(light) * G * 0.86 + ox * 0.3, sy = cy + Math.sin(light) * G * 0.86 + oy * 0.3;
        const g4 = ctx.createRadialGradient(sx, sy, 0, sx, sy, G * 0.05);
        g4.addColorStop(0, `rgba(255,255,255,${0.4 * refl})`);
        g4.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g4; ctx.fillRect(sx - G * 0.08, sy - G * 0.08, G * 0.16, G * 0.16);
        ctx.globalCompositeOperation = "source-over";
      }

      // inner bevel of the glass
      const bevel = ctx.createRadialGradient(cx, cy, G * 0.86, cx, cy, G);
      bevel.addColorStop(0, "rgba(0,0,0,0)"); bevel.addColorStop(1, `rgba(0,0,0,${0.75 * (1 - push)})`);
      ctx.fillStyle = bevel; ctx.fillRect(cx - G, cy - G, G * 2, G * 2);
      ctx.restore();

      // vignette that lifts as the frame fills the screen
      const vg = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.35, cx, cy, diag);
      vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, `rgba(0,0,0,${0.5 * (1 - push)})`);
      ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    } else {
      drawCover(1);
    }

    /* copy: the intro lifts away as the iris opens; a quiet caption lands on the final frame */
    const io = state.reduced ? 1 : 1 - smooth(0.04, 0.2, p);
    intro.style.setProperty("--intro-o", io.toFixed(3));
    intro.style.setProperty("--intro-y", `${(-(1 - io) * 24).toFixed(1)}px`);
    if (outro) outro.style.setProperty("--outro-o", state.reduced ? "0" : smooth(0.86, 0.98, p).toFixed(3));

    const moving = state.p !== state.target || Math.abs(state.tmx - state.mx) > 0.001 || Math.abs(state.tmy - state.my) > 0.001;
    if (moving) request();
  }

  function request() { if (!state.raf && image) state.raf = requestAnimationFrame(draw); }

  /* ---------- wiring ---------- */
  function setMode() {
    state.reduced = motionQuery.matches;
    section.classList.toggle("is-scrubbing", !state.reduced);
    state.target = progress();
    if (state.reduced) state.p = state.target;
    resize();
  }

  function onScroll() { state.target = progress(); request(); }

  function start() {
    image = plate;
    section.classList.add("has-canvas");
    setMode();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", () => { resize(); onScroll(); }, { passive: true });
    if (motionQuery.addEventListener) motionQuery.addEventListener("change", setMode);
    if (finePointer) {
      section.addEventListener("pointermove", (e) => {
        if (state.reduced) return;
        state.tmx = (e.clientX / state.w) * 2 - 1;
        state.tmy = (e.clientY / state.h) * 2 - 1;
        request();
      }, { passive: true });
    }
    // Draw only while the section is on screen.
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([entry]) => { if (entry.isIntersecting) request(); }).observe(section);
    }
  }

  const ready = () => (plate.decode ? plate.decode() : Promise.resolve()).catch(() => {}).then(() => {
    if (plate.naturalWidth > 0) start();
  });
  if (plate.complete) ready(); else plate.addEventListener("load", ready, { once: true });
})();
