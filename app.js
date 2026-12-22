/* AGORA STUDIO. Projects live in projects.js; every list, count and page here is built from them. */
{
  const P = window.PROJECTS, W = window.IMG_W || {};
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  root.classList.add("js");

  /* Smaller copies of each render live in img/s (800 px) and img/m (1600 px) */
  const file = src => src.split("/").pop();
  const fit = (src, w) => { const f = file(src), full = W[f]; if (!full) return src;
    return w <= 800 ? "img/s/" + f : w <= 1600 && full > 1600 ? "img/m/" + f : src; };
  const srcset = src => { const f = file(src), full = W[f]; if (!full) return "";
    return ` srcset="img/s/${f} 800w,${full > 1600 ? ` img/m/${f} 1600w,` : ""} ${src} ${full}w"`; };
  const place = p => esc(p.location.split(",")[0]);

  /* Pictures open from a column when they come into view */
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("seen"); io.unobserve(e.target); } }), { threshold: 0, rootMargin: "0px 0px -12% 0px" });
  const watch = r => $$(".open:not(.seen)", r).forEach(el => io.observe(el));

  // Camera paths: t goes 0..1 over a shot. off = sideways/vertical camera move, push = move forward.
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const MOVES = {
    push:  t => ({ x: 0, y: -.004 * t, push: .02 + .11 * ease(t) }),
    dolly: t => ({ x: .012 - .024 * ease(t), y: 0, push: .05 + .06 * ease(t) }),
    truck: t => ({ x: -.032 + .064 * ease(t), y: 0, push: .06 }),
    crane: t => ({ x: 0, y: .02 - .04 * ease(t), push: .05 + .03 * t }),
    walkL: t => ({ x: .016 - .03 * ease(t), y: -.006 * t, push: .02 + .2 * ease(t) }),
    walkR: t => ({ x: -.016 + .03 * ease(t), y: -.006 * t, push: .02 + .2 * ease(t) }),
    orbit: t => ({ x: .03 * Math.sin((ease(t) - .5) * 2.4), y: .006 * Math.cos(ease(t) * 3), push: .07 }),
  };
  /* Cinema: plays a list of renders as camera shots in WebGL, cross-fading from one to the next.
     shots = [{ img, depth, move }]. Returns a stop function, or null if WebGL is not available. */
  function cinema(host, shots, { visible = () => true, onShot = () => {}, onReady = () => {}, shot = 6800, fade = 1800, hold = false }) {
    const cv = document.createElement("canvas");
    const g = cv.getContext("webgl", { premultipliedAlpha: false, antialias: false });
    if (!g) return null;
    host.appendChild(cv); cv.className = "hero-gl";
    const vs = "attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;v.y=1.-v.y;gl_Position=vec4(a,0.,1.);}";
    const fs = `precision mediump float;varying vec2 v;uniform sampler2D img,dep;uniform vec2 cover,off;uniform float push,alpha;
      void main(){vec2 uv=(v-.5)*cover+.5;vec2 p=uv;float d=0.;
        for(int i=0;i<4;i++){d=texture2D(dep,p).r;p=(uv-.5)/(1.+push*(.35+d))+.5-off*(d-.35);}
        gl_FragColor=vec4(texture2D(img,clamp(p,.001,.999)).rgb,alpha);}`;
    const sh = (t, src) => { const s = g.createShader(t); g.shaderSource(s, src); g.compileShader(s); return s; };
    const pr = g.createProgram(); g.attachShader(pr, sh(g.VERTEX_SHADER, vs)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, fs)); g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS)) { cv.remove(); return null; }
    g.useProgram(pr);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    const aLoc = g.getAttribLocation(pr, "a"); g.enableVertexAttribArray(aLoc); g.vertexAttribPointer(aLoc, 2, g.FLOAT, false, 0, 0);
    const U = n => g.getUniformLocation(pr, n);
    g.uniform1i(U("img"), 0); g.uniform1i(U("dep"), 1);
    g.enable(g.BLEND); g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
    const tex = im => { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, im); return t; };
    const loadImg = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
    const ready = []; let dead = false;
    const prep = async i => { if (ready[i] !== undefined) return ready[i];
      ready[i] = null; const [im, dp] = await Promise.all([loadImg(shots[i].img), loadImg(shots[i].depth)]);
      if (dead) return false;
      try { ready[i] = im && dp ? { img: tex(im), dep: tex(dp), w: im.width, h: im.height } : false; } catch (e) { ready[i] = false; } return ready[i]; };
    const size = () => { const r = Math.min(devicePixelRatio || 1, 2); cv.width = Math.round(cv.clientWidth * r); cv.height = Math.round(cv.clientHeight * r); g.viewport(0, 0, cv.width, cv.height); };
    addEventListener("resize", size);
    const draw = (i, t, a) => { const r = ready[i]; if (!r) return;
      const ca = cv.width / cv.height, ia = r.w / r.h;
      g.uniform2f(U("cover"), ca > ia ? 1 : ca / ia, ca > ia ? ia / ca : 1);
      const m = MOVES[shots[i].move](clamp(t));
      g.uniform2f(U("off"), m.x, m.y); g.uniform1f(U("push"), m.push); g.uniform1f(U("alpha"), a);
      g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, r.img); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, r.dep);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4); };
    let cur = 0, start = 0, paused = 0, raf = 0, user = false;
    const n = shots.length;
    (async () => {
      if (!(await prep(0)) || dead) { cv.remove(); return; }
      size(); start = performance.now(); onShot(0); cv.classList.add("on"); onReady();
      if (n > 1) prep(1);
      const loop = now => {
        if (dead) return;
        if (user || !visible()) { if (!paused) paused = now; raf = requestAnimationFrame(loop); return; }
        if (paused) { start += now - paused; paused = 0; }
        let el = now - start;
        const nx = (cur + 1) % n;
        if (n > 1 && el > shot && ready[nx]) { cur = nx; start += shot - fade; el -= shot - fade; onShot(cur); prep((cur + 1) % n); }
        g.clearColor(.145, .161, .176, 1); g.clear(g.COLOR_BUFFER_BIT);
        draw(cur, el / shot, 1);
        if (n > 1 && el > shot - fade && ready[nx]) draw(nx, (el - shot + fade) / shot, clamp((el - (shot - fade)) / fade));
        if (n === 1 && hold && el > shot) { start = now - shot; }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    })();
    const ctl = () => { dead = true; cancelAnimationFrame(raf); removeEventListener("resize", size);
      const x = g.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); cv.remove(); };
    ctl.pause = v => { user = v; };
    ctl.index = () => cur;
    return ctl;
  }

  const glOK = !reduce && (() => { try { return !!document.createElement("canvas").getContext("webgl"); } catch (e) { return false; } })();

  /* The colonnade. Each bay is a project; one stands open, and the next opens every six seconds. */
  {
    const picks = ["x25-1", "p05-1", "bb-3", "rv23-1", "p02-1", "j5-1", "x24-1"]
      .map(n => ({ src: `img/${n}.webp`, p: P.find(p => p.images.includes(`img/${n}.webp`)) })).filter(x => x.p);
    const host = $("#bays"), btn = $("#bayPause");
    host.innerHTML = picks.map(({ src, p }, i) => `<a class="bay${i ? "" : " on"}" style="--i:${i}" href="#project-${p.slug}" aria-label="${esc(p.title)}, ${place(p)}"><span class="view"><img src="${fit(src, 1600)}"${srcset(src)} sizes="(max-width: 700px) 90vw, 60vw" alt=""><b>${esc(p.title)}, ${place(p)}</b></span></a>`).join("");
    const bays = [...host.children]; let cur = 0, hold = reduce, over = false, last = performance.now();
    const shown = () => bays.filter(b => b.offsetParent);
    const open = i => { cur = i; last = performance.now(); bays.forEach((b, k) => b.classList.toggle("on", k === i)); };
    /* Every picture is laid out at the width of an open bay, so opening one uncovers it and never stretches it */
    const measure = () => { const n = shown().length, s = getComputedStyle(host), gap = parseFloat(s.columnGap) || 0;
      const grow = innerWidth <= 700 ? 14 : 9; host.style.setProperty("--open", (host.clientWidth - gap * (n - 1)) * grow / (grow + n - 1) + "px"); };
    measure(); addEventListener("resize", measure);
    const mouse = matchMedia("(hover: hover)").matches;
    bays.forEach((b, i) => {
      if (mouse) b.addEventListener("mouseenter", () => { over = true; if (cur !== i) open(i); });
      b.addEventListener("focus", () => { if (b.matches(":focus-visible")) open(i); });
      b.addEventListener("click", e => { if (cur !== i) { e.preventDefault(); open(i); } });
    });
    host.addEventListener("mouseleave", () => { over = false; last = performance.now(); });
    const label = () => { btn.textContent = hold ? "Play" : "Pause"; btn.setAttribute("aria-label", hold ? "Play the project views" : "Pause the project views"); };
    btn.removeAttribute("aria-pressed"); btn.hidden = reduce; label();
    btn.addEventListener("click", () => { hold = !hold; last = performance.now(); label(); });
    setInterval(() => { if (hold || over || document.hidden || scrollY > innerHeight || performance.now() - last < 6000 || document.body.classList.contains("in-project")) return;
      open((cur + 1) % shown().length); }, 500);
  }

  /* The story. People start scattered, meet in groups, then gather into the O; the column stands up through it. */
  {
    const sec = $("#story"), cv = $("#crowd"), c = cv.getContext("2d"), lines = $$("#storyText p");
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const N = 460, RING = 380, groups = Array.from({ length: 17 }, (_, i) => { const a = i * 2.4, r = .28 + .8 * Math.sqrt((i + .5) / 17); return [Math.cos(a) * r, Math.sin(a) * r]; });
    const dots = Array.from({ length: N }, (_, i) => {
      const g = groups[i % 17], a = rnd() * 6.283, r = .05 + rnd() * .1;
      const end = i < RING ? [Math.cos(i / RING * 6.2832) * .72, Math.sin(i / RING * 6.2832) * .72] : [0, ((i - RING) / (N - RING - 1) - .5) * 1.872];
      return { a: [rnd() * 2 - 1, rnd() * 2 - 1], b: [g[0] + Math.cos(a) * r, g[1] + Math.sin(a) * r], c: end, col: i >= RING, lag: rnd() * .35, ph: rnd() * 6.283, sp: .3 + rnd() * .7 };
    });
    const sm = (t, lag) => { const x = clamp((t - lag * .5) / (1 - .175)); return x * x * (3 - 2 * x); };
    let w = 0, h = 0, r = 1;
    const size = () => { r = Math.min(devicePixelRatio || 1, 2); w = cv.clientWidth; h = cv.clientHeight; cv.width = w * r; cv.height = h * r; };
    size(); addEventListener("resize", () => { size(); if (reduce) paint(1, 0); });
    function paint(t, now) {
      const phone = w <= 700, cx = reduce || phone ? w / 2 : w * .71, cy = reduce ? h / 2 : phone ? h * .38 : h / 2 + 44, R = reduce ? w * .52 : phone ? Math.min(w * .5, h * .29) : Math.min(w * .27, h * .42);
      const t1 = clamp((t - .1) / .3), t2 = clamp((t - .46) / .34), done = clamp((t - .8) / .08);
      c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h);
      for (const d of dots) {
        const k1 = sm(t1, d.lag), k2 = sm(t2, d.lag), drift = (1 - k2) * .018;
        const sx = d.a[0] * (phone ? 1 : 1.15), sy = d.a[1] * 1.05;
        let x = sx + (d.b[0] - sx) * k1, y = sy + (d.b[1] - sy) * k1;
        x += (d.c[0] - x) * k2 + Math.sin(now / 1400 * d.sp + d.ph) * drift; y += (d.c[1] - y) * k2 + Math.cos(now / 1700 * d.sp + d.ph) * drift;
        c.fillStyle = d.col ? "#A9B4BC" : "#E6E5E2"; c.globalAlpha = (1 - done) * (.55 + .45 * k2);
        c.beginPath(); c.arc(cx + x * R, cy + y * R, phone ? 1.3 : 1.7, 0, 6.2832); c.fill();
      }
      if (done) { c.globalAlpha = done; c.lineWidth = 1.5; c.strokeStyle = "#E6E5E2"; c.beginPath(); c.arc(cx, cy, R * .72, 0, 6.2832); c.stroke();
        c.strokeStyle = "#A9B4BC"; c.beginPath(); c.moveTo(cx, cy - R * .936); c.lineTo(cx, cy + R * .936); c.stroke(); }
      c.globalAlpha = 1;
    }
    const span = [[-1, .3], [.36, .62], [.7, 2]];
    const frame = now => {
      const b = sec.getBoundingClientRect();
      if (b.top < innerHeight && b.bottom > 0 && b.height) {
        const t = clamp(-b.top / (b.height - innerHeight));
        paint(t, now);
        lines.forEach((l, i) => { l.style.opacity = clamp(Math.min((t - span[i][0]) / .06, (span[i][1] - t) / .06)); });
      }
      requestAnimationFrame(frame);
    };
    if (reduce) paint(1, 0); else requestAnimationFrame(frame);
  }

  /* Projects: filters, grid, summary */
  {
    const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
    const byCount = a => { const n = {}; a.forEach(x => n[x] = (n[x] || 0) + 1); return Object.keys(n).sort((x, y) => n[y] - n[x]); };
    $("#projectsSummary").textContent = `${P.length} projects in ${list(byCount(P.map(p => p.location.split(",")[0].trim())))}.`;
    const FIRST = 9, types = ["All", ...new Set(P.map(p => p.type))];
    let type = "All", full = false;
    const grid = $("#grid"), more = $("#more"), bar = $("#filters");
    bar.innerHTML = types.map(t => `<button data-t="${esc(t)}" aria-pressed="${t === type}">${esc(t)}</button>`).join("");
    const draw = () => {
      const set = P.filter(p => type === "All" || p.type === type), show = full ? set : set.slice(0, FIRST);
      grid.innerHTML = show.map((p, i) => `<a class="card" href="#project-${p.slug}"><div class="pic open" style="--n:${i % 3}"><img src="${fit(p.images[0], 800)}"${srcset(p.images[0])} sizes="(max-width: 700px) 92vw, (max-width: 1000px) 46vw, 31vw" alt="" loading="lazy"></div><h3>${esc(p.title)}</h3><p>${place(p)}${p.year ? ", " + esc(p.year) : ""}</p></a>`).join("");
      more.hidden = show.length === set.length; more.textContent = `Show all ${set.length} projects`; watch(grid);
    };
    bar.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; type = b.dataset.t; full = false; $$("button", bar).forEach(x => x.setAttribute("aria-pressed", x === b)); draw(); });
    more.addEventListener("click", () => { full = true; draw(); const n = grid.children[FIRST]; if (n) n.focus({ preventScroll: true }); $$(".open", grid).slice(0, FIRST).forEach(x => x.classList.add("seen")); });
    draw(); watch(document);
  }

  /* Project page, with the walk-through: its renders play as slow forward camera moves */
  const view = $("#project"), HOME = document.title, STEPS = ["walkL", "push", "walkR", "dolly"];
  let walk = null, homeY = 0;
  const stopWalk = () => { if (walk) walk(); walk = null; };
  function showProject(slug) {
    const i = P.findIndex(p => p.slug === slug); if (i < 0) return showHome("projects");
    const p = P[i], n = P[(i + 1) % P.length], pics = p.images;
    if (!document.body.classList.contains("in-project")) homeY = scrollY;
    stopWalk();
    const facts = [["Year", p.year], ["Location", p.location], ["Type", p.type], ["Area", p.area], ["Capacity", p.capacity], ["Our role", p.role], ["Status", p.status], ["Software", p.software]].filter(f => f[1]);
    view.innerHTML = `
      <div class="p-top"><a class="quiet" href="#projects">All projects</a><h1 tabindex="-1">${esc(p.title)}</h1><p>${esc(p.location)}</p></div>
      <div class="walk"><img src="${fit(pics[0], 1600)}"${srcset(pics[0])} sizes="100vw" alt="${esc(p.title)}, ${esc(p.location)}"></div>
      <div class="walk-bar"><span></span><button class="quiet" hidden>Pause</button></div>
      <div class="p-body"><dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
        <div class="p-text">${String(p.text).split(/\n\s*\n/).map(t => `<p>${esc(t)}</p>`).join("")}</div></div>
      ${pics.length > 1 ? `<div class="p-pics">${pics.slice(1).map((s, k) => `<button class="pic open" data-k="${k + 1}" aria-label="Open image ${k + 2} of ${pics.length}"><img src="${fit(s, 1600)}"${srcset(s)} sizes="(max-width: 700px) 100vw, 92vw" alt="${esc(p.title)}, view ${k + 2}" loading="lazy"></button>`).join("")}</div>` : ""}
      ${p.drawings ? `<div class="p-draws">${p.drawings.map(d => { const floor = / floor plan$/; return `<figure class="p-draw${/\/plan-/.test(d.src) ? " plan" : ""}${floor.test(d.caption) && p.drawings.filter(x => /^(Ground|First)/.test(x.caption)).length > 1 ? " half" : ""}"><figcaption>${esc(d.caption)}</figcaption><img src="${fit(d.src, 1600)}"${srcset(d.src)} sizes="(min-width: 900px) 1100px, 100vw" alt="${esc(d.caption)}, ${esc(p.title)}" loading="lazy"></figure>`; }).join("")}</div>` : ""}
      <a class="p-next" href="#project-${n.slug}">Next project<span>${esc(n.title)}</span></a>`;
    view.hidden = false; document.body.classList.add("in-project"); document.title = `${p.title} | AGORA STUDIO`;
    scrollTo({ top: 0, behavior: "instant" }); $("h1", view).focus({ preventScroll: true }); watch(view);
    $$(".p-pics button", view).forEach(b => b.addEventListener("click", () => openViewer(pics, +b.dataset.k)));
    const box = $(".walk", view), num = $(".walk-bar span", view), btn = $(".walk-bar button", view);
    box.addEventListener("click", () => openViewer(pics, walk ? walk.index() : 0));
    if (!glOK) return;
    const px = Math.max(innerWidth, innerHeight) * Math.min(devicePixelRatio || 1, 2) / 1.15;
    setTimeout(() => { if (!box.isConnected) return;
      walk = cinema(box, pics.map((s, k) => ({ img: fit(s, px), depth: "img/depth/" + file(s), move: STEPS[k % 4] })), {
        hold: pics.length < 2, visible: () => !document.hidden && scrollY < box.offsetHeight + box.offsetTop && !viewer.open,
        onReady: () => { btn.hidden = false; }, onShot: k => { num.textContent = pics.length > 1 ? `View ${k + 1} of ${pics.length}` : ""; } }); }, 1300);
    let still = false;
    btn.addEventListener("click", () => { still = !still; if (walk) walk.pause(still); btn.textContent = still ? "Play" : "Pause"; });
  }
  function showHome(id) {
    const was = document.body.classList.contains("in-project"), el = id && document.getElementById(id);
    if (was) { stopWalk(); view.hidden = true; view.innerHTML = ""; document.body.classList.remove("in-project"); document.title = HOME; }
    if (was && (!el || id === "projects") && homeY) scrollTo({ top: homeY, behavior: "instant" });
    else if (el) id === "top" ? scrollTo({ top: 0, behavior: was ? "instant" : "auto" }) : el.scrollIntoView({ behavior: was ? "instant" : "auto" });
  }
  const route = () => { const m = location.hash.match(/^#project-(.+)$/); m ? showProject(decodeURIComponent(m[1])) : showHome(location.hash.slice(1)); };
  addEventListener("hashchange", () => {
    const changes = /^#project-/.test(location.hash) || document.body.classList.contains("in-project");
    if (changes && document.startViewTransition && !reduce) { const t = document.startViewTransition(route); t.ready.catch(() => {}); t.finished.catch(() => {}); } else route();
  });

  /* Image viewer */
  const viewer = $("#viewer"), big = $("img", viewer); let set = [], k = 0, sx = null;
  const step = d => { k = (k + d + set.length) % set.length; big.src = set[k]; big.alt = `Image ${k + 1} of ${set.length}`; $("#viewerN").textContent = `${k + 1} / ${set.length}`; };
  function openViewer(images, at) { set = images; k = at; step(0); $$("[data-go]", viewer).forEach(b => b.hidden = set.length < 2); viewer.showModal(); }
  viewer.addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.go) step(+b.dataset.go); else if (b || e.target === viewer) viewer.close(); });
  viewer.addEventListener("keydown", e => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); });
  viewer.addEventListener("touchstart", e => { sx = e.touches[0].clientX; }, { passive: true });
  viewer.addEventListener("touchend", e => { const d = e.changedTouches[0].clientX - sx; if (sx !== null && Math.abs(d) > 50) step(d < 0 ? 1 : -1); sx = null; }, { passive: true });

  /* Menu on phones and tablets */
  {
    const btn = $("#menuBtn"), menu = $("#menu");
    const toggle = on => { menu.hidden = !on; btn.setAttribute("aria-expanded", on); btn.textContent = on ? "Close" : "Menu"; root.classList.toggle("menu-open", on); [$("main"), view, $(".foot")].forEach(x => x.inert = on); };
    btn.addEventListener("click", () => toggle(menu.hidden));
    menu.addEventListener("click", e => { if (e.target.closest("a")) toggle(false); });
    addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) { toggle(false); btn.focus(); } });
    matchMedia("(min-width: 1001px)").addEventListener("change", e => { if (e.matches && !menu.hidden) toggle(false); });
  }

  if (location.hash) route();
}
