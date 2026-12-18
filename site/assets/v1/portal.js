/* Portal: reads registry.json, then each project's manifest.json (or, until it exists,
   a fallback file with a timestamp field) and shows data freshness. No build step. */
(function () {
  "use strict";

  var GRACE_MIN = 15;            // Pages cache (600 s) + run/deploy time
  var REFRESH_MS = 60 * 1000;    // re-read manifests every minute
  var MAX_FAILS = 3;              // consecutive failed reads before "No data" (keeps the last good time meanwhile)
  var LS_LANG = "portal.lang";   // same origin for all projects: prefix every key
  var LS_NOSLEEP = "portal.nosleep";

  var I18N = {
    bg: {
      title: "Nowcasting България", subtitle: "Експериментален проект. Не е за оперативна употреба",
      projects: "Проекти", openNew: "Отвори в нов прозорец", openShort: "Отвори ↗", cadence: "Обновяване", run: "Рън",
      sources: "Източници", files: "Файлове", code: "Код", freshTitle: "Свежест на данните", details: "Подробности",
      lg1: "до cadence + 15 мин", lg2: "до 2 × cadence + 15 мин", lg3: "по-старо или няма данни", lg4: "чернова",
      freshNote: "Времето се чете от самия файл. Pages пази копие до 10 мин, затова прагът има 15 мин резерв.",
      disclaimer: "Личен проект, не е официален продукт на сертифициран доставчик.", about: "За портала",
      green: "Свежо", yellow: "Закъснява", red: "Старо", gray: "Чернова", loading: "Зареждане…", nodata: "Няма данни",
      updated: "Обновено", ago: "преди", min: "мин", h: "ч", d: "дни", every: "на всеки", daily: "веднъж дневно в",
      next: "следващо около", gated: "Страницата има парола.", live: "при всяко отваряне", liveNote: "Изгледът се смята в браузъра; свежестта е на летищната таблица.", noEmbed: "Проектът още няма страница.",
      noEmbedSub: "Засега се публикуват само данни. Файловете са в подробностите за проекта.", fromFallback: "без manifest.json, времето е от", dataTime: "данни за", consumes: "Зависи от", upTo: "до",
      notConfirmed: "не е потвърдено", inputOld: "стар вход", inputsOld: "Стари входове", notChecked: "не се проверява",
      noSleep: "Не заспивай", noSleepOn: "Екранът няма да заспи, докато порталът е отворен отпред. Натисни, за да спреш.",
      noSleepOff: "Пази екрана буден, докато порталът е отворен", noSleepFail: "Браузърът не разреши екранът да остане буден",
      inputNote: "Възрастта е по data_time от manifest.json на проекта източник (по generated_at, ако няма data_time или това е рънът на модела)."
    },
    en: {
      title: "Nowcasting Bulgaria", subtitle: "Experimental project. Not for operational use",
      projects: "Projects", openNew: "Open in a new window", openShort: "Open ↗", cadence: "Updates", run: "Run",
      sources: "Sources", files: "Files", code: "Code", freshTitle: "Data freshness", details: "Details",
      lg1: "within cadence + 15 min", lg2: "within 2 × cadence + 15 min", lg3: "older, or no data", lg4: "draft",
      freshNote: "The time is read from the file itself. Pages keeps a copy for up to 10 min, so the limits allow 15 min.",
      disclaimer: "Personal project, not an official product of a certified provider.", about: "About",
      green: "Fresh", yellow: "Late", red: "Stale", gray: "Draft", loading: "Loading…", nodata: "No data",
      updated: "Updated", ago: "", min: "min", h: "h", d: "days", every: "every", daily: "once a day at",
      next: "next around", gated: "This page has a password.", live: "on every opening", liveNote: "This view is computed in the browser; freshness is that of the airport table.", noEmbed: "This project has no page yet.",
      noEmbedSub: "Only data is published for now. The files are listed in the project details.", fromFallback: "no manifest.json, time taken from", dataTime: "data for", consumes: "Depends on", upTo: "up to",
      notConfirmed: "not confirmed", inputOld: "stale input", inputsOld: "Stale inputs", notChecked: "not checked",
      noSleep: "Keep awake", noSleepOn: "The screen will not sleep while the portal is in front. Press to stop.",
      noSleepOff: "Keep the screen awake while the portal is open", noSleepFail: "The browser did not allow keeping the screen awake",
      inputNote: "Age from data_time in the source project's manifest.json (generated_at if there is none or it is the model run)."
    }
  };

  var state = { lang: "bg", projects: [], info: {}, sel: null, view: null, embedded: null };

  function t(k) { return (I18N[state.lang] || I18N.bg)[k] || k; }
  function loc(v) { return v && typeof v === "object" ? (v[state.lang] || v.bg || "") : (v || ""); }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "class") n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function abs(path) { return new URL(path, window.location.origin).href; }
  function bust(url) { return url + (url.indexOf("?") < 0 ? "?" : "&") + "t=" + Math.floor(Date.now() / 60000); }

  // ISO 8601 → Date. Accepts "…Z", "…+00:00", minutes-only and microseconds.
  function parseTime(s) {
    if (!s || typeof s !== "string") return null;
    var x = s.trim().replace(" UTC", "Z").replace(" ", "T").replace(/(\.\d{3})\d+/, "$1");
    if (/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(x)) x += "Z";
    var d = new Date(x);
    return isNaN(d.getTime()) ? null : d;
  }
  function hhmm(d) { return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0") + "Z"; }
  function fmtDate(d) { return String(d.getUTCDate()).padStart(2, "0") + "." + String(d.getUTCMonth() + 1).padStart(2, "0") + " " + hhmm(d); }
  function fmtAge(min) {
    min = Math.max(0, Math.round(min));
    var s;
    if (min < 60) s = min + " " + t("min");
    else if (min < 48 * 60) s = Math.floor(min / 60) + " " + t("h") + (min % 60 ? " " + (min % 60) + " " + t("min") : "");
    else s = Math.round(min / 1440) + " " + t("d");
    return state.lang === "bg" ? t("ago") + " " + s : s + " ago";
  }
  function fmtCadence(p, v) {
    if (v && v.live) return t("live");
    if (p.daily_at_utc) return t("daily") + " " + p.daily_at_utc + "Z";
    var c = p.cadence_min, s = c < 60 ? c + " " + t("min") : (c / 60) + " " + t("h");
    return t("every") + " " + s + (p.cadence_confirmed === false ? " (" + t("notConfirmed") + ")" : "");
  }

  // Next scheduled run after `from` for a daily HH:MM UTC schedule.
  function nextDaily(from, hm) {
    var parts = hm.split(":"), n = new Date(from.getTime());
    n.setUTCHours(+parts[0], +parts[1], 0, 0);
    if (n <= from) n.setUTCDate(n.getUTCDate() + 1);
    return n;
  }

  function freshness(p, info, now) {
    if (p.status === "draft") return "gray";
    if (!info || !info.generated) return info && info.loading ? "wait" : "red";
    var ageMin = (now - info.generated) / 60000;
    if (p.daily_at_utc) {
      var due = nextDaily(info.generated, p.daily_at_utc);
      var late = (now - due) / 60000;
      return late <= GRACE_MIN ? "green" : late <= 120 ? "yellow" : "red";
    }
    var c = p.cadence_min;
    return ageMin <= c + GRACE_MIN ? "green" : ageMin <= 2 * c + GRACE_MIN ? "yellow" : "red";
  }

  // consumes[] entry → {time, mark}. The time is the producer's product in its own manifest.json:
  // data_time (how old the data really is, e.g. METAR fetched_at, radar_time); generated_at when there is no
  // data_time or when data_time is the model run (MultiConvect, fog-model-bulgaria: the run is hours old by design).
  // green: age <= max_age_min; red: older, or the product has no time; gray: no limit or no manifest entry.
  function inputState(x, now) {
    var src = state.info[String(x.project).toLowerCase()];
    var prod = null;
    ((src && src.products) || []).forEach(function (q) { if (q.path === x.path) prod = q; });
    if (!prod) return { time: null, mark: src && src.loading ? "wait" : "gray" };
    var time = prod.dataTime && !prod.isRun ? prod.dataTime : prod.generated;
    if (!x.max_age_min) return { time: time, mark: "gray" };
    if (!time) return { time: null, mark: "red" };
    return { time: time, mark: (now - time) / 60000 <= x.max_age_min ? "green" : "red" };
  }

  function staleInputs(info, now) {
    return ((info && info.consumes) || []).filter(function (x) { return inputState(x, now).mark === "red"; });
  }

  function load(p) {
    var info = state.info[p.id] || (state.info[p.id] = { loading: true });
    function getJson(path) {
      return fetch(bust(abs(path)), { cache: "no-store" }).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      });
    }
    function fromObj(obj, timeKey, runKey, srcLabel) {
      var g = parseTime(obj[timeKey]);
      var run = runKey ? obj[runKey] : null;   // string, {model: time} or null (docs/header.md)
      return { loading: false, generated: g, run: run || null, via: srcLabel };
    }
    var manifest = p.manifest ? getJson(p.manifest).then(function (m) {
      var r = fromObj(m, "generated_at", "run", null);
      if (!r.generated) throw new Error("no generated_at");
      r.consumes = (m.consumes || []).filter(function (x) { return x && x.project && x.path; });
      r.embedMin = m.embed && typeof m.embed === "object" ? (+m.embed.min_height_px || 0) : 0;
      // model run times of the manifest: a product whose data_time is one of them carries the run, not the data age
      var runs = (m.run && typeof m.run === "object" ? Object.keys(m.run).map(function (k) { return m.run[k]; }) : [m.run])
        .map(parseTime).filter(Boolean).map(function (d) { return d.getTime(); });
      r.products = (m.products || []).filter(function (x) { return x && x.path; }).map(function (x) {
        var dt = parseTime(x.data_time);
        return {
          isRun: !!dt && runs.indexOf(dt.getTime()) >= 0,
          id: x.id || x.path, path: x.path,
          generated: parseTime(x.generated_at) || r.generated,
          dataTime: parseTime(x.data_time),
          cadence: x.cadence_min || m.cadence_min || p.cadence_min
        };
      });
      return r;
    }) : Promise.reject(new Error("no manifest"));
    return manifest.catch(function () {
      if (!p.fallback) throw new Error("no fallback");
      return getJson(p.fallback.path).then(function (o) {
        return fromObj(o, p.fallback.time, p.fallback.run, p.fallback.path.split("/").pop());
      });
    }).then(function (r) { r.fails = 0; state.info[p.id] = r; }, function () {
      // Неуспешно четене (напр. докато Pages качва нова версия — файлът за миг дава 404):
      // пази се последното добро време; „Няма данни“ едва след MAX_FAILS поредни неуспеха.
      var prev = state.info[p.id] || {};
      var fails = (prev.fails || 0) + 1;
      state.info[p.id] = (prev.generated && fails < MAX_FAILS)
        ? Object.assign({}, prev, { loading: false, fails: fails })
        : { loading: false, generated: null, fails: fails };
    }).then(render);
  }

  // "2026-11-26T06:00:00Z" or {"icon_eu": "…Z", "ifs": "…Z"} → "26.11 06:00Z" / "ICON-EU 26.11 06:00Z, IFS …"
  function fmtRun(run) {
    if (!run) return "—";
    function one(v) { var d = parseTime(v); return d ? fmtDate(d) : String(v); }
    if (typeof run === "object") {
      return Object.keys(run).map(function (k) { return k.toUpperCase().replace(/_/g, "-") + " " + one(run[k]); }).join(", ");
    }
    return one(run);
  }

  // One line per product from manifest.json: mark, file link, age. Same thresholds as the project.
  function productRow(p, x, now) {
    var pp = { status: p.status, cadence_min: x.cadence, daily_at_utc: x.cadence === p.cadence_min ? p.daily_at_utc : null };
    var f = freshness(pp, { generated: x.generated }, now);
    var title = x.dataTime ? t("dataTime") + " " + fmtDate(x.dataTime) : "";
    return el("span", { class: "prod", title: title }, [
      el("span", { class: "mark " + f, role: "img", "aria-label": t(f) }),
      el("a", { href: abs(p.url).replace(/[^/]*$/, "") + x.path, target: "_blank", rel: "noopener", text: x.path }),
      el("span", { class: "prod-age", text: x.generated ? fmtAge((now - x.generated) / 60000) : t("nodata") })
    ]);
  }

  function statusLine(p, info, f, now) {
    if (!info || info.loading) return t("loading");
    if (!info.generated) return t("nodata");
    var sameDay = info.generated.getUTCDate() === now.getUTCDate() && (now - info.generated) < 864e5;
    var s = t("updated") + " " + (sameDay ? hhmm(info.generated) : fmtDate(info.generated)) + ", " + fmtAge((now - info.generated) / 60000);
    if (p.daily_at_utc && f !== "red") s += " · " + t("next") + " " + hhmm(nextDaily(info.generated, p.daily_at_utc));
    return s;
  }

  function renderTiles(now) {
    var box = document.getElementById("tiles");
    box.textContent = "";
    state.projects.forEach(function (p) {
      var info = state.info[p.id], f = freshness(p, info, now);
      var age = info && info.generated ? fmtAge((now - info.generated) / 60000) : (info && info.loading ? t("loading") : t("nodata"));
      if (staleInputs(info, now).length) age += " · " + t("inputOld");
      var b = el("button", { type: "button", class: "tile", "aria-pressed": String(p.id === state.sel) }, [
        el("span", { class: "tile-head" }, [
          el("span", { class: "tile-name", text: loc(p.name) }),
          el("span", { class: "mark " + f, role: "img", "aria-label": t(f === "wait" ? "loading" : f) })
        ]),
        el("span", { class: "tile-short", text: loc(p.short) }),
        el("span", { class: "tile-age", text: p.status === "draft" ? t("gray") + " · " + age : age })
      ]);
      b.addEventListener("click", function () { select(p.id); });
      box.appendChild(b);
    });
  }

  function renderStage() {
    var p = current();
    if (!p) return;
    document.getElementById("cur-name").textContent = loc(p.name);
    var v = curView(p);
    document.getElementById("cur-short").textContent = loc((v || p).short);
    var open = document.getElementById("cur-open");
    // the same page as in the frame, not the project root
    open.href = v ? viewUrl(p, v) : abs(p.embed || p.url);
    if (state.embedded === p.id + state.lang) return;   // keep the iframe, do not reload it
    state.embedded = p.id + state.lang;
    var body = document.getElementById("stage-body");
    body.textContent = "";
    if (p.embed) {
      var src = v ? viewUrl(p, v) : abs(p.embed);
      src += (src.indexOf("?") < 0 ? "?" : "&") + "embed=1&lang=" + state.lang;
      var fr = el("iframe", { src: src, title: loc(p.name), loading: "lazy", referrerpolicy: "same-origin" });
      fr.addEventListener("load", function () { onFrameLoad(p, fr); });
      body.appendChild(fr);
    } else {
      body.appendChild(el("div", { class: "placeholder" }, [
        el("h2", { text: t("noEmbed") }),
        el("p", { text: t("noEmbedSub") })
      ]));
    }
  }

  function renderSide(now) {
    var p = current();
    if (!p) return;
    var info = state.info[p.id], f = freshness(p, info, now);
    var st = document.getElementById("cur-status");
    st.className = "status " + (f === "wait" ? "gray" : f);
    st.textContent = "";
    var lines = [el("b", { text: t(f === "wait" ? "loading" : f) }), el("span", { text: statusLine(p, info, f, now) })];
    if (info && info.via) lines.push(el("span", { class: "small", text: t("fromFallback") + " " + info.via }));
    var old = v ? [] : staleInputs(info, now);
    if (old.length) lines.push(el("span", { class: "small", text: t("inputsOld") + ": " + old.map(function (x) { return x.project + "/" + x.path; }).join(", ") }));
    if (p.gated) lines.push(el("span", { class: "small", text: t("gated") }));
    var v = curView(p);
    if (v && v.live) lines.push(el("span", { class: "small", text: t("liveNote") }));
    st.appendChild(el("span", { class: "mark " + f, "aria-hidden": "true" }));
    st.appendChild(el("span", { class: "status-text" }, lines));
    document.getElementById("cur-desc").textContent = loc((v || p).description);
    document.getElementById("cur-cadence").textContent = fmtCadence(p, v);
    document.getElementById("cur-run").textContent = fmtRun(info && info.run);
    document.getElementById("cur-sources").textContent = loc((v || p).sources);
    var files = document.getElementById("cur-files");
    files.textContent = "";
    if (!v && info && info.products && info.products.length) {
      info.products.forEach(function (x) { files.appendChild(productRow(p, x, now)); });
    } else ((v && v.files) || p.files || []).forEach(function (fp) {
      files.appendChild(el("a", { href: abs(fp), target: "_blank", rel: "noopener", text: fp.split("/").slice(2).join("/") }));
    });
    // consumes[] from manifest.json: what the project reads from the others and how old it accepts
    var cons = info && info.consumes && !v ? info.consumes : [];
    var cdd = document.getElementById("cur-consumes");
    cdd.textContent = "";
    cdd.hidden = document.getElementById("cur-consumes-dt").hidden = !cons.length;
    cons.forEach(function (x) {
      var src = null;
      state.projects.forEach(function (q) { if (q.id === String(x.project).toLowerCase()) src = q; });
      var base = src ? abs(src.url).replace(/[^/]*$/, "") : abs("/" + x.project + "/");
      var is = inputState(x, now);
      var age = is.time ? fmtAge((now - is.time) / 60000) : (is.mark === "red" ? t("nodata") : is.mark === "wait" ? t("loading") : t("notChecked"));
      var limit = x.max_age_min ? " (" + t("upTo") + " " + x.max_age_min + " " + t("min") + ")" : "";
      cdd.appendChild(el("span", { class: "prod", title: t("inputNote") }, [
        el("span", { class: "mark " + is.mark, role: "img", "aria-label": t(is.mark === "wait" ? "loading" : is.mark === "gray" ? "notChecked" : is.mark) }),
        el("a", { href: base + x.path, target: "_blank", rel: "noopener", text: x.project + "/" + x.path }),
        el("span", { class: "prod-age", text: age + limit })
      ]));
    });
    // embed.min_height_px from manifest.json; not on phone, where the frame follows the screen
    var fr = document.querySelector("#stage-body iframe");
    if (fr) fr.style.minHeight = info && info.embedMin && !isPhone() ? info.embedMin + "px" : "";
    var repo = document.getElementById("cur-repo");
    repo.href = p.repo;
    repo.textContent = p.repo.replace("https://github.com/", "");
  }

  function renderChrome() {
    document.documentElement.lang = state.lang;
    document.title = t("title");
    Array.prototype.forEach.call(document.querySelectorAll("[data-i18n]"), function (n) { n.textContent = t(n.getAttribute("data-i18n")); });
    Array.prototype.forEach.call(document.querySelectorAll("[data-lang]"), function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-lang") === state.lang));
    });
  }

  function render() {
    var now = new Date();
    document.getElementById("clock").textContent = fmtDate(now).replace(/Z$/, "") + " UTC";
    renderTiles(now);
    renderStage();
    renderSide(now);
  }

  function current() {
    for (var i = 0; i < state.projects.length; i++) if (state.projects[i].id === state.sel) return state.projects[i];
    return state.projects[0];
  }

  // Views: other pages of one project (e.g. airport-nowcast route.html), listed in registry.json.
  function curView(p) {
    var vs = (p && p.views) || [];
    for (var i = 0; i < vs.length; i++) if (vs[i].id === state.view) return vs[i];
    return null;
  }

  function viewUrl(p, v) { return abs(p.embed || p.url).replace(/[^/]*$/, "") + v.path; }

  function writeHash() {
    var h = "#p=" + encodeURIComponent(state.sel) + (state.view ? "&v=" + encodeURIComponent(state.view) : "");
    try { history.replaceState(null, "", h); } catch (e) { /* ignore */ }
  }

  // Same origin, so the portal can see which page the frame shows after the user navigates inside it.
  function onFrameLoad(p, fr) {
    var path;
    try { path = fr.contentWindow.location.pathname; } catch (e) { return; }
    var found = null;
    (p.views || []).forEach(function (v) {
      if (path.slice(-v.path.length) === v.path) found = v.id;
    });
    if (found === state.view || p.id !== state.sel) return;
    state.view = found;
    writeHash();
    render();
  }

  // visit counter (GoatCounter): one event per project opened from a tile
  function countProject(id) {
    var gc = window.goatcounter;
    if (!gc || typeof gc.count !== "function") return;
    try { gc.count({ path: "project-" + id, title: id, event: true }); } catch (e) { /* counter must never break the portal */ }
  }

  function select(id) {
    if (id !== state.sel) { state.view = null; countProject(id); }
    state.sel = id;
    writeHash();
    render();
    showChip(true);
  }

  // phone: keep the selected chip visible in the sliding row
  function showChip(smooth) {
    var b = document.querySelector('.tile[aria-pressed="true"]');
    if (!b || !isPhone()) return;
    var row = b.parentNode, left = b.offsetLeft - row.offsetLeft, right = left + b.offsetWidth;
    if (left < row.scrollLeft || right > row.scrollLeft + row.clientWidth) {
      var x = Math.max(0, left - 16);
      if (row.scrollTo) row.scrollTo({ left: x, behavior: smooth ? "smooth" : "auto" }); else row.scrollLeft = x;
    }
  }

  var PHONE = window.matchMedia ? window.matchMedia("(max-width: 720px)") : null;
  function isPhone() { return !!(PHONE && PHONE.matches); }

  // details are collapsed on phone and always open on wider screens
  function syncDetails() {
    var d = document.getElementById("more");
    if (d) d.open = !isPhone();
  }

  /* Keep the screen awake (Screen Wake Lock API). The browser drops the lock whenever the
     tab is hidden, so it is asked for again when the page comes back to the front. */
  var noSleep = { want: false, lock: null, failed: false };
  function noSleepSupported() { return !!(navigator.wakeLock && navigator.wakeLock.request); }
  function renderNoSleep() {
    var b = document.getElementById("nosleep");
    if (!b) return;
    var on = noSleep.want && !!noSleep.lock;
    b.setAttribute("aria-pressed", String(noSleep.want));
    b.title = noSleep.failed ? t("noSleepFail") : (on ? t("noSleepOn") : t("noSleepOff"));
    b.setAttribute("aria-label", b.title);
  }
  function acquireNoSleep() {
    if (!noSleep.want || noSleep.lock || document.visibilityState !== "visible") return;
    navigator.wakeLock.request("screen").then(function (lock) {
      noSleep.failed = false;
      if (!noSleep.want) { lock.release(); return; }
      noSleep.lock = lock;
      lock.addEventListener("release", function () { noSleep.lock = null; renderNoSleep(); });
      renderNoSleep();
    }, function () { noSleep.failed = true; renderNoSleep(); });
  }
  function setNoSleep(want) {
    noSleep.want = want;
    try { localStorage.setItem(LS_NOSLEEP, want ? "1" : "0"); } catch (e) { /* private mode */ }
    if (want) acquireNoSleep();
    else if (noSleep.lock) { noSleep.lock.release(); noSleep.lock = null; }
    noSleep.failed = false;
    renderNoSleep();
  }
  function initNoSleep() {
    var b = document.getElementById("nosleep");
    if (!b || !noSleepSupported()) return;
    b.hidden = false;
    b.addEventListener("click", function () { setNoSleep(!noSleep.want); });
    document.addEventListener("visibilitychange", acquireNoSleep);
    var saved = null;
    try { saved = localStorage.getItem(LS_NOSLEEP); } catch (e) { /* ignore */ }
    noSleep.want = saved === "1";
    // some browsers allow the lock only after a user gesture: retry on the first tap
    if (noSleep.want) {
      acquireNoSleep();
      document.addEventListener("pointerdown", acquireNoSleep, { once: true });
    }
    renderNoSleep();
  }

  function setLang(l) {
    state.lang = I18N[l] ? l : "bg";
    try { localStorage.setItem(LS_LANG, state.lang); } catch (e) { /* private mode */ }
    renderChrome();
    renderNoSleep();
    render();
  }

  function init() {
    var q = new URLSearchParams(window.location.search);
    var saved = null;
    try { saved = localStorage.getItem(LS_LANG); } catch (e) { /* ignore */ }
    state.lang = I18N[q.get("lang")] ? q.get("lang") : (I18N[saved] ? saved : "bg");
    Array.prototype.forEach.call(document.querySelectorAll("[data-lang]"), function (b) {
      b.addEventListener("click", function () { setLang(b.getAttribute("data-lang")); });
    });
    renderChrome();
    initNoSleep();
    syncDetails();
    if (PHONE) {
      if (PHONE.addEventListener) PHONE.addEventListener("change", syncDetails);
      else if (PHONE.addListener) PHONE.addListener(syncDetails);
    }
    fetch(bust("registry.json"), { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (reg) {
      state.projects = reg.projects || [];
      var m = /p=([^&]+)/.exec(window.location.hash), mv = /v=([^&]+)/.exec(window.location.hash);
      state.sel = m ? decodeURIComponent(m[1]) : (state.projects[0] && state.projects[0].id);
      state.view = mv ? decodeURIComponent(mv[1]) : null;
      render();
      showChip(false);
      var all = function () { state.projects.forEach(load); };
      all();
      setInterval(all, REFRESH_MS);
      setInterval(render, 30 * 1000);
    }).catch(function () {
      document.getElementById("tiles").textContent = t("nodata");
    });
  }

  init();
})();
