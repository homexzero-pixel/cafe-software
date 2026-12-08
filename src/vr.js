'use strict';
/* VR view: full-screen 3D dish viewer. Modes: 3D (drag to turn), motion (move the phone to look around the dish),
   headset (split screen for a phone VR viewer, head tracking from the gyroscope) and WebXR immersive VR where supported. */
const VR = (() => {
  const { M4 } = E3;
  const { $, $$, esc, icon, vmark, toast } = UI;
  let root = null, o = null, ctrl = null, mode = 'orbit', xr = null, xrOk = null, wake = null, hintTimer = 0, lay = null;
  const st = { cur: { key: 'cappuccino', t0: 0 }, prev: null, x: 0, z: 0, yaw: 0, scale: 1, slide: 0.34 };
  const view = { az: 0.45, el: 0.5, zoom: 1, dAz: 0, dEl: 0, auto: !UI.reduceMotion(), idleAt: 0, pointers: new Map(), last: 0 };
  let gyro = { on: false, q: null, target: null, events: 0, off: null };
  const BG = [0.071, 0.047, 0.031, 1]; // headset background, deep espresso

  /* ---------- orientation math (device orientation to a camera rotation) ---------- */
  function quatEulerYXZ(x, y, z) {
    const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
    return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
  }
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  function qslerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) { b = b.map((v) => -v); d = -d; }
    if (d > 0.9995) { const r = a.map((v, i) => v + (b[i] - v) * t); const l = Math.hypot(...r); return r.map((v) => v / l); }
    const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return a.map((v, i) => v * wa + b[i] * wb);
  }
  function qmat(q) {
    const [x, y, z, w] = q, m = M4.id();
    m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + w * z); m[2] = 2 * (x * z - w * y);
    m[4] = 2 * (x * y - w * z); m[5] = 1 - 2 * (x * x + z * z); m[6] = 2 * (y * z + w * x);
    m[8] = 2 * (x * z + w * y); m[9] = 2 * (y * z - w * x); m[10] = 1 - 2 * (x * x + y * y);
    return m;
  }
  function onOri(e) {
    if (e.alpha == null && e.beta == null) return;
    gyro.events++;
    const d2r = Math.PI / 180, orient = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * d2r;
    let q = quatEulerYXZ((e.beta || 0) * d2r, (e.alpha || 0) * d2r, -(e.gamma || 0) * d2r);
    q = qmul(q, [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
    q = qmul(q, [0, 0, -Math.sin(orient / 2), Math.cos(orient / 2)]);
    gyro.target = q;
    if (!gyro.q) gyro.q = q;
    Viewer.kick();
  }
  function startGyro() {
    if (gyro.on) { gyro.off = null; return; }
    gyro = { on: true, q: null, target: null, events: 0, off: null };
    window.addEventListener('deviceorientation', onOri);
  }
  function stopGyro() { if (gyro.on) window.removeEventListener('deviceorientation', onOri); gyro = { on: false, q: null, target: null, events: 0, off: null }; }
  // iOS asks for motion permission; the request must come straight from the tap
  function askMotion() {
    try { if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') return DeviceOrientationEvent.requestPermission().catch(() => 'denied'); } catch (e) { /* ignore */ }
    return Promise.resolve('DeviceOrientationEvent' in window ? 'granted' : 'unsupported');
  }

  /* ---------- scene: the dish on a marble café table ---------- */
  let floor = null;
  function floorModel() {
    if (floor) return floor;
    floor = E3.bake(Viewer.R, { parts: [{ geo: E3.disc(1, 72), mat: { color: '#3A2619', rough: 0.85, wrap: 0.3, recv: true, fadeR: 3.2 } }] });
    return floor;
  }
  function sceneAt(base, now, m, big) {
    const W = M4.T(base[0], base[1], base[2]);
    const { items, blobs } = Viewer.dishItems(st, now);
    const tr = big ? 0.36 : Math.max(0.12, m.footprint * 1.6);
    const scene = {
      items: items.map((it) => ({ model: it.model, matrix: M4.mul(W, it.matrix) })),
      blobs: blobs.map((b) => [b[0] + base[0], b[1] + base[2], b[2], b[3]]),
      light: E3.LIGHTS.studio,
      shadowBox: { center: [base[0], base[1] + m.radius * 0.5, base[2]], radius: Math.max(m.radius * 1.8, 0.12) },
      ground: { mode: 'catcher', y: base[1], radius: tr, shadow: 0.42, center: base.slice() },
    };
    const tb = Viewer.table();
    tb.parts[0].mat.fadeR = tr * 0.98; tb.parts[0].mat.fadeC = base.slice();
    scene.under = [{ model: tb, matrix: M4.mul(M4.T(base[0], base[1] - 0.0006, base[2]), M4.S(tr / 1.2)) }];
    if (big) {
      // a dark wooden floor far below gives the headset view a sense of place
      const fm = floorModel(); fm.parts[0].mat.fadeC = [base[0], base[1] - 0.74, base[2]];
      scene.under.unshift({ model: fm, matrix: M4.mul(M4.T(base[0], base[1] - 0.74, base[2]), M4.S(3.4)) });
    }
    return scene;
  }

  /* ---------- controller for the shared canvas ---------- */
  function makeCtrl() {
    let el = null, kickFn = null;
    const c = { dpr: Math.min(window.devicePixelRatio || 1, 2) };
    const onDown = (e) => {
      if (mode === 'cardboard') return;
      view.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, t0: performance.now() });
      if (el.setPointerCapture) try { el.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      view.idleAt = performance.now();
    };
    const onMove = (e) => {
      const p = view.pointers.get(e.pointerId); if (!p) return;
      if (view.pointers.size === 1) {
        const dx = (e.clientX - p.x) * 0.012, dy = (e.clientY - p.y) * 0.008;
        if (mode === 'motion') { view.dAz -= dx; view.dEl = Math.max(-0.8, Math.min(0.8, view.dEl + dy)); } else { view.az -= dx; view.el = Math.max(0.1, Math.min(1.35, view.el + dy)); }
      } else if (view.pointers.size === 2) {
        const pts = [...view.pointers.values()], d0 = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        p.x = e.clientX; p.y = e.clientY;
        const q = [...view.pointers.values()], d1 = Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y);
        if (d0 > 0) view.zoom = Math.max(0.6, Math.min(2.6, view.zoom * (d1 / d0)));
      }
      p.x = e.clientX; p.y = e.clientY; view.idleAt = performance.now(); kickFn && kickFn();
    };
    const onUp = (e) => {
      const p = view.pointers.get(e.pointerId);
      view.pointers.delete(e.pointerId); view.idleAt = performance.now();
      // a quick flick in motion mode moves to the next dish
      if (p && mode === 'motion' && view.pointers.size === 0) { const dx = e.clientX - p.x0, dt = performance.now() - p.t0; if (Math.abs(dx) > 70 && dt < 350) step(dx < 0 ? 1 : -1); }
    };
    const onWheel = (e) => { e.preventDefault(); view.zoom = Math.max(0.6, Math.min(2.6, view.zoom * Math.exp(-e.deltaY * 0.0015))); kickFn && kickFn(); };
    const onTap = () => { if (mode === 'cardboard') step(1); };
    c.attach = (elx, k) => {
      el = elx; kickFn = k;
      el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp);
      el.addEventListener('wheel', onWheel, { passive: false }); el.addEventListener('click', onTap);
    };
    c.detach = () => {
      if (!el) return;
      el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp); el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('wheel', onWheel); el.removeEventListener('click', onTap);
      el = null;
    };
    c.animating = () => !!root && root.isConnected;
    c.frame = (t, w, h) => {
      const now = performance.now(), dt = view.last ? Math.min(0.05, (t - view.last) / 1000) : 0; view.last = t;
      const m = Viewer.model(st.cur.key);
      if (gyro.target) gyro.q = gyro.q ? qslerp(gyro.q, gyro.target, mode === 'cardboard' ? 0.85 : 0.22) : gyro.target;
      if (mode === 'cardboard') return stereo(w, h, m, now);
      let az = view.az, el = view.el;
      if (mode === 'motion' && gyro.q) {
        const Rd = qmat(gyro.q);
        if (gyro.off == null) gyro.off = view.az - Math.atan2(Rd[8], Rd[10]);
        const R = M4.mul(M4.Ry(gyro.off), Rd);
        az = Math.atan2(R[8], R[10]) + view.dAz;
        el = Math.max(0.1, Math.min(1.35, Math.asin(Math.max(-1, Math.min(1, R[9]))) + view.dEl));
        view.az = az - view.dAz;
      } else if (view.auto && view.pointers.size === 0 && now - view.idleAt > 1600) { view.az += dt * 0.3; az = view.az; }
      const fov = 0.62, aspect = w / h;
      let dist = (m.radius / Math.sin(fov / 2)) * 1.3;
      if (aspect < 1) dist /= Math.max(0.55, aspect);
      dist /= view.zoom;
      const tgt = [0, Math.max(0.02, (m.max[1] - m.min[1]) * 0.42), 0];
      return { scene: sceneAt([0, 0, 0], now, m, false), cam: E3.orbitCam(tgt, dist, az, el, fov, aspect), clear: [0, 0, 0, 0] };
    };
    return c;
  }
  // split screen, one view per eye, head tracking from the gyroscope
  function stereo(w, h, m, now) {
    const head = [0, 0.4, 0.46];
    let Rw;
    if (gyro.q) {
      const Rd = qmat(gyro.q);
      if (gyro.off == null) gyro.off = -Math.atan2(Rd[8], Rd[10]);
      Rw = M4.mul(M4.Ry(gyro.off), Rd);
    } else Rw = M4.Rx(-0.7);
    const world = M4.mul(M4.T(head[0], head[1], head[2]), Rw);
    const ew = Math.floor(w / 2), proj = M4.persp(1.25, ew / h, 0.02, 40), ipd = 0.064;
    const views = [-1, 1].map((s, i) => {
      const e = M4.mul(world, M4.T((s * ipd) / 2, 0, 0));
      return { cam: { view: M4.inv(e), proj, pos: [e[12], e[13], e[14]] }, x: i * ew, y: 0, w: ew, h };
    });
    return { scene: sceneAt([0, 0, 0], now, m, true), views, clear: BG };
  }

  /* ---------- WebXR immersive VR (Quest browser, desktop headsets) ---------- */
  async function checkXR() {
    if (xrOk != null) return xrOk;
    try { xrOk = !!(navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr'))); } catch (e) { xrOk = false; }
    return xrOk;
  }
  async function startXR() {
    try {
      const R = Viewer.R, gl = R.gl;
      const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      if (gl.makeXRCompatible) await gl.makeXRCompatible();
      session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl, { antialias: true }) });
      let ref, onFloor = true;
      try { ref = await session.requestReferenceSpace('local-floor'); } catch (e) { ref = await session.requestReferenceSpace('local'); onFloor = false; }
      xr = { session, ref, base: onFloor ? [0, 0.74, -0.55] : [0, -0.42, -0.55] };
      Viewer.setCtrlXR(true);
      session.addEventListener('select', () => step(1));
      session.addEventListener('end', () => { xr = null; Viewer.setCtrlXR(false); if (root && root.isConnected) setMode('orbit'); });
      session.requestAnimationFrame(xrFrame);
      hint('Press the trigger for the next dish.');
      return true;
    } catch (e) {
      console.warn(e); xr = null; Viewer.setCtrlXR(false);
      toast('VR could not start on this device', 'warn');
      setMode('orbit');
      return false;
    }
  }
  function xrFrame(t, frame) {
    if (!xr) return;
    xr.session.requestAnimationFrame(xrFrame);
    const pose = frame.getViewerPose(xr.ref); if (!pose) return;
    const layer = xr.session.renderState.baseLayer, R = Viewer.R, m = Viewer.model(st.cur.key);
    const scene = sceneAt(xr.base, performance.now(), m, true);
    let first = true;
    for (const v of pose.views) {
      const vp = layer.getViewport(v), p = v.transform.position;
      R.render(scene, { view: v.transform.inverse.matrix, proj: v.projectionMatrix, pos: [p.x, p.y, p.z] }, { fbo: layer.framebuffer, x: vp.x, y: vp.y, w: vp.width, h: vp.height, clear: first ? BG : false });
      first = false;
    }
  }

  /* ---------- UI ---------- */
  const dish = () => o.dishes[o.index] || null;
  function shell() {
    root = document.createElement('div');
    root.className = 'vr';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'VR view');
    root.innerHTML = `<div class="vr-stage"></div>
      <div class="vr-eyes" aria-hidden="true"><i></i><i></i></div>
      <header class="vr-top">
        <button class="vr-btn" data-v="close" aria-label="Close VR view">${icon('back')}</button>
        <div class="vr-modes" role="group" aria-label="View mode">
          <button data-mode="orbit">${icon('rotate', 'sm')}3D</button>
          <button data-mode="motion">${icon('motion', 'sm')}Motion</button>
          <button data-mode="cardboard">${icon('vr', 'sm')}Headset</button>
          <button data-mode="xr" hidden>${icon('vr', 'sm')}Enter VR</button>
        </div>
      </header>
      <div class="vr-hint" role="status" aria-live="polite"></div>
      <button class="vr-nav prev" data-v="prev" aria-label="Previous dish">${icon('chevL')}</button>
      <button class="vr-nav next" data-v="next" aria-label="Next dish">${icon('chevR')}</button>
      <div class="vr-foot"><div class="vr-card"></div><div class="vr-strip" role="listbox" aria-label="Dishes"></div></div>
      <button class="vr-exit" data-v="exit" hidden>${icon('x', 'sm')}Exit headset</button>
      <div class="vr-rotate" hidden>${icon('rotate', 'lg')}<b>Turn your phone sideways</b><span>Then place it in your VR viewer. Tap the screen for the next dish.</span></div>`;
    root.addEventListener('click', onClick);
  }
  function hint(text, ms = 4200) {
    const h = root && $('.vr-hint', root); if (!h) return;
    clearTimeout(hintTimer);
    h.textContent = text; h.classList.add('on');
    hintTimer = setTimeout(() => h.classList.remove('on'), ms);
  }
  function renderCard() {
    if (!root) return;
    const d = dish(); if (!d) return;
    const s = o.status(d), n = o.getQty(d.id);
    $('.vr-card', root).innerHTML = `<div class="grow"><div class="vr-name">${vmark(d.veg)}<span>${esc(d.name)}</span></div>
        <div class="vr-meta">${esc([d.size, d.kcal ? d.kcal + ' kcal' : '', d.prep ? d.prep + ' min' : ''].filter(Boolean).join(' · '))}</div></div>
      <div class="vr-price">${Data.rupees(d.price)}</div>
      ${!s.ok ? `<span class="vr-off">${esc(s.short || s.label)}</span>` : n ? `<div class="stepper dark"><button data-v="dec" aria-label="One less">${icon('minus', 'sm')}</button><span>${n}</span><button data-v="inc" aria-label="One more">${icon('plus', 'sm')}</button></div>` : `<button class="btn sm" data-v="inc">${icon('plus', 'sm')}Add</button>`}`;
    $('.vr-strip', root).innerHTML = o.dishes.map((x, i) => `<button role="option" aria-selected="${i === o.index}" data-vi="${i}" aria-label="${esc(x.name)}">${Viewer.img(x.model, '')}</button>`).join('');
    const sel = $('.vr-strip [aria-selected=true]', root); if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'center', behavior: UI.reduceMotion() ? 'auto' : 'smooth' });
  }
  function step(dir) {
    if (!o || o.dishes.length < 2) return;
    o.index = (o.index + dir + o.dishes.length) % o.dishes.length;
    show(o.index, dir);
  }
  function show(i, dir = 1) {
    o.index = i;
    const d = dish(); if (!d) return;
    if (st.cur.key !== d.model) { st.prev = { key: st.cur.key, t0: performance.now(), dir }; st.cur = { key: d.model, t0: performance.now() }; }
    view.zoom = 1; view.idleAt = performance.now();
    renderCard(); Viewer.kick();
    if (o.onShow) o.onShow(d);
  }
  async function setMode(m) {
    if (m === 'xr') { mode = 'xr'; return startXR(); }
    const was = mode;
    mode = m;
    root.dataset.mode = m;
    $$('[data-mode]', root).forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === m));
    $('.vr-exit', root).hidden = m !== 'cardboard';
    if (m === 'orbit') { stopGyro(); view.dAz = 0; view.dEl = 0; hint('Drag to turn the dish. Pinch or scroll to zoom.'); }
    if (m === 'motion' || m === 'cardboard') {
      const perm = await askMotion();
      if (perm !== 'granted') {
        if (m === 'motion') { toast('Allow motion access to look around by moving your phone', 'warn', 3600); mode = was === 'motion' ? 'orbit' : was; return setMode('orbit'); }
      } else startGyro();
      view.dAz = 0; view.dEl = 0;
      setTimeout(() => { if (mode === m && gyro.on && !gyro.events) { if (m === 'motion') { toast('This device has no motion sensor. Drag to turn instead.', 'warn', 3600); setMode('orbit'); } else hint('No motion sensor found, so the view stays still.'); } }, 1600);
    }
    if (m === 'motion') hint('Move your phone around to look at the dish from every side. Flick sideways for the next dish.');
    if (m === 'cardboard') {
      try { if (root.requestFullscreen && !document.fullscreenElement) await root.requestFullscreen({ navigationUI: 'hide' }); } catch (e) { /* ignore */ }
      try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (e) { /* not supported everywhere */ }
      try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (e) { wake = null; }
      if (ctrl) ctrl.dpr = 1.5;
      checkPortrait();
    } else if (was === 'cardboard') leaveHeadset();
    Viewer.kick();
  }
  function leaveHeadset() {
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { /* ignore */ }
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen(); } catch (e) { /* ignore */ }
    try { if (wake) wake.release(); } catch (e) { /* ignore */ } wake = null;
    if (ctrl) ctrl.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = root && $('.vr-rotate', root); if (r) r.hidden = true;
  }
  function checkPortrait() { const r = root && $('.vr-rotate', root); if (r) r.hidden = !(mode === 'cardboard' && innerHeight > innerWidth); }
  window.addEventListener('resize', () => { if (root && root.isConnected) checkPortrait(); });

  function onClick(e) {
    const t = e.target;
    const mb = t.closest('.vr-modes [data-mode]'); if (mb) { setMode(mb.dataset.mode); return; }
    const vi = t.closest('[data-vi]'); if (vi) { const i = +vi.dataset.vi; if (i !== o.index) show(i, i > o.index ? 1 : -1); return; }
    const b = t.closest('[data-v]'); if (!b) return;
    const a = b.dataset.v, d = dish();
    if (a === 'close') return close();
    if (a === 'exit') return setMode('orbit');
    if (a === 'next') return step(1);
    if (a === 'prev') return step(-1);
    if (d && a === 'inc') { o.onAdd(d, 1); renderCard(); }
    if (d && a === 'dec') { o.onAdd(d, -1); renderCard(); }
  }
  function onKey(e) {
    if (!root || !root.isConnected) return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Escape' && mode === 'cardboard') { e.stopPropagation(); setMode('orbit'); } // otherwise Escape closes the layer
  }

  /* ---------- public ---------- */
  // opts: { dishes, startId, status(d), getQty(id), onAdd(d, n), onClose(), onShow(d) }
  function open(opts) {
    if (!Viewer.ok()) { toast('3D needs WebGL, which this browser has turned off.', 'bad', 4000); return false; }
    o = Object.assign({ index: 0 }, opts);
    o.index = Math.max(0, o.dishes.findIndex((d) => d.id === o.startId));
    if (!root) shell();
    document.body.appendChild(root);
    document.documentElement.classList.add('vr-open');
    const d = dish();
    st.cur = { key: d ? d.model : 'cappuccino', t0: performance.now() }; st.prev = null;
    Object.assign(view, { az: 0.45, el: 0.5, zoom: 1, dAz: 0, dEl: 0, idleAt: performance.now() });
    ctrl = makeCtrl();
    Viewer.mount($('.vr-stage', root), ctrl);
    setMode('orbit');
    renderCard();
    document.addEventListener('keydown', onKey, true);
    lay = UI.layer(teardown);
    checkXR().then((ok) => { const b = root && $('[data-mode=xr]', root); if (b) b.hidden = !ok; });
    return true;
  }
  function update(opts) { if (!root || !root.isConnected) return; if (opts && opts.dishes) { const cur = dish(); o.dishes = opts.dishes; const i = cur ? o.dishes.findIndex((x) => x.id === cur.id) : -1; o.index = i >= 0 ? i : Math.min(o.index, o.dishes.length - 1); } renderCard(); }
  // close() goes through the layer so the history entry is removed too; teardown() does the work
  function close() { if (lay) lay.close(); else teardown(); }
  function teardown() {
    lay = null;
    if (!root || !root.isConnected) return;
    if (xr) { try { xr.session.end(); } catch (e) { /* ignore */ } xr = null; }
    if (mode === 'cardboard') leaveHeadset();
    stopGyro(); mode = 'orbit';
    document.removeEventListener('keydown', onKey, true);
    Viewer.unmount($('.vr-stage', root));
    root.remove();
    document.documentElement.classList.remove('vr-open');
    if (o && o.onClose) o.onClose();
  }
  const isOpen = () => !!(root && root.isConnected);
  return { open, update, close, isOpen, refresh: () => renderCard() };
})();
