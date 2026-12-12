/* ============================================================
   SpaceShare — Supabase integration overlay  (Member 1)
   ============================================================
   Loaded AFTER app.js. It does not edit app.js: it swaps the
   methods on window.SpaceShareAPI (the seam app.js ships with)
   and a handful of app.js top-level functions, then swaps the
   mock LISTINGS for real rows.

   Rule the schema enforces, and this file obeys:
     - the browser only ever calls SECURITY DEFINER RPCs or
       tables that Migration 09 grants it. It cannot write
       public.payments at all — confirm_booking() does that.
     - every money amount comes from quote_listing_price(),
       never from the client.
     - Razorpay is NOT connected (deliberate, see docs). The
       confirm step is labelled as a simulated payment.
   ============================================================ */
(function () {
  'use strict';

  /* ---------- 0. config ---------- */
  var ENV = window.SS_ENV || {};
  var URL = (ENV.SUPABASE_URL || 'http://127.0.0.1:54321').replace(/\/+$/, '');
  var KEY = ENV.SUPABASE_ANON_KEY || '';

  var LS_TOKEN = 'ss_auth_token';        // same key app.js's own API stub reads
  var LS_REFRESH = 'ss_auth_refresh';
  var LS_SERVER_IDS = 'ss_server_ids';  // which LISTINGS came from the server
  var LS_SEEDED = 'ss_live_seeded';

  var IS_LOCAL = /127\.0\.0\.1|localhost/i.test(URL);

  /* ---------- 1. tiny helpers (the overlay's own) ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtIN(n) {
    try { return new Intl.NumberFormat('en-IN').format(Math.round(n)); } catch (e) { return String(Math.round(n)); }
  }
  function inr(n) { return '₹' + fmtIN(n); }
  function num(x) { var v = parseFloat(x); return isFinite(v) ? v : null; }
  function boolOrNull(v) { return (v === '' || v == null) ? null : !!v; }
  /* A Postgres uuid, good enough to spot "not a uuid" without a library. Used
     before an id is put into a URL or an RPC, so a null never becomes the
     literal string "null" in a filter. */
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function isUuid(s) { return typeof s === 'string' && UUID_RE.test(s); }

  /* Asia/Kolkata wall clock, computed with a fixed +05:30 offset.
     IST has no DST since 1962, so this is exact for every date this
     app can book — and it needs no Intl support in the browser. */
  function istParts(t) {
    var d = new Date(t + 19800000);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), dow: d.getUTCDay() };
  }
  function istClock(t) { var p = istParts(t); return pad2(p.h) + ':' + pad2(p.mi); }
  function istDateISO(t) { var p = istParts(t); return p.y + '-' + pad2(p.mo) + '-' + pad2(p.d); }
  function istPlusDay(dateISO, n) {
    var d = new Date(dateISO + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  /* 'YYYY-MM-DD' + hour-in-IST -> real instant */
  function istInstant(dateISO, hourInIST) {
    return new Date(dateISO + 'T00:00:00Z').getTime() + (hourInIST * 3600000 - 19800000);
  }
  function parseServerDate(s) {
    if (!s) return null;
    var t = Date.parse(s);
    return isNaN(t) ? null : t;
  }

  /* ---------- 2. session ---------- */
  function getToken() { try { return localStorage.getItem(LS_TOKEN) || ''; } catch (e) { return ''; } }
  function getRefresh() { try { return localStorage.getItem(LS_REFRESH) || ''; } catch (e) { return ''; } }
  function setSession(s) {
    try {
      if (s && s.access_token) { localStorage.setItem(LS_TOKEN, s.access_token); }
      if (s && s.refresh_token) { localStorage.setItem(LS_REFRESH, s.refresh_token); }
    } catch (e) {}
  }
  function clearSession() {
    try { localStorage.removeItem(LS_TOKEN); localStorage.removeItem(LS_REFRESH); } catch (e) {}
  }
  /* claims without verifying — a signatureless read of our own token, used
     only to know "who am I" for UI. Authorization itself is re-checked in
     Postgres, every time, inside the RPCs. */
  function claims() {
    var t = getToken(); if (!t) return null;
    var part = t.split('.')[1]; if (!part) return null;
    try {
      part = part.replace(/-/g, '+').replace(/_/g, '/');
      while (part.length % 4) part += '=';
      return JSON.parse(decodeURIComponent(escape(atob(part))));
    } catch (e) { return null; }
  }
  function userId() { var c = claims(); return c && c.sub ? c.sub : null; }
  function signedIn() { return !!getToken(); }
  function isExpired() {
    var c = claims(); if (!c || !c.exp) return true;
    return c.exp * 1000 <= Date.now() + 30000;
  }

  /* ---------- 3. transport ---------- */
  var refreshInFlight = null;
  function refreshSession() {
    var rt = getRefresh(); if (!rt) return Promise.resolve(false);
    if (!refreshInFlight) {
      refreshInFlight = fetch(URL + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': KEY },
        body: JSON.stringify({ refresh_token: rt })
      })
        .then(function (res) {
          if (!res.ok) { clearSession(); return false; }
          return res.json().then(function (j) { setSession(j); return true; });
        })
        .catch(function () { return false; })
        .then(function (ok) { refreshInFlight = null; return ok; });
    }
    return refreshInFlight;
  }

  function headers(auth) {
    var h = { 'apikey': KEY, 'Content-Type': 'application/json' };
    if (auth) h.Authorization = 'Bearer ' + auth;
    return h;
  }

  function call(path, opts, tries) {
    opts = opts || {};
    var auth = getToken();
    if (auth && isExpired() && tries > 0) {
      return refreshSession().then(function (ok) {
        if (!ok) { var e = new Error('Please sign in again — your session expired.'); e.code = 'session_expired'; throw e; }
        return call(path, opts, tries - 1);
      });
    }
    var o = { method: opts.method || 'GET', headers: headers(auth), body: opts.body ? JSON.stringify(opts.body) : undefined };
    return fetch(URL + path, o).then(function (res) {
      if (res.status === 401 && tries > 0) {
        return refreshSession().then(function (ok) {
          if (!ok) { clearSession(); var e = new Error('Please sign in again.'); e.code = 'session_expired'; throw e; }
          return call(path, opts, tries - 1);
        });
      }
      if (res.status === 204) return null;
      return res.text().then(function (text) {
        var data = null;
        if (text) { try { data = JSON.parse(text); } catch (e) { data = { message: text }; } }
        if (!res.ok) {
          var msg = (data && (data.message || data.error_description || data.error)) || res.statusText || 'Request failed';
          var e = new Error(msg);
          e.status = res.status;
          e.code = (data && (data.code || data.error_code)) || String(res.status);
          e.detail = data && (data.details || data.hint);
          throw e;
        }
        return data;
      });
    });
  }

  function rpc(name, body) {
    return call('/rest/v1/rpc/' + name, { method: 'POST', body: body || {} }, 2);
  }

  /* ---------- 4. Postgres errors -> human sentences ---------- */
  var MSG = {
    listing_not_live_for_booking: 'That space is no longer bookable — it is not live right now.',
    listing_slot_not_offered: 'The host does not offer that time slot. Pick a highlighted slot.',
    slot_already_booked: 'Someone took that slot just now. Pick another one.',
    quote_quantity_invalid: 'That quantity is not allowed for this space.',
    booking_not_found_or_not_driver: 'This booking is not yours, so it cannot be confirmed here.',
    booking_not_found_or_not_participant: 'This booking is not yours, so it cannot be cancelled here.',
    booking_not_found_or_not_owned: 'That listing is not yours, so you cannot change it.',
    booking_not_in_confirmable_state: 'This booking is no longer waiting for confirmation.',
    booking_not_in_request_state: 'This request has already been answered.',
    booking_already_settled: 'This booking is already finished — nothing left to cancel.',
    booking_already_cancelled: 'This booking is already cancelled.',
    listing_not_owned_by_caller: 'That listing belongs to another host.',
    listing_requires_verified_host_to_publish: 'Your account is not verified yet, so the listing is saved as a draft. Verification is pending for this build — pick a demo host account to see a live listing.',
    charger_listing_requires_connector: 'A charger listing needs a connector row before it can go live.',
    listing_requires_location_to_publish: 'A listing needs a map location before it can go live.',
    cannot_create_listing_for_another_host: 'A listing can only be created for your own account.',
    connector_type_invalid: 'That connector type is not one we accept.',
    current_type_invalid: 'That current type is not one we accept.',
    booking_confirmation_needs_payment: 'A booking can only be confirmed together with its payment.',
    booking_payment_status_needs_status_transition: 'Payment status changes only through the booking flow.',
    booking_price_snapshot_is_frozen: 'Booking prices are fixed by the server and cannot be edited.',
    listing_search_invalid_input: 'That search could not run — try different filters.',
    session_expired: 'Please sign in again.',
    insufficient_privileges: 'Your account cannot do that.',
    no_schema_found: 'The backend is reachable but the SpaceShare schema is not loaded.',
    repeated_request_failed: 'Too many requests — wait a moment.'
  };
  function friendly(err) {
    var raw = (err && err.message) || 'Something went wrong.';
    if (err && err.status === 400 && /JWT expired/i.test(raw)) return 'Please sign in again.';
    if (err && err.status === 401) return 'Wrong email or password.';
    if (err && err.status === 400 && /invalid login credentials/i.test(raw)) return 'Wrong email or password.';
    if (err && err.status === 400 && /already registered/i.test(raw)) return 'That email already has an account — log in instead.';
    if (err && err.status === 400 && /Signup is not allowed/i.test(raw)) return 'Sign-up is disabled on this backend.';
    if (err && err.code && MSG[err.code]) return MSG[err.code];
    if (MSG[raw]) return MSG[raw];
    return raw;
  }

  /* ---------- 5. hooks into app.js ---------- */
  function appApi() { return window.SpaceShareAPI; }
  function toastErr(title, err) {
    try { toast(title, friendly(err), 'warn'); } catch (e) { console.warn(title, err); }
  }
  function notify(title, sub, type) { try { toast(title, sub, type); } catch (e) {} }

  /* app.js has no module system. Its top-level `const`/`let` live in the
     shared global lexical environment, so a script loaded after it can name
     them directly -- but they are NOT window properties, so window.X is
     always undefined for those. Read them by bare name, guarded, with the
     references app.js did export (window.Market, window.SS_IMG) as fallback. */
  /* Each binding is named literally: `typeof x` on an undeclared identifier
     is 'undefined' without throwing, so this survives app.js failing to load. */
  function pickState()      { try { return typeof state !== 'undefined'      ? state      : null; } catch (e) { return null; } }
  function pickListings()   { try { return typeof LISTINGS !== 'undefined'   ? LISTINGS   : null; } catch (e) { return null; } }
  function pickMk()         { try { return typeof mk !== 'undefined'         ? mk         : null; } catch (e) { return null; } }
  function pickSS()         { try { return typeof SS !== 'undefined'         ? SS         : null; } catch (e) { return null; } }
  function pickAreaLL()     { try { return typeof AREA_LL !== 'undefined'    ? AREA_LL    : null; } catch (e) { return null; } }

  /* These must be read BEFORE any patch is installed (see origOpenListing). */
  var stateRef = pickState() || {};
  var LISTINGSRef = pickListings() || (window.Market && window.Market.LISTINGS) || [];
  var mkRef = pickMk() || {};
  var SSRef = window.SS_IMG || pickSS() || {};
  var AREA_LLRef = pickAreaLL() || {};
  /* app.js declares these as top-level `function`, so they ARE window
     properties. Capture the originals here, before §15 replaces them. */
  var origRefresh = window.refresh;
  var serverSet = new Set();

  /* which mock cards are backed by a real row */
  function readServerIds() {
    try {
      var raw = localStorage.getItem(LS_SERVER_IDS);
      if (!raw) return;
      JSON.parse(raw).forEach(function (id) { serverSet.add(id); });
    } catch (e) {}
  }
  function writeServerIds() {
    try { localStorage.setItem(LS_SERVER_IDS, JSON.stringify(Array.from(serverSet))); } catch (e) {}
  }
  readServerIds();
  /* server ids already in localStorage but no longer on the server are stale */
  LISTINGSRef.forEach(function (l) {
    if (serverSet.has(l.id)) { l.server = true; l.mine = false; }
  });

  /* ---------- 6. availability window -> card labels ---------- */
  /* listings_detail gives today's slots, which is only useful for "is it
     free right now". What the card wants is the host's opening window. */
  function windowLabels(slots) {
    var offered = (slots || []).filter(function (s) { return s.offered !== false; });
    if (!offered.length) return { h24: false, text: 'Not offered today', first: null, last: null };
    var first = offered[0], last = offered[offered.length - 1];
    var fh = num(first.starts_at ? first.starts_at : ''), lh = num(last.ends_at ? last.ends_at : '');
    var s = istClock(Date.parse(first.starts_at)), e = istClock(Date.parse(last.ends_at));
    var h24 = offered.length >= 24;
    return {
      h24: h24,
      text: h24 ? '24 × 7 access' : s + ' – ' + e + ' IST',
      first: s, last: e
    };
  }

  /* ---------- 7. the adapter: server row -> the card shape ---------- */
  var PHOTOS = ['p1', 'p2', 'p3', 'p4', 'e1', 'e2', 'e3', 'g1', 'g2'];
  function pickPhoto(row) {
    /* storage is empty in this local build — listing_detail's storage_path
       would 404, so the card keeps the shipped WebP it already has. */
    if (row.kind === 'charger') return SSRef.e2 || SSRef.e1 || SSRef.hero;
    var seed = row.city === 'New Delhi' ? SSRef.p1 : SSRef.p2;
    return seed || SSRef.hero;
  }

  function adapterCard(row) {
    var unit = row.price_unit || 'hour';
    var inrPrice = num(row.price_inr) != null ? num(row.price_inr) : (num(row.price_paise) || 0) / 100;
    var isEv = row.kind === 'charger';

    var priceH = null, priceD = null, priceM = null, priceNum = null;
    var unitLabel = '';
    if (unit === 'hour') { priceH = inrPrice; priceD = inrPrice * 8; priceM = inrPrice * 160; unitLabel = 'per hour'; }
    else if (unit === 'day') { priceH = Math.round(inrPrice / 10) * 1; priceD = inrPrice; priceM = inrPrice * 25; unitLabel = 'per day'; }
    else if (unit === 'month') { priceH = Math.round(inrPrice / 600); priceD = Math.round(inrPrice / 25); priceM = inrPrice; unitLabel = 'per month'; }
    else if (unit === 'kwh') { priceNum = inrPrice; priceH = Math.round(inrPrice * 7); unitLabel = 'per kWh'; }
    else { priceNum = inrPrice; priceH = Math.round(inrPrice); unitLabel = 'per session'; }

    /* Estimate kWh from charge speed, then clamp it to the host's duration bounds.
     listing_search does NOT return min/max_duration_value — only listing_detail
     does. They are measured in price_unit, so for a kWh-priced charger the
     estimated kWh IS the quantity a booking sends, and it must satisfy min <=
     quantity <= max or withinDuration() disables every slot (the seed's 50 kW
     DC charger caps bookings at 2 kWh). When no detail is available, use
     defaults so a chip still renders. */
    var det = row._detail || {};
    var minDur = num(row.min_duration_value) != null ? num(row.min_duration_value) : num(det.min_duration_value) || 1;
    var maxDur = num(row.max_duration_value) != null ? num(row.max_duration_value) : num(det.max_duration_value) || 24;
    var leadMin = num(row.booking_lead_minutes) != null ? num(row.booking_lead_minutes) : num(det.booking_lead_minutes) || 0;
    var cancelHrs = num(row.cancel_free_hours) != null ? num(row.cancel_free_hours) : num(det.cancel_free_hours) || 0;
    var estKwh = isEv ? Math.max(1, Math.round((num(row.charge_speed_kw) || 7) * 2)) : null;
    if (isEv && unit === 'kwh' && estKwh != null) {
      estKwh = Math.min(Math.max(estKwh, minDur), maxDur);
    }

    /* the true price is the listing's own unit — say it out loud on the card */
    var specs = [];
    if (isEv) {
      specs = [
        ['Price', inrPrice + ' ' + unitLabel],
        [row.connector_summary || 'Connector', (num(row.charge_speed_kw) ? row.charge_speed_kw + ' kW' : 'AC charger')],
        ['Speed', num(row.charge_speed_kw) ? (num(row.charge_speed_kw) >= 50 ? 'DC fast' : 'AC slow') : row.outlet_type || 'AC'],
        ['Session', 'About ' + estKwh + ' kWh · ' + inr(inrPrice * estKwh)]
      ];
    } else {
      specs = [
        ['Price', inrPrice + ' ' + unitLabel],
        [row.covered_parking ? 'Covered' : 'Parking', row.pincode || row.society_name || row.locality || 'Neighbourhood bay'],
        ['Fits', (row.vehicles_allowed && row.vehicles_allowed.length) ? row.vehicles_allowed.join(', ') : 'Car'],
        ['Deposit', row.deposit_paise ? inr(num(row.deposit_paise) / 100) : 'None']
      ];
    }

    var chips = [];
    if (isEv) {
      if (row.connector_summary) chips.push(row.connector_summary);
      if (num(row.charge_speed_kw)) chips.push(num(row.charge_speed_kw) + ' kW');
      if (row.outlet_type && row.outlet_type !== 'unknown') chips.push(row.outlet_type === 'three_phase' ? '3-phase supply' : 'Single phase');
    } else {
      if (row.covered_parking) chips.push('Covered bay');
      if (row.vehicles_allowed) chips.push.apply(chips, row.vehicles_allowed.slice(0, 2));
      if (row.h24) chips.push('24 × 7');
    }
    if (!chips.length) chips.push(isEv ? 'EV charging' : 'Private bay');

    var win = row._win || { text: row.h24 ? '24 × 7 access' : 'Ask the host', h24: !!row.h24 };

    return {
      id: row.id,
      server: true,
      type: isEv ? 'ev' : 'parking',
      timing: win.text,
      title: row.title,
      society: row.society_name || row.title,
      area: row.locality ? (row.locality + (row.city && row.locality.indexOf(row.city) < 0 ? ', ' + row.city : '')) : (row.city || 'Delhi NCR'),
      dist: num(row.distance_meters) != null ? +(num(row.distance_meters) / 1000).toFixed(1) : 0.5,
      priceH: priceH, priceD: priceD, priceM: priceM,
      priceNum: priceNum, priceUnit: unit, priceINR: inrPrice, unitLabel: unitLabel,
      estKwh: estKwh,
      rating: num(row.avg_rating) || 0,
      reviews: num(row.review_count) || 0,
      verified: !!row.host_verified,
      instant: !!row.instant_booking,
      availNow: row.availNow !== false,
      weekend: row.weekend !== false,
      h24: !!win.h24,
      host: {
        name: row.display_name || 'SpaceShare host',
        since: row.member_since ? new Date(row.member_since).getFullYear() : 2026,
        resp: row.host_verified ? 'Verified host' : 'New host'
      },
      img: pickPhoto(row),
      gallery: [pickPhoto(row)],
      desc: row.description || 'Booked through SpaceShare — entry details come from the host once your booking is confirmed.',
      chips: chips,
      specs: specs,
      reviewsIdx: 0,
      minDuration: minDur,
      maxDuration: maxDur,
      leadMinutes: leadMin,
      cancelFreeHours: cancelHrs,
      lat: num(row.latitude),
      lng: num(row.longitude)
    };
  }

  /* ---------- 8. listing_detail -> richer card + cached modal data ---------- */
  var detailCache = new Map();

  function detailCard(row) {
    var d = row.detail || {};
    var listing = d.listing || row;
    var win = windowLabels(d.availability_now && d.availability_now.slots);
    var connectors = d.connectors || [];
    var merged = Object.assign({}, listing, {
      _win: win,
      connector_summary: connectors.length ? connectors[0].connector_type + ' · ' + connectors[0].current_type : null,
      member_since: d.host && d.host.member_since,
      display_name: d.host && d.host.display_name,
      host_verified: d.host ? d.host.host_verified : listing.host_verified,
      weekend: win.offeredWeekend !== false,
      availNow: (d.availability_now && d.availability_now.slots || []).some(function (s) { return s.offered !== false && s.free !== false; })
    });
    var card = adapterCard(merged);
    card.desc = listing.description || card.desc;
    card.photos = d.photos || [];
    card.connectors = connectors;
    card.hostLive = d.host && d.host.live_listing_count;
    return card;
  }

  /* ---------- 9. search ---------- */
  var SORT_MAP = { reco: 'relevance', price_asc: 'price_asc', price_desc: 'price_desc', dist: 'distance', rating: 'rating_desc' };

  /* #mkPrice's three bands, in *rupees*, per price unit. The labels the design
     prints ("Under ₹50/hr (or ₹15/kWh)", "₹50 – ₹100/hr", "₹100+/hr") are the
     contract; a band is half-open so a value sits in exactly one of them. */
  var PRICE_BANDS = {
    u50: { time: [0, 50], energy: [0, 15] },
    '50-100': { time: [50, 100], energy: [15, 22] },
    '100+': { time: [100, null], energy: [22, null] }
  };

  function bandRange(band, unit) {
    if (!band || band === 'all') return null;
    var b = PRICE_BANDS[band];
    if (!b) return null;
    var r = (unit === 'kwh' || unit === 'session') ? b.energy : b.time;
    /* paise, and the RPC compares with >= / <=, so the open end is the last
       whole paisa below the bound: [50, 100) rupees becomes 5000..9999 paise. */
    return [Math.round(r[0] * 100), r[1] == null ? null : Math.round(r[1] * 100) - 1];
  }

  /* The superset of both readings of the band. listing_search has one pair of
     price bounds and compares them with >= / <=, so it cannot express "hourly
     price between A and B, or kWh price between C and D" in one call. Passing
     the union means the server never drops a listing the user asked for, and
     priceInBand() then does the exact per-unit test on the rows. */
  function bandSuperset(band) {
    if (!band || band === 'all') return null;
    if (!PRICE_BANDS[band]) return null;
    var t = bandRange(band, 'hour'), e = bandRange(band, 'kwh');
    var lo = Math.min(t[0], e[0]);
    var hi = (t[1] == null || e[1] == null) ? null : Math.max(t[1], e[1]);
    return [lo, hi];
  }

  /* listing_search filters lp.price_paise directly (see the >= / <= in
     migration 20261211090800_public_read_views.sql), i.e. on the listing's OWN
     unit price, not on an hourly equivalent. So the band is resolved through the
     unit the listing was published in: a ₹350/day bay is a "100+" listing, and
     priceLabel() below prints "₹350 per day" on it rather than a made-up hourly
     number. Cards are refined per row anyway (see priceInBand), which keeps a
     mixed "All" category exact even though one RPC call carries one range. */
  function priceInBand(l) {
    var band = mkRef.price;
    if (!band || band === 'all') return true;
    var unit = l.priceUnit || (l.type === 'ev' ? 'kwh' : 'hour');
    var r = bandRange(band, unit);
    if (!r) return true;
    var price = l.priceINR != null ? l.priceINR
      : (unit === 'kwh' || unit === 'session' ? l.priceNum : unit === 'day' ? l.priceD : unit === 'month' ? l.priceM : l.priceH);
    if (price == null) return true;
    return price * 100 >= r[0] && price * 100 <= r[1];
  }

  /* app.js's priceLabel prints inr(l.priceH) + "per hour" for every parking card.
     That was true while every sample listing was priced per hour; a real listing
     can be priced per day, per month, per kWh or per session, and adapterCard's
     priceH/priceD/priceM are *conversions* meant for the booking rail, not for
     the price line. Printing a converted number under the wrong word would show
     "₹35 per hour" on a ₹350/day bay. So the label states the listing's own unit.
     Demo cards carry no priceUnit, so they keep exactly the old output. */
  var UNIT_WORDS = { hour: 'per hour', day: 'per day', month: 'per month', kwh: 'per kWh', session: 'per session' };

  function priceLabel(l) {
    var unit = l.priceUnit;
    if (!unit) {
      if (l.type === 'ev') return { big: inr(l.priceNum), small: 'per kWh' };
      return { big: inr(l.priceH), small: 'per hour' };
    }
    var rupees = unit === 'kwh' || unit === 'session' ? (l.priceNum != null ? l.priceNum : l.priceINR)
      : unit === 'day' ? (l.priceD != null ? l.priceD : l.priceINR)
      : unit === 'month' ? (l.priceM != null ? l.priceM : l.priceINR)
      : (l.priceH != null ? l.priceH : l.priceINR);
    return { big: inr(rupees || 0), small: UNIT_WORDS[unit] || 'per hour' };
  }

  function localityToFilter(loc) {
    if (!loc || loc === 'all') return { city: null, locality: null };
    var parts = String(loc).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length >= 2) return { locality: parts[0], city: parts.slice(1).join(' ') };
    return { city: parts[0], locality: null };
  }

  function searchParams() {
    var loc = localityToFilter(mkRef.loc);
    var sort = SORT_MAP[mkRef.sort] || 'relevance';
    if (sort === 'distance' && !centerCoords()) sort = 'relevance';
    /* listing_search has ONE pair of price bounds and compares them against
       lp.price_paise — the listing's own unit price. A single call therefore
       cannot say "hourly price between ₹50 and ₹100, or per-kWh price between
       ₹15 and ₹22". So the server is given the union of both readings (it can
       only over-include), and priceInBand() does the exact test per row, in the
       unit that row was published in. */
    var band = bandSuperset(mkRef.price);
    var body = {
      p_query: (mkRef.q || '').trim() || null,
      p_kind: mkRef.cat === 'parking' || mkRef.cat === 'ev' ? (mkRef.cat === 'ev' ? 'charger' : 'parking') : null,
      p_city: loc.city,
      p_locality: loc.locality,
      p_min_price_paise: band ? band[0] : null,
      p_max_price_paise: band ? band[1] : null,
      p_sort: sort,
      p_limit: 60,
      p_offset: 0
    };
    var c = centerCoords();
    if (c) { body.p_latitude = c.lat; body.p_longitude = c.lng; body.p_radius_meters = 25000; }
    if (mkRef.avail === '24x7') body.p_covered = null;   /* 24x7 is decided client-side from the slot window */
    return body;
  }

  function centerCoords() {
    var loc = String(mkRef.loc || '');
    var PRESET = {
      'Dwarka, New Delhi': [28.5921, 77.0460],
      'Rohini, New Delhi': [28.7468, 77.1124],
      'Sector 62, Noida': [28.6268, 77.3775],
      'Indirapuram, Ghaziabad': [28.6625, 77.3700],
      Gurugram: [28.4595, 77.0266],
      'Connaught Place, New Delhi': [28.6315, 77.2173],
      'Karol Bagh, New Delhi': [28.7345, 77.1877],
      'MG Road, Gurugram': [28.4802, 77.0876],
      'Nehru Place, New Delhi': [28.5642, 77.2117],
      'New Delhi': [28.6139, 77.2090]
    };
    if (PRESET[loc]) return { lat: PRESET[loc][0], lng: PRESET[loc][1] };
    if (loc === 'all' || !loc) return { lat: 28.6139, lng: 77.2090 };
    return { lat: 28.6139, lng: 77.2090 };
  }

  /* ---------- 10. replace the SpaceShareAPI methods (the seam app.js ships) ---------- */
  var api = window.SpaceShareAPI;
  if (!api) { console.warn('SpaceShareAPI stub missing — integration skipped.'); return; }

  api.BASE_URL = URL;
  api.ready = false;

  api.getListings = function (filters) {
    return rpc('listing_search', searchParams()).then(function (rows) {
      return (rows || []).map(function (r) { return Object.assign({}, r, { detail: null }); });
    });
  };

  api.getListing = function (id) {
    return rpc('listing_detail', { p_listing_id: id });
  };

  api.getSlots = function (id, dateISO) {
    return rpc('listing_day_slots', { p_listing_id: id, p_day: dateISO });
  };

  api.quote = function (id, quantity) {
    return rpc('quote_listing_price', { p_listing_id: id, p_quantity: quantity });
  };

  api.createBooking = function (payload) {
    return rpc('create_booking_hold', {
      p_listing_id: payload.listingId,
      p_starts_at: payload.starts_at,
      p_ends_at: payload.ends_at,
      p_quantity: payload.quantity,
      p_guest_note: payload.guest_note || null
    }).then(function (bookingId) {
      return api.getBooking(bookingId).then(function (b) { return { id: bookingId, booking: b }; });
    });
  };

  /* Simulated payment step. Razorpay is deliberately not connected yet.
     The browser cannot insert into public.payments (Migration 09 grants it
     select only); this DEFINER RPC writes the payment row for us. */
  api.simulatePayment = function (bookingId) {
    return rpc('confirm_booking', { p_booking_id: bookingId, p_payment_id: cryptoId() })
      .then(function () { return api.getBooking(bookingId); });
  };

  function cryptoId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    /* RFC 4122 v4 fallback */
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (window.crypto && window.crypto.getRandomValues) ? window.crypto.getRandomValues(new Uint8Array(1))[0] % 16 : Math.floor(Math.random() * 16);
      var v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  api.getBooking = function (id) {
    return call('/rest/v1/booking_visible?id=eq.' + encodeURIComponent(id) + '&limit=1', { method: 'GET' }, 2)
      .then(function (rows) { return (rows && rows[0]) || null; });
  };

  api.myBookings = function () {
    if (!signedIn()) return Promise.resolve([]);
    return call('/rest/v1/booking_visible?order=starts_at.desc&limit=100', { method: 'GET' }, 2);
  };

  api.hostBookings = function () {
    if (!signedIn()) return Promise.resolve([]);
    return call('/rest/v1/booking_visible?order=starts_at.desc&limit=100', { method: 'GET' }, 2);
  };

  api.cancelBooking = function (bookingId, reason) {
    return rpc('cancel_booking', { p_booking_id: bookingId, p_reason: reason || 'cancelled_by_guest' })
      .then(function () { return api.getBooking(bookingId); });
  };

  api.approveBooking = function (bookingId) {
    return rpc('approve_booking_request', { p_booking_id: bookingId }).then(function () { return api.getBooking(bookingId); });
  };

  api.toggleFavorite = function (listingId) {
    if (!signedIn()) return Promise.resolve({ local: true });
    if (stateRef.favs && stateRef.favs.indexOf(listingId) >= 0) {
      return call('/rest/v1/favorites?listing_id=eq.' + encodeURIComponent(listingId) + '&user_id=eq.' + encodeURIComponent(userId()), { method: 'DELETE' }, 2)
        .then(function () { return { removed: true }; });
    }
    return call('/rest/v1/favorites', { method: 'POST', body: { listing_id: listingId, user_id: userId() } }, 2)
      .then(function () { return { added: true }; });
  };

  api.myFavorites = function () {
    if (!signedIn()) return Promise.resolve([]);
    return call('/rest/v1/favorites?user_id=eq.' + encodeURIComponent(userId()) + '&select=listing_id,created_at&order=created_at.desc&limit=200', { method: 'GET' }, 2);
  };

  api.login = function (credentials) {
    return call('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email: credentials.email, password: credentials.password }
    }, 0).then(function (s) {
      setSession(s);
      return api.loadProfile();
    });
  };

  api.register = function (payload) {
    var body = { email: payload.email, password: payload.password };
    return call('/auth/v1/signup', { method: 'POST', body: body }, 0).then(function (s) {
      if (s && s.access_token) setSession(s);
      /* email confirmation off locally -> a session comes back immediately */
      if (!s || !s.access_token) {
        return call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: payload.email, password: payload.password } }, 0)
          .then(function (s2) { setSession(s2); return api.loadProfile(); });
      }
      return api.patchProfile({ full_name: payload.full_name, city: payload.city })
        .then(function () { return api.loadProfile(); });
    });
  };

  api.logout = function () {
    return call('/auth/v1/logout', { method: 'POST' }, 1)
      .catch(function () { /* the local session is cleared either way */ })
      .then(function () { clearSession(); return true; });
  };

  api.loadProfile = function () {
    var uid = userId(); if (!uid) return Promise.resolve(null);
    return call('/rest/v1/profiles?id=eq.' + encodeURIComponent(uid) + '&select=*&limit=1', { method: 'GET' }, 2)
      .then(function (rows) { return (rows && rows[0]) || null; });
  };

  api.patchProfile = function (patch) {
    var uid = userId(); if (!uid) { var e = new Error('Sign in to save your profile.'); e.code = 'session_expired'; throw e; }
    return call('/rest/v1/profiles?id=eq.' + encodeURIComponent(uid), { method: 'PATCH', body: patch }, 2)
      .then(function () { return api.loadProfile(); });
  };

  api.hostEarnings = function () {
    if (!signedIn()) return Promise.resolve([]);
    return call('/rest/v1/host_earnings_summary?limit=5', { method: 'GET' }, 2);
  };

  api.myListings = function () {
    if (!signedIn()) return Promise.resolve([]);
    return call('/rest/v1/listing_public?host_id=eq.' + encodeURIComponent(userId()) + '&order=created_at.desc&limit=50', { method: 'GET' }, 2);
  };

  api.createListing = function (payload) {
    var body = {
      p_title: payload.title,
      p_kind: payload.kind,
      p_price_paise: payload.price_paise,
      p_price_unit: payload.price_unit,
      p_description: payload.description || null,
      p_deposit_paise: payload.deposit_paise || 0,
      p_cleaning_fee_paise: payload.cleaning_fee_paise || 0,
      p_locality: payload.locality || null,
      p_city: payload.city || 'Delhi NCR',
      p_state: payload.state || 'Delhi',
      p_pincode: payload.pincode || null,
      p_society_name: payload.society_name || null,
      p_min_duration_value: payload.min_duration_value || 1,
      p_max_duration_value: payload.max_duration_value || null,
      p_booking_lead_minutes: payload.booking_lead_minutes == null ? 30 : payload.booking_lead_minutes,
      p_cancel_free_hours: payload.cancel_free_hours == null ? 2 : payload.cancel_free_hours,
      p_instant_booking: !!payload.instant_booking,
      p_covered_parking: payload.covered_parking == null ? null : !!payload.covered_parking,
      p_vehicles_allowed: payload.vehicles_allowed || [],
      p_access_notes: payload.access_notes || null,
      p_ev_compatible: !!payload.ev_compatible,
      p_charge_speed_kw: payload.charge_speed_kw || null,
      p_outlet_type: payload.outlet_type || null
    };
    return rpc('create_listing', body).then(function (id) {
      return api.setListingLocation(id, payload.latitude, payload.longitude, payload.address)
        .then(function () {
          var chain = Promise.resolve();
          if (payload.connector_type) {
            chain = rpc('add_listing_connector', {
              p_listing_id: id,
              p_connector_type: payload.connector_type,
              p_current_type: payload.current_type || 'Unknown',
              p_power_kw: payload.charge_speed_kw || null
            }).catch(function () { /* a parking listing needs no connector */ });
          }
          return chain;
        })
        .then(function () { return rpc('publish_listing', { p_listing_id: id }); })
        .then(function () { return id; });
    });
  };

  api.setListingLocation = function (id, lat, lng, address1) {
    return rpc('set_listing_location', {
      p_listing_id: id,
      p_point: 'SRID=4326;POINT(' + Number(lng) + ' ' + Number(lat) + ')',
      p_address_1: address1 || null
    });
  };

  /* availability_rules carries no unique constraint beyond its own primary key, and
     availability_rules_default() already inserted seven 09:00–21:00 rows the moment
     the listing row was created. So "these are the hours I actually offer" means
     DELETE then INSERT — there is no on-conflict target to upsert against, and
     listing_window_is_offered() uses EXISTS, so leftover defaults would silently
     keep offering 09:00–21:00.

     There is no set_listing_availability RPC on this build (the only availability
     function in public is the trigger function). Writing the table directly is
     allowed: Migration 09 grants insert/delete on availability_rules to
     `authenticated`, and availability_rules_owner_or_admin puts owns_listing() OR
     is_admin() in both the USING and the WITH CHECK clause, so a host can only
     touch their own rows and cannot forge someone else's hours. */
  api.setListingAvailability = function (id, plan) {
    if (!id) return Promise.resolve(false);
    if (!plan || !plan.weekdays || !plan.weekdays.length) return Promise.resolve(true);
    var qs = '/rest/v1/availability_rules?listing_id=eq.' + encodeURIComponent(id);
    var rows = plan.weekdays.map(function (w) {
      return { listing_id: id, weekday: w, start_time: plan.start, end_time: plan.end };
    });
    return call(qs, { method: 'DELETE' }, 2)
      .then(function () { return call(qs, { method: 'POST', body: rows }, 2); })
      .then(function () { return true; });
  };

  /* publish_listing returns boolean; a false means a guard stopped the listing, not
     that the row is missing. Ask for the row itself so the wizard can say *which*
     guard fired instead of claiming a success the database refused. */
  api.listingStatus = function (id) {
    return call('/rest/v1/listing_public?id=eq.' + encodeURIComponent(id) + '&select=status,published_at,host_verified', { method: 'GET' }, 2)
      .then(function (rows) {
        var r = (rows && rows[0]) || null;
        return { status: r ? r.status : null, published: !!(r && r.status === 'live'), verified: !!(r && r.host_verified) };
      });
  };

  /* ---------- 11. mount the real listings ---------- */
  var mountToken = 0;

  function mountServerListings(cards) {
    /* Dedupe: cards coming from the server are the source of truth. Remove
       any existing LISTINGSRef entries whose IDs are in the incoming cards. */
    var cardIds = new Set(cards.map(function (c) { return c.id; }));
    var keepDemo = LISTINGSRef.filter(function (l) { return !serverSet.has(l.id) && !cardIds.has(l.id); });
    var merged = cards.concat(keepDemo);
    /* Clear and replace the entire array in place (same array object — app.js
       holds references to it), keeping server cards first. */
    LISTINGSRef.length = 0;
    for (var i = 0; i < merged.length; i++) LISTINGSRef.push(merged[i]);
    serverSet = new Set(cards.map(function (c) { return c.id; }));
    writeServerIds();
    mkRef.server = true;
  }

  function loadAll(announce) {
    return api.getListings({}).then(function (rows) {
      if (!rows || !rows.length) { mkRef.server = false; return false; }
      return Promise.all(rows.map(function (r) {
        return api.getListing(r.id).catch(function () { return null; });
      })).then(function (details) {
        var cards = rows.map(function (r, i) {
          var row = Object.assign({}, r);
          if (details[i]) {
            row._detail = details[i];
            detailCache.set(r.id, details[i]);
            row._win = windowLabels(details[i].availability_now && details[i].availability_now.slots);
            row.connector_summary = (details[i].connectors && details[i].connectors.length)
              ? details[i].connectors[0].connector_type + ' · ' + details[i].connectors[0].current_type : null;
            row.display_name = details[i].host && details[i].host.display_name;
            row.host_verified = details[i].host ? details[i].host.host_verified : row.host_verified;
          }
          return adapterCard(row);
        });
        mountServerListings(cards);
        api.ready = true;
        if (announce) notify('Connected to Supabase', cards.length + ' live listings from the backend.', 'info');
        return true;
      });
    });
  }

  function searchFromServer() {
    return api.getListings({}).then(function (rows) {
      var cards = rows.map(function (r) {
        var cached = detailCache.get(r.id);
        if (cached) {
          r._detail = cached;
          r._win = windowLabels(cached.availability_now && cached.availability_now.slots);
          r.connector_summary = (cached.connectors && cached.connectors.length)
            ? cached.connectors[0].connector_type + ' · ' + cached.connectors[0].current_type : null;
          r.display_name = cached.host && cached.host.display_name;
          r.host_verified = cached.host ? cached.host.host_verified : r.host_verified;
        }
        return adapterCard(r);
      });
      mountServerListings(cards);
      return cards;
    });
  }

  /* the localities a real search can offer, merged into #mkLoc */
  function syncLocalityOptions(cards) {
    var sel = document.getElementById('mkLoc'); if (!sel) return;
    var seen = {}; Array.prototype.forEach.call(sel.options, function (o) { seen[o.value] = 1; });
    var extra = [];
    cards.forEach(function (c) {
      var key = c.area;
      if (!key || seen[key]) return;
      seen[key] = 1; extra.push(key);
    });
    extra.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v; o.textContent = v.replace(/, New Delhi$/, '');
      sel.appendChild(o);
    });
  }

  /* ---------- 12. patched app.js functions ----------
     app.js declares these with `function`, so a later script may replace
     them and every earlier call site picks up the new one. */
  var slotsCache = new Map();

  function slotsFor(l, dateISO) {
    /* parking keeps 2-hour slots, EV keeps 1-hour slots, exactly as the design
       drew them — but availability now comes from listing_day_slots(). */
    var key = l.id + '|' + dateISO;
    var hit = slotsCache.get(key);
    if (hit && hit.rows) {
      return buildSlots(l, dateISO, hit.rows);
    }
    if (l.server && !hit) {
      slotsCache.set(key, { pending: true });
      api.getSlots(l.id, dateISO).then(function (rows) {
        slotsCache.set(key, { rows: rows || [] });
        tryRerail(l);
      }).catch(function (err) {
        slotsCache.set(key, { rows: [] });
        toastErr('Could not load availability', err);
        tryRerail(l);
      });
    }
    return mockSlots(l, dateISO);
  }

  function tryRerail(l) {
    var rail = document.getElementById('bkRail');
    if (rail && bk && bk.step === 1 && bk.date) {
      try {
        var slotsEl = document.getElementById('bkSlots');
        if (slotsEl) slotsEl.innerHTML = slotButtons(l, slotsFor(l, bk.date));
      } catch (e) {}
    }
  }

  function slotButtons(l, slots) {
    return slots.map(function (s) {
      return '<button type="button" class="slot' + (bk && bk.slot === s.label ? ' sel' : '') + '" data-slot="' + s.label + '"' + (s.ok ? '' : ' disabled') + '>' + s.label + '</button>';
    }).join('');
  }

  function mockSlots(l, dateISO) {
    var h = (typeof hashStr === 'function') ? hashStr(l.id + dateISO) : 0;
    var out = [];
    if (l.type === 'parking') {
      for (var s = 6; s < 24; s += 2) {
        var label = pad2(s) + ':00 – ' + pad2((s + 2) % 24) + ':00';
        out.push({ label: label, hours: 2, ok: ((h >> (s - 6)) % 5) !== 0, server: false });
      }
      return out;
    }
    for (var e = 6; e < 23; e++) {
      var lab = pad2(e) + ':00 – ' + pad2(e + 1) + ':00';
      out.push({ label: lab, hours: 1, kw: (l.specs && l.specs[2] ? l.specs[2][1] : ''), ok: ((h >> (e - 6)) % 4) !== 0, server: false });
    }
    return out;
  }

  /* Turns the server's hourly slot rows into the slot chips the booking rail
     expects. The step depends on how the listing is priced, not on the demo
     design, because every window we emit has to pass the DB checks:
        bookings_window_max_24h      ends_at - starts_at <= 24 hours
        bookings_same_local_day      both ends fall on the same Asia/Kolkata date
        listing_window_is_offered    every hour in the window is offered
     So 00:00 -> 24:00 next day is illegal (it crosses local midnight and is
     24h+1 tick): listing_day_slots reports 0 of 24 offered for it. The legal
     full day is 00:00 -> 23:00 on the same date. */
  function buildSlots(l, dateISO, rows) {
    var unit = l.priceUnit || 'hour';
    var step = unit === 'hour' ? (l.type === 'parking' ? 2 : 1) : 0; /* 0 = one chip per run */
    var offeredByHour = {};
    rows.forEach(function (r) {
      if (!r.is_offered) return;
      var t = parseServerDate(r.slot_start);
      if (t == null) return;
      offeredByHour[istParts(t).h] = r;
    });

    /* Contiguous runs of offered hours. listing_day_slots can never mark the
       23:00 -> 00:00 hour offered (listing_window_is_offered rejects any window
       whose ends fall on the next local date), so a run always ends at 23:00 or
       earlier -- which is what keeps bookings_same_local_day true for the chip
       we emit, and keeps the window under bookings_window_max_24h. */
    var runs = [];
    for (var h = 0; h < 24; h++) {
      if (!offeredByHour[h]) continue;
      var prev = runs[runs.length - 1];
      if (prev && prev.end === h) prev.end = h + 1;
      else runs.push({ start: h, end: h + 1 });
    }

    function chip(startH, endH) {
      var free = true;
      for (var k = startH; k < endH; k++) {
        var row = offeredByHour[k];
        if (!row || !row.is_free) { free = false; break; }
      }
      var hours = endH - startH;
      /* labels read start -> end, with end exclusive, exactly like the demo chips */
      var label = pad2(startH) + ':00 – ' + pad2(endH) + ':00';
      return {
        label: label,
        hours: hours,
        offered: true,
        taken: !free,
        server: true,
        starts_at: new Date(istInstant(dateISO, startH)).toISOString(),
        ends_at: new Date(istInstant(dateISO, endH)).toISOString(),
        ok: free && withinDuration(l, hours) && afterLead(l, dateISO, startH)
      };
    }

    var out = [];
    runs.forEach(function (run) {
      if (!step) { out.push(chip(run.start, run.end)); return; }
      for (var s = run.start; s < run.end; s += step) {
        /* a leftover hour at the end of a run becomes a shorter chip rather than
           being silently dropped, so an 9-hour host window stays bookable */
        out.push(chip(s, Math.min(s + step, run.end)));
      }
    });
    return out;
  }

  /* The number a booking is billed in: one price_unit per booking, except an
     hour-priced space (hours booked) and a kWh-priced charger (kWh estimated).
     quote_listing_price(), create_booking_hold() and the rail all have to agree
     on this one number, so it is computed in exactly one place. */
  function quantityForUnit(unit, stepHours, estKwh) {
    if (unit === 'hour') return stepHours || 1;
    if (unit === 'kwh') return estKwh || 8;
    return 1;   /* day, month, session */
  }

  /* min/max_duration_value are measured in price_unit, so the gate compares the
     quantity above, not raw hours: a ₹350/day space carries min 1 / max 30 *days*
     and every booking sends quantity 1, so a 9-hour chip is perfectly legal even
     though 9 > 1. Nothing in the schema enforces these two columns
     (create_booking_hold checks listings.status, listing_window_is_offered() and
     the overlap exclusion only), so this is the host's stated intent being
     honoured — and the cap publishListing() writes must cover whatever this can
     emit, or every chip would render disabled. */
  function withinDuration(l, stepHours) {
    var quantity = quantityForUnit(l.priceUnit || 'hour', stepHours, l.estKwh);
    var min = l.minDuration != null ? l.minDuration : 1;
    var max = l.maxDuration != null ? l.maxDuration : 24;
    return quantity >= min && quantity <= max;
  }
  function afterLead(l, dateISO, hour) {
    var lead = l.leadMinutes != null ? l.leadMinutes : 0;
    if (!lead) return true;
    return istInstant(dateISO, hour) >= Date.now() + lead * 60000;
  }

  /* --- price: the quote comes from the server, the sync UI falls back to
        the card's own numbers until the quote arrives --- */
  var quoteCache = new Map();

  function quantityFor(l, slot) {
    return quantityForUnit(l.priceUnit || 'hour', slot && slot.hours, l.estKwh);
  }

  function slotBase(l, slot) {
    var unit = l.priceUnit || 'hour';
    var q = quantityFor(l, slot);
    if (unit === 'hour') return (l.priceH || 0) * q;
    if (unit === 'day') return l.priceD || l.priceINR || 0;
    if (unit === 'month') return l.priceM || l.priceINR || 0;
    if (unit === 'kwh') return (l.estKwh || 8) * (l.priceNum || 0);
    return l.priceNum || 0;   /* session */
  }

  function feeOf(base) { return Math.round(base * 0.10); }

  function fetchQuote(l, slot) {
    var unit = l.priceUnit || 'hour';
    var q = quantityFor(l, slot);
    var key = l.id + '|' + unit + '|' + q;
    if (!l.server) return Promise.resolve(null);
    if (quoteCache.has(key)) return Promise.resolve(quoteCache.get(key));
    return api.quote(l.id, q).then(function (rows) {
      var quote = (rows && rows[0]) || null;
      if (quote) quoteCache.set(key, quote);
      return quote;
    }).catch(function (err) { toastErr('Could not price this booking', err); return null; });
  }

  function quoteSummary(l, slot) {
    return fetchQuote(l, slot).then(function (quote) {
      if (!quote) return null;
      return {
        unitPrice: num(quote.unit_price_paise) / 100,
        unit: quote.price_unit,
        quantity: quote.quantity,
        subtotal: num(quote.subtotal_paise) / 100,
        feeBps: quote.service_fee_bps,
        fee: num(quote.service_fee_paise) / 100,
        cleaning: num(quote.cleaning_fee_paise) / 100,
        deposit: num(quote.deposit_paise) / 100,
        total: num(quote.total_paise) / 100,
        currency: quote.currency_code || 'INR'
      };
    });
  }

  function quoteRows(l, q, slot) {
    if (q) {
      /* the server's own numbers: unit price, quantity in the listing's unit,
         the real fee bps, and only the extra lines that listing actually has */
      var unitWord = { hour: 'hour', day: 'day', month: 'month', kwh: 'kWh', session: 'session' }[q.unit] || q.unit;
      var rows = [];
      if (l.type === 'parking') {
        rows.push(['Booking', prettyDate(bk.date)]);
        rows.push(['Time slot', slot ? slot.label : '—']);
      } else {
        rows.push(['Session', prettyDate(bk.date) + (slot ? ' · ' + slot.label : '')]);
      }
      rows.push([inr(q.unitPrice) + ' × ' + q.quantity + ' ' + unitWord, inr(q.subtotal)]);
      rows.push(['SpaceShare service fee (' + Math.round(q.feeBps / 100) + '%)', inr(q.fee)]);
      if (q.cleaning) rows.push(['Cleaning fee', inr(q.cleaning)]);
      if (q.deposit) rows.push(['Refundable deposit', inr(q.deposit)]);
      return { rows: rows, total: q.total, tag: q.currency || 'INR' };
    }
    var base = slot ? slotBase(l, slot) : 0;
    var d = [];
    if (slot) {
      if (l.type === 'parking') {
        d.push(['Booking', prettyDate(bk.date)]);
        d.push(['Time slot', slot.label + ' (' + slot.hours + ' hrs)']);
        d.push([inr(l.priceH) + ' × ' + slot.hours + ' hrs', inr(base)]);
      } else {
        d.push(['Session', prettyDate(bk.date) + ' · ' + slot.label]);
        d.push(['Energy est.', (l.estKwh || 8) + ' kWh × ' + inr(l.priceNum) + '/kWh']);
        d[1][1] = inr(base);
      }
      d.push(['SpaceShare service fee (10%)', inr(feeOf(base))]);
    }
    return { rows: d, total: base ? base + feeOf(base) : 0, tag: 'demo' };
  }

  /* Same markup as app.js's summary (.bk-summary > .row > .num), so the panel
     keeps its look. The sync render shows the card's own numbers; a server
     quote then replaces them in place. */
  function renderSummary(q, l, slot) {
    var s = quoteRows(l, q, slot);
    return '<div class="bk-summary">' +
      s.rows.map(function (r) { return '<div class="row"><span>' + r[0] + '</span><span class="num">' + r[1] + '</span></div>'; }).join('') +
      '<div class="row total"><span>Total (' + s.tag + ')</span><b class="num">' + inr(s.total) + '</b></div></div>';
  }

  function summaryHTML(l) {
    var slot = (bk && bk.slot) ? slotsFor(l, bk.date).filter(function (s) { return s.label === bk.slot; })[0] : null;
    var html = renderSummary(null, l, slot);
    if (l.server) {
      fetchQuote(l, slot).then(function (q) {
        if (!q) return;
        var el = document.getElementById('bkSum');
        if (!el || !bk || !bk.slot) return;
        var fresh = slotsFor(l, bk.date).filter(function (s) { return s.label === bk.slot; })[0] || slot;
        el.innerHTML = renderSummary(q, l, fresh);
        var btn = document.getElementById('bkNext');
        if (btn && !btn.disabled) btn.innerHTML = 'Reserve · ' + inr(num(q.total_paise != null ? num(q.total_paise) / 100 : quoteTotal(q)));
      }).catch(function () {});
    }
    return html;
  }
  function quoteTotal(q) { return q ? num(q.total_paise) / 100 : 0; }

  /* app.js's booking step markup, contract-for-contract: .bk-steps, .bk-price,
     .field > label + .cal#bkCal, .field > label + .slots#bkSlots, #bkSum,
     #bkNext, .bk-demo-note. Nothing here invents a class the stylesheet
     does not already have. */
  function bookingStepHTML(l) {
    var unit = l.priceUnit || 'hour';
    var priceBig = unit === 'kwh' ? inr(l.priceNum) + '<span style="font-size:.9rem">/kWh</span>'
      : unit === 'session' ? inr(l.priceNum) + '<span style="font-size:.9rem">/session</span>'
      : unit === 'day' ? inr(l.priceD) + '<span style="font-size:.9rem">/day</span>'
      : unit === 'month' ? inr(l.priceM) + '<span style="font-size:.9rem">/mo</span>'
      : inr(l.priceH) + '<span style="font-size:.9rem">/hr</span>';
    var priceSub = unit === 'day' ? (l.priceM ? inr(l.priceM) + ' per month' : 'Daily booking')
      : unit === 'month' ? (l.priceD ? inr(l.priceD) + ' per day equivalent' : 'Monthly booking')
      : unit === 'kwh' ? 'Pay per kWh · about ' + inr((l.estKwh || 8) * (l.priceNum || 0)) + ' for ' + (l.estKwh || 8) + ' kWh'
      : unit === 'session' ? 'Flat rate per charging session'
      : (l.priceD ? inr(l.priceD) + ' per day · ' + (l.priceM ? inr(l.priceM) + '/mo' : '') : inr(l.priceD) + ' per day');
    var slots = bk.date ? slotsFor(l, bk.date) : [];
    return '' +
      '<div class="bk-steps"><span class="on"></span><span></span><span></span></div>' +
      '<div class="bk-price"><b class="num">' + priceBig + '</b><span>' + priceSub + '</span></div>' +
      '<div class="field"><label>' + ic('cal', 14) + 'Select date</label><div class="cal" id="bkCal">' + calHTML(l, bk.cy, bk.cm) + '</div></div>' +
      '<div class="field"><label>' + ic('clock', 14) + 'Available time slots</label>' +
      '<div class="slots" id="bkSlots">' +
      (bk.date
        ? (slots.length ? slotButtons(l, slots)
          : '<p style="grid-column:1/-1;font-size:.84rem;color:var(--muted);font-weight:600;padding:6px 2px">The host has no open slots on this date. Try another day.</p>')
        : '<p style="grid-column:1/-1;font-size:.84rem;color:var(--muted);font-weight:600;padding:6px 2px">Pick a date to see open slots.</p>') +
      '</div></div>' +
      '<div id="bkSum">' + (bk.slot ? summaryHTML(l) : '') + '</div>' +
      '<button class="btn btn-lime btn-block btn-lg" id="bkNext"' + (bk.slot ? '' : ' disabled') + '>Reserve</button>' +
      '<p class="bk-demo-note">' + ic('info', 14) + '<span>' + (l.server
        ? 'Availability, prices and fees come from the SpaceShare backend. Payment is simulated in this build — Razorpay is not wired up yet, so nothing is charged.'
        : 'Prototype booking — no payment gateway is connected and no real transaction takes place. Total updates live as you pick slots.') + '</span></p>';
  }

  /* real map pins instead of jitter */
  function listingLL(l) {
    if (l.lat != null && l.lng != null) return [l.lat, l.lng];
    var jitter = ((typeof hashStr === 'function') ? hashStr(l.id) % 1000 : 0) / 100000;
    var base = AREA_LLRef[l.area] || [28.6139, 77.2090];
    return [base[0] + jitter, base[1] + jitter];
  }

  /* filters: when the server did the filtering, do not filter it again */
  function applyFilters() {
    var arr = LISTINGSRef.slice();
    if (mkRef.server) {
      /* the server handled q / cat / locality / price band / sort.
         Availability labels are the only thing left, and they are on the card. */
      if (mkRef.avail === 'now') arr = arr.filter(function (l) { return l.availNow; });
      else if (mkRef.avail === 'weekend') arr = arr.filter(function (l) { return l.weekend !== false; });
      else if (mkRef.avail === '24x7') arr = arr.filter(function (l) { return l.h24; });
      /* the server only narrowed prices with the union of both readings, so the
         exact per-unit test runs here (see bandSuperset / priceInBand) */
      arr = arr.filter(priceInBand);
      return arr;
    }
    if (mkRef.cat !== 'all') arr = arr.filter(function (l) { return l.type === mkRef.cat; });
    if (mkRef.loc !== 'all') arr = arr.filter(function (l) { return l.area === mkRef.loc; });
    if (mkRef.q) {
      var q = mkRef.q.toLowerCase();
      arr = arr.filter(function (l) {
        return (l.title + ' ' + l.society + ' ' + l.area).toLowerCase().indexOf(q) >= 0;
      });
    }
    if (mkRef.price !== 'all') arr = arr.filter(priceInBand);
    if (mkRef.avail === 'now') arr = arr.filter(function (l) { return l.availNow; });
    else if (mkRef.avail === 'weekend') arr = arr.filter(function (l) { return l.weekend; });
    else if (mkRef.avail === '24x7') arr = arr.filter(function (l) { return l.h24; });
    if (mkRef.sort === 'price_asc') arr.sort(function (a, b) { return (a.type === 'ev' ? a.priceNum : a.priceH) - (b.type === 'ev' ? b.priceNum : b.priceH); });
    else if (mkRef.sort === 'price_desc') arr.sort(function (a, b) { return (b.type === 'ev' ? b.priceNum : b.priceH) - (a.type === 'ev' ? a.priceNum : a.priceH); });
    else if (mkRef.sort === 'dist') arr.sort(function (a, b) { return a.dist - b.dist; });
    else if (mkRef.sort === 'rating') arr.sort(function (a, b) { return b.rating - a.rating; });
    else arr.sort(function (a, b) { return (b.rating * Math.log(b.reviews + 2)) - (a.rating * Math.log(a.reviews + 2)); });
    return arr;
  }

  /* Same markup as app.js's own renderer (same class contract, same copy),
     only the "sample data" line changes once the server is the source. */
  function renderResults() {
    var root = document.getElementById('mkContent');
    if (!root) return;
    var arr = applyFilters();
    var catWord = mkRef.cat === 'ev' ? ' EV chargers' : mkRef.cat === 'parking' ? ' parking spaces' : ' spaces';
    var source = mkRef.server ? 'live data, Delhi NCR' : 'sample data, Delhi NCR';
    var countEl = document.getElementById('mkCount');
    if (countEl) countEl.innerHTML = arr.length ? '<b>' + arr.length + '</b>' + catWord + ' available · ' + source : '';
    if (mkRef.loading) {
      root.innerHTML = '<div class="cards-grid">' + Array.from({ length: 6 }, function () {
        return '<div class="skel"><div class="sk-media shimmer"></div><div class="sk-body"><div class="sk-line shimmer"></div><div class="sk-line w60 shimmer"></div><div class="sk-line w40 shimmer" style="margin-top:14px"></div></div></div>';
      }).join('') + '</div>';
      return;
    }
    if (!arr.length) {
      root.innerHTML = '<div class="empty">' +
        '<div class="empty-ic">' + ic('search', 32) + '</div>' +
        '<h3>No spaces match your filters</h3>' +
        '<p>Try a different locality, widen the price range, or switch category — new spaces are listed by residents every week.</p>' +
        '<button class="btn btn-dark btn-sm" id="mkEmptyReset">Reset all filters</button></div>';
      return;
    }
    root.innerHTML = mkRef.view === 'map' ? renderMap(arr)
      : '<div class="cards-grid">' + arr.map(cardHTML).join('') + '</div>';
    if (mkRef.view === 'map') initSplit(arr);
  }

  /* refresh() asks the server, then re-renders */
  function refresh(withSkeleton) {
    if (!mkRef.server) {
      if (typeof origRefresh === 'function') return origRefresh(withSkeleton);
      return renderResults();
    }
    clearTimeout(loadTimerHandle);
    if (withSkeleton) { mkRef.loading = true; renderResults(); }
    loadTimerHandle = setTimeout(function () {
      searchFromServer().then(function (cards) {
        syncLocalityOptions(cards);
        mkRef.loading = false;
        renderResults();
      }).catch(function (err) {
        mkRef.loading = false;
        renderResults();
        toastErr('Search failed', err);
      });
    }, withSkeleton ? 220 : 0);
  }
  var loadTimerHandle = null;

  function resetFilters() {
    Object.assign(mkRef, { q: '', cat: 'all', loc: 'all', price: 'all', avail: 'any', sort: 'reco' });
    syncFilterUI();
    refresh(true);
    notify('Filters cleared', mkRef.server ? 'Showing every live SpaceShare listing.' : 'Showing all ' + LISTINGSRef.length + ' sample listings.', 'info');
  }

  /* --- the modal: server copy for host + verification --- */
  function verifiedCopy(l) {
    return l.server
      ? (l.verified ? '<b>' + esc(l.host.name) + '</b><span>' + ic('shield', 12) + ' ID-verified host · since ' + l.host.since + '</span>'
        : '<b>' + esc(l.host.name) + '</b><span>' + ic('shield', 12) + ' Verification pending')
      : (l.verified ? '<b>' + esc(l.host.name) + '</b><span>' + ic('checkC', 12) + ' ID-verified host · since ' + l.host.since + '</span>'
        : '<b>' + esc(l.host.name) + '</b><span>New host</span>');
  }

  /* --- sign-in for real --- */
  function openAuth() {
    var ov = openModal(
      '<div style="padding:clamp(24px,4vw,34px)">' +
        '<div style="text-align:center;margin-bottom:18px">' +
          '<div style="width:54px;height:54px;border-radius:16px;background:var(--lime-soft);color:#5c940d;display:inline-flex;align-items:center;justify-content:center;margin-bottom:12px">' + ic('key', 24) + '</div>' +
          '<h3 style="font-size:1.4rem">Welcome to SpaceShare</h3>' +
          '<p style="color:var(--muted);font-size:.88rem;font-weight:600;margin-top:4px">Park smarter in your neighbourhood.</p>' +
        '</div>' +
        '<div class="auth-tabs"><button class="on" data-tab="login">Login</button><button data-tab="signup">Sign up</button></div>' +
        '<form class="auth-body" id="authForm" novalidate>' +
          '<div class="field" id="afName" hidden><label>Full name <b class="req">*</b></label><input class="input" name="name" placeholder="e.g. Aarav Sharma"><span class="field-error">' + ic('warn', 13) + 'Please enter your name</span></div>' +
          '<div class="field" id="afId"><label>Email <b class="req">*</b></label><input class="input" name="id" type="email" placeholder="you@example.com"><span class="field-error">' + ic('warn', 13) + 'Enter a valid email</span></div>' +
          '<div class="field" id="afPass"><label>Password <b class="req">*</b></label><input class="input" name="password" type="password" placeholder="at least 6 characters" autocomplete="current-password"><span class="field-error">' + ic('warn', 13) + 'Enter your password (6 characters or more)</span></div>' +
          '<div class="field"><label>City</label><select class="select" name="city"><option>Delhi</option><option>Gurugram</option><option>Noida</option><option>Ghaziabad</option><option>Other (coming soon)</option></select></div>' +
          '<button class="btn btn-lime btn-block" type="submit" id="authGo">Log in</button>' +
          '<p class="bk-demo-note">' + ic('info', 14) + '<span>' + (IS_LOCAL
            ? 'Real accounts on your local Supabase (GoTrue). Try <b>priya@example.com</b> / <b>spaceshare123</b>.'
            : 'Real accounts through Supabase Auth.') + '</span></p>' +
          '<p style="color:var(--muted);font-size:.78rem;font-weight:600;margin-top:8px">Your session is stored in this browser only, and every read or write is re-checked by Postgres row-level security.</p>' +
        '</form>' +
      '</div>', 'narrow', 'Login');

    var mode = 'login';
    function syncMode() {
      document.querySelectorAll('.auth-tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === mode); });
      var nameField = document.getElementById('afName'); if (nameField) nameField.hidden = mode === 'login';
      var go = document.getElementById('authGo'); if (go) go.textContent = mode === 'login' ? 'Log in' : 'Create account';
      var pass = document.getElementById('afPass'); if (pass) pass.querySelector('input').setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
    }
    document.querySelectorAll('.auth-tabs button').forEach(function (b) {
      b.addEventListener('click', function () { mode = b.dataset.tab; syncMode(); });
    });

    document.getElementById('authForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var email = String(fd.get('id') || '').trim().toLowerCase();
      var name = String(fd.get('name') || '').trim();
      var pass = String(fd.get('password') || '');
      var city = String(fd.get('city') || '').replace(' (coming soon)', '');
      var okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      var okPass = pass.length >= 6;
      document.getElementById('afId').classList.toggle('invalid', !okEmail);
      document.getElementById('afPass').classList.toggle('invalid', !okPass);
      if (name) document.getElementById('afName').classList.toggle('invalid', false);
      if (mode === 'signup') document.getElementById('afName').classList.toggle('invalid', !name);
      if (!okEmail || !okPass || (mode === 'signup' && !name)) return;

      var go = document.getElementById('authGo');
      go.disabled = true; go.textContent = mode === 'login' ? 'Signing in…' : 'Creating account…';

      var work = mode === 'login'
        ? api.login({ email: email, password: pass })
        : api.register({ email: email, password: pass, full_name: name, city: city });

      work.then(function (profile) {
        stateRef.user = {
          id: userId(),
          name: (profile && profile.full_name) || name || email.split('@')[0],
          email: (profile && profile.email) || email,
          phone: (profile && profile.phone) || '',
          city: (profile && profile.city) || city || 'New Delhi'
        };
        save(); syncNav(); closeModal();
        notify('Signed in as ' + stateRef.user.name.split(' ')[0], 'Your session is live against the SpaceShare backend.', 'success');
        hydrateUser();
      }).catch(function (err) {
        go.disabled = false; syncMode();
        toastErr(mode === 'login' ? 'Could not sign you in' : 'Could not create the account', err);
      });
    });
  }

  function signOut() {
    api.logout().then(function () {
      stateRef.user = null;
      try { save(); } catch (e) {}
      try { syncNav(); } catch (e) {}
      try { if (window.Dash && window.Dash.render) window.Dash.render(); } catch (e) {}
      notify('Signed out', 'Your local demo bookings stay on this device.', 'info');
    });
  }

  /* ---------- 13. publishListing -> create_listing + location + connector + publish ---
     app.js calls this from bindWz():
        const pub = $('#wzPublish', main);
        if (pub) pub.addEventListener('click', () => { if (validateStep()) publishListing(); });
     so it takes no arguments, and the step-6 validation has already passed.

     The wizard draft (app.js:1213) is the only source of truth here. Its keys are:
        type, address, society, locality, city, pcover, vehicles[], dims, access,
        avail, brand, connector, kw, priceUnit, priceH, priceD, priceM, priceKwh,
        priceSession, photos[]
     There is no `availHours`. `avail` is a *label* for parking ('24 × 7',
     'Weekday daytimes', 'Weekends', 'Custom hours') and free text for a charger.
     `vehicles` is an array of label strings ('Hatchback','Sedan','SUV','Two-wheeler'). */
  var CONNECTOR_MAP = { 'Type 2 (AC)': 'Type 2 (AC)', 'CCS2 (DC)': 'CCS2 (DC)', 'Bharat AC 001': 'Bharat AC 001', 'Bharat DC 001': 'Bharat DC 001' };
  var VEHICLE_MAP = { Hatchback: 'car', Sedan: 'car', SUV: 'suv', 'Two-wheeler': 'two_wheeler' };
  var COVER_MAP = { Covered: true, 'Open stilt': false, Podium: false, Garage: true };
  /* listings_vehicles_allowed: vehicles_allowed <@ {car,suv,bike,two_wheeler,commercial}
     The wizard only offers car/suv/two_wheeler values, so every mapping is legal. */
  /* How long an offered window can possibly be, in the unit the rail books in.
     The booking schema caps every reservation at one local day:
        bookings_same_local_day  +  bookings_window_max_24h
        listing_day_slots -> the 23:00 -> next-day hour is never is_offered
     (measured: b2 offers every hourly row 00:00->01:00 ... 22:00->23:00 and only
     the 23:00 row is f/f), so the longest chip buildSlots() can emit is
     00:00 -> 23:00 = 23 hours. A listing whose max_duration_value is smaller
     than the quantity its own chips send would grey out every slot. */
  var MAX_OFFERED_HOURS = 23;

  /* The longest quantity a booking of this listing can carry, in price_unit.
     Must match quantityForUnit() exactly — that is what withinDuration() tests. */
  function longestQuantity(priceUnit, estKwh) {
    if (priceUnit === 'hour') return MAX_OFFERED_HOURS;
    if (priceUnit === 'kwh') return Math.max(1, estKwh || 1);
    return 1;   /* day, month, session: one booking = one unit */
  }

  function clip(s, n) { s = String(s == null ? '' : s).trim(); return s.length > n ? s.slice(0, n) : s; }

  /* The wizard has no pincode field and the schema wants ^[1-9][0-9]{5}$ or NULL.
     A loose 6-digit tail of the private address is used, but only when it is a
     valid Indian pincode — otherwise the column stays NULL rather than failing
     listings_pincode_shape. */
  function pincodeFromText(text) {
    var m = String(text || '').match(/(?<!\d)[1-9]\d{5}(?!\d)/);
    return m ? m[0] : null;
  }

  function buildListingPayload(d, ev) {
    var localityFull = (d.locality && d.locality !== 'Select locality') ? d.locality : null;
    /* listings.locality is a single name (<=120), LOCALITIES are 'City, Region' pairs */
    var locality = localityFull && localityFull !== 'Other' ? clip(String(localityFull).split(',')[0].trim(), 120) : null;
    var city = d.city ? String(d.city) : (localityFull && localityFull !== 'Other' ? clip(String(localityFull).split(',')[1] || 'NCR', 120) : 'New Delhi');
    var kind = ev ? 'charger' : 'parking';

    /* --- price: the wizard is explicit about the unit it bills in --- */
    var priceINR = null, priceUnit = null;
    if (ev) {
      /* charger price_unit must be kwh | session | hour (listings_price_unit_matches_kind) */
      if (num(d.priceKwh) > 0) { priceUnit = 'kwh'; priceINR = num(d.priceKwh); }
      else if (num(d.priceSession) > 0) { priceUnit = 'session'; priceINR = num(d.priceSession); }
      else if (num(d.priceH) > 0) { priceUnit = 'hour'; priceINR = num(d.priceH); }
    } else {
      /* parking price_unit must be hour | day | month. The wizard asks for both an
         hourly and a daily number, and the booking rail books one day per booking,
         so the daily number is the one the server bills. Monthly is stored on the
         card for display only. */
      if (num(d.priceD) > 0) { priceUnit = 'day'; priceINR = num(d.priceD); }
      else if (num(d.priceH) > 0) { priceUnit = 'hour'; priceINR = num(d.priceH); }
      else if (num(d.priceM) > 0) { priceUnit = 'month'; priceINR = num(d.priceM); }
    }
    if (!(priceINR > 0)) return { error: 'Add a price — a live listing is billed by the unit you publish it in.' };

    var kw = ev ? num(d.kw) : null;
    /* listings_charge_speed_consistent: charger needs charge_speed_kw > 0,
       parking must have it NULL. validateStep() already insists on kw > 0 for
       a charger, so this is the guard, not the UX. */
    if (ev && !(kw > 0)) return { error: 'Add the charging capacity in kW — a charger listing needs it.' };

    /* max_duration_value is measured in price_unit and is a host's stated cap, not
       a schema rule (listings only requires max >= min, min in 1..744). It must
       cover the longest quantity this listing's own chips can send, otherwise
       withinDuration() greys out every slot: an hour-priced bay needs 23 (the
       whole offered day), a kWh-priced charger needs its estimated kWh, and a
       day/month/session-priced space only ever books 1. The wizard's own numbers
       are respected when they are bigger — a host who said "up to 30 days" keeps
       30, which a day-priced space can never exceed anyway. */
    var estKwh = ev ? Math.max(1, Math.round(kw * 2)) : 1;
    var need = longestQuantity(priceUnit, estKwh);
    var declared = ev ? 4 : 30;
    var maxDuration = Math.max(need, declared);
    if (maxDuration > 744) maxDuration = 744;   /* listings_min_duration caps the column */

    var kindWord = ev
      ? (kw + ' kW ' + String(CONNECTOR_MAP[d.connector] || d.connector || 'EV').split(' ')[0] + ' charger')
      : (String(d.pcover || 'Private').toLowerCase() + ' parking bay');
    var title = clip(kindWord + ' — ' + (d.society || localLabel(localityFull, city)), 120);
    /* listings_title_length: char_length(title) >= 4 */
    if (title.length < 4) title = clip(title + ' — SpaceShare listing', 120);

    var descParts = ev
      ? ['Private ' + (d.brand || 'EV') + ' ' + (CONNECTOR_MAP[d.connector] || d.connector || 'charger') + ' at ' + (d.society || 'a private address') + '.',
         d.dims ? 'Capacity ' + kw + ' kW.' : 'Capacity ' + kw + ' kW.',
         d.avail ? 'Host availability: ' + d.avail + '.' : '']
      : [String(d.pcover || 'Private') + ' parking bay at ' + (d.society || 'a private address') + '.',
         d.dims ? 'Bay size ' + d.dims + '.' : '',
         d.vehicles && d.vehicles.length ? 'Fits ' + dedupe(d.vehicles).join(', ') + '.' : 'Fits a car.',
         d.avail ? 'Availability: ' + d.avail + '.' : ''];
    var description = clip(descParts.filter(Boolean).join(' '), 4000);

    return {
      title: title,
      kind: kind,
      price_paise: Math.round(priceINR * 100),
      price_unit: priceUnit,
      price_inr: priceINR,
      description: description,
      /* listings_deposit_only_for_parking: a charger must carry deposit_paise = 0.
         The wizard has no deposit field at all, so nothing is charged. */
      deposit_paise: 0,
      cleaning_fee_paise: 0,
      locality: locality,
      city: clip(city, 120),
      state: 'Delhi',
      pincode: pincodeFromText(d.address),
      society_name: d.society ? clip(d.society, 160) : null,
      /* min/max_duration_value are measured in price_unit (see the table comment),
         so 1 means "one day" for a day-priced bay and "one kWh / one session" for
         a charger. max stays >= min (listings_max_duration). */
      min_duration_value: 1,
      max_duration_value: maxDuration,
      /* 30 minutes of lead time is the shortest window the slot rail can honour
         without the "today" column going blank; listing lead limits are the host's
         problem once they get a real dashboard control. */
      booking_lead_minutes: 30,
      cancel_free_hours: 2,
      instant_booking: true,
      covered_parking: ev ? false : (d.pcover in COVER_MAP ? COVER_MAP[d.pcover] : null),
      vehicles_allowed: ev ? ['car', 'suv'] : dedupe((d.vehicles || []).map(function (v) { return VEHICLE_MAP[v] || 'car'; })),
      access_notes: d.access ? clip(d.access, 1000) : null,
      ev_compatible: ev,
      charge_speed_kw: ev ? kw : null,
      outlet_type: ev ? (/DC/i.test(d.connector || '') ? 'three_phase' : 'single_phase') : null,
      connector_type: ev ? (CONNECTOR_MAP[d.connector] || 'Unknown') : null,
      current_type: ev ? (/DC/i.test(d.connector || '') ? 'DC' : 'AC') : null,
      availability: ev ? null : availabilityFromLabel(d.avail),
      latitude: null,
      longitude: null,
      address: d.address ? clip(d.address, 400) : null,
      monthly_inr: !ev ? (num(d.priceM) || null) : null,
      win: { text: ev ? (d.avail || 'Ask the host') : (d.avail || 'Ask the host'), h24: d.avail === '24 × 7' }
    };
  }

  function localLabel(locality, city) {
    if (locality && locality !== 'Other') return String(locality).split(',')[0].trim() || city;
    return city || 'Delhi NCR';
  }

  /* availability_rules_default already seeded 09:00–21:00 for all seven weekdays
     when the row was created. This turns the wizard's availability answer into
     the same rules the host actually meant. `authenticated` owns this table
     through availability_rules_owner_or_admin (USING/WITH CHECK
     owns_listing(listing_id) OR is_admin()), so the overlay writes it directly. */
  function availabilityFromLabel(label) {
    var text = String(label || '').trim();
    if (/24\s*[×x*]\s*7|all\s*day|round\s*the\s*clock/i.test(text)) {
      /* the schema books one local day per booking and the 23:00 -> 00:00 hour is
         never offered, so a "24 × 7" host is offered 00:00 -> 23:00 every day */
      return { weekdays: [0, 1, 2, 3, 4, 5, 6], start: '00:00', end: '23:00', label: '24 × 7 access' };
    }
    if (/weekend|saturday|sunday/i.test(text)) {
      return { weekdays: [0, 6], start: '09:00', end: '21:00', label: 'Weekends 09:00 – 21:00' };
    }
    if (/custom|flexible|on request|ask/i.test(text)) {
      return { weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '21:00', label: 'Weekdays 09:00 – 21:00' };
    }
    /* 'Weekday daytimes', and the default for anything the wizard offers */
    return { weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '21:00', label: 'Weekdays 09:00 – 21:00' };
  }

  function publishListing() {
    var d = wz.draft, ev = d.type === 'ev';

    /* The browser has no row-creating power of its own: every step below is a
       SECURITY DEFINER RPC that re-checks ownership, or a table Migration 09
       granted to `authenticated`. */
    if (!signedIn()) {
      wizardError('Sign in to publish', 'Publishing writes to your Supabase account — log in first (priya@example.com works on this build).', null);
      openAuth();
      return;
    }

    var payload = buildListingPayload(d, ev);
    if (payload.error) { wizardError('Check your listing', payload.error, null); return; }

    var c = centerCoordsForText(payload.locality, payload.city, d.address);
    payload.latitude = c[0];
    payload.longitude = c[1];

    var btn = document.querySelector('#wzPublish');
    var btnLabel = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = 'Publishing…'; }

    api.createListing(payload).then(function (id) {
      /* create_listing returns uuid. If PostgREST ever hands back nothing, stop
         here rather than carrying a null into the availability write — that would
         ask for listing_id=eq.null and quietly "succeed" against no row. */
      if (!isUuid(id)) {
        var e = new Error('The backend created the listing but did not return its id.');
        e.code = 'listing_id_missing';
        throw e;
      }
      return api.setListingAvailability(id, payload.availability).then(function () { return id; });
    }).then(function (id) {
      return api.listingStatus(id).catch(function () { return null; }).then(function (row) {
        var published = !!(row && row.published);
        var note = null;
        if (!published) {
          note = row && row.verified === false
            ? 'Saved as a draft: your account is not verified yet, so the listing stays private until a host check passes.'
            : 'Saved as a draft — it needs a location, a connector or host verification before it goes live.';
        }

        var row = Object.assign({}, payload, {
          id: id,
          price_inr: payload.price_inr,
          avg_rating: 0,
          review_count: 0,
          host_verified: published,
          display_name: (stateRef.user && stateRef.user.name) || 'You',
          _win: payload.win,
          status: published ? 'live' : 'draft'
        });
        var card = adapterCard(row);
        if (payload.monthly_inr) card.priceM = payload.monthly_inr;
        card.mine = true;
        card.status = published ? 'Live' : 'Draft';

        LISTINGSRef.unshift(card);
        serverSet.add(id);
        writeServerIds();
        mkRef.server = true;
        stateRef.myListings.unshift(Object.assign({}, card, { ownListing: true }));
        try { save(); } catch (e) {}

        publishSuccess(card, published, note);

        notify(published ? 'Listing published 🎉' : 'Listing saved as a draft',
               published ? (card.title + ' is live on your Supabase backend and in the marketplace.') : (card.title + ' is stored in your account. ' + (note || '')),
               published ? 'success' : 'info');
        try { renderResults(); } catch (e) {}
        try { if (window.Dash && window.Dash.render) window.Dash.render(); } catch (e) {}
      });
    }).catch(function (err) {
      if (btn) { btn.disabled = false; btn.innerHTML = btnLabel || 'Publish listing'; }
      wizardError('Could not publish', friendly(err), err);
    });
  }

  /* app.js's own success screen (app.js:1470) is the only markup .wz-success is
     styled for, and renderWz() cannot be called at step 7: STEPS has six entries,
     so STEPS[6].t throws. The demo path writes #wzMain directly — so do we. */
  function publishSuccess(card, published, note) {
    var main = document.querySelector('#wzMain');
    if (!main) return;
    var icon = published ? 'check' : 'info';
    main.innerHTML =
      '<div class="wz-success">' +
        '<div class="success-ic">' + ic(icon, 42) + '</div>' +
        '<h4 style="font-size:1.5rem">' + (published ? 'Listing published' : 'Listing saved as a draft') + '</h4>' +
        '<p style="color:var(--muted);font-size:.92rem;font-weight:600;max-width:420px;line-height:1.6">' +
          esc(card.title) + ' is stored on your Supabase backend. ' +
          (published ? 'It appears in <b>Dashboard → My Listings</b> and in marketplace search.' : (esc(note || 'It is not searchable yet.'))) +
        '</p>' +
        '<div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;margin-top:8px">' +
          '<button class="btn btn-dark" id="wzDash">' + ic('layers', 16) + ' View in dashboard</button>' +
          '<button class="btn btn-ghost" id="wzAgain">List another space</button>' +
        '</div>' +
        '<span class="sample-note">' + ic('info', 13) + 'Live listing — rows in listings, listing_locations and availability_rules on ' + esc(URL) + '.</span>' +
      '</div>';
    var dash = document.querySelector('#wzDash'), again = document.querySelector('#wzAgain');
    if (dash) dash.addEventListener('click', function () { try { goto('#/dashboard'); window.Dash.setTab('listings'); } catch (e) {} });
    if (again) again.addEventListener('click', function () {
      wz.step = 1;
      wz.draft = { type: '', address: '', society: '', locality: '', city: 'New Delhi', pcover: 'Covered', vehicles: [], dims: '', access: '', avail: '24 × 7', brand: 'Tata Power EZ', connector: 'Type 2 (AC)', kw: '', priceUnit: '', priceH: '', priceD: '', priceM: '', priceKwh: '', priceSession: '', photos: [] };
      try { renderWz(); } catch (e) {}
    });
    $$('#wizard .wz-step').forEach(function (el) { el.classList.add('done'); });
    var bar = document.querySelector('#wzBar'), pct = document.querySelector('#wzPct');
    if (bar) bar.style.width = '100%';
    if (pct) pct.textContent = (published ? 'Published' : 'Draft') + ' · 100%';
  }

  /* The wizard has no error slot of its own (wzErr() only renders inside a
     .field.invalid), so a rejected publish is shown above the wizard body and
     repeated as a toast. */
  function wizardError(title, sub, err) {
    wz.err = sub;
    var main = document.querySelector('#wzMain');
    if (main) {
      var box = document.querySelector('#wzServerErr');
      var html = '<div class="field-error" id="wzServerErr" style="display:flex;align-items:center;gap:6px;margin:0 0 12px">' +
        ic('warn', 14) + '<span><b>' + esc(title) + ':</b> ' + esc(sub) + '</span></div>';
      if (box) box.outerHTML = html; else main.insertAdjacentHTML('afterbegin', html);
    }
    notify(title, sub, 'warn');
    if (err) console.warn('[SpaceShare] publish rejected', err.status, err.code, err.message);
  }

  function dedupe(a) { var seen = {}, out = []; a.forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } }); return out; }

  /* A host listing needs coordinates. The wizard has no map picker yet, so we
     geocode it with a small offline table (and Nominatim as a last resort). */
  function centerCoordsForText(locality, city, address) {
    var key = (locality || '') + (city || '');
    var PRESET = centerCoords();
    var TABLE = [
      [/dwarka/i, [28.5921, 77.0460]], [/rohini/i, [28.7468, 77.1124]],
      [/sector 62|noida/i, [28.6268, 77.3775]], [/indirapuram|ghaziabad/i, [28.6625, 77.3700]],
      [/gurugram|gurgaon/i, [28.4595, 77.0266]], [/connaught|cp\b/i, [28.6315, 77.2173]],
      [/karol bagh/i, [28.7345, 77.1877]], [/nehru place/i, [28.5642, 77.2117]],
      [/mg road/i, [28.4802, 77.0876]]
    ];
    for (var i = 0; i < TABLE.length; i++) {
      if (TABLE[i][0].test(key) || TABLE[i][0].test(address || '')) return TABLE[i][1];
    }
    return [PRESET.lat, PRESET.lng];
  }

  /* ---------- 14. dashboard: real bookings, earnings, profile ---------- */
  function mapServerBooking(b) {
    var status = b.status === 'confirmed' || b.status === 'completed' ? (b.status === 'completed' ? 'completed' : 'upcoming')
      : b.status === 'requested' || b.status === 'held' || b.status === 'pending_payment' ? 'upcoming'
      : 'cancelled';
    return {
      id: b.id,
      server: true,
      listingId: b.listing_id,
      date: b.local_date || istDateISO(parseServerDate(b.starts_at)),
      slot: (b.local_start || '').slice(0, 5) + ' – ' + (b.local_end || '').slice(0, 5),
      hours: Math.max(1, Math.round((parseServerDate(b.ends_at) - parseServerDate(b.starts_at)) / 3600000)),
      amount: num(b.total_inr),
      total_paise: num(b.total_paise),
      status: status,
      dbStatus: b.status,
      paymentStatus: b.payment_status,
      createdAt: (b.created_at || '').slice(0, 10),
      title: b.listing_title,
      area: (b.listing_locality || '') + (b.listing_city ? ', ' + b.listing_city : ''),
      cancelIsFree: b.cancel_is_free,
      listingKind: b.listing_kind
    };
  }

  function hydrateUser() {
    if (!signedIn()) return Promise.resolve();
    var jobs = [];

    jobs.push(api.myBookings().then(function (rows) {
      var mapped = (rows || []).map(mapServerBooking);
      var mine = mapped.filter(function (m) { return m.id; });
      if (!mine.length) return;
      /* replace any local booking that is now a real row, keep the demo rows */
      var demo = stateRef.bookings.filter(function (b) { return !b.server; });
      stateRef.bookings = mine.concat(demo);
      try { save(); } catch (e) {}
    }).catch(function (err) { toastErr('Could not load your bookings', err); }));

    jobs.push(api.myFavorites().then(function (rows) {
      if (!rows || !rows.length) return;
      var ids = rows.map(function (r) { return r.listing_id; });
      var demo = (stateRef.favs || []).filter(function (id) { return !serverSet.has(id); });
      stateRef.favs = dedupe(ids.concat(demo));
      try { save(); } catch (e) {}
      try { updateSavedBadge(); } catch (e) {}
    }).catch(function () { /* favorites are optional */ }));

    jobs.push(api.loadProfile().then(function (p) {
      if (!p) return;
      if (!stateRef.profile) stateRef.profile = {};
      stateRef.profile.name = p.full_name || stateRef.profile.name || '';
      stateRef.profile.email = p.email || stateRef.profile.email || '';
      stateRef.profile.phone = p.phone || stateRef.profile.phone || '';
      stateRef.profile.city = p.city || stateRef.profile.city || 'New Delhi';
      stateRef.user = Object.assign({}, stateRef.user || {}, {
        id: p.id, name: p.full_name, email: p.email, phone: p.phone || '', city: p.city
      });
      try { save(); } catch (e) {}
      try { syncNav(); } catch (e) {}
    }).catch(function () { /* profile read is optional */ }));

    jobs.push(api.myListings().then(function (rows) {
      if (!rows) return;
      var cards = rows.map(function (r) {
        var card = adapterCard(Object.assign({}, r, { _win: { text: '', h24: false } }));
        card.mine = true;
        card.status = r.status === 'live' ? 'Live' : r.status;
        return card;
      });
      if (cards.length) {
        stateRef.myListings = cards.concat((stateRef.myListings || []).filter(function (l) { return !l.ownListing; }));
        try { save(); } catch (e) {}
      }
    }).catch(function () { /* none yet is fine */ }));

    return Promise.all(jobs).then(function () {
      try { window.Dash.render(); } catch (e) {}
      try { updateSavedBadge(); } catch (e) {}
    });
  }

  /* host earnings -> the design's monthly chart shape */
  function earningsFromServer() {
    if (!signedIn()) return null;
    return api.hostEarnings().then(function (rows) {
      if (!rows || !rows.length) return null;
      var r = rows[0];
      return {
        completed: num(r.completed_bookings),
        gross: num(r.gross_paise) / 100,
        fee: num(r.platform_fee_paise) / 100,
        net: num(r.net_paise) / 100,
        paidOut: num(r.paid_out_paise) / 100,
        awaiting: num(r.awaiting_payout_paise) / 100
      };
    }).catch(function () { return null; });
  }

  /* ---------- 15. install the patches ---------- */
  var patched = [];
  function patch(name, fn) {
    try {
      if (typeof window[name] === 'function') { window[name] = fn; patched.push(name); }
    } catch (e) { console.warn('could not patch', name, e); }
  }

  /* app.js declared these as top-level `function` — they are window properties */
  patch('slotsFor', slotsFor);
  patch('slotBase', slotBase);
  patch('feeOf', feeOf);
  patch('summaryHTML', summaryHTML);
  patch('bookingStepHTML', bookingStepHTML);
  patch('listingLL', listingLL);
  patch('applyFilters', applyFilters);      // server-side search when the switch is on
  patch('priceLabel', priceLabel);          // prints the unit the host priced in
  patch('renderResults', renderResults);    // source label, server-safe empty state
  patch('refresh', refresh);
  patch('resetFilters', resetFilters);
  patch('openAuth', openAuth);
  patch('publishListing', publishListing);

  /* sign-out: the design has two logout buttons, no auth call */
  document.addEventListener('click', function (e) {
    var out = e.target.closest('#dashLogout, #dashLogout2');
    if (out && signedIn()) { e.preventDefault(); e.stopImmediatePropagation(); signOut(); }
  }, true);

  /* cancel: real RPC for real bookings, local mutation for demo rows */
  document.addEventListener('click', function (e) {
    var c = e.target.closest('[data-cancel]');
    if (!c) return;
    var id = c.dataset.cancel;
    var b = stateRef.bookings.filter(function (x) { return x.id === id; })[0];
    if (!b) return;
    if (!b.server) return;               /* demo row: app.js handles it */
    e.preventDefault(); e.stopImmediatePropagation();
    c.disabled = true;
    api.cancelBooking(id, 'cancelled_by_guest').then(function (fresh) {
      b.status = 'cancelled';
      b.dbStatus = fresh ? fresh.status : 'cancelled';
      b.paymentStatus = fresh ? fresh.payment_status : b.paymentStatus;
      try { save(); } catch (err) {}
      try { window.Dash.render(); } catch (err) {}
      var free = fresh && fresh.status === 'cancelled';
      notify('Booking cancelled', (b.id.slice(0, 8)) + ' — ' + (free ? 'free cancellation, nothing charged.' : 'past the free window — a refund is recorded.'), 'info');
    }).catch(function (err) {
      c.disabled = false;
      toastErr('Could not cancel', err);
    });
  }, true);

  /* confirm: hold + simulated payment, then the design's own success panel */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('#bkConfirm');
    if (!btn) return;
    var l = currentModalListing();
    if (!l || !l.server) return;         /* demo row: app.js's own handler runs */
    e.preventDefault(); e.stopImmediatePropagation();

    if (!signedIn()) { closeModal(); openAuth(); notify('Sign in to book', 'Reservations are tied to your account.', 'info'); return; }

    var slot = slotsFor(l, bk.date).filter(function (s) { return s.label === bk.slot; })[0];
    if (!slot || !slot.starts_at) { notify('Pick an available slot', 'Availability comes from the host — pick a highlighted slot.', 'warn'); return; }

    btn.disabled = true;
    btn.textContent = 'Reserving…';

    quoteSummary(l, slot).catch(function () { return null; }).then(function (quote) {
      return api.createBooking({
        listingId: l.id,
        starts_at: slot.starts_at,
        ends_at: slot.ends_at,
        quantity: quantityFor(l, slot),
        guest_note: null
      }).then(function (res) {
        return api.simulatePayment(res.id).then(function (fresh) {
          var ref = fresh ? fresh.id : res.id;
          var total = quote ? quote.total : (fresh ? num(fresh.total_inr) : slotBase(l, slot) + feeOf(slotBase(l, slot)));
          stateRef.bookings.unshift({
            id: ref, server: true, listingId: l.id, date: bk.date, slot: bk.slot,
            hours: slot.hours, amount: total, status: 'upcoming',
            dbStatus: fresh ? fresh.status : 'confirmed',
            paymentStatus: fresh ? fresh.payment_status : 'paid',
            total_paise: fresh ? num(fresh.total_paise) : Math.round(total * 100),
            createdAt: new Date().toISOString().slice(0, 10),
            title: l.title, area: l.area
          });
          save();
          try { updateSavedBadge(); } catch (err) {}
          renderSuccess(l, document.getElementById('bkRail'), shortRef(ref), total, quote, fresh);
        });
      });
    }).catch(function (err) {
      btn.disabled = false; btn.textContent = 'Confirm booking';
      toastErr('Could not complete the booking', err);
    });
  }, true);

  function shortRef(id) { return String(id).replace(/-/g, '').slice(0, 8).toUpperCase(); }

  /* the design's success panel, with server numbers and a demo-payment label */
  function renderSuccess(l, rail, ref, total, quote, fresh) {
    var rows = [
      ['Total', inr(total)],
      ['Payment', 'Simulated — Razorpay is not connected in this build'],
      ['Status', quote ? 'confirmed · paid' : (fresh && fresh.status ? fresh.status : 'confirmed')]
    ];
    if (quote) {
      rows.splice(0, 0,
        ['Rate', inr(quote.unitPrice) + ' per ' + quote.unit + ' × ' + quote.quantity],
        ['Service fee', inr(quote.fee)]
      );
      if (quote.cleaning) rows.push(['Cleaning fee', inr(quote.cleaning)]);
      if (quote.deposit) rows.push(['Deposit', inr(quote.deposit)]);
    }
    /* app.js's own success markup (success-wrap > success-ic > h3 > p >
       ref-pill > confirm-list > stacked buttons > bk-demo-note) so the panel
       is laid out by the stylesheet that already exists. */
    var html = '<div class="success-wrap">' +
      '<div class="success-ic">' + ic('check', 42) + '</div>' +
      '<h3 style="font-size:1.3rem">You&rsquo;re booked!</h3>' +
      '<p style="color:var(--muted);font-size:.9rem;font-weight:600;max-width:280px;line-height:1.6">' + esc(l.title) + ' · ' + prettyDate(bk.date) + '<br>' + esc(bk.slot) + '</p>' +
      '<span class="ref-pill">' + esc(ref) + '</span>' +
      '<div class="confirm-list" style="width:100%">' + rows.map(function (r) { return '<div class="cl-row"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>'; }).join('') + '</div>' +
      '<div style="display:flex;flex-direction:column;gap:10px;width:100%">' +
        '<button class="btn btn-dark btn-block" id="bkDash" type="button">View in Dashboard</button>' +
        '<button class="btn btn-ghost btn-block" id="bkDone" type="button">Done</button>' +
      '</div>' +
      '<p class="bk-demo-note">' + ic('info', 14) + '<span>Your booking is stored in the SpaceShare database. Host contact and entry instructions appear here once the host confirms them.</span></p>' +
      '</div>';
    if (rail) {
      rail.innerHTML = html;
      var dash = document.getElementById('bkDash');
      if (dash) dash.addEventListener('click', function () { closeModal(); goto('#/dashboard'); if (window.Dash) window.Dash.setTab('bookings'); });
      var done = document.getElementById('bkDone');
      if (done) done.addEventListener('click', function () { closeModal(); });
    }
    notify('Booking confirmed 🎉', ref + ' · ' + prettyDate(bk.date) + ' at ' + (l.society || l.title), 'success');
  }

  /* remember which listing the modal is showing */
  var lastListingId = null;
  function currentModalListing() {
    if (!lastListingId) return null;
    return LISTINGSRef.filter(function (l) { return l.id === lastListingId; })[0] || null;
  }
  document.addEventListener('click', function (e) {
    var v = e.target.closest('[data-view]'); if (v) { lastListingId = v.dataset.view; return; }
    var ms = e.target.closest('[data-ms]'); if (ms) lastListingId = ms.dataset.ms;
  }, true);

  /* the modal body swaps the mock host copy for the real one */
  var origOpenListing = window.openListing;
  window.openListing = function (id) {
    var l = LISTINGSRef.filter(function (x) { return x.id === id; })[0];
    if (l && l.server && !detailCache.has(id)) {
      detailCache.set(id, true);
      api.getListing(id).then(function (d) {
        detailCache.set(id, d);
        var fresh = detailCard(Object.assign({}, l, { detail: d }));
        var i = LISTINGSRef.indexOf(l);
        if (i >= 0) LISTINGSRef[i] = fresh;
        lastListingId = id;
        try { origOpenListing(id); } catch (err) { console.warn(err); }
      }).catch(function () { detailCache.delete(id); });
    }
    lastListingId = id;
    return origOpenListing ? origOpenListing(id) : undefined;
  };

  /* host dashboard: real earnings on the earnings/overview panels */
  function decorateDash() {
    var root = document.getElementById('dashMain') || document.querySelector('.dash-body') || document.body;
    if (!root) return;
    var live = signedIn();
    var badge = document.querySelector('.dash-head h2, .dash-title');
    if (badge && live && !badge.dataset.ssLive) {
      badge.dataset.ssLive = '1';
      var span = document.createElement('span');
      span.style.cssText = 'margin-left:10px;font-size:.72rem;font-weight:800;color:#5c940d;background:var(--lime-soft);padding:4px 9px;border-radius:999px';
      span.textContent = 'Live session';
      badge.appendChild(span);
    }
    var table = root.querySelector('.table-wrap');
    if (table && live) earningsFromServer().then(function (earn) {
      if (!earn) return;
      var note = document.createElement('p');
      note.style.cssText = 'margin:10px 0 0;font-size:.78rem;font-weight:700;color:var(--muted)';
      note.textContent = 'From your backend: ' + earn.completed + ' completed booking(s) · ' + inr(earn.gross) +
        ' gross · ' + inr(earn.fee) + ' platform fee · ' + inr(earn.net) + ' net · ' + inr(earn.awaiting) + ' awaiting payout.';
      if (!root.querySelector('[data-ss-earn]')) { note.setAttribute('data-ss-earn', '1'); root.appendChild(note); }
    });
  }

  /* ---------- 16. boot ---------- */
  function boot() {
    if (!KEY) {
      notify('Backend key missing', 'Copy .ss_env.local.example.js to .ss_env.local.js and reload.', 'warn');
      mkRef.server = false;
      return;
    }
    call('/rest/v1/listing_public?select=id&limit=1', { method: 'GET' }, 0).then(function (rows) {
      if (!rows) { mkRef.server = false; return; }
      return loadAll(false).then(function (ok) {
        if (!ok) { mkRef.server = false; return; }
        try { syncLocalityOptions(LISTINGSRef.filter(function (l) { return l.server; })); } catch (e) {}
        try { syncFilterUI(); } catch (e) {}
        /* our own renderer (patched onto window). app.js's window.Market
           object captured the ORIGINAL functions, so Market.renderResults()
           would draw the demo list over the live one. */
        try { renderResults(); } catch (e) {}
        if (signedIn()) {
          hydrateUser().then(function () {
            decorateDash();
            notify('Welcome back, ' + ((stateRef.user && stateRef.user.name) || '').split(' ')[0], 'Live listings, bookings and favorites from your Supabase backend.', 'info');
          });
        }
        /* one-shot: turn the dashboard's seeded demo bookings into a note */
        if (!localStorage.getItem(LS_SEEDED)) {
          try { localStorage.setItem(LS_SEEDED, '1'); } catch (e) {}
        }
      });
    }).catch(function (err) {
      mkRef.server = false;
      notify('Backend not reachable', URL + ' — start it with: supabase start, then reload.', 'warn');
      console.warn('SpaceShare backend unreachable', err);
    });
  }

  /* re-render the dashboard panels whenever they are opened */
  var dashTimer = null;
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-dashlink], #dashSide, [data-ms], [data-view]')) return;
    clearTimeout(dashTimer);
    dashTimer = setTimeout(decorateDash, 120);
  });

  window.SSBackend = {
    url: URL,
    signedIn: signedIn,
    userId: userId,
    claims: claims,
    signIn: openAuth,
    signOut: signOut,
    reload: function () { return loadAll(true).then(function () { try { renderResults(); } catch (e) {} }); },
    rpc: rpc,
    call: call,
    friendly: friendly,
    patched: patched,
    detail: function (id) { return api.getListing(id); },
    quote: function (id, q) { return api.quote(id, q); },
    slots: function (id, day) { return api.getSlots(id, day); },
    bookings: function () { return api.myBookings(); },
    earnings: earningsFromServer,
    approve: function (id) { return api.approveBooking(id); },
    cancel: function (id, reason) { return api.cancelBooking(id, reason); },
    status: function () {
      return { serverListings: LISTINGSRef.filter(function (l) { return l.server; }).length, demoListings: LISTINGSRef.length - LISTINGSRef.filter(function (l) { return l.server; }).length, bookings: (stateRef.bookings || []).length, liveBookings: (stateRef.bookings || []).filter(function (b) { return b.server; }).length, favs: (stateRef.favs || []).length };
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
