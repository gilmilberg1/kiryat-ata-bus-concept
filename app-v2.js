/* V2 shell: four independent screens over the shared engine in main.js.
 *
 *   home  - a normal scrolling page: the nearest or preferred station, its next buses, when to leave,
 *           destination search (with popular places inside the search) and saved places.
 *   lines - one compact row per line; tapping a row opens its direction choice.
 *   map   - the full-screen map with the engine's draggable sheet (the only screen with a sheet).
 *   fav   - saved places, stops and lines, with edit and remove.
 *
 * main.js exposes window.KA_CORE (data, live arrivals, places, map entry points). This file only draws screens and
 * routes between them; it never fetches data itself.
 */
(function () {
  "use strict";
  const core = window.KA_CORE;
  if (!core) return;
  const { esc, store } = core;

  // ---------- Icons (one stroke style everywhere) ----------
  const P = {
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    pin: '<path d="M12 21s-6-5.4-6-11a6 6 0 0 1 12 0c0 5.6-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
    bus: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 21l2-4M16 21l-2-4"/><circle cx="9" cy="14" r=".8"/><circle cx="15" cy="14" r=".8"/>',
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    work: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 13h18"/>',
    star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
    walk: '<circle cx="13" cy="4" r="2"/><path d="M10 21l2-6 3 3v3M9 12l2-4 4 3 3 1M11 8l-3 2-1 4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    chevron: '<path d="M15 6l-6 6 6 6"/>',
    back: '<path d="M9 6l6 6-6 6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
    locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/>',
    bag: '<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
    train: '<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 11h12M9 21l2-4M15 21l-2-4"/>',
    health: '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z"/>',
    sofa: '<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 11h18v6H3zM5 17v3M19 17v3"/>',
  };
  const ic = (name, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || P.pin}</svg>`;
  const EMOJI_ICON = { "🛍️": "bag", "🛍": "bag", "🚆": "train", "🚌": "bus", "🏥": "health", "🛋️": "sofa", "🛋": "sofa" };
  const KIND_ICON = { home: "home", work: "work", star: "star" };
  const KIND_NAME = { home: "הבית", work: "העבודה", star: "" };

  // ---------- Small helpers ----------
  const $ = (sel, el = document) => el.querySelector(sel);
  const setHtml = (el, html) => { if (el && el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } };
  const minsTxt = s => `${Math.max(1, Math.round(s / 60))}`;
  const greeting = () => {
    const h = Math.floor(core.T() / 3600) % 24;
    return h < 5 ? "לילה טוב" : h < 12 ? "בוקר טוב" : h < 17 ? "צהריים טובים" : h < 21 ? "ערב טוב" : "לילה טוב";
  };
  const lineEnds = l => { const d = l.dirs.to || Object.values(l.dirs)[0]; return { from: d.from, to: d.to }; };
  const badge = (id, color) => `<span class="badge" style="--c:${color}">${esc(id)}</span>`;
  const stopByCode = code => core.STOPS.get(String(code));

  // =====================================================================================================
  // Router: one screen at a time; the bottom navigation always matches what is shown.
  // =====================================================================================================
  const pages = [...document.querySelectorAll(".v2-page")];
  const navBtns = [...document.querySelectorAll(".v2-nav [data-nav]")];
  let tab = null;

  function show(name, opts = {}) {
    if (!["home", "lines", "map", "fav"].includes(name)) name = "home";
    const changed = tab !== name;
    tab = name;
    document.body.dataset.tab = name;
    pages.forEach(p => { p.hidden = p.dataset.page !== name; });
    navBtns.forEach(b => {
      const on = b.dataset.nav === name;
      b.classList.toggle("is-on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    if (changed && !opts.fromPop) { try { history.pushState({ v2tab: name }, ""); } catch (e) { /* ignore */ } }
    if (name === "map") requestAnimationFrame(() => core.mapShown());
    else {
      render(name);
      if (changed) { const pg = pageOf(name); if (pg) pg.scrollTop = 0; }
    }
    if (name === "home" && opts.search) openSearch();
    else if (name !== "home") closeSearch(true);
  }
  const pageOf = name => pages.find(p => p.dataset.page === name);
  // The Map tab keeps its last context, so a tracked bus stays tracked when you come back to it.
  navBtns.forEach(b => b.addEventListener("click", () => show(b.dataset.nav)));
  // Phone back button: entries made by the engine belong to the Map screen; ours carry the screen name.
  addEventListener("popstate", e => {
    const st = e.state;
    const want = st ? (st.v2tab || (st.ka ? "map" : "home")) : "home";
    if (searchOpen && tab === "home") { closeSearch(true); if (want === "home") return; }
    if (want !== tab) show(want, { fromPop: true });
  });

  // Settings: the same panel on every screen.
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-settings]");
    if (!b) return;
    e.stopPropagation();
    core.openSettings();
  }, true);
  const settingsBtn = () => `<button type="button" class="ph-btn" data-settings aria-label="הגדרות" title="הגדרות">${ic("gear")}</button>`;

  // =====================================================================================================
  // HOME
  // =====================================================================================================
  const home = pageOf("home");
  home.innerHTML = `
    <header class="ph">
      <div class="ph-tx"><small class="ph-greet"></small><h1 class="ph-title">התחנה שלכם</h1><p class="ph-sub"></p></div>
      ${settingsBtn()}
    </header>
    <button type="button" class="search-pill" data-open-search>${ic("search")}<span>לאן נוסעים היום?</span></button>
    <div class="sc-row" role="list"></div>
    <section class="v-st-card" aria-live="polite"></section>
    <section class="nx">
      <div class="sec-head"><h2>${ic("clock")}האוטובוסים הבאים</h2><button type="button" class="v-link" data-all>כל ההגעות במפה</button></div>
      <ul class="nx-list"></ul>
      <p class="nx-note"></p>
    </section>
    <section class="v-st-other"><div class="sec-head"><h2>${ic("pin")}תחנות נוספות</h2></div><div class="v-chips" role="list"></div></section>
    <div class="search-panel" hidden>
      <div class="sp-head">
        <button type="button" class="ph-btn" data-close-search aria-label="חזרה">${ic("back")}</button>
        <label class="sp-field">${ic("search")}<input type="search" enterkeyhint="search" autocomplete="off" placeholder="מקום, כתובת, תחנה או קו" aria-label="חיפוש יעד"></label>
      </div>
      <div class="sp-body"></div>
    </div>`;
  const elGreet = $(".ph-greet", home), elTitle = $(".ph-title", home), elSub = $(".ph-sub", home);
  const elSc = $(".sc-row", home), elCard = $(".v-st-card", home), elList = $(".nx-list", home), elNote = $(".nx-note", home);
  const elOther = $(".v-st-other", home), elChips = $(".v-st-other .v-chips", home);
  const panel = $(".search-panel", home), input = $(".sp-field input", panel), spBody = $(".sp-body", panel);

  let picked = store.get("v2.stop", null); // a station the user chose on Home (kept between visits)
  let locAsked = false;

  // Which station Home shows: the one chosen here, else the nearest, else a saved one, else the last one opened.
  function homeStation() {
    const near = core.near() ? core.nearStops(3) : [];
    const saved = core.favStops().map(f => String(f.code));
    const recent = (store.get("recentStops", []) || []).map(String);
    let code = null, why = "";
    if (picked && stopByCode(picked)) { code = String(picked); why = "picked"; }
    else if (near.length) { code = near[0].st.code; why = "near"; }
    else if (saved.length) { code = saved[0]; why = "saved"; }
    else if (recent.length && stopByCode(recent[0])) { code = recent[0]; why = "recent"; }
    const others = [...new Set(near.map(x => x.st.code).concat(saved, recent.slice(0, 2)))].filter(c => c !== code && stopByCode(c)).slice(0, 6);
    return { code, why, near, others };
  }
  const distTo = st => { const me = core.near(); return me && st ? L.latLng(st.ll).distanceTo(me) : null; };

  // Upcoming buses at a station: the Ministry's live/estimated arrivals, else the timetable.
  function upcoming(code) {
    const t = core.T(), live = core.arrivalsAt(code), b = core.board(code);
    if (live && live.length) {
      return {
        src: "feed", rows: live.slice(0, 8).map(a => ({
          id: a.v.line_name, color: core.visitColor(a.v), dest: a.v.dest, eta: a.eta, journey: a.v.trip,
          kind: a.fresh ? "live" : "est", age: a.age,
        })),
      };
    }
    const sched = core.schedUpcoming(code, t, 6).map(x => ({ id: x.line.id, color: x.line.color, dest: x.to, eta: x.at - t, kind: "sched" }));
    return { src: b && b.err ? "error" : b && b.visits ? "quiet" : "loading", rows: sched };
  }
  const etaText = r => r.eta < 60 ? "מגיע עכשיו" : r.eta < 5400 ? `בעוד ${minsTxt(r.eta)} דק׳` : core.fmtClock(core.T() + r.eta);
  const KIND = { live: ["זמן אמת", "k-live"], est: ["משוער", "k-est"], sched: ["לפי לוח זמנים", "k-sched"] };
  const kindTag = k => `<span class="ktag ${KIND[k][1]}">${k === "live" ? '<i class="dot"></i>' : ""}${KIND[k][0]}</span>`;

  function renderShortcuts() {
    const pl = core.places();
    const tile = (k, label) => {
      const i = pl.findIndex(p => p.kind === k);
      if (k === "star") return `<button type="button" class="sc" data-go-fav role="listitem">${ic("star")}<b>מועדפים</b></button>`;
      return i >= 0 ? `<button type="button" class="sc" data-place="${i}" role="listitem">${ic(KIND_ICON[k])}<b>${label}</b></button>`
        : `<button type="button" class="sc v-is-empty" data-set="${k}" role="listitem">${ic(KIND_ICON[k])}<b>${label}</b><small>להגדיר</small></button>`;
    };
    setHtml(elSc, tile("home", "הבית") + tile("work", "עבודה") + tile("star"));
  }

  function renderHome() {
    const g = greeting();
    if (elGreet.textContent !== g) elGreet.textContent = g;
    renderShortcuts();
    const h = homeStation();
    if (!h.code) {
      elTitle.textContent = "התחנה הקרובה";
      elSub.innerHTML = "";
      setHtml(elCard, `<div class="v-empty">
        <div class="v-empty-ic">${ic("locate")}</div>
        <b>איפה אתם?</b>
        <p>כדי להראות את האוטובוס הבא בתחנה הקרובה, צריך לדעת את המיקום שלכם.</p>
        <button type="button" class="v-primary" data-locate>${ic("locate")}<span>להשתמש במיקום שלי</span></button>
        <button type="button" class="v-ghost" data-open-search>או לחפש תחנה</button></div>`);
      setHtml(elList, ""); elNote.textContent = ""; elOther.hidden = true;
      $(".nx", home).hidden = true;
      core.watchStops([]);
      return;
    }
    $(".nx", home).hidden = false;
    core.watchStops([h.code].concat(h.others.slice(0, 2)));
    const st = stopByCode(h.code), d = distTo(st), walk = d != null ? core.walkMin(d) : null;
    elTitle.textContent = h.why === "near" ? "התחנה הקרובה" : "התחנה שלכם";
    setHtml(elSub, `${ic("pin")}<span>${esc(st.city || "קרית אתא")}${walk != null ? ` · ${walk} דק׳ הליכה` : ""}</span>`);
    const saved = core.favStops().some(f => String(f.code) === h.code);
    const up = upcoming(h.code), rows = up.rows;

    // The recommended bus: the first one you can still reach on foot.
    const reach = r => walk == null || r.eta >= walk * 60 - 30;
    const best = rows.find(reach) || rows[0] || null;
    const canReach = best ? reach(best) : false;
    const missed = best && rows.indexOf(best) > 0 ? rows[0] : null;
    let hero;
    if (!rows.length) {
      hero = up.src === "loading"
        ? `<div class="v-hero v-is-wait"><span class="v-spin"></span><b>טוענים את הזמנים…</b></div>`
        : `<div class="v-hero v-is-wait"><b>אין אוטובוסים בשעות הקרובות</b><small>לפי לוח הזמנים</small></div>`;
    } else {
      const leaveIn = walk != null ? Math.floor((best.eta - walk * 60) / 60) : null;
      const leave = leaveIn == null ? "" : !canReach ? `<b class="v-leave v-is-late">${ic("walk")}ברגל כבר לא תספיקו לאוטובוס הזה</b>` : leaveIn <= 0 ? `<b class="v-leave v-is-now">${ic("walk")}צאו עכשיו</b>`
        : `<b class="v-leave">${ic("walk")}צאו בעוד ${leaveIn} דק׳ · ב-${core.fmtClock(core.T() + leaveIn * 60)}</b>`;
      const big = best.eta < 60 ? "<b class='hero-num'>מגיע</b>" : best.eta < 5400
        ? `<b class="v-hero-num">${minsTxt(best.eta)}</b><small>דק׳</small>` : `<b class="v-hero-num">${core.fmtClock(core.T() + best.eta)}</b>`;
      hero = `<div class="v-hero" style="--c:${best.color}" ${best.journey ? `data-trip="${esc(best.journey)}"` : `data-stopmap`}>
        <div class="v-hero-top">${badge(best.id, best.color)}<span class="v-hero-dest"><small>הקו שלכם · לכיוון</small><b>${esc(best.dest)}</b></span>${kindTag(best.kind)}</div>
        <div class="v-hero-mid"><span class="v-hero-eta">${best.eta >= 60 && best.eta < 5400 ? "<small>בעוד</small>" : ""}${big}</span>
          ${best.journey ? `<button type="button" class="v-bell" data-remind="${esc(best.journey)}" aria-label="להזכיר לי לצאת לקו ${esc(best.id)}">${ic("bell")}<span>הזכירו לי לצאת</span></button>` : ""}</div>
        ${leave}${walk != null ? `<small class="v-hero-walk">${walk} דק׳ הליכה לתחנה</small>` : ""}
        ${missed ? `<small class="v-hero-miss">קו ${esc(missed.id)} ${etaText(missed)}: ברגל כבר לא תספיקו</small>` : ""}
      </div>`;
    }
    setHtml(elCard, `<div class="v-st-head"><span class="v-st-ic">${ic("bus")}</span>
        <span class="v-st-tx"><b>${esc(st.name)}</b><small>תחנה ${esc(st.code)}${d != null ? ` · ${core.fmtDist(d)}` : ""}</small><small class="v-side">${esc(core.stopSide(st))}</small></span>
        <button type="button" class="star-btn${saved ? " is-on" : ""}" data-savestop aria-pressed="${saved}" aria-label="${saved ? "הסרה מהתחנות השמורות" : "שמירת התחנה"}">${ic("star")}</button></div>${hero}`);

    const rest = rows.filter(r => r !== best);
    setHtml(elList, rest.length ? rest.slice(0, 6).map(r => `<li class="nx-row" ${r.journey ? `data-trip="${esc(r.journey)}"` : "data-stopmap"}>
        ${badge(r.id, r.color)}
        <span class="nx-dest"><small>לכיוון</small><b>${esc(r.dest)}</b></span>
        <span class="nx-eta"><b>${etaText(r)}</b>${kindTag(r.kind)}</span>
        ${r.journey ? `<button type="button" class="v-bell is-icon" data-remind="${esc(r.journey)}" aria-label="להזכיר לי לצאת לקו ${esc(r.id)}">${ic("bell")}</button>` : `<span class="bell-gap"></span>`}
      </li>`).join("") : `<li class="nx-empty">${rows.length ? "אין עוד אוטובוסים בחצי השעה הקרובה" : ""}</li>`);
    elNote.textContent = up.src === "error" ? "אין כרגע חיבור לזמנים החיים. מוצג לוח הזמנים." : up.src === "quiet" && rows.length ? "אין כרגע אוטובוסים בדרך. מוצג לוח הזמנים." : "";

    elOther.hidden = !h.others.length;
    setHtml(elChips, h.others.map(c => {
      const s = stopByCode(c), dd = distTo(s);
      return `<button type="button" class="v-chip" data-pick="${esc(c)}" role="listitem">${ic("pin")}<span><b>${esc(s.name)}</b><small>${dd != null ? core.fmtDist(dd) + " · " : ""}${esc(core.stopSide(s))}</small></span></button>`;
    }).join("") + (picked ? `<button type="button" class="v-chip is-near" data-pick="">${ic("locate")}<span><b>הקרובה אליי</b></span></button>` : ""));
  }

  home.addEventListener("click", e => {
    const t = e.target;
    const h = homeStation();
    if (t.closest("[data-open-search]")) { openSearch(); return; }
    if (t.closest("[data-close-search]")) { history.back(); return; }
    if (t.closest("[data-go-fav]")) { show("fav"); return; }
    const sc = t.closest("[data-place]");
    if (sc && !t.closest(".search-panel")) { const p = core.places()[+sc.dataset.place]; if (p) planTo({ name: core.placeLabel(p), ll: p.ll }); return; }
    const set = t.closest("[data-set]");
    if (set) { settingKind = set.dataset.set; openSearch(); return; }
    if (t.closest("[data-locate]")) { core.locateMe(false).then(() => renderHome()); return; }
    const rb = t.closest("[data-remind]");
    if (rb) { if (!core.remind(h.code, rb.dataset.remind)) core.toast("האוטובוס הזה כבר לא ברשימה"); return; }
    if (t.closest("[data-savestop]")) {
      const on = core.favStops().some(f => String(f.code) === h.code);
      core.setFavStop(h.code, on ? null : "star");
      core.toast(on ? "התחנה הוסרה מהמועדפים" : "התחנה נשמרה במועדפים");
      renderHome(); return;
    }
    const pk = t.closest("[data-pick]");
    if (pk) { picked = pk.dataset.pick || null; store.set("v2.stop", picked); renderHome(); home.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (t.closest("[data-all]") || t.closest("[data-stopmap]")) { if (h.code) { show("map"); core.mapStop(h.code); } return; }
    const tr = t.closest("[data-trip]");
    if (tr && h.code) { show("map"); core.mapTrip(h.code, tr.dataset.trip); }
  });

  // ---------- Destination search (popular places live here) ----------
  let searchOpen = false, settingKind = null, addrRes = null, found = [];
  function openSearch() {
    if (searchOpen) { input.focus(); return; }
    searchOpen = true;
    panel.hidden = false;
    document.body.classList.add("v2-searching");
    try { history.pushState({ v2tab: "home", search: 1 }, ""); } catch (e) { /* ignore */ }
    input.value = ""; addrRes = null;
    drawSearch();
    setTimeout(() => input.focus(), 60);
  }
  function closeSearch(silent) {
    if (!searchOpen) return;
    searchOpen = false; settingKind = null;
    panel.hidden = true;
    document.body.classList.remove("v2-searching");
    input.blur();
    if (!silent) renderHome();
  }
  function drawSearch() {
    const q = input.value.trim(), ql = q.replace(/["'׳״]/g, "");
    const head = settingKind ? `<p class="sp-hint">${ic(KIND_ICON[settingKind])}בחרו את ${settingKind === "home" ? "הבית" : "מקום העבודה"}: מקום, כתובת או תחנה</p>` : "";
    if (!q) {
      const pl = core.places();
      found = [];
      const mine = settingKind ? "" : pl.length ? `<h3 class="sp-sec">המקומות שלי</h3><ul class="rows">${pl.map((p, k) => `<li class="row" data-place="${k}">
          <span class="row-ic">${ic(KIND_ICON[p.kind])}</span><span class="row-tx"><b>${esc(core.placeLabel(p))}</b>${p.kind !== "star" ? `<small>${esc(p.name)}</small>` : ""}</span>${ic("chevron", "row-go")}</li>`).join("")}</ul>` : "";
      const pop = `<h3 class="sp-sec">מקומות פופולריים</h3><div class="v-pop">${core.POPULAR.map((x, k) => `<button type="button" class="v-pop-btn" data-pop="${k}">${ic(EMOJI_ICON[x.icon] || "pin")}<span>${esc(x.name)}</span></button>`).join("")}</div>`;
      setHtml(spBody, head + mine + pop);
      return;
    }
    const pops = core.POPULAR.filter(x => x.name.includes(ql)).map(x => ({ icon: EMOJI_ICON[x.icon] || "pin", name: x.name, ll: x.ll }));
    const pl = settingKind ? [] : core.places().filter(x => x.name.includes(ql) || core.placeLabel(x).includes(ql)).map(x => ({ icon: KIND_ICON[x.kind], name: core.placeLabel(x), sub: x.kind !== "star" ? x.name : "", ll: x.ll }));
    const score = s => s.code === q ? 0 : s.name.startsWith(q) ? 1 : 2;
    const sts = [...core.STOPS.values()].filter(s => s.name.includes(q) || s.code.startsWith(q)).sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name, "he")).slice(0, 10)
      .map(s => ({ icon: "pin", name: s.name, sub: `תחנה ${s.code} · ${core.stopSide(s)}`, ll: s.ll, code: s.code }));
    const lines = settingKind ? [] : core.DATA.lines.filter(l => l.id === q || (/^\d/.test(q) && l.id.startsWith(q))).slice(0, 4);
    found = pl.concat(pops, sts);
    setHtml(spBody, head + `<ul class="rows">
      ${lines.map(l => `<li class="row" data-line="${esc(l.id)}">${badge(l.id, l.color)}<span class="row-tx"><b>קו ${esc(l.id)}</b><small>${esc(lineEnds(l).from)} ↔ ${esc(lineEnds(l).to)}</small></span>${ic("chevron", "row-go")}</li>`).join("")}
      ${found.map((x, k) => `<li class="row" data-found="${k}"><span class="row-ic">${ic(x.icon)}</span><span class="row-tx"><b>${esc(x.name)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</span>${ic("chevron", "row-go")}</li>`).join("")}
      <li class="row is-addr" data-addr><span class="row-ic">${ic("search")}</span><span class="row-tx"><b>חיפוש הכתובת "${esc(q)}"</b><small>רחוב ומספר, למשל "העצמאות 40 קרית אתא"</small></span></li>
    </ul><div class="addr-res">${addrRes ? addrHtml() : ""}</div>`);
  }
  const addrHtml = () => addrRes.length ? `<h3 class="sp-sec">כתובות</h3><ul class="rows">${addrRes.map((x, k) => `<li class="row" data-ad="${k}"><span class="row-ic">${ic("pin")}</span><span class="row-tx"><b>${esc(x.name)}</b></span>${ic("chevron", "row-go")}</li>`).join("")}</ul>`
    : `<p class="sp-hint">לא מצאנו את הכתובת הזו. אפשר לנסות בלי מספר בית, או לבחור תחנה קרובה.</p>`;
  async function searchAddr() {
    const q = input.value.trim();
    if (!q) return;
    const out = $(".addr-res", spBody);
    if (out) out.innerHTML = `<p class="sp-hint"><span class="v-spin"></span> מחפשים…</p>`;
    try { addrRes = await core.findAddress(/קרי|חיפה|נשר|ביאליק|מוצקין|ים/.test(q) ? q : q + " קרית אתא"); }
    catch (e) { addrRes = null; if (out) out.innerHTML = `<p class="sp-hint">אין חיבור לחיפוש כתובות כרגע</p>`; return; }
    spBody.dataset.h = ""; drawSearch();
  }
  input.addEventListener("input", () => { addrRes = null; drawSearch(); });
  input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); input.blur(); searchAddr(); } });
  spBody.addEventListener("click", e => {
    const el = e.target.closest("[data-place],[data-pop],[data-found],[data-ad],[data-addr],[data-line]");
    if (!el) return;
    e.stopPropagation();
    const d = el.dataset;
    let to = null;
    if (d.line != null) { leaveSearch(); show("lines"); openLineRow(d.line); return; }
    if (d.place != null) { const p = core.places()[+d.place]; to = { name: core.placeLabel(p), ll: p.ll }; }
    else if (d.pop != null) { const x = core.POPULAR[+d.pop]; to = { name: x.name, ll: x.ll }; }
    else if (d.found != null) { const f = found[+d.found]; to = { name: f.name, ll: f.ll }; }
    else if (d.ad != null) to = addrRes[+d.ad];
    else if (d.addr != null) { searchAddr(); return; }
    if (!to) return;
    if (settingKind) {
      const k = settingKind;
      core.savePlace(to, k);
      core.toast(`${KIND_NAME[k]} נשמר: ${to.name}`);
      history.back();
      return;
    }
    leaveSearch();
    planTo(to);
  });
  // Close the search without a history step: its entry becomes Home again, so back from the next screen returns Home.
  function leaveSearch() {
    searchOpen = false; settingKind = null; panel.hidden = true; document.body.classList.remove("v2-searching");
    try { history.replaceState({ v2tab: "home" }, ""); } catch (e) { /* ignore */ }
  }
  function planTo(to) { show("map"); core.mapRoute(to); }

  // =====================================================================================================
  // LINES: one compact row per line; the direction choice opens under the tapped row.
  // =====================================================================================================
  const lines = pageOf("lines");
  lines.innerHTML = `
    <header class="ph"><div class="ph-tx"><h1>קווים</h1><p class="ph-sub">${core.DATA.lines.length} קווים שעוברים בקרית אתא</p></div>${settingsBtn()}</header>
    <label class="field">${ic("search")}<input type="search" autocomplete="off" placeholder="חיפוש לפי מספר קו או יעד" aria-label="חיפוש קו"></label>
    <div class="v-seg" role="tablist"><button type="button" class="is-on" data-filter="all" role="tab" aria-selected="true">כל הקווים</button><button type="button" data-filter="saved" role="tab" aria-selected="false">${ic("star")}השמורים שלי</button></div>
    <ul class="v-ln-list"></ul>`;
  const lnInput = $("input", lines), lnList = $(".v-ln-list", lines);
  let lnFilter = "all", openId = null;
  function renderLines() {
    const q = lnInput.value.trim();
    const saved = core.state.lines;
    let all = core.DATA.lines.slice();
    if (lnFilter === "saved") all = all.filter(l => saved.includes(l.id));
    const hit = l => !q || l.id === q || l.id.startsWith(q) || Object.values(l.dirs).some(d => d.to.includes(q) || d.from.includes(q));
    const rows = all.filter(hit).sort((a, b) => (saved.includes(b.id) - saved.includes(a.id)));
    const t = core.T();
    setHtml(lnList, rows.length ? rows.map(l => {
      const e = lineEnds(l), on = saved.includes(l.id), open = openId === l.id;
      const dirs = open ? `<div class="v-ln-dirs" role="group" aria-label="בחירת כיוון לקו ${esc(l.id)}"><small class="v-ln-dirs-h">לאיזה כיוון?</small>${Object.entries(l.dirs).map(([k, d]) => {
        const nx = d.departures.find(x => x > t - 60);
        return `<button type="button" class="v-ln-dir" data-dir="${esc(k)}" data-line="${esc(l.id)}">${ic("chevron")}<span><small>לכיוון</small><b>${esc(d.to)}</b></span><em>${nx != null ? `יציאה הבאה ${core.fmtClock(nx)}` : "אין עוד יציאות היום"}</em></button>`;
      }).join("")}</div>` : "";
      return `<li class="v-ln${open ? " is-open" : ""}" data-id="${esc(l.id)}">
        <button type="button" class="v-ln-main" data-toggle="${esc(l.id)}" aria-expanded="${open}">${badge(l.id, l.color)}
          <span class="v-ln-tx"><b>${esc(e.to)}</b><small>מ${esc(e.from)}</small></span></button>
        <button type="button" class="star-btn${on ? " is-on" : ""}" data-star="${esc(l.id)}" aria-pressed="${on}" aria-label="${on ? "הסרה מהקווים השמורים" : "שמירת הקו"}">${ic("star")}</button>
        ${dirs}</li>`;
    }).join("") : `<li class="empty-row">${lnFilter === "saved" && !saved.length ? "עוד לא שמרתם קווים. לחצו על הכוכב ליד קו כדי לשמור אותו." : "לא מצאנו קו כזה. אפשר לחפש לפי מספר קו או שם יעד."}</li>`);
  }
  function openLineRow(id) {
    openId = id; lnFilter = "all"; lnInput.value = "";
    lines.querySelectorAll("[data-filter]").forEach(b => { const on = b.dataset.filter === "all"; b.classList.toggle("is-on", on); b.setAttribute("aria-selected", on); });
    renderLines();
    const row = lnList.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (row) row.scrollIntoView({ block: "center" });
  }
  lnInput.addEventListener("input", () => { openId = null; renderLines(); });
  lines.addEventListener("click", e => {
    const f = e.target.closest("[data-filter]");
    if (f) {
      lnFilter = f.dataset.filter;
      lines.querySelectorAll("[data-filter]").forEach(b => { const on = b === f; b.classList.toggle("is-on", on); b.setAttribute("aria-selected", on); });
      renderLines(); return;
    }
    const s = e.target.closest("[data-star]");
    if (s) { core.toggleLine(s.dataset.star); renderLines(); return; }
    const d = e.target.closest("[data-dir]");
    if (d) { show("map"); core.mapLine(d.dataset.line, d.dataset.dir); return; }
    const tg = e.target.closest("[data-toggle]");
    if (tg) { openId = openId === tg.dataset.toggle ? null : tg.dataset.toggle; renderLines(); }
  });

  // =====================================================================================================
  // FAVORITES: saved places, stops and lines, with edit and remove.
  // =====================================================================================================
  const fav = pageOf("fav");
  fav.innerHTML = `
    <header class="ph"><div class="ph-tx"><h1>מועדפים</h1><p class="ph-sub">מקומות, תחנות וקווים ששמרתם</p></div>
      <button type="button" class="ph-btn ph-text" data-edit aria-pressed="false">${ic("edit")}<span>עריכה</span></button>${settingsBtn()}</header>
    <div class="fav-body"></div>`;
  const favBody = $(".fav-body", fav);
  let editing = false, renaming = null;
  function renderFav() {
    const pl = core.places(), stops = core.favStops(), saved = core.state.lines.map(core.lineById).filter(Boolean);
    const rm = (attr, label) => editing ? `<button type="button" class="rm-btn" ${attr} aria-label="${esc(label)}">${ic("trash")}</button>` : ic("chevron", "row-go");
    const places = pl.length ? pl.map((p, k) => {
      const name = core.placeLabel(p);
      if (editing && renaming === k) return `<li class="row is-edit"><span class="row-ic">${ic(KIND_ICON[p.kind])}</span>
        <form class="rename" data-rename="${k}"><input type="text" value="${esc(p.name)}" aria-label="שם המקום" maxlength="40"><button type="submit" class="v-small">שמירה</button></form></li>`;
      return `<li class="row" data-fplace="${k}"><span class="row-ic">${ic(KIND_ICON[p.kind])}</span>
        <span class="row-tx"><b>${esc(name)}</b>${p.kind !== "star" ? `<small>${esc(p.name)}</small>` : ""}</span>
        ${editing ? `<button type="button" class="ed-btn" data-ren="${k}" aria-label="שינוי שם">${ic("edit")}</button>` : ""}${rm(`data-rmplace="${k}"`, `הסרת ${name}`)}</li>`;
    }).join("") : `<li class="empty-row">אין מקומות שמורים. בעמוד הבית אפשר להגדיר את הבית ואת העבודה, ובמסך הדרך לשמור כל יעד בכוכב.</li>`;
    const sts = stops.length ? stops.map(f => {
      const s = stopByCode(f.code);
      return `<li class="row" data-fstop="${esc(f.code)}"><span class="row-ic">${ic(KIND_ICON[f.kind] || "pin")}</span>
        <span class="row-tx"><b>${esc(s.name)}</b><small>תחנה ${esc(s.code)} · ${esc(core.stopSide(s))}</small></span>${rm(`data-rmstop="${esc(f.code)}"`, `הסרת ${s.name}`)}</li>`;
    }).join("") : `<li class="empty-row">אין תחנות שמורות. לחצו על הכוכב בכרטיס התחנה בעמוד הבית, או במסך התחנה במפה.</li>`;
    const lns = saved.length ? saved.map(l => {
      const e = lineEnds(l);
      return `<li class="row" data-fline="${esc(l.id)}">${badge(l.id, l.color)}<span class="row-tx"><b>${esc(e.to)}</b><small>מ${esc(e.from)}</small></span>${rm(`data-rmline="${esc(l.id)}"`, `הסרת קו ${l.id}`)}</li>`;
    }).join("") : `<li class="empty-row">אין קווים שמורים. במסך הקווים לחצו על הכוכב ליד קו.</li>`;
    setHtml(favBody, `<section><h2 class="sec-title">${ic("home")}מקומות</h2><ul class="rows card">${places}</ul></section>
      <section><h2 class="sec-title">${ic("pin")}תחנות</h2><ul class="rows card">${sts}</ul></section>
      <section><h2 class="sec-title">${ic("bus")}קווים</h2><ul class="rows card">${lns}</ul></section>`);
    const ed = $("[data-edit]", fav);
    ed.setAttribute("aria-pressed", String(editing));
    ed.classList.toggle("is-on", editing);
    $("span", ed).textContent = editing ? "סיום" : "עריכה";
    const ri = $(".rename input", favBody);
    if (ri) { ri.focus(); ri.select(); }
  }
  fav.addEventListener("click", e => {
    const t = e.target;
    if (t.closest("[data-edit]")) { editing = !editing; renaming = null; renderFav(); return; }
    const ren = t.closest("[data-ren]");
    if (ren) { renaming = +ren.dataset.ren; renderFav(); return; }
    const rp = t.closest("[data-rmplace]");
    if (rp) { const p = core.places()[+rp.dataset.rmplace]; if (p) { core.savePlace(p, null); core.toast(`${core.placeLabel(p)} הוסר`); } renderFav(); return; }
    const rs = t.closest("[data-rmstop]");
    if (rs) { core.setFavStop(rs.dataset.rmstop, null); core.toast("התחנה הוסרה"); renderFav(); return; }
    const rl = t.closest("[data-rmline]");
    if (rl) { core.toggleLine(rl.dataset.rmline); renderFav(); return; }
    if (editing || t.closest(".rename")) return;
    const fp = t.closest("[data-fplace]");
    if (fp) { const p = core.places()[+fp.dataset.fplace]; if (p) planTo({ name: core.placeLabel(p), ll: p.ll }); return; }
    const fs = t.closest("[data-fstop]");
    if (fs) { show("map"); core.mapStop(fs.dataset.fstop); return; }
    const fl = t.closest("[data-fline]");
    if (fl) { show("lines"); openLineRow(fl.dataset.fline); }
  });
  fav.addEventListener("submit", e => {
    const f = e.target.closest("[data-rename]");
    if (!f) return;
    e.preventDefault();
    const k = +f.dataset.rename, name = $("input", f).value.trim(), list = core.places().slice();
    if (name && list[k]) { list[k] = Object.assign({}, list[k], { name }); store.set("places", list); core.toast("השם עודכן"); }
    renaming = null; renderFav();
  });

  // =====================================================================================================
  // Drawing: only the visible screen; live data arrives through tick() from the engine.
  // =====================================================================================================
  function render(name) {
    if (name === "home") renderHome();
    else if (name === "lines") renderLines();
    else if (name === "fav") renderFav();
  }
  let lastTick = 0;
  window.KA_V2 = {
    show,
    get tab() { return tab; },
    tick() {
      const now = Date.now();
      if (now - lastTick < 1000) return;
      lastTick = now;
      if (tab === "home" && !searchOpen) renderHome();
    },
  };
  // Re-draw when the theme changes, so state and scroll position stay as they are.
  new MutationObserver(() => { if (tab && tab !== "map") render(tab); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-uitheme"] });

  // Start on Home; ask for the location quietly when it was allowed before.
  try { history.replaceState({ v2tab: "home" }, ""); } catch (e) { /* ignore */ }
  show("home", { fromPop: true });
  if (store.get("nearOk", false) && !locAsked) { locAsked = true; core.locateMe(true).then(() => { if (tab === "home") renderHome(); }); }
})();
