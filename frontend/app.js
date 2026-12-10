/* ===== js/images.js ===== */
/* SpaceShare — Optimized WebP Image Map */
window.SS_IMG = {
  "hero": "assets/images/hero.webp",
  "p1": "assets/images/p1.webp",
  "p2": "assets/images/p2.webp",
  "p3": "assets/images/p3.webp",
  "p4": "assets/images/p4.webp",
  "g1": "assets/images/g1.webp",
  "g2": "assets/images/g2.webp",
  "e1": "assets/images/e1.webp",
  "e2": "assets/images/e2.webp",
  "e3": "assets/images/e3.webp"
};

/* ===== js/api.js ===== */
/* ============================================================
   SpaceShare — Backend API Integration Layer
   ------------------------------------------------------------
   Replace the localStorage / mock-data implementations below
   with real fetch() calls to your backend server when ready.
   ============================================================ */
(function (global) {
  const API_BASE = '/api'; // e.g., 'http://localhost:5000/api'

  async function request(endpoint, options = {}) {
    const token = localStorage.getItem('ss_auth_token');
    const headers = Object.assign(
      { 'Content-Type': 'application/json' },
      token ? { Authorization: 'Bearer ' + token } : {},
      options.headers || {}
    );
    const res = await fetch(API_BASE + endpoint, Object.assign({}, options, { headers }));
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message || 'Request failed');
    }
    return res.json();
  }

  global.SpaceShareAPI = {
    BASE_URL: API_BASE,
    request,

    // --- Listings ---
    // TODO: Backend -> GET /api/listings?cat=&loc=&q=&sort=
    async getListings(filters = {}) {
      // return request('/listings?' + new URLSearchParams(filters));
      return typeof LISTINGS !== 'undefined' ? LISTINGS : [];
    },

    // TODO: Backend -> POST /api/listings
    async createListing(listingPayload) {
      // return request('/listings', { method: 'POST', body: JSON.stringify(listingPayload) });
      return listingPayload;
    },

    // --- Bookings ---
    // TODO: Backend -> POST /api/bookings
    async createBooking(bookingPayload) {
      // return request('/bookings', { method: 'POST', body: JSON.stringify(bookingPayload) });
      return bookingPayload;
    },

    // TODO: Backend -> PATCH /api/bookings/:id/cancel
    async cancelBooking(bookingId) {
      // return request('/bookings/' + encodeURIComponent(bookingId) + '/cancel', { method: 'PATCH' });
      return { id: bookingId, status: 'cancelled' };
    },

    // --- Auth ---
    // TODO: Backend -> POST /api/auth/login
    async login(credentials) {
      // return request('/auth/login', { method: 'POST', body: JSON.stringify(credentials) });
      return { user: credentials };
    },

    // TODO: Backend -> POST /api/auth/register
    async register(payload) {
      // return request('/auth/register', { method: 'POST', body: JSON.stringify(payload) });
      return { user: payload };
    },

    // --- Profile & Favorites ---
    // TODO: Backend -> PUT /api/user/profile
    async updateProfile(profile) {
      // return request('/user/profile', { method: 'PUT', body: JSON.stringify(profile) });
      return profile;
    },

    // TODO: Backend -> POST /api/user/favorites/:listingId
    async toggleFavorite(listingId) {
      // return request('/user/favorites/' + encodeURIComponent(listingId), { method: 'POST' });
      return { listingId };
    }
  };
})(window);

/* ===== js/core.js ===== */
/* ---------- icons ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const IC = {
  park:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 16v-5.5a2.5 2.5 0 0 1 5 0V16"/>',
  bolt:'<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/>',
  pin:'<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
  cal:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock:'<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  star:'<path d="M12 2 15.09 8.26 22 9.27l-5 4.87L18.18 21 12 17.77 5.82 21 7 14.14 2 9.27l8.91-1.01L12 2Z"/>',
  shield:'<path d="M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6l8-3 8 3Z"/><path d="m9 12 2 2 4-4"/>',
  heart:'<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  x:'<path d="M6 6l12 12M18 6 6 18"/>',
  chevL:'<path d="m15 18-6-6 6-6"/>',
  chevR:'<path d="m9 18 6-6-6-6"/>',
  chevD:'<path d="m6 9 6 6 6-6"/>',
  check:'<path d="m5 13 4 4L19 7"/>',
  checkC:'<path d="m9 12 2 2 4-4"/><circle cx="12" cy="12" r="10"/>',
  info:'<circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/>',
  warn:'<path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  arrowR:'<path d="M5 12h14m-7-7 7 7-7 7"/>',
  wallet:'<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M2 10h20"/>',
  trend:'<path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/>',
  upload:'<path d="M12 16V4m0 0 4 4m-4-4L8 8"/><path d="M20 16v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3"/>',
  users:'<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  car:'<path d="M19 17h2l.6-3.2a2 2 0 0 0-1.3-2.3L18 10.6l-2.2-3.8A2.5 2.5 0 0 0 13.6 5.5H9.4A2.5 2.5 0 0 0 7.2 6.8L5 10.6l-2.3.9a2 2 0 0 0-1.3 2.3L2 17h2"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/><path d="M9 17.5h6"/>',
  spark:'<path d="M12 3v3m0 12v3M5.6 5.6l2.2 2.2m8.4 8.4 2.2 2.2M3 12h3m12 0h3M5.6 18.4l2.2-2.2m8.4-8.4 2.2-2.2"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h0a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55h0a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v0a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1Z"/>',
  compass:'<circle cx="12" cy="12" r="10"/><path d="m16.2 7.8-2 6.3-6.4 2.1 2-6.3z"/>',
  navArrow:'<path d="M3 11 22 2l-9 19-2-8-8-2Z"/>',
  layers:'<path d="m12 2 10 6-10 6L2 8l10-6Z"/><path d="m2 14 10 6 10-6"/>',
  key:'<circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 8-8 3 3-2 2-2-2-2 2 2 2-3 3-2-2-1 1"/>',
  camera:'<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2Z"/><circle cx="12" cy="13" r="4"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  home:'<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9 22V12h6v10"/>'
};
function ic(name, size, cls){
  return '<svg viewBox="0 0 24 24" ' + (size ? 'width="' + size + '" height="' + size + '" ' : '') +
    'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ' +
    (cls ? 'class="' + cls + '" ' : '') + 'aria-hidden="true">' + (IC[name] || '') + '</svg>';
}

/* ---------- formatting ---------- */
const NF = new Intl.NumberFormat('en-IN');
function inr(n){ return '₹' + NF.format(Math.round(n)); }
function inrShort(n){
  if (n >= 100000) return '₹' + (n/100000).toFixed(1).replace(/\.0$/,'') + 'L';
  if (n >= 1000)  return '₹' + (n/1000).toFixed(1).replace(/\.0$/,'') + 'k';
  return '₹' + n;
}
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function todayISO(offset){
  const d = new Date(); d.setDate(d.getDate() + (offset || 0));
  return d.toISOString().slice(0,10);
}
function prettyDate(iso){
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { day:'numeric', month:'short', weekday:'short' });
}

/* ---------- persistent state ---------- */
const LS_KEY = 'ss_state_v1';
const state = Object.assign({
  favs: [],
  user: null,          // { name, email, phone, city }
  bookings: [],
  myListings: [],
  profile: { name:'', email:'', phone:'', city:'New Delhi', promos:true, bookingUpdates:true, hostTips:false },
  searchDate: '',
  searchCat: 'parking'
}, (()=>{ try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch(e){ return {}; } })());
function save(){
  try { localStorage.setItem(LS_KEY, JSON.stringify({
    favs:state.favs, user:state.user, bookings:state.bookings,
    myListings:state.myListings, profile:state.profile
  })); } catch(e){}
}

/* ---------- toasts ---------- */
function toast(title, sub, type){
  type = type || 'success';
  const wrap = $('#toastWrap');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.innerHTML = '<div class="t-ic">' + ic(type === 'success' ? 'checkC' : type === 'warn' ? 'warn' : 'info') + '</div>' +
    '<div style="min-width:0"><b>' + title + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div>' +
    '<button class="t-x" aria-label="Dismiss">' + ic('x', 14) + '</button>';
  wrap.appendChild(el);
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 320); };
  el.querySelector('.t-x').addEventListener('click', kill);
  setTimeout(kill, 4600);
}

/* ---------- modal engine ---------- */
let lastFocus = null;
function openModal(inner, cls, label){
  closeModal();
  lastFocus = document.activeElement;
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.id = 'ovRoot';
  ov.setAttribute('role','dialog');
  ov.setAttribute('aria-modal','true');
  ov.setAttribute('aria-label', label || 'Dialog');
  ov.innerHTML =
    '<button class="ov-close" aria-label="Close dialog">' + ic('x', 20) + '</button>' +
    '<div class="modal ' + (cls || '') + '">' + inner + '</div>';
  $('#modalRoot').appendChild(ov);
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => ov.classList.add('open'));
  ov.addEventListener('click', e => { if (e.target === ov) closeModal(); });
  ov.querySelector('.ov-close').addEventListener('click', closeModal);
  const f = ov.querySelector('input,select,textarea,button:not(.ov-close)');
  if (f) setTimeout(() => f.focus({ preventScroll:true }), 380);
  return ov;
}
function closeModal(){
  const ov = $('#ovRoot');
  if (ov){
    ov.classList.remove('open');
    setTimeout(() => ov.remove(), 280);
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll:true }); } catch(e){}
  }
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape'){ closeModal(); $('#mobileMenu').classList.remove('open'); }
});

/* ---------- router ---------- */
const ROUTES = { '#/':'home', '#/dashboard':'dashboard' };
function currentRoute(){ return ROUTES[location.hash] || 'home'; }
function showView(route){
  const home = $('#viewHome'), dash = $('#viewDashboard');
  if (route === 'dashboard'){
    home.hidden = true; dash.hidden = false;
    dash.classList.remove('page-fade'); void dash.offsetWidth; dash.classList.add('page-fade');
    if (window.Dash) window.Dash.render();
    window.scrollTo({ top:0, behavior:'instant' in window ? 'instant' : 'auto' });
  } else {
    dash.hidden = true; home.hidden = false;
  }
  syncNav();
}
function goto(route){
  if (location.hash === route) showView(currentRoute());
  else location.hash = route;
}
window.addEventListener('hashchange', () => showView(currentRoute()));

/* scroll links (work from any route) */
function scrollToSection(id){
  if (currentRoute() !== 'home'){
    if (location.hash === '#/') showView('home');
    else location.hash = '#/';
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior:'smooth', block:'start' });
    }, 90);
  } else {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior:'smooth', block:'start' });
  }
}
function scrollToMarket(cat){
  if (cat && window.Market) Market.setCat(cat);
  scrollToSection('marketplace');
}
document.addEventListener('click', e => {
  const auth = e.target.closest('[data-auth]');
  if (auth){ e.preventDefault(); openAuth(); return; }
  const t = e.target.closest('[data-toast]');
  if (t){ e.preventDefault(); toast('Prototype note', t.dataset.toast, 'info'); return; }
  const lg = e.target.closest('[data-legal]');
  if (lg){ e.preventDefault(); openLegal(lg.dataset.legal); return; }
  const rt = e.target.closest('[data-route]');
  if (rt){ e.preventDefault(); $('#mobileMenu').classList.remove('open'); goto(rt.dataset.route); return; }
  const sc = e.target.closest('[data-scroll]');
  if (sc){
    e.preventDefault();
    $('#mobileMenu').classList.remove('open');
    if (sc.dataset.cat) Market && Market.setCat(sc.dataset.cat);
    scrollToSection(sc.dataset.scroll);
    return;
  }
  const hm = e.target.closest('#hamburger');
  if (hm){
    const mm = $('#mobileMenu');
    mm.classList.add('open');
    mm.setAttribute('aria-hidden','false');
    return;
  }
  if (e.target.closest('#mmClose')) $('#mobileMenu').classList.remove('open');
});

/* ---------- nav scroll state ---------- */
function syncNav(){
  const nav = $('#nav');
  const onDarkHero = currentRoute() === 'home' && window.scrollY < 40;
  nav.classList.toggle('scrolled', !onDarkHero);
  const login = $('.nav-cta .login'), chip = $('#userChip');
  if (state.user){
    login.hidden = true;
    chip.hidden = false;
    const ini = state.user.name.split(' ').map(w => w[0]).slice(0,2).join('').toUpperCase();
    chip.innerHTML = '<span class="avatar">' + ini + '</span>' + state.user.name.split(' ')[0] + ' · Dashboard';
  } else {
    login.hidden = false; chip.hidden = true;
  }
}
window.addEventListener('scroll', () => {
  const nav = $('#nav');
  nav.classList.toggle('scrolled', !(currentRoute() === 'home' && window.scrollY < 40));
}, { passive:true });

/* ---------- auth (demo) ---------- */
function openAuth(){
  const ov = openModal(
    '<div style="padding:clamp(24px,4vw,34px)">' +
      '<div style="text-align:center;margin-bottom:18px">' +
        '<div style="width:54px;height:54px;border-radius:16px;background:var(--lime-soft);color:#5c940d;display:inline-flex;align-items:center;justify-content:center;margin-bottom:12px">' + ic('key', 24) + '</div>' +
        '<h3 style="font-size:1.4rem">Welcome to SpaceShare</h3>' +
        '<p style="color:var(--muted);font-size:.88rem;font-weight:600;margin-top:4px">Park smarter in your neighbourhood.</p>' +
      '</div>' +
      '<div class="auth-tabs"><button class="on" data-tab="login">Login</button><button data-tab="signup">Sign up</button></div>' +
      '<form class="auth-body" id="authForm" novalidate>' +
        '<div class="field" id="afName" hidden><label>Full name <b class="req">*</b></label><input class="input" name="name" placeholder="e.g. Aarav Sharma"><span class="field-error">' + ic('warn',13) + 'Please enter your name</span></div>' +
        '<div class="field" id="afId"><label>Email or phone <b class="req">*</b></label><input class="input" name="id" placeholder="you@example.com · 98XXX XXXXX"><span class="field-error">' + ic('warn',13) + 'Enter a valid email or 10-digit phone</span></div>' +
        '<div class="field"><label>City</label><select class="select" name="city"><option>Delhi</option><option>Gurugram</option><option>Noida</option><option>Ghaziabad</option><option>Other (coming soon)</option></select></div>' +
        '<button class="btn btn-lime btn-block" type="submit">Continue <span class="demo-pill" style="margin-left:6px">Demo</span></button>' +
        '<p class="bk-demo-note">' + ic('info',14) + '<span>This is a design prototype — no real authentication. Any details create a local demo session stored only in your browser.</span></p>' +
      '</form>' +
    '</div>', 'narrow', 'Login');
  let mode = 'login';
  $$('.auth-tabs button', ov).forEach(b => b.addEventListener('click', () => {
    mode = b.dataset.tab;
    $$('.auth-tabs button', ov).forEach(x => x.classList.toggle('on', x === b));
    $('#afName', ov).hidden = mode === 'login';
  }));
  $('#authForm', ov).addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const id = String(fd.get('id') || '').trim();
    const name = String(fd.get('name') || '').trim();
    const okId = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id) || /^(\+91[\s-]?)?[6-9]\d{9}$/.test(id.replace(/\s/g,''));
    let bad = false;
    $('#afName', ov).classList.toggle('invalid', mode === 'signup' && !name);
    $('#afId', ov).classList.toggle('invalid', !okId);
    if (mode === 'signup' && !name) bad = true;
    if (!okId) bad = true;
    if (bad) return;
    state.user = {
      name: mode === 'signup' && name ? name : 'Aarav Sharma',
      email: id.includes('@') ? id : '',
      phone: id.includes('@') ? '' : id,
      city: fd.get('city')
    };
    save(); syncNav(); closeModal();
    toast('Welcome, ' + state.user.name.split(' ')[0] + '! (demo session)', 'You are signed in to this prototype on this device.');
  });
}

/* ---------- legal modals ---------- */
function openLegal(kind){
  const privacy = '<h3 style="font-size:1.3rem;margin-bottom:12px">Privacy Policy (prototype)</h3>' +
    '<p style="font-size:.9rem;color:var(--muted);line-height:1.7">SpaceShare handles only the data needed to match drivers with spaces: your name, contact details, society, listings and bookings. This prototype stores everything <b>locally in your browser</b> and never transmits it. At launch you will be able to view, export or delete your data from Profile Settings, and we will publish the full policy governing payment processors, verification partners and retention periods.</p>' +
    '<p style="font-size:.9rem;color:var(--muted);line-height:1.7;margin-top:10px">We never sell personal data, and hosts only see the guest details required to hand over a parking bay — a name, a car number and a time slot.</p>';
  const terms = '<h3 style="font-size:1.3rem;margin-bottom:12px">Terms &amp; Conditions (prototype)</h3>' +
    '<p style="font-size:.9rem;color:var(--muted);line-height:1.7">By using SpaceShare you agree to list or book only spaces you own or are authorised to share, honour confirmed bookings, and keep listings accurate. Hosts set their own prices; SpaceShare adds a transparent service fee shown before checkout. Bookings can be cancelled within the free window shown on each booking. This prototype is for demonstration: bookings and payments are simulated and no obligations are created.</p>' +
    '<p style="font-size:.9rem;color:var(--muted);line-height:1.7;margin-top:10px">Community rules apply: respect your neighbours, follow society rules, and report issues from any booking. Full terms will be published before launch.</p>';
  openModal('<div style="padding:clamp(24px,4vw,32px)">' + (kind === 'privacy' ? privacy : terms) +
    '<button class="btn btn-dark btn-block" style="margin-top:18px" onclick="closeModal()">Got it</button></div>', 'mid', 'Legal');
}

/* ---------- reveal + counters ---------- */
const revObs = new IntersectionObserver(entries => {
  entries.forEach(en => { if (en.isIntersecting){ en.target.classList.add('in'); revObs.unobserve(en.target); } });
}, { threshold:.12 });
function watchReveals(root){ $$('.reveal:not(.in)', root || document).forEach(el => revObs.observe(el)); }

const cntObs = new IntersectionObserver(entries => {
  entries.forEach(en => {
    if (!en.isIntersecting) return;
    cntObs.unobserve(en.target);
    const el = en.target, target = parseFloat(el.dataset.count);
    const pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
    const fmt = el.dataset.format === 'inr' ? v => NF.format(Math.round(v)) : v => NF.format(Math.round(v));
    const t0 = performance.now(), dur = 1400;
    (function tick(t){
      const p = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = pre + fmt(target * eased) + suf;
      if (p < 1) requestAnimationFrame(tick);
    })(t0);
  });
}, { threshold:.5 });
function watchCounters(root){ $$('.num[data-count]', root || document).forEach(el => cntObs.observe(el)); }

/* ---------- FAQ ---------- */
$('#faqWrap').addEventListener('click', e => {
  const q = e.target.closest('.faq-q');
  if (!q) return;
  const item = q.parentElement, open = item.classList.contains('open');
  $$('.faq-item.open', $('#faqWrap')).forEach(x => { x.classList.remove('open'); $('.faq-a', x).style.maxHeight = '0px'; $('.faq-q', x).setAttribute('aria-expanded','false'); });
  if (!open){
    item.classList.add('open');
    const a = $('.faq-a', item);
    a.style.maxHeight = a.scrollHeight + 'px';
    q.setAttribute('aria-expanded','true');
  }
});

/* ---------- How It Works tabs ---------- */
const HIW = {
  renters: [
    { n:'01', icon:'compass', title:'Discover nearby spaces', tag:'Smart discovery',
      text:'Search by society, area or landmark and instantly see verified parking bays and private EV chargers around you — filtered by price, availability and distance. No circling, no guesswork.' },
    { n:'02', icon:'cal', title:'Book your preferred time slot', tag:'Instant booking',
      text:'Pick a date and an open slot on the host&rsquo;s live calendar, confirm the itemised price, and get a booking reference with entry instructions. Change plans? Reschedule in a tap.' },
    { n:'03', icon:'shield', title:'Park or charge with confidence', tag:'Verified hosts',
      text:'Arrive to a reserved bay with clear access notes from a rated, verified host. Charge on a neighbour&rsquo;s wallbox, review the experience, and never wonder where you&rsquo;ll park again.' }
  ],
  hosts: [
    { n:'01', icon:'park', title:'List your unused space', tag:'Under 5 minutes',
      text:'Describe your bay or charger, upload a photo and publish — covered or open, wallbox or DC fast. Your listing stays inside your residential community network unless you widen it.' },
    { n:'02', icon:'settings', title:'Set pricing and availability', tag:'You&rsquo;re in control',
      text:'Choose hourly, daily or monthly rates, mark the hours you share, and block dates you need. Host-side controls keep your own car&rsquo;s spot reserved whenever you want it.' },
    { n:'03', icon:'trend', title:'Earn from your unused asset', tag:'Transparent payouts',
      text:'Guests book and pay through SpaceShare; you track every rupee with a clear commission breakdown in your dashboard. An idle bay becomes steady, passive income.' }
  ]
};
function renderHIW(kind){
  const wrap = $('#hiwSteps');
  wrap.innerHTML = '<div class="hiw-steps">' + HIW[kind].map((s,i) =>
    '<div class="hiw-step" style="animation-delay:' + i*0.08 + 's">' +
      '<span class="hs-num">' + s.n + '</span>' +
      '<div class="hs-ic">' + ic(s.icon, 24) + '</div>' +
      '<h4>' + s.title + '</h4><p>' + s.text + '</p>' +
      '<span class="badge badge-soft hs-tag">' + s.tag + '</span>' +
    '</div>').join('') + '</div>';
  if (kind === 'renters'){
    // connector line between steps on desktop
    wrap.querySelector('.hiw-steps').style.position = 'relative';
    const line = document.createElement('div');
    line.className = 'hiw-connector';
    wrap.querySelector('.hiw-steps').prepend(line);
  }
}
$('#hiwSeg').addEventListener('click', e => {
  const b = e.target.closest('button[data-val]');
  if (!b) return;
  $$('#hiwSeg button').forEach(x => x.classList.toggle('on', x === b));
  renderHIW(b.dataset.val);
});

/* ---------- hero search ---------- */
if ($('#heroSearch')) {
$('#heroSearch').addEventListener('submit', e => {
  e.preventDefault();
  const loc = $('#spLoc').value.trim();
  const cat = $('#spCat button.on').dataset.val;
  const date = $('#spDate').value;
  state.searchDate = date;
  state.searchCat = cat;
  save();
  Market.setCat(cat === 'parking' ? 'parking' : 'ev');
  if (loc){
    const match = ['Dwarka, New Delhi','Rohini, New Delhi','Sector 62, Noida','Indirapuram, Ghaziabad','Gurugram']
      .find(l => l.toLowerCase().includes(loc.toLowerCase()) || loc.toLowerCase().includes(l.split(',')[0].toLowerCase()));
    Market.setLoc(match || 'all');
    Market.setQ(match ? '' : loc);
  } else { Market.setLoc('all'); Market.setQ(''); }
  scrollToSection('marketplace');
  const n = Market.apply().length;
  toast(loc ? 'Showing ' + n + (cat === 'ev' ? ' chargers' : ' parking spaces') + ' near ' + (match || loc) : 'Showing all live spaces',
    date ? 'Availability pre-filtered for ' + prettyDate(date) + ' (sample data)' : 'Sample data · Delhi NCR', 'info');
});
$('#spDate').min = todayISO();
$('#spCat').addEventListener('click', e => {
  const b = e.target.closest('button[data-val]');
  if (!b) return;
  $$('#spCat button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
});

}
/* image load fallback → gradient media */
document.addEventListener('error', e => {
  const t = e.target;
  if (t && t.tagName === 'IMG'){ t.style.visibility = 'hidden'; }
}, true);
/* ============================================================
   SpaceShare — marketplace: data, filters, cards, map, listing modal
   ============================================================ */
'use strict';

/* ===== js/marketplace.js ===== */
const SS = window.SS_IMG || {};

const LISTINGS = [
  {
    id:'p1',timing:'24 × 7 access', type:'parking', title:'Covered Basement Parking — Tower B',
    society:'Palm Greens Society', area:'Dwarka, New Delhi', dist:0.8,
    priceH:50, priceD:350, priceM:4200, rating:4.9, reviews:128, verified:true,
    instant:true, availNow:true, weekend:true, h24:true, mapX:22, mapY:66,
    host:{ name:'Meera Kapoor', since:2023, resp:'95% response' },
    img:SS.p1, gallery:[SS.p1, SS.g2, SS.p3],
    desc:'Allotted covered bay in a clean, well-lit basement with 24×7 security and CCTV. Dedicated lift access to Tower B. Ideal for daily office-hour parking or a monthly arrangement — the bay is free while my car is at work.',
    chips:['CCTV','Well-lit','Guarded entry','EV convertible'],
    specs:[['Parking type','Covered basement'],['Vehicle type','Sedan / SUV'],['Dimensions','5.5 × 2.5 m'],['Access','Key fob + Lift B']],
    reviewsIdx:0
  },
  {
    id:'e1',timing:'6 AM – 11 PM', type:'ev', title:'Tata Power EZ 7.4 kW Home Wallbox',
    society:'Palm Greens Society', area:'Dwarka, New Delhi', dist:0.8,
    priceH:12, priceD:0, priceM:0, priceNum:12, estKwh:7, rating:4.8, reviews:86, verified:true,
    instant:true, availNow:true, weekend:true, h24:false, mapX:27, mapY:71,
    host:{ name:'Meera Kapoor', since:2023, resp:'95% response' },
    img:SS.e1, gallery:[SS.e1, SS.e2, SS.e3],
    desc:'Private 7.4 kW AC wallbox installed in my covered bay. Type 2 socket, dedicated 32A line with MCB protection. Book by the session and top up overnight or between errands — I only share the hours my own car is out.',
    chips:['Type 2','AC 7.4 kW','Dedicated line','Covered bay'],
    specs:[['Charger brand','Tata Power EZ'],['Connector','Type 2 (AC)'],['Charging speed','7.4 kW'],['Pricing','₹12 / kWh']],
    reviewsIdx:1
  },
  {
    id:'p2',timing:'5 AM – 11 PM', type:'parking', title:'Open Stilt Parking — Near Metro Gate 3',
    society:'Shivam Residency', area:'Rohini, New Delhi', dist:1.6,
    priceH:40, priceD:280, priceM:3200, rating:4.7, reviews:94, verified:true,
    instant:true, availNow:false, weekend:true, h24:false, mapX:38, mapY:18,
    host:{ name:'Sunil Verma', since:2024, resp:'88% response' },
    img:SS.p2, gallery:[SS.p2, SS.p4, SS.g2],
    desc:'Convenient open stilt bay two minutes from the Metro gate — perfect for daily commuters who drive to the station. Well-ventilated, society-guarded, and free after 7 PM every day.',
    chips:['2 min to Metro','Guarded','Visitor-friendly'],
    specs:[['Parking type','Open stilt'],['Vehicle type','Hatchback / Sedan'],['Dimensions','5.0 × 2.4 m'],['Access','Gate pass at entry']],
    reviewsIdx:2
  },
  {
    id:'e2',timing:'24 × 7', type:'ev', title:'Statiq 60 kW DC Fast Charger',
    society:'ATS Victory Lane', area:'Sector 62, Noida', dist:3.2,
    priceH:22, priceD:0, priceM:0, priceNum:22, estKwh:24, rating:4.9, reviews:143, verified:true,
    instant:true, availNow:true, weekend:true, h24:true, mapX:70, mapY:46,
    host:{ name:'Nikhil Bansal', since:2023, resp:'97% response' },
    img:SS.e2, gallery:[SS.e2, SS.e3, SS.e1],
    desc:'One of the few private DC fast chargers in the sector — 60 kW CCS2 in my ground-floor bay. Most cars take 20% to 80% in about 40 minutes. Perfect for a top-up while you work from home or grab lunch nearby.',
    chips:['CCS2','DC 60 kW','~40 min to 80%','Ground floor'],
    specs:[['Charger brand','Statiq'],['Connector','CCS2 (DC)'],['Charging speed','60 kW'],['Pricing','₹22 / kWh']],
    reviewsIdx:3
  },
  {
    id:'p3',timing:'24 × 7 access', type:'parking', title:'Covered Pod Parking — 5 min to Sector 62 Metro',
    society:'Green Valley Apartments', area:'Sector 62, Noida', dist:2.1,
    priceH:60, priceD:420, priceM:5400, rating:4.8, reviews:112, verified:true,
    instant:false, availNow:true, weekend:true, h24:true, mapX:64, mapY:54,
    host:{ name:'Priya Nair', since:2022, resp:'92% response' },
    img:SS.p3, gallery:[SS.p3, SS.p1, SS.p4],
    desc:'Sheltered podium-level bay with column-free access and EV-ready wiring. Society has 24×7 security desk. Popular with metro commuters and visitors to the tech park across the road.',
    chips:['CCTV','Covered','Lift access','Popular'],
    specs:[['Parking type','Covered pod'],['Vehicle type','Sedan / SUV'],['Dimensions','5.4 × 2.5 m'],['Access','Society gate + P1']],
    reviewsIdx:0
  },
  {
    id:'p4',timing:'6 AM – 10 PM', type:'parking', title:'Gated Open Bay — Family Society',
    society:'Vaishali Heights', area:'Indirapuram, Ghaziabad', dist:4.5,
    priceH:45, priceD:300, priceM:3600, rating:4.6, reviews:67, verified:false,
    instant:true, availNow:true, weekend:false, h24:false, mapX:78, mapY:34,
    host:{ name:'Arun Gupta', since:2024, resp:'83% response' },
    img:SS.p4, gallery:[SS.p4, SS.p2, SS.g2],
    desc:'Simple, honest open bay inside a gated family society. Daytime hours on weekdays, any time on weekends. Visitors welcome with advance booking — guard will have your name at the gate.',
    chips:['Gated society','Daytime','Budget pick'],
    specs:[['Parking type','Open, gated'],['Vehicle type','Any car'],['Dimensions','5.0 × 2.5 m'],['Access','Name at gate']],
    reviewsIdx:1
  },
  {
    id:'p5',timing:'24 × 7 · instant', type:'parking', title:'Premium Covered Bay — Cyber City Side',
    society:'Vatika City Central', area:'Gurugram', dist:12.4,
    priceH:80, priceD:550, priceM:6800, rating:5.0, reviews:156, verified:true,
    instant:true, availNow:false, weekend:true, h24:true, mapX:44, mapY:88,
    host:{ name:'Kavya Reddy', since:2022, resp:'98% response' },
    img:SS.g1, gallery:[SS.g1, SS.p1, SS.p3],
    desc:'Flagship listing: wide covered bay on P1 with wash-bay access, EV point provision and concierge handover for guests. Minutes from Cyber Hub — the closest thing to your own reserved spot in Gurugram.',
    chips:['Superhost','Covered P1','Wash area','Concierge'],
    specs:[['Parking type','Premium covered'],['Vehicle type','Sedan / SUV'],['Dimensions','5.8 × 2.6 m'],['Access','App QR at boom barrier']],
    reviewsIdx:2
  },
  {
    id:'e3',timing:'6 AM – 11 PM', type:'ev', title:'Exicom 11 kW AC Charger + Covered Bay',
    society:'Emerald Hills', area:'Gurugram', dist:10.8,
    priceH:14, priceD:0, priceM:0, priceNum:14, estKwh:12, rating:4.7, reviews:71, verified:true,
    instant:false, availNow:true, weekend:true, h24:false, mapX:52, mapY:81,
    host:{ name:'Rohan Mehta', since:2023, resp:'90% response' },
    img:SS.e3, gallery:[SS.e3, SS.e1, SS.e2],
    desc:'11 kW three-phase wallbox bundled with a covered bay — park and charge in the same slot. Great for longer sessions; most cars fill in 4–6 hours. Slots from 6 AM to 11 PM, charging cable included.',
    chips:['Type 2','AC 11 kW','Cable included','Covered'],
    specs:[['Charger brand','Exicom Harmony'],['Connector','Type 2 (AC)'],['Charging speed','11 kW'],['Pricing','₹14 / kWh']],
    reviewsIdx:3
  },
  {
    id:'e4',timing:'8 PM – 8 AM', type:'ev', title:'Exicom 7.4 kW Wallbox — Overnight Special',
    society:'Niho Scottish Royal', area:'Indirapuram, Ghaziabad', dist:5.1,
    priceH:11, priceD:0, priceM:0, priceNum:11, estKwh:7, rating:4.6, reviews:52, verified:false,
    instant:true, availNow:true, weekend:true, h24:false, mapX:73, mapY:27,
    host:{ name:'Divya Saxena', since:2024, resp:'86% response' },
    img:SS.e1, gallery:[SS.e1, SS.e3, SS.e2],
    desc:'Budget-friendly overnight charging in my stilt bay — plug in at 9 PM, unplug at 7 AM. Ideal for daily commuters who want to start every morning at 100%. Sweet spot for smaller-battery cars.',
    chips:['Type 2','AC 7.4 kW','Overnight','Budget'],
    specs:[['Charger brand','Exicom'],['Connector','Type 2 (AC)'],['Charging speed','7.4 kW'],['Pricing','₹11 / kWh']],
    reviewsIdx:1
  }
];

const REVIEW_POOL = [
  [ { n:'Arjun S.', when:'Mar 2026', r:5, t:'Bay was exactly as described — clean, lit, and the fob access worked first try. Host shared clear instructions the night before.' },
    { n:'Sneha T.', when:'Feb 2026', r:5, t:'Been booking monthly for my office commute. Zero clashes in three months, and Meera is quick to respond. Feels like my own second bay.' } ],
  [ { n:'Vikram J.', when:'Feb 2026', r:5, t:'Charged my Nexon EV overnight at ₹12/unit — cheaper than the public station and the cable was ready when I arrived. Seamless.' },
    { n:'Ritu B.', when:'Jan 2026', r:4, t:'Slight wait as the host moved her car, but the rate and convenience are unbeatable. Will book again.' } ],
  [ { n:'Karan M.', when:'Mar 2026', r:5, t:'Two minutes from the Metro gate as promised. Guard knew my name, no haggling, ₹40 an hour well spent.' },
    { n:'Pooja D.', when:'Feb 2026', r:4, t:'Open bay so the car warms up in summer, but for the price and location I am not complaining.' } ],
  [ { n:'Aditya R.', when:'Mar 2026', r:5, t:'DC fast charging at home prices! Added 40% in 35 minutes while I finished a call. This is what NCR needed.' },
    { n:'Farah K.', when:'Feb 2026', r:5, t:'The app showed the connector type correctly (CCS2) and the session metered exactly as quoted. Trustworthy setup.' } ]
];

/* ---------- module state ---------- */
const mk = { q:'', cat:'all', loc:'all', price:'all', avail:'any', sort:'reco', view:'map', loading:false, selected:null };

function hashStr(s){
  let h = 0;
  for (let i = 0; i < s.length; i++){ h = (h * 31 + s.charCodeAt(i)) | 0; }
  return Math.abs(h);
}
function getListing(id){ return LISTINGS.find(l => l.id === id); }

function applyFilters(){
  let arr = LISTINGS.slice();
  if (mk.cat !== 'all') arr = arr.filter(l => l.type === mk.cat);
  if (mk.loc !== 'all') arr = arr.filter(l => l.area === mk.loc);
  if (mk.q){
    const q = mk.q.toLowerCase();
    arr = arr.filter(l => (l.title + ' ' + l.society + ' ' + l.area).toLowerCase().includes(q));
  }
  if (mk.price !== 'all'){
    arr = arr.filter(l => {
      const p = l.priceNum || l.priceH;
      if (mk.price === 'u50') return l.type === 'ev' ? p < 15 : p < 50;
      if (mk.price === '50-100') return l.type === 'ev' ? p >= 15 && p <= 22 : p >= 50 && p <= 100;
      return l.type === 'ev' ? p > 22 : p > 100;
    });
  }
  if (mk.avail === 'now') arr = arr.filter(l => l.availNow);
  if (mk.avail === 'weekend') arr = arr.filter(l => l.weekend);
  if (mk.avail === '24x7') arr = arr.filter(l => l.h24);
  switch (mk.sort){
    case 'price_asc': arr.sort((a,b) => (a.priceNum || a.priceH) - (b.priceNum || b.priceH)); break;
    case 'price_desc': arr.sort((a,b) => (b.priceNum || b.priceH) - (a.priceNum || a.priceH)); break;
    case 'dist': arr.sort((a,b) => a.dist - b.dist); break;
    case 'rating': arr.sort((a,b) => b.rating - a.rating); break;
    default: arr.sort((a,b) => (b.rating * Math.log(b.reviews + 2)) - (a.rating * Math.log(a.reviews + 2)));
  }
  return arr;
}

/* ---------- card ---------- */
function priceLabel(l){
  if (l.type === 'ev') return { big: inr(l.priceNum), small:'per kWh' };
  return { big: inr(l.priceH), small:'per hour' };
}
function heartCls(id){ return state.favs.includes(id) ? ' heart-btn active' : ' heart-btn'; }

function cardHTML(l, i){
  const pl = priceLabel(l);
  const chips = l.chips.slice(0,3).map(c => '<span class="chip">' + c + '</span>').join('');
  const specOne = l.type === 'ev'
    ? l.specs[1][1] + ' · ' + l.specs[2][1]
    : l.specs[0][1] + ' · ' + l.specs[1][1];
  return '' +
  '<article class="l-card" style="animation-delay:' + Math.min(i * 0.06, .4) + 's" data-listing="' + l.id + '">' +
    '<div class="l-media">' +
      '<img src="' + l.img + '" alt="' + l.title + '" loading="lazy">' +
      '<div class="l-top">' +
        '<span class="l-type ' + (l.type === 'ev' ? 'ev' : 'park') + '">' + ic(l.type === 'ev' ? 'bolt' : 'park', 14) +
          (l.type === 'ev' ? 'EV Charging' : 'Parking') + '</span>' +
        '<button class="' + heartCls(l.id).trim() + '" data-fav="' + l.id + '" aria-label="Save listing">' + ic('heart', 18) + '</button>' +
      '</div>' +
      (l.verified ? '<span class="badge badge-glass l-verified">' + ic('shield',13) + 'Verified host</span>' : '') +
      '<div class="l-price"><b class="num">' + pl.big + '</b><span>' + pl.small + '</span></div>' +
    '</div>' +
    '<div class="l-body">' +
      '<h3 class="l-title">' + l.title + '</h3>' +
      '<span class="l-loc">' + ic('pin', 14) + l.society + ' · ' + l.area + '</span>' +
      '<div class="l-meta">' +
        '<span class="rating">' + ic('star') + l.rating.toFixed(1) + '</span>' +
        '<span class="dot-sep"></span><span>' + l.reviews + ' reviews</span>' +
        '<span class="dot-sep"></span><span>' + l.dist + ' km away</span>' +
      '</div>' +
      '<span style="font-size:.82rem;font-weight:700;color:var(--muted)">' + specOne + '</span>' +
      '<span class="l-timing">' + ic('clock',13) + (l.timing || 'Hours flexible') + '</span>' +
      '<div class="l-specs">' + chips + '</div>' +
      '<div class="l-foot">' +
        '<div class="l-host"><span class="avatar">' + l.host.name.split(' ').map(w=>w[0]).slice(0,2).join('') + '</span>' +
          '<div><b>' + l.host.name + '</b><span>' + ic('checkC',12) + ' ' + l.host.resp + '</span></div></div>' +
        '<button class="l-view" data-view="' + l.id + '">View details ' + ic('arrowR',15) + '</button>' +
      '</div>' +
    '</div>' +
  '</article>';
}

/* ---------- map ---------- */
function mapSVG(arr){
  const markers = arr.map(l => {
    const sel = mk.selected === l.id;
    const pl = priceLabel(l);
    const col = l.type === 'ev' ? '#4F9D9A' : '#FFFCF5';
    return '<g class="map-marker' + (sel ? ' selected' : '') + '" transform="translate(' + l.mapX * 8 + ',' + l.mapY * 5 + ')" data-marker="' + l.id + '" tabindex="0" role="button" aria-label="' + l.title + '">' +
      '<path class="mm-pin" d="M0-26c-8.3 0-15 6.7-15 15 0 10.5 15 26 15 26s15-15.5 15-26c0-8.3-6.7-15-15-15z" fill="' + (sel ? '#4F9D9A' : col) + '" stroke="rgba(31,61,43,.85)" stroke-width="2"/>' +
      (l.type === 'ev'
        ? '<path d="M2.4-24.6-3.4-16.2h4.2l-1.6 5.4 5.8-8.2h-4.4l1.4-5.6z" fill="#1F3D2B" transform="translate(0,-6) scale(.72)" stroke="none"/>'
        : '<rect x="-6" y="-26" width="12" height="10" rx="2" fill="#1F3D2B" stroke="none"/><path d="M-3-16v-6.5a3 3 0 0 1 6 0V-16" stroke="#4F9D9A" stroke-width="2" fill="none" stroke-linecap="round"/>') +
      '<g transform="translate(0,-48)"><rect x="-30" y="-14" width="60" height="22" rx="11" fill="#1F3D2B" opacity=".9"/>' +
      '<text x="0" y="1" text-anchor="middle" font-size="12" font-weight="800" fill="' + col + '" font-family="Manrope,sans-serif">' + pl.big + (l.type==='ev'?'/kWh':'/hr') + '</text></g>' +
    '</g>';
  }).join('');
  return '<svg viewBox="0 0 800 520" preserveAspectRatio="xMidYMid slice" aria-label="Illustrative map of Delhi NCR listings">' +
    '<rect width="800" height="520" fill="#0B1524"/>' +
    '<g stroke="rgba(255,255,255,.05)" stroke-width="1">' +
      Array.from({length:16},(_,i)=>'<line x1="'+(i*50)+'" y1="0" x2="'+(i*50)+'" y2="520"/>').join('') +
      Array.from({length:11},(_,i)=>'<line x1="0" y1="'+(i*50)+'" x2="800" y2="'+(i*50)+'"/>').join('') +
    '</g>' +
    '<ellipse cx="400" cy="260" rx="210" ry="150" fill="none" stroke="rgba(139,92,246,.18)" stroke-width="14"/>' +
    '<ellipse cx="400" cy="260" rx="210" ry="150" fill="none" stroke="rgba(139,92,246,.4)" stroke-width="1.5" stroke-dasharray="6 10"/>' +
    '<path d="M60 470 C 180 420, 260 380, 400 260 S 640 120, 760 60" stroke="rgba(91,231,196,.35)" stroke-width="10" fill="none" stroke-linecap="round"/>' +
    '<path d="M100 80 C 220 160, 300 220, 400 260 S 560 360, 700 470" stroke="rgba(255,255,255,.14)" stroke-width="8" fill="none" stroke-linecap="round"/>' +
    '<text x="52" y="36" font-size="15" font-weight="800" fill="rgba(255,255,255,.85)" font-family="Manrope,sans-serif">Delhi NCR · illustrative map</text>' +
    '<text x="330" y="112" font-size="12" fill="rgba(255,255,255,.55)" font-family="Manrope,sans-serif" font-weight="700">ROHINI</text>' +
    '<text x="96" y="368" font-size="12" fill="rgba(255,255,255,.55)" font-family="Manrope,sans-serif" font-weight="700">DWARKA</text>' +
    '<text x="600" y="300" font-size="12" fill="rgba(255,255,255,.55)" font-family="Manrope,sans-serif" font-weight="700">NOIDA · SECTOR 62</text>' +
    '<text x="620" y="180" font-size="12" fill="rgba(255,255,255,.55)" font-family="Manrope,sans-serif" font-weight="700">GHAZIABAD</text>' +
    '<text x="270" y="468" font-size="12" fill="rgba(255,255,255,.55)" font-family="Manrope,sans-serif" font-weight="700">GURUGRAM</text>' +
    markers + '</svg>';
}
function sideCard(l){
  const pl = priceLabel(l);
  return '<button class="ms-card' + (mk.selected === l.id ? ' on' : '') + '" data-ms="' + l.id + '">' +
    '<img src="' + l.img + '" alt="" loading="lazy">' +
    '<div style="min-width:0"><b>' + l.title + '</b>' +
    '<span class="ms-meta">' + ic('pin',12) + ' ' + l.area + ' · ' + l.dist + ' km</span>' +
    '<span class="ms-meta">' + ic('star',12) + ' ' + l.rating.toFixed(1) + ' (' + l.reviews + ')</span></div>' +
    '<div class="ms-price"><b class="num">' + pl.big + '</b><span>' + pl.small + '</span></div>' +
  '</button>';
}
const AREA_LL = {'Dwarka, New Delhi':[28.5921,77.0460],'Rohini, New Delhi':[28.7041,77.1025],'Sector 62, Noida':[28.6270,77.3649],'Indirapuram, Ghaziabad':[28.6460,77.3690],'Gurugram':[28.4595,77.0266]};
function listingLL(l){ const b = AREA_LL[l.area] || [28.6139,77.2090]; let k = 0; for (const ch of l.id) k = (k * 31 + ch.charCodeAt(0)) % 997; return [b[0] + ((k % 41) - 20) * 0.0007, b[1] + (((k >> 2) % 41) - 20) * 0.0007]; }
let splitMap = null, splitMarkers = {}, splitArr = [], lastHover = null;
function popupHTML(l){
  const pl = priceLabel(l);
  return '<div class="mk-pop"><img src="' + l.img + '" alt=""><div><b>' + l.title + '</b><span>' + l.area + ' · ' + l.dist + ' km</span><span>★ ' + l.rating.toFixed(1) + ' · ' + pl.big + ' ' + pl.small + '</span>' +
    '<button class="l-view" data-view="' + l.id + '">View details</button></div></div>';
}
function renderMap(arr){
  return '<div class="split"><div class="split-list">' + arr.map(sideCard).join('') + '</div>' +
    '<div class="split-map"><div id="mkMap"></div><span class="split-hint">Hover a listing to find it on the map · click a pin for details</span></div></div>';
}
function highlight(id, scroll){
  $$('.split-list .ms-card').forEach(c => c.classList.toggle('on', c.dataset.ms === id));
  Object.keys(splitMarkers).forEach(k => {
    const el = splitMarkers[k].getElement(); if (el && el.firstChild) el.firstChild.classList.toggle('sel', k === id);
    splitMarkers[k].setZIndexOffset(k === id ? 1000 : 0);
  });
  if (scroll){ const c = $('.split-list [data-ms="' + id + '"]'); if (c) c.scrollIntoView({ behavior:'smooth', block:'nearest' }); }
}
function initSplit(arr){
  splitArr = arr;
  if (splitMap){ try { splitMap.remove(); } catch(e){} splitMap = null; }
  splitMarkers = {};
  const el = $('#mkMap'); if (!el) return;
  if (typeof L === 'undefined' || !window.ssTiles){
    el.innerHTML = '<div class="split-fallback">Loading map…</div>';
    window.addEventListener('load', () => { if (mk.view === 'map' && $('#mkMap')) initSplit(splitArr); }, { once:true });
    return;
  }
  const m = L.map(el, { zoomControl:false, scrollWheelZoom:false }).setView([28.62, 77.2], 10);
  L.control.zoom({ position:'topright' }).addTo(m);
  window.ssTiles(m);
  m.on('click', () => m.scrollWheelZoom.enable());
  el.addEventListener('mouseleave', () => m.scrollWheelZoom.disable());
  const pts = [];
  arr.forEach(l => {
    const ll = listingLL(l), pl = priceLabel(l); pts.push(ll);
    const icon = L.divIcon({ className:'', iconSize:[64,34], iconAnchor:[32,34], popupAnchor:[0,-32],
      html:'<div class="mk-pin ' + l.type + (mk.selected === l.id ? ' sel' : '') + '">' + pl.big + (l.type === 'ev' ? '/kWh' : '/hr') + '</div>' });
    const mkr = L.marker(ll, { icon }).addTo(m).bindPopup(popupHTML(l), { minWidth:230 });
    mkr.on('click', () => { mk.selected = l.id; highlight(l.id, true); });
    splitMarkers[l.id] = mkr;
  });
  if (pts.length) m.fitBounds(L.latLngBounds(pts), { padding:[44,44], maxZoom:13 });
  splitMap = m;
  if ('ResizeObserver' in window) new ResizeObserver(() => m.invalidateSize()).observe(el);
  setTimeout(() => m.invalidateSize(), 250);
}
document.addEventListener('mouseover', e => {
  const c = e.target.closest && e.target.closest('.split-list [data-ms]');
  if (!c){ return; }
  const id = c.dataset.ms; if (id === lastHover || !splitMap) return;
  lastHover = id; highlight(id, false);
  const mkr = splitMarkers[id]; if (mkr) splitMap.panTo(mkr.getLatLng(), { animate:true, duration:.5 });
});
document.addEventListener('mouseout', e => { if (e.target.closest && e.target.closest('.split-list')) lastHover = lastHover; });
/* ---------- main render ---------- */
function renderResults(){
  const root = $('#mkContent');
  const arr = applyFilters();
  const catWord = mk.cat === 'ev' ? ' EV chargers' : mk.cat === 'parking' ? ' parking spaces' : ' spaces';
  $('#mkCount').innerHTML = arr.length ? '<b>' + arr.length + '</b>' + catWord + ' available · sample data, Delhi NCR' : '';
  if (mk.loading){
    root.innerHTML = '<div class="cards-grid">' + Array.from({length:6}, () =>
      '<div class="skel"><div class="sk-media shimmer"></div><div class="sk-body"><div class="sk-line shimmer"></div><div class="sk-line w60 shimmer"></div><div class="sk-line w40 shimmer" style="margin-top:14px"></div></div></div>'
    ).join('') + '</div>';
    return;
  }
  if (!arr.length){
    root.innerHTML = '<div class="empty">' +
      '<div class="empty-ic">' + ic('search', 32) + '</div>' +
      '<h3>No spaces match your filters</h3>' +
      '<p>Try a different locality, widen the price range, or switch category — new spaces are listed by residents every week.</p>' +
      '<button class="btn btn-dark btn-sm" id="mkEmptyReset">Reset all filters</button></div>';
    return;
  }
  root.innerHTML = mk.view === 'map' ? renderMap(arr)
    : '<div class="cards-grid">' + arr.map(cardHTML).join('') + '</div>';
  if (mk.view === 'map') initSplit(arr);
}

/* ---------- events ---------- */
let loadTimer = null;
function refresh(withSkeleton){
  if (withSkeleton){
    mk.loading = true; renderResults();
    clearTimeout(loadTimer);
    loadTimer = setTimeout(() => { mk.loading = false; renderResults(); }, 480);
  } else renderResults();
}
function setCat(c){ mk.cat = c; syncFilterUI(); if (currentRoute() === 'home') refresh(true); }
function setLoc(l){ mk.loc = l; syncFilterUI(); }
function setQ(q){ mk.q = q; syncFilterUI(); }

function syncFilterUI(){
  $$('#mkCat button').forEach(b => b.classList.toggle('on', b.dataset.val === mk.cat));
  $('#mkLoc').value = mk.loc; $('#mkQ').value = mk.q;
  $('#mkPrice').value = mk.price; $('#mkAvail').value = mk.avail; $('#mkSort').value = mk.sort;
}
$('#mkFilters').addEventListener('submit', e => e.preventDefault());
$('#mkQ').addEventListener('input', e => { mk.q = e.target.value; refresh(true); });
$('#mkCat').addEventListener('click', e => {
  const b = e.target.closest('button[data-val]'); if (!b) return;
  mk.cat = b.dataset.val; syncFilterUI(); refresh(true);
});
['mkLoc','mkPrice','mkAvail','mkSort'].forEach(id => {
  $('#' + id).addEventListener('change', e => {
    mk[{ mkLoc:'loc', mkPrice:'price', mkAvail:'avail', mkSort:'sort' }[id]] = e.target.value;
    refresh(true);
  });
});
$('#mkReset').addEventListener('click', () => resetFilters());
$('#quickChips').addEventListener('click', e => {
  const c = e.target.closest('.chip'); if (!c) return;
  $$('#quickChips .chip').forEach(x => x.classList.remove('on'));
  c.classList.add('on');
  if (c.dataset.cat) mk.cat = c.dataset.cat;
  if (c.dataset.loc) mk.loc = c.dataset.loc;
  syncFilterUI(); refresh(true);
});
function resetFilters(){
  Object.assign(mk, { q:'', cat:'all', loc:'all', price:'all', avail:'any', sort:'reco' });
  syncFilterUI(); refresh(true);
  toast('Filters cleared', 'Showing all ' + LISTINGS.length + ' sample listings.', 'info');
}
document.addEventListener('click', e => {
  if (e.target.closest('#mkEmptyReset')) resetFilters();
  const fav = e.target.closest('[data-fav]');
  if (fav){
    e.preventDefault(); e.stopPropagation();
    const id = fav.dataset.fav;
    const i = state.favs.indexOf(id);
    if (i >= 0){ state.favs.splice(i,1); fav.classList.remove('active'); toast('Removed from saved', getListing(id).title, 'info'); }
    else { state.favs.push(id); fav.classList.add('active'); toast('Saved to your spaces', getListing(id).title + ' — find it in Saved Spaces.'); }
    save(); updateSavedBadge();
    return;
  }
  const vw = e.target.closest('[data-view]');
  if (vw){ e.preventDefault(); openListing(vw.dataset.view); return; }
  const mk2 = e.target.closest('[data-marker]');
  if (mk2){
    mk.selected = mk2.dataset.marker; renderResults();
    const card = $('[data-ms="' + mk.selected + '"]');
    if (card) card.scrollIntoView({ behavior:'smooth', block:'nearest' });
    return;
  }
  const ms = e.target.closest('[data-ms]');
  if (ms){ openListing(ms.dataset.ms); return; }
});
$('#viewGrid').addEventListener('click', () => {
  mk.view = 'grid';
  $('#viewGrid').classList.add('on'); $('#viewMap').classList.remove('on');
  $('#viewGrid').setAttribute('aria-selected','true'); $('#viewMap').setAttribute('aria-selected','false');
  refresh(false);
});
$('#viewMap').addEventListener('click', () => {
  mk.view = 'map';
  $('#viewMap').classList.add('on'); $('#viewGrid').classList.remove('on');
  $('#viewMap').setAttribute('aria-selected','true'); $('#viewGrid').setAttribute('aria-selected','false');
  refresh(false);
});
function updateSavedBadge(){
  const b = $('#savedBadge');
  if (b) b.textContent = state.favs.length;
}

window.Market = { setCat, setLoc, setQ, apply: applyFilters, renderResults, refresh, updateSavedBadge, getListing, LISTINGS };
/* ============================================================
   SpaceShare — listing detail modal + booking flow
   ============================================================ */
'use strict';
let bk = null; // per-modal booking state

/* ===== js/booking.js ===== */
function bookedSlotsFor(listingId, dateISO){
  return state.bookings.filter(b => b.listingId === listingId && b.date === dateISO && b.status !== 'cancelled').map(b => b.slot);
}
function isBookedDate(listingId, dateISO){
  return state.bookings.some(b => b.listingId === listingId && b.date === dateISO && b.status !== 'cancelled');
}
function slotsFor(l, dateISO){
  const h = hashStr(l.id + dateISO);
  if (l.type === 'parking'){
    const out = [];
    for (let s = 6; s < 24; s += 2){
      const label = String(s).padStart(2,'0') + ':00 – ' + String((s+2) % 24).padStart(2,'0') + ':00';
      out.push({ label, hours:2, ok: (h >> (s-6)) % 5 !== 0 });
    }
    return out;
  }
  const out = [];
  for (let s = 6; s < 23; s++){
    const label = String(s).padStart(2,'0') + ':00 – ' + String(s+1).padStart(2,'0') + ':00';
    out.push({ label, hours:1, kw:l.specs[2][1], ok: (h >> (s-6)) % 4 !== 0 });
  }
  return out;
}
function slotBase(l, slot){
  if (l.type === 'parking') return l.priceH * slot.hours;
  const kw = l.estKwh || 8;
  return kw * l.priceNum;
}
function feeOf(base){ return Math.round(base * 0.10); }

function calHTML(l, y, m){
  const first = new Date(y, m, 1);
  const start = first.getDay();
  const days = new Date(y, m + 1, 0).getDate();
  const today = new Date(); today.setHours(0,0,0,0);
  let cells = '';
  for (let d = 0; d < start; d++) cells += '<span></span>';
  for (let d = 1; d <= days; d++){
    const iso = y + '-' + String(m+1).padStart(2,'0') + '-' + String(d).padStart(2,'0');
    const dt = new Date(y, m, d);
    const past = dt < today;
    const booked = isBookedDate(l.id, iso);
    const cls = 'cal-day' + (past || booked ? (booked && !past ? ' booked' : '') : '') +
      (bk.date === iso ? ' sel' : '') + (dt.getTime() === today.getTime() ? ' today' : '');
    cells += '<button type="button" class="' + cls + '" data-date="' + iso + '"' +
      ((past || booked) ? ' disabled' : '') + '>' + d + '</button>';
  }
  return '<div class="cal-head"><b>' + first.toLocaleDateString('en-IN', { month:'long', year:'numeric' }) + '</b>' +
    '<div class="cal-nav">' +
      '<button type="button" data-calnav="-1"' + (bk.mOff <= 0 ? ' disabled style="opacity:.35"' : '') + '>' + ic('chevL',15) + '</button>' +
      '<button type="button" data-calnav="1"' + (bk.mOff >= 2 ? ' disabled style="opacity:.35"' : '') + '>' + ic('chevR',15) + '</button>' +
    '</div></div>' +
    '<div class="cal-grid">' + ['S','M','T','W','T','F','S'].map(d => '<span class="dow">' + d + '</span>').join('') + cells + '</div>' +
    '<p style="font-size:.7rem;color:var(--muted);font-weight:700;margin-top:8px;display:flex;align-items:center;gap:6px">' + ic('info',12) + 'Availability is illustrative sample data.</p>';
}

function summaryHTML(l){
  const slot = bk.slot ? slotsFor(l, bk.date).find(s => s.label === bk.slot) : null;
  const rows = [];
  let base = 0;
  if (slot && bk.date){
    base = slotBase(l, slot);
    if (l.type === 'parking'){
      rows.push(['Booking', prettyDate(bk.date)]);
      rows.push(['Time slot', slot.label + ' (' + slot.hours + ' hrs)']);
      rows.push([inr(l.priceH) + ' × ' + slot.hours + ' hrs', inr(base)]);
    } else {
      rows.push(['Session', prettyDate(bk.date) + ' · ' + slot.label]);
      rows.push(['Energy est.', (l.estKwh || 8) + ' kWh × ' + inr(l.priceNum) + '/kWh', ]);
      rows[1][1] = inr(base);
    }
    rows.push(['SpaceShare service fee (10%)', inr(feeOf(base))]);
  }
  const total = base ? base + feeOf(base) : 0;
  return '<div class="bk-summary">' +
    rows.map(r => '<div class="row"><span>' + r[0] + '</span><span class="num">' + r[1] + '</span></div>').join('') +
    '<div class="row total"><span>Total (demo)</span><b class="num">' + inr(total) + '</b></div></div>';
}

function bookingStepHTML(l){
  return '' +
  '<div class="bk-steps"><span class="on"></span><span></span><span></span></div>' +
  '<div class="bk-price"><b class="num">' + (l.type === 'ev' ? inr(l.priceNum) + '<span style="font-size:.9rem">/kWh</span>' : inr(l.priceH) + '<span style="font-size:.9rem">/hr</span>') + '</b>' +
    '<span>' + (l.type === 'parking' ? inr(l.priceD) + ' per day · ' + (l.priceM ? inr(l.priceM) + '/mo' : '') : 'session billing') + '</span></div>' +
  '<div class="field"><label>' + ic('cal',14) + 'Select date</label><div class="cal" id="bkCal">' + calHTML(l, bk.cy, bk.cm) + '</div></div>' +
  '<div class="field"><label>' + ic('clock',14) + 'Available time slots</label>' +
    '<div class="slots" id="bkSlots">' +
      (bk.date
        ? slotsFor(l, bk.date).map(s => '<button type="button" class="slot' + (bk.slot === s.label ? ' sel' : '') + '" data-slot="' + s.label + '"' + (s.ok ? '' : ' disabled') + '>' + s.label + '</button>').join('')
        : '<p style="grid-column:1/-1;font-size:.84rem;color:var(--muted);font-weight:600;padding:6px 2px">Pick a date to see open slots.</p>') +
    '</div></div>' +
  '<div id="bkSum">' + (bk.slot ? summaryHTML(l) : '') + '</div>' +
  '<button class="btn btn-lime btn-block btn-lg" id="bkNext"' + (bk.slot ? '' : ' disabled') + '>Reserve' + (bk.slot ? ' · ' + inr(slotBase(l, slotsFor(l, bk.date).find(s => s.label === bk.slot)) + feeOf(slotBase(l, slotsFor(l, bk.date).find(s => s.label === bk.slot)))) : '') + '</button>' +
  '<p class="bk-demo-note">' + ic('info',14) + '<span>Prototype booking — no payment gateway is connected and no real transaction takes place. Total updates live as you pick slots.</span></p>';
}

function openListing(id){
  const l = getListing(id);
  if (!l) return;
  bk = { date:'', slot:'', mOff:0, cy:new Date().getFullYear(), cm:new Date().getMonth(), step:1 };
  if (state.searchDate && state.searchDate >= todayISO()){ bk.date = state.searchDate; bk.mOff = Math.min(2, (new Date(state.searchDate+'T00:00:00') - new Date(new Date().setHours(0,0,0,0))) / 86400000 > 45 ? 1 : 0); }
  const reviews = REVIEW_POOL[l.reviewsIdx % REVIEW_POOL.length];
  const specs = l.specs.map(s => '<div class="spec"><span>' + s[0] + '</span><b>' + s[1] + '</b></div>').join('');
  const gal = l.gallery.filter(Boolean);
  const inFavs = state.favs.includes(l.id);
  const body = '' +
    '<div class="ld-grid">' +
      '<div class="ld-main">' +
        '<div class="ld-gallery">' +
          '<img class="ld-main-img" id="ldImg" src="' + gal[0] + '" alt="' + l.title + '">' +
          '<div class="ld-thumbs">' + gal.map((g,i) => '<button data-thumb="' + g + '" class="' + (i === 0 ? 'on' : '') + '"><img src="' + g + '" alt=""></button>').join('') + '</div>' +
        '</div>' +
        '<div class="ld-body">' +
          '<div class="ld-head"><div>' +
            '<h3>' + l.title + '</h3>' +
            '<span class="ld-loc">' + ic('pin',15) + l.society + ' · ' + l.area + ' · ' + l.dist + ' km away</span>' +
          '</div>' +
          '<span class="ld-rating">' + ic('star') + l.rating.toFixed(1) + '<span style="color:var(--muted);font-weight:600">(' + l.reviews + ')</span></span></div>' +
          '<div class="spec-grid">' + specs + '</div>' +
          '<div class="ld-block"><h4>' + ic('compass',17) + 'About this space</h4><p class="ld-desc">' + l.desc + '</p></div>' +
          '<div class="ld-block"><h4>' + ic('checkC',17) + 'Highlights</h4><div class="check-chips">' + l.chips.map(c => '<span class="chip on">' + ic('check',13) + c + '</span>').join('') + '</div></div>' +
          '<div class="host-card">' +
            '<span class="avatar lg">' + l.host.name.split(' ').map(w=>w[0]).slice(0,2).join('') + '</span>' +
            '<div class="hc-info"><b>Hosted by ' + l.host.name + '</b><span>Member since ' + l.host.since + ' · ' + l.host.resp + '</span></div>' +
            '<div class="hc-badges"><span class="badge badge-soft">' + ic('shield',12) + (l.verified ? 'ID verified' : 'New host') + '</span><span class="badge badge-muted">Demo profile</span></div>' +
          '</div>' +
          '<div class="ld-block"><h4>' + ic('star',17) + 'Reviews</h4>' +
            reviews.map(r => '<div class="review"><span class="avatar">' + r.n.split(' ').map(w=>w[0]).join('') + '</span>' +
              '<div class="rv-body"><b>' + r.n + '</b><span class="rv-meta">' + ic('star') + r.r + ' · ' + r.when + '</span><p>' + r.t + '</p></div></div>').join('') +
            '<span class="sample-note">' + ic('info',13) + 'Sample reviews shown for this prototype.</span></div>' +
        '</div>' +
      '</div>' +
      '<aside class="ld-rail" id="bkRail">' + bookingStepHTML(l) + '</aside>' +
    '</div>';
  openModal(body, '', l.title);
  const ov = $('#ovRoot');

  // gallery thumbs
  $$('.ld-thumbs button', ov).forEach(b => b.addEventListener('click', () => {
    $('#ldImg', ov).src = b.dataset.thumb;
    $$('.ld-thumbs button', ov).forEach(x => x.classList.toggle('on', x === b));
  }));

  // rail events (rebind after each re-render)
  bindRail(l, ov);
}
function bindRail(l, ov){
  const rail = $('#bkRail', ov);
  rail.addEventListener('click', e => {
    const nav = e.target.closest('[data-calnav]');
    if (nav){
      bk.mOff += parseInt(nav.dataset.calnav, 10);
      bk.mOff = Math.max(0, Math.min(2, bk.mOff));
      const base = new Date(); base.setDate(1);
      bk.cy = base.getFullYear(); bk.cm = base.getMonth() + bk.mOff;
      $('#bkCal', rail).innerHTML = calHTML(l, bk.cy, bk.cm);
      return;
    }
    const day = e.target.closest('[data-date]');
    if (day && !day.disabled){
      bk.date = day.dataset.date;
      bk.slot = '';
      $('#bkCal', rail).innerHTML = calHTML(l, bk.cy, bk.cm);
      $('#bkSlots', rail).innerHTML = slotsFor(l, bk.date).map(s =>
        '<button type="button" class="slot" data-slot="' + s.label + '"' + (s.ok ? '' : ' disabled') + '>' + s.label + '</button>').join('');
      $('#bkSum', rail).innerHTML = '';
      $('#bkNext', rail).disabled = true;
      $('#bkNext', rail).innerHTML = 'Reserve';
      return;
    }
    const sl = e.target.closest('[data-slot]');
    if (sl && !sl.disabled){
      bk.slot = sl.dataset.slot;
      $$('.slot', rail).forEach(x => x.classList.toggle('sel', x === sl));
      $('#bkSum', rail).innerHTML = summaryHTML(l);
      const s = slotsFor(l, bk.date).find(x => x.label === bk.slot);
      const total = slotBase(l, s) + feeOf(slotBase(l, s));
      const btn = $('#bkNext', rail);
      btn.disabled = false;
      btn.innerHTML = 'Reserve · ' + inr(total);
      return;
    }
    if (e.target.closest('#bkNext') && bk.date && bk.slot){ renderConfirm(l, rail); }
  });
}
function renderConfirm(l, rail){
  bk.step = 2;
  const s = slotsFor(l, bk.date).find(x => x.label === bk.slot);
  const total = slotBase(l, s) + feeOf(slotBase(l, s));
  rail.innerHTML =
    '<div class="bk-steps"><span class="on"></span><span class="on"></span><span></span></div>' +
    '<h3 style="font-size:1.25rem">Confirm your booking</h3>' +
    '<div class="confirm-list">' +
      '<div class="cl-row"><span>Space</span><b>' + l.title + '</b></div>' +
      '<div class="cl-row"><span>Host</span><b>' + l.host.name + ' (verified)</b></div>' +
      '<div class="cl-row"><span>Location</span><b>' + l.society + ', ' + l.area + '</b></div>' +
      '<div class="cl-row"><span>Date</span><b>' + prettyDate(bk.date) + '</b></div>' +
      '<div class="cl-row"><span>Time slot</span><b>' + bk.slot + '</b></div>' +
      (l.type === 'parking'
        ? '<div class="cl-row"><span>Duration</span><b>' + s.hours + ' hours</b></div>'
        : '<div class="cl-row"><span>Energy estimate</span><b>' + (l.estKwh || 8) + ' kWh</b></div>') +
      '<div class="cl-row"><span>Amount (demo)</span><b>' + inr(total) + ' incl. fees</b></div>' +
    '</div>' +
    '<p class="bk-demo-note">' + ic('info',14) + '<span>This is a prototype checkout. No payment gateway is connected — confirming only records a demo booking in your browser.</span></p>' +
    '<div style="display:flex;gap:10px;margin-top:6px">' +
      '<button class="btn btn-ghost" id="bkBack" style="flex:none">Back</button>' +
      '<button class="btn btn-lime btn-block" id="bkConfirm">Confirm booking (demo)</button>' +
    '</div>';
  rail.querySelector('.bk-steps').children[1].classList.add('on');
  $('#bkBack', rail).addEventListener('click', () => {
    rail.innerHTML = bookingStepHTML(l); bindRail(l, $('#ovRoot'));
  });
  $('#bkConfirm', rail).addEventListener('click', () => {
    const ref = 'SS-' + String(hashStr(l.id + bk.date + bk.slot)).slice(0,4) + '-' + String(Date.now()).slice(-4);
    state.bookings.unshift({
      id: ref, listingId: l.id, date: bk.date, slot: bk.slot,
      hours: l.type === 'parking' ? s.hours : 1,
      amount: total, status:'upcoming', createdAt: new Date().toISOString().slice(0,10)
    });
    save();
    updateSavedBadge();
    renderSuccess(l, rail, ref, total);
    toast('Booking confirmed (demo) 🎉', ref + ' · ' + prettyDate(bk.date) + ' at ' + l.society);
  });
}
function renderSuccess(l, rail, ref, total){
  rail.innerHTML =
    '<div class="success-wrap">' +
      '<div class="success-ic">' + ic('check', 42) + '</div>' +
      '<h3 style="font-size:1.3rem">You&rsquo;re booked!</h3>' +
      '<p style="color:var(--muted);font-size:.9rem;font-weight:600;max-width:280px;line-height:1.6">' + l.title + ' · ' + prettyDate(bk.date) + '<br>' + bk.slot + '</p>' +
      '<span class="ref-pill">' + ref + '</span>' +
      '<div class="confirm-list" style="width:100%"><div class="cl-row"><span>Total (demo)</span><b>' + inr(total) + '</b></div><div class="cl-row"><span>Payment</span><b>Simulated — nothing charged</b></div></div>' +
      '<div style="display:flex;flex-direction:column;gap:10px;width:100%">' +
        '<button class="btn btn-dark btn-block" id="bkDash">View in Dashboard</button>' +
        '<button class="btn btn-ghost btn-block" id="bkDone">Done</button>' +
      '</div>' +
      '<p class="bk-demo-note">' + ic('info',14) + '<span>Entry instructions would appear here at launch. This booking exists only in this browser.</span></p>' +
    '</div>';
  $('#bkDash', rail).addEventListener('click', () => {
    closeModal();
    goto('#/dashboard');
    if (window.Dash) window.Dash.setTab('bookings');
  });
  $('#bkDone', rail).addEventListener('click', closeModal);
}
/* ============================================================
   SpaceShare — host: earnings calculator + listing wizard
   ============================================================ */
'use strict';

/* ---------- earnings calculator ---------- */
const calc = { type:'parking' };

/* ===== js/host.js ===== */
function calcUpdate(){
  const rate = +$('#calcRate').value, hrs = +$('#calcHours').value, days = +$('#calcDays').value;
  const isEv = calc.type === 'ev';
  const gross = rate * hrs * days * 52 / 12;
  const fee = gross * 0.10;
  $('#calcRateVal').textContent = (isEv ? '₹' + rate : '₹' + rate) + (isEv ? '/kWh' : '/hr');
  $('#calcHoursVal').textContent = hrs + (hrs === 1 ? ' hr' : ' hrs');
  $('#calcDaysVal').textContent = days + (days === 1 ? ' day' : ' days');
  $('#calcGross').textContent = inr(gross);
  $('#calcFee').textContent = inr(fee);
  $('#calcNet').textContent = inr(gross - fee);
  // slider fill
  [['calcRate',20,150],['calcHours',1,12],['calcDays',1,7]].forEach(([id,min,max]) => {
    const el = $('#' + id), p = ((el.value - min) / (max - min)) * 100;
    el.style.background = 'linear-gradient(90deg, var(--lime-strong) ' + p + '%, #E4EAF1 ' + p + '%)';
  });
}
['calcRate','calcHours','calcDays'].forEach(id => $('#' + id).addEventListener('input', calcUpdate));
$('#calcType').addEventListener('click', e => {
  const b = e.target.closest('button[data-val]'); if (!b) return;
  calc.type = b.dataset.val;
  $$('#calcType button').forEach(x => x.classList.toggle('on', x === b));
  const isEv = calc.type === 'ev';
  const r = $('#calcRate');
  r.min = isEv ? 8 : 20; r.max = isEv ? 25 : 150; r.step = isEv ? 1 : 5; r.value = isEv ? 12 : 50;
  $('#calcRateLbl').textContent = isEv ? 'Price per kWh' : 'Hourly rate';
  calcUpdate();
});
calcUpdate();

/* ---------- listing wizard ---------- */
const wz = { step:1, draft:{
  type:'', address:'', society:'', locality:'', city:'New Delhi',
  pcover:'Covered', vehicles:[], dims:'', access:'', avail:'24 × 7',
  brand:'Tata Power EZ', connector:'Type 2 (AC)', kw:'', priceUnit:'',
  priceH:'', priceD:'', priceM:'', priceKwh:'', priceSession:'', photos:[]
}};
const LOCALITIES = ['Dwarka, New Delhi','Rohini, New Delhi','Sector 62, Noida','Indirapuram, Ghaziabad','Gurugram'];

function wzErr(id){ return '<span class="field-error">' + ic('warn',13) + id + '</span>'; }
function inp(label, name, ph, req, hint){
  return '<div class="field" data-f="' + name + '"><label>' + label + (req ? ' <b class="req">*</b>' : '') + '</label>' +
    '<input class="input" name="' + name + '" placeholder="' + ph + '" value="' + (wz.draft[name] || '') + '">' +
    (hint ? '<span class="hint">' + hint + '</span>' : '') + wzErr('This field is required') + '</div>';
}
function sel(label, name, opts, req){
  return '<div class="field" data-f="' + name + '"><label>' + label + (req ? ' <b class="req">*</b>' : '') + '</label>' +
    '<select class="select" name="' + name + '">' + opts.map(o => '<option' + (wz.draft[name] === o ? ' selected' : '') + '>' + o + '</option>').join('') + '</select>' +
    wzErr('Please choose one') + '</div>';
}

const STEPS = [
  { t:'What are you listing?', h:'Choose one to tailor the rest of the flow. You can list both types separately later.' },
  { t:'Where is it located?', h:'Only the society and locality are shown publicly — your flat number stays private.' },
  { t:'Tell guests the details', h:'Accurate details mean fewer questions and better reviews.' },
  { t:'Set your pricing', h:'You can change prices anytime from your dashboard.' },
  { t:'Add photos', h:'Listings with clear photos get booked ~3× more (illustrative).' },
  { t:'Preview & publish', h:'One last look before your listing goes live (demo).' }
];

function wzBody(){
  const d = wz.draft;
  const ev = d.type === 'ev';
  switch (wz.step){
    case 1: return '<div class="type-pick">' +
      '<button type="button" class="type-card' + (d.type === 'parking' ? ' on' : '') + '" data-type="parking">' +
        ic('park', 30) + '<b>Parking Space</b><span>Covered or open bay — rent it hourly, daily or monthly</span></button>' +
      '<button type="button" class="type-card' + (d.type === 'ev' ? ' on' : '') + '" data-type="ev">' +
        ic('bolt', 30) + '<b>EV Charger</b><span>Private wallbox or fast charger — bill per kWh or per session</span></button>' +
      '</div>';
    case 2: return '<div style="display:flex;flex-direction:column;gap:14px">' +
      '<div class="form-row">' + inp('Society / building name','society','e.g. Palm Greens Society',true) +
        sel('Locality','locality',['Select locality'].concat(LOCALITIES).concat('Other'),true) + '</div>' +
      inp('Street address (kept private)','address','Tower & flat / bay number, street',true,'Shown to guests only after booking is confirmed.') +
      '<div class="form-row">' + inp('City','city','e.g. New Delhi',true) + '</div></div>';
    case 3: return ev
      ? '<div style="display:flex;flex-direction:column;gap:14px"><div class="form-row">' +
          sel('Charger brand','brand',['Tata Power EZ','Exicom Harmony','Statiq','Ather Grid','Delta','Other'],true) +
          sel('Connector type','connector',['Type 2 (AC)','CCS2 (DC)','Bharat AC 001','Bharat DC 001'],true) + '</div>' +
        '<div class="form-row">' + inp('Charging capacity (kW)','kw','e.g. 7.4',true) +
          inp('Available hours','avail','e.g. 6 AM – 11 PM',true) + '</div>' +
        inp('Access instructions','access','Where to park, cable location, whom to call on arrival',true) + '</div>'
      : '<div style="display:flex;flex-direction:column;gap:14px"><div class="form-row">' +
          sel('Parking type','pcover',['Covered','Open stilt','Podium','Garage'],true) +
          '<div class="field" data-f="vehicles"><label>Vehicle types <b class="req">*</b></label>' +
            '<div class="check-chips" id="wzVehicles">' + ['Hatchback','Sedan','SUV','Two-wheeler'].map(v =>
              '<span class="chip' + (d.vehicles.includes(v) ? ' on' : '') + '" data-v="' + v + '">' + v + '</span>').join('') +
            '</div>' + wzErr('Pick at least one vehicle type') + '</div>' +
        '</div>' +
        '<div class="form-row">' + inp('Dimensions (L × W)','dims','e.g. 5.0 × 2.4 m',true) +
          sel('Availability','avail',['24 × 7','Weekday daytimes','Weekends','Custom hours'],true) + '</div>' +
        '<div class="field" data-f="access"><label>Entry / access instructions <b class="req">*</b></label>' +
          '<textarea class="textarea" name="access" placeholder="Gate process, lift/pod location, fob or visitor pass details…">' + (d.access || '') + '</textarea>' +
          wzErr('Please describe how guests get in') + '</div></div>';
    case 4: return ev
      ? '<div style="display:flex;flex-direction:column;gap:14px"><div class="form-row">' +
          inp('Price per kWh (₹)','priceKwh','e.g. 12',true,'Market range: ₹10 – ₹22/kWh') +
          inp('Per-session flat fee (₹, optional)','priceSession','e.g. 99',false,'Skip to charge purely per unit') + '</div>' +
        '<p class="hint" style="color:var(--muted);font-weight:600">Guests are billed for actual energy used, metered per session. Example: 7.4 kWh × ₹12 ≈ ' + inr(89) + ' per session (illustrative).</p></div>'
      : '<div style="display:flex;flex-direction:column;gap:14px"><div class="form-row-3">' +
          inp('Hourly (₹)','priceH','e.g. 50',true) +
          inp('Daily (₹)','priceD','e.g. 350',true) +
          inp('Monthly (₹)','priceM','e.g. 4200',false,'Best for commuters') + '</div>' +
        '<p class="hint" style="color:var(--muted);font-weight:600">Suggested for ' + (wz.draft.locality || 'your locality') + ': ₹40 – ₹60/hr, ₹3,500 – ₹4,500/month (illustrative market band).</p></div>';
    case 5: return '<div class="photo-drop" id="wzDrop">' + ic('upload',30) +
        '<b>Click to upload photos</b><span>JPG or PNG · up to 5 photos · stored locally in this demo</span>' +
        '<input type="file" id="wzFile" accept="image/*" multiple hidden>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="wzSample" style="margin-top:6px">Use a sample photo instead</button></div>' +
      '<div class="photo-grid" id="wzPhotos"></div>' +
      '<span class="field-error" id="wzPhotoErr" style="display:none">' + ic('warn',13) + 'Add at least one photo (or use the sample)</span>';
    case 6: {
      const cover = d.photos[0] || SS.g2;
      const chips = ev ? [d.brand, d.connector, d.kw + ' kW'] : [d.pcover, (d.vehicles || []).join(' / '), d.dims];
      return '<div class="wz-preview">' +
        '<div class="l-card" style="animation:none;box-shadow:none">' +
          '<div class="l-media"><img src="' + cover + '" alt="Preview"><div class="l-top">' +
            '<span class="l-type ' + (ev ? 'ev' : 'park') + '">' + ic(ev ? 'bolt' : 'park', 14) + (ev ? 'EV Charging' : 'Parking') + '</span></div>' +
            '<div class="l-price"><b>' + (ev ? '₹' + (d.priceKwh || '—') : '₹' + (d.priceH || '—')) + '</b><span>' + (ev ? 'per kWh' : 'per hour') + '</span></div></div>' +
          '<div class="l-body"><h3 class="l-title">' + (d.society || 'Untitled listing') + '</h3>' +
            '<span class="l-loc">' + ic('pin',14) + (d.locality === 'Select locality' || !d.locality ? 'Locality' : d.locality) + '</span>' +
            '<div class="l-specs">' + chips.filter(Boolean).map(c => '<span class="chip">' + c + '</span>').join('') + '</div>' +
            '<div class="l-foot"><div class="l-host"><span class="avatar">' + (state.user ? state.user.name.split(' ').map(w=>w[0]).slice(0,2).join('') : 'ME') + '</span>' +
            '<div><b>' + (state.user ? state.user.name : 'You (demo host)') + '</b><span>' + ic('checkC',12) + ' ' + (d.avail || 'Available') + '</span></div></div>' +
            '<span class="badge badge-lime">Preview</span></div></div>' +
        '</div></div>' +
        '<ul style="font-size:.86rem;color:var(--muted);font-weight:600;line-height:2">' +
          '<li>' + ic('checkC',14) + ' Published as a <b>demo listing</b> — visible in your dashboard only.</li>' +
          '<li>' + ic('checkC',14) + ' Service fee shown to guests: 10% per booking.</li>' +
          '<li>' + ic('shield',14) + ' Verification is illustrated in this prototype, not live.</li>' +
        '</ul>';
    }
  }
  return '';
}

function renderWz(){
  const s = STEPS[wz.step - 1];
  $$('#wizard .wz-step').forEach(el => {
    const n = +el.dataset.step;
    el.classList.toggle('current', n === wz.step);
    el.classList.toggle('done', n < wz.step);
  });
  $('#wzBar').style.width = (wz.step / 6 * 100) + '%';
  $('#wzPct').textContent = 'Step ' + wz.step + ' of 6 · ' + Math.round(wz.step / 6 * 100) + '%';
  const main = $('#wzMain');
  main.innerHTML =
    '<h4>' + s.t + '</h4><p class="wz-hint">' + s.h + '</p>' +
    '<div class="wz-form" id="wzForm">' + wzBody() + '</div>' +
    '<div class="wz-nav">' +
      '<div class="wz-left">' + (wz.step > 1 && wz.step < 6 ? '<button type="button" class="btn btn-ghost" id="wzBack">Back</button>' : '') +
        (wz.step === 6 ? '<button type="button" class="btn btn-ghost" id="wzBack">Back</button>' : '') + '</div>' +
      (wz.step < 6 ? '<button type="button" class="btn btn-dark" id="wzNext">Continue ' + ic('arrowR',16) + '</button>'
                   : '<button type="button" class="btn btn-lime" id="wzPublish">' + ic('spark',16) + ' Publish listing</button>') +
    '</div>';
  bindWz(main);
  if (wz.step === 5) renderPhotoGrid();
  if (wz.step === 1 && wz.draft.type) {} // keep selection
}
function bindWz(main){
  const next = $('#wzNext', main), back = $('#wzBack', main);
  if (back) back.addEventListener('click', () => { wz.step = Math.max(1, wz.step - 1); renderWz(); });
  if (next) next.addEventListener('click', () => { if (validateStep()) { wz.step++; renderWz(); } });
  const pub = $('#wzPublish', main);
  if (pub) pub.addEventListener('click', () => { if (validateStep()) publishListing(); });

  if (wz.step === 1){
    $$('.type-card', main).forEach(c => c.addEventListener('click', () => {
      wz.draft.type = c.dataset.type; renderWz();
    }));
  }
  if (wz.step === 2 || wz.step === 3 || wz.step === 4){
    $$('#wzForm input, #wzForm select, #wzForm textarea', main).forEach(el =>
      ['input','change'].forEach(ev => el.addEventListener(ev, () => {
        wz.draft[el.name] = el.value;
        el.closest('.field') && el.closest('.field').classList.remove('invalid');
      })));
    if (wz.step === 3 && wz.draft.type !== 'ev'){
      $('#wzVehicles', main).addEventListener('click', e => {
        const c = e.target.closest('[data-v]'); if (!c) return;
        const v = c.dataset.v, i = wz.draft.vehicles.indexOf(v);
        if (i >= 0) wz.draft.vehicles.splice(i,1); else wz.draft.vehicles.push(v);
        c.classList.toggle('on');
      });
    }
    if (wz.step === 2){
      const loc = $('#wzForm select[name="locality"]', main);
      if (loc) loc.addEventListener('change', () => {
        wz.draft.city = loc.value === 'Other' ? wz.draft.city : (loc.value.split(', ')[1] || 'NCR');
        const city = $('#wzForm input[name="city"]', main);
        if (city && loc.value !== 'Other') city.value = wz.draft.city;
      });
    }
  }
  if (wz.step === 5){
    const drop = $('#wzDrop', main), file = $('#wzFile', main);
    drop.addEventListener('click', e => { if (!e.target.closest('#wzSample')) file.click(); });
    file.addEventListener('change', () => {
      Array.from(file.files).slice(0, 5 - wz.draft.photos.length).forEach(f => {
        const r = new FileReader();
        r.onload = () => { wz.draft.photos.push(r.result); renderPhotoGrid(); hidePhotoErr(); };
        r.readAsDataURL(f);
      });
      file.value = '';
    });
    $('#wzSample', main).addEventListener('click', e => {
      e.stopPropagation();
      const pool = [SS.p1, SS.p2, SS.p3, SS.p4, SS.g1, SS.e1, SS.e2, SS.e3].filter(Boolean);
      wz.draft.photos.push(pool[wz.draft.photos.length % pool.length]);
      renderPhotoGrid(); hidePhotoErr();
      toast('Sample photo added', 'Demo only — swap it with your own photos at launch.', 'info');
    });
  }
}
function hidePhotoErr(){ const el = $('#wzPhotoErr'); if (el) el.style.display = 'none'; }
function renderPhotoGrid(){
  const g = $('#wzPhotos'); if (!g) return;
  g.innerHTML = wz.draft.photos.map((p,i) =>
    '<div class="photo-thumb"><img src="' + p + '" alt="Photo ' + (i+1) + '">' +
    '<button type="button" data-rm="' + i + '" aria-label="Remove photo">' + ic('x',13) + '</button></div>').join('');
  $$('[data-rm]', g).forEach(b => b.addEventListener('click', () => {
    wz.draft.photos.splice(+b.dataset.rm, 1); renderPhotoGrid();
  }));
}
function validateStep(){
  const d = wz.draft;
  const mark = (name, bad) => {
    const f = $('#wzForm [data-f="' + name + '"]');
    if (f) f.classList.toggle('invalid', !!bad);
    return !bad;
  };
  let ok = true;
  if (wz.step === 1){
    ok = !!d.type;
    if (!ok) toast('Pick one to continue', 'Choose Parking Space or EV Charger.', 'warn');
  }
  if (wz.step === 2){
    ok = mark('society', !d.society.trim()) && ok;
    ok = mark('locality', !d.locality || d.locality === 'Select locality') && ok;
    ok = mark('address', !d.address.trim()) && ok;
    ok = mark('city', !d.city.trim()) && ok;
  }
  if (wz.step === 3){
    if (d.type === 'ev'){
      ok = mark('kw', !(+d.kw > 0)) && ok;
      ok = mark('avail', !d.avail.trim()) && ok;
      ok = mark('access', !d.access.trim()) && ok;
    } else {
      ok = mark('vehicles', !d.vehicles.length) && ok;
      ok = mark('dims', !d.dims.trim()) && ok;
      ok = mark('access', !d.access.trim()) && ok;
    }
  }
  if (wz.step === 4){
    if (d.type === 'ev'){
      ok = mark('priceKwh', !(+d.priceKwh > 0)) && ok;
    } else {
      ok = mark('priceH', !(+d.priceH > 0)) && ok;
      ok = mark('priceD', !(+d.priceD > 0)) && ok;
    }
  }
  if (wz.step === 5){
    ok = d.photos.length > 0;
    const el = $('#wzPhotoErr'); if (el) el.style.display = ok ? 'none' : 'flex';
  }
  if (wz.step === 6) ok = true;
  if (!ok && wz.step !== 1) toast('Almost there', 'Please complete the highlighted fields.', 'warn');
  return ok;
}
function publishListing(){
  const d = wz.draft, ev = d.type === 'ev';
  const listing = {
    id: 'u' + Date.now(), mine: true, type: d.type,
    title: (ev ? d.kw + ' kW ' + d.connector.split(' ')[0] + ' Charger — ' : d.pcover + ' Parking — ') + d.society,
    society: d.society, area: d.locality, dist: 0.4, status: 'Live (demo)',
    priceNum: ev ? +d.priceKwh : 0, priceH: +d.priceH || 0, priceD: +d.priceD || 0, priceM: +d.priceM || 0,
    priceKwh: ev ? +d.priceKwh : 0, priceSession: ev ? +d.priceSession || 0 : 0,
    rating: 0, reviews: 0, verified: false, instant: true, availNow: true, weekend: true, h24: d.avail === '24 × 7',
    host: { name: state.user ? state.user.name : 'You (demo)', since: 2026, resp:'New host' },
    img: d.photos[0], gallery: d.photos.slice(0,3),
    chips: ev ? [d.connector, d.kw + ' kW', d.brand] : [d.pcover].concat(d.vehicles.slice(0,2)),
    specs: ev
      ? [['Charger brand', d.brand], ['Connector', d.connector], ['Charging speed', d.kw + ' kW'], ['Pricing', '₹' + d.priceKwh + ' / kWh']]
      : [['Parking type', d.pcover], ['Vehicle type', d.vehicles.join(' / ') || 'Any car'], ['Dimensions', d.dims], ['Access', d.avail]],
    desc: d.access,
    earnings: ev ? 0 : Math.round((+d.priceH || 0) * 4 * 26)
  };
  state.myListings.unshift(listing);
  save();
  wz.step = 7;
  const main = $('#wzMain');
  main.innerHTML =
    '<div class="wz-success">' +
      '<div class="success-ic">' + ic('check', 42) + '</div>' +
      '<h4 style="font-size:1.5rem">Listing published (demo)</h4>' +
      '<p style="color:var(--muted);font-size:.92rem;font-weight:600;max-width:420px;line-height:1.6">' + listing.title + ' is now live in this prototype. It appears in <b>Dashboard → My Listings</b>; at launch it would go through a quick review before appearing in search.</p>' +
      '<div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;margin-top:8px">' +
        '<button class="btn btn-dark" id="wzDash">' + ic('layers',16) + ' View in dashboard</button>' +
        '<button class="btn btn-ghost" id="wzAgain">List another space</button>' +
      '</div>' +
      '<span class="sample-note">' + ic('info',13) + 'Demo listing — stored locally in your browser, not on a server.</span>' +
    '</div>';
  $('#wzDash').addEventListener('click', () => { goto('#/dashboard'); window.Dash.setTab('listings'); });
  $('#wzAgain').addEventListener('click', () => {
    wz.step = 1;
    wz.draft = { type:'', address:'', society:'', locality:'', city:'New Delhi', pcover:'Covered', vehicles:[], dims:'', access:'', avail:'24 × 7', brand:'Tata Power EZ', connector:'Type 2 (AC)', kw:'', priceUnit:'', priceH:'', priceD:'', priceM:'', priceKwh:'', priceSession:'', photos:[] };
    renderWz();
  });
  $$('#wizard .wz-step').forEach(el => el.classList.add('done'));
  $('#wzBar').style.width = '100%';
  $('#wzPct').textContent = 'Published (demo) · 100%';
  toast('Listing published 🎉', listing.title + ' (demo) — see Dashboard → My Listings.');
}
renderWz();
/* ============================================================
   SpaceShare — dashboard (demo data, local state)
   ============================================================ */
'use strict';

/* ===== js/dashboard.js ===== */
const SAMPLE_BOOKINGS = [
  { id:'SS-8841-2205', listingId:'p5', date:todayISO(2),  slot:'18:00 – 20:00', hours:2, amount:176,  status:'upcoming',  createdAt:'2026-11-20' },
  { id:'SS-3312-0947', listingId:'e2', date:todayISO(5),  slot:'10:00 – 11:00', hours:1, amount:290,  status:'upcoming',  createdAt:'2026-11-21' },
  { id:'SS-9034-1156', listingId:'p1', date:todayISO(-3), slot:'09:00 – 15:00', hours:6, amount:330,  status:'completed', createdAt:'2026-11-12' },
  { id:'SS-4471-6620', listingId:'p3', date:todayISO(-9), slot:'18:00 – 20:00', hours:2, amount:132,  status:'completed', createdAt:'2026-11-06' },
  { id:'SS-2210-7789', listingId:'e3', date:todayISO(-15),slot:'22:00 – 23:00', hours:1, amount:185,  status:'completed', createdAt:'2026-10-30' },
  { id:'SS-1194-3387', listingId:'p4', date:todayISO(-22),slot:'08:00 – 12:00', hours:4, amount:198,  status:'cancelled', createdAt:'2026-10-21' }
];
if (!state._seeded){
  state.bookings = state.bookings.concat(SAMPLE_BOOKINGS.filter(sb => !state.bookings.some(b => b.id === sb.id)));
  state._seeded = true;
  save();
}
const HOST_EARNINGS = [
  { m:'Jun', v:5200 }, { m:'Jul', v:6100 }, { m:'Aug', v:7300 },
  { m:'Sep', v:5900 }, { m:'Oct', v:8200 }, { m:'Nov', v:4680 }
];
const HOST_LISTING = { mine:true, demo:true, id:'p1', title:'Covered Basement Parking — Tower B', society:'Palm Greens Society', area:'Dwarka, New Delhi', status:'Live (demo)', img:SS.p1, earnings:8460, views:312, bookings:11 };

let dashTab = 'overview';
function dashName(){ return state.user ? state.user.name : 'Aarav Sharma'; }
function initialsOf(n){ return n.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase(); }

function bkRow(b, actions){
  const l = getListing(b.listingId) || HOST_LISTING;
  const d = new Date(b.date + 'T00:00:00');
  const pill = { upcoming:'<span class="status-pill status-upcoming">' + ic('clock',12) + 'Upcoming</span>',
    completed:'<span class="status-pill status-completed">' + ic('check',12) + 'Completed</span>',
    cancelled:'<span class="status-pill status-cancelled">' + ic('x',12) + 'Cancelled</span>' }[b.status];
  const acts = b.status === 'upcoming'
    ? '<button class="btn btn-ghost btn-sm" data-cancel="' + b.id + '">Cancel</button><button class="btn btn-dark btn-sm" data-rebook="' + b.listingId + '">View</button>'
    : b.status === 'completed'
      ? '<button class="btn btn-ghost btn-sm" data-rebook="' + b.listingId + '">Book again</button>'
      : '<button class="btn btn-ghost btn-sm" data-rebook="' + b.listingId + '">Find similar</button>';
  return '<div class="bk-row">' +
    '<div class="bk-date"><b>' + d.getDate() + '</b><span>' + MONTHS[d.getMonth()] + '</span></div>' +
    '<div class="bk-info"><b>' + l.title + '</b><span>' + ic('pin',12) + l.area + ' · ' + b.slot + ' · Ref ' + b.id + '</span></div>' +
    pill + '<span class="bk-amount num">' + inr(b.amount) + '</span>' +
    '<div class="bk-actions">' + acts + '</div>' +
  '</div>';
}
function statCard(icon, val, lbl, trend){
  return '<div class="stat-card"><div class="st-ic">' + ic(icon,20) + '</div>' +
    '<div class="st-val num">' + val + '</div><div class="st-lbl">' + lbl + '</div>' +
    (trend ? '<span class="st-trend">' + ic('trend',13) + trend + '</span>' : '') + '</div>';
}
function panel(title, body, link){
  return '<div class="dash-panel"><div class="dash-panel-head"><h3>' + title + '</h3>' +
    (link ? '<button class="dp-link" data-dashlink="' + link + '">View all ' + ic('arrowR',13) + '</button>' : '') +
    '</div>' + body + '</div>';
}
function earningsChart(){
  const max = Math.max.apply(null, HOST_EARNINGS.map(h => h.v)) * 1.15;
  const W = 560, H = 240, pad = 34, bw = 52, gap = (W - pad*2 - bw*HOST_EARNINGS.length) / (HOST_EARNINGS.length - 1);
  let bars = '';
  HOST_EARNINGS.forEach((h, i) => {
    const bh = Math.max(6, (h.v / max) * (H - pad - 40));
    const x = pad + i * (bw + gap), y = H - 40 - bh;
    bars += '<rect class="bar" x="' + x + '" y="' + y + '" width="' + bw + '" height="' + bh + '" rx="6"><title>' + h.m + ': ' + inr(h.v) + ' (sample)</title></rect>' +
      '<text x="' + (x + bw/2) + '" y="' + (y - 8) + '" text-anchor="middle" fill="#5A6B85" font-weight="800">' + inrShort(h.v) + '</text>' +
      '<text x="' + (x + bw/2) + '" y="' + (H - 16) + '" text-anchor="middle" fill="#93A0B5">' + h.m + '</text>';
  });
  return '<svg class="echart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Monthly host earnings, sample data">' +
    '<line x1="' + pad + '" y1="' + (H - 40) + '" x2="' + (W - pad/2) + '" y2="' + (H - 40) + '" stroke="#E2D8C6"/>' + bars + '</svg>';
}

function dashPanelHTML(tab){
  const upcoming = state.bookings.filter(b => b.status === 'upcoming').sort((a,b) => a.date < b.date ? -1 : 1);
  const past = state.bookings.filter(b => b.status !== 'upcoming').sort((a,b) => a.date < b.date ? 1 : -1);
  const hostTotal = HOST_EARNINGS.reduce((s,h) => s + h.v, 0);
  const activeListings = state.myListings.length + 1;
  switch (tab){
    case 'overview':
      return '<div class="stats-grid">' +
        statCard('cal', state.bookings.filter(b=>b.status!=='cancelled').length, 'Total bookings (demo)', '+2 this month') +
        statCard('trend', inr(hostTotal), 'Host earnings (sample)', '+14% vs last month') +
        statCard('layers', activeListings, 'Active listings', (state.myListings.length ? 'incl. your demo listing' : '1 sample + yours')) +
        statCard('heart', state.favs.length, 'Saved spaces', null) + '</div>' +
        panel('Upcoming bookings', upcoming.length
          ? upcoming.map(b => bkRow(b)).join('')
          : '<div class="empty" style="border:none;background:var(--bg)"><div class="empty-ic">' + ic('cal',30) + '</div><h3>Nothing booked yet</h3><p>Reserve a bay or charger and it will show up here with entry instructions.</p><button class="btn btn-dark btn-sm" data-goto-market>Browse spaces</button></div>', 'bookings') +
        panel('Recent activity', past.slice(0,2).map(b => bkRow(b)).join(''), 'bookings');
    case 'bookings':
      return panel('Upcoming bookings', upcoming.length ? upcoming.map(b => bkRow(b)).join('') :
        '<div class="empty" style="border:none;background:var(--bg)"><div class="empty-ic">' + ic('cal',30) + '</div><h3>No upcoming bookings</h3><p>Your next reservation will appear here with date, slot and entry instructions.</p><button class="btn btn-dark btn-sm" data-goto-market>Browse spaces</button></div>') +
        panel('Booking history', past.map(b => bkRow(b)).join(''));
    case 'saved': {
      const favListings = state.favs.map(getListing).filter(Boolean);
      return panel('Saved spaces', favListings.length
        ? '<div class="cards-grid" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">' + favListings.map(cardHTML).join('') + '</div>'
        : '<div class="empty" style="border:none;background:var(--bg)"><div class="empty-ic">' + ic('heart',30) + '</div><h3>No saved spaces yet</h3><p>Tap the heart on any listing to keep it here for later.</p><button class="btn btn-dark btn-sm" data-goto-market>Explore listings</button></div>');
    }
    case 'payments': {
      const rows = state.bookings.filter(b => b.status !== 'cancelled').map(b => {
        const l = getListing(b.listingId) || HOST_LISTING;
        return '<tr><td><b>' + b.id + '</b></td><td>' + l.title + '</td><td>' + prettyDate(b.date) + '</td><td>UPI (demo)</td><td class="num"><b>' + inr(b.amount) + '</b></td><td><span class="status-pill status-completed">' + (b.status === 'upcoming' ? 'Authorized (demo)' : 'Paid (demo)') + '</span></td></tr>';
      }).join('');
      return panel('Payment history',
        '<p class="bk-demo-note" style="margin-bottom:14px">' + ic('info',14) + '<span>Every payment below is simulated for the prototype — no gateway is connected and nothing was charged.</span></p>' +
        '<div class="table-scroll"><table class="dash-table"><thead><tr><th>Ref</th><th>Space</th><th>Date</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead><tbody>' + rows + '</tbody></table></div>');
    }
    case 'listings': {
      const rows = [HOST_LISTING].concat(state.myListings).map(l =>
        '<div class="listing-status-row"><img src="' + (l.img || SS.g2) + '" alt="">' +
        '<div class="ls-info"><b>' + l.title + '</b><span>' + l.area + ' · ' + (l.demo || l.status ? 'Host view' : '') + (l.earnings ? ' · earned ' + inr(l.earnings) + ' (sample)' : '') + '</span></div>' +
        '<span class="status-pill status-upcoming">' + ic('check',12) + (l.status || 'Live (demo)') + '</span>' +
        '<span class="num" style="font-weight:800">' + inr(l.earnings || 0) + '</span></div>').join('');
      return panel('My listings',
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:6px">' +
        '<span style="font-size:.84rem;color:var(--muted);font-weight:600">1 sample host listing + ' + state.myListings.length + ' created by you in this browser</span>' +
        '<button class="btn btn-dark btn-sm" data-goto-host>' + ic('park',15) + ' List another space</button></div>' + rows);
    }
    case 'earnings':
      return panel('Earnings overview',
        '<div class="stats-grid" style="margin-bottom:18px">' +
          statCard('trend', inr(hostTotal), 'Lifetime earnings (sample)', '+14% MoM') +
          statCard('wallet', inr(Math.round(hostTotal * 0.9)), 'After 10% platform fee (sample)', null) +
          statCard('cal', inr(HOST_EARNINGS[5].v), 'This month so far (sample)', 'Nov 2026') +
        '</div>' + earningsChart() +
        '<p class="bk-demo-note">' + ic('info',14) + '<span>Earnings chart shows illustrative sample data for one host listing — not actual payouts.</span></p>') +
        panel('Payout schedule (planned)',
          '<div class="table-scroll"><table class="dash-table"><thead><tr><th>Period</th><th>Bookings</th><th>Gross</th><th>Fee</th><th>Net payout</th><th>Status</th></tr></thead><tbody>' +
          HOST_EARNINGS.slice(-3).reverse().map(h =>
            '<tr><td><b>' + h.m + ' 2026</b></td><td>' + Math.round(h.v / 620) + '</td><td class="num">' + inr(h.v) + '</td><td class="num">−' + inr(h.v*0.1) + '</td><td class="num"><b>' + inr(h.v*0.9) + '</b></td><td><span class="status-pill status-completed">Settled (demo)</span></td></tr>').join('') +
          '</tbody></table></div>');
    case 'profile': {
      const p = state.profile, u = state.user || {};
      return panel('Profile settings',
        '<div class="profile-head"><span class="avatar lg">' + initialsOf(dashName()) + '</span>' +
          '<div><b style="font-size:1.05rem">' + dashName() + (state.user ? '' : ' <span class="badge badge-muted">demo session</span>') + '</b>' +
          '<span style="display:block;font-size:.82rem;color:var(--muted);font-weight:600">' + (u.email || 'aarav.sharma@demo.in') + ' · ' + (p.city || 'New Delhi') + '</span></div></div>' +
        '<form id="profileForm" novalidate style="display:flex;flex-direction:column;gap:14px">' +
          '<div class="form-row">' +
            '<div class="field" data-f="pname"><label>Full name</label><input class="input" name="pname" value="' + (p.name || dashName()) + '"><span class="field-error">' + ic('warn',13) + 'Name is required</span></div>' +
            '<div class="field" data-f="pemail"><label>Email</label><input class="input" name="pemail" value="' + (p.email || u.email || 'aarav.sharma@demo.in') + '"><span class="field-error">' + ic('warn',13) + 'Enter a valid email</span></div></div>' +
          '<div class="form-row">' +
            '<div class="field" data-f="pphone"><label>Phone</label><input class="input" name="pphone" value="' + (p.phone || u.phone || '98110 22334') + '"><span class="field-error">' + ic('warn',13) + 'Enter a 10-digit phone</span></div>' +
            '<div class="field"><label>City</label><select class="select" name="pcity">' + ['New Delhi','Gurugram','Noida','Ghaziabad','Other'].map(c => '<option' + (p.city === c ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></div></div>' +
          '<div style="display:flex;flex-direction:column;margin-top:4px">' +
            notifRow('promos', 'Promotions & new localities', 'Monthly digest of new listings near you') +
            notifRow('bookingUpdates', 'Booking updates', 'Confirmations, reminders and cancellations') +
            notifRow('hostTips', 'Host tips & pricing insights', 'Suggestions to improve your listing performance') + '</div>' +
          '<div style="display:flex;gap:12px;margin-top:8px"><button class="btn btn-dark" type="submit">Save changes</button>' +
          '<button class="btn btn-ghost" type="button" id="dashLogout2">Log out (demo)</button></div>' +
        '</form>');
    }
  }
  return '';
}
function notifRow(key, title, sub){
  return '<div class="notif-row"><div class="nr-info"><b>' + title + '</b><span>' + sub + '</span></div>' +
    '<label class="switch"><input type="checkbox" data-notif="' + key + '"' + (state.profile[key] ? ' checked' : '') + '><span class="track"></span></label></div>';
}

window.Dash = {
  setTab(t){ dashTab = t; this.render(); },
  render(){
    if (currentRoute() !== 'dashboard') return;
    $('#dashGreeting').textContent = (new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening') + ', ' + dashName().split(' ')[0];
    $('#dashDate').textContent = new Date().toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long', year:'numeric' }) + ' · Delhi NCR';
    updateSavedBadge();
    const main = $('#dashMain');
    main.innerHTML = dashPanelHTML(dashTab);
    main.classList.remove('page-fade'); void main.offsetWidth; main.classList.add('page-fade');
    watchCounters(main);
    // tab highlight
    $$('#dashSide button').forEach(b => b.classList.toggle('on', b.dataset.tab === dashTab));
    // events
    $('#profileForm') && $('#profileForm').addEventListener('submit', e => {
      e.preventDefault();
      const f = e.target;
      const name = f.pname.value.trim(), email = f.pemail.value.trim(), phone = f.pphone.value.trim();
      let ok = true;
      $('[data-f="pname"]', f).classList.toggle('invalid', !name);
      $('[data-f="pemail"]', f).classList.toggle('invalid', !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
      $('[data-f="pphone"]', f).classList.toggle('invalid', !/^(\+91[\s-]?)?[6-9]\d{9}$/.test(phone.replace(/\s/g,'')));
      ok = name && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && /^(\+91[\s-]?)?[6-9]\d{9}$/.test(phone.replace(/\s/g,''));
      if (!ok){ toast('Check your details', 'Please fix the highlighted fields.', 'warn'); return; }
      Object.assign(state.profile, { name, email, phone, city: f.pcity.value });
      if (state.user){ state.user.name = name; state.user.email = email; state.user.phone = phone; }
      save(); syncNav(); this.render();
      toast('Profile saved (demo)', 'Changes stored locally in this browser.');
    });
  }
};

$('#dashSide').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  dashTab = b.dataset.tab;
  window.Dash.render();
});
document.addEventListener('click', e => {
  const cl = e.target.closest('[data-cancel]');
  if (cl){
    const b = state.bookings.find(x => x.id === cl.dataset.cancel);
    if (b){ b.status = 'cancelled'; save(); window.Dash.render();
      toast('Booking cancelled (demo)', b.id + ' — refund would process in 3–5 days at launch.', 'info'); }
    return;
  }
  const rb = e.target.closest('[data-rebook]');
  if (rb){ openListing(rb.dataset.rebook); return; }
  if (e.target.closest('[data-goto-market]')){ scrollToMarket(); return; }
  if (e.target.closest('[data-goto-host]')){ scrollToSection('host'); return; }
  const dl = e.target.closest('[data-dashlink]');
  if (dl){ dashTab = dl.dataset.dashlink; window.Dash.render(); return; }
  if (e.target.closest('#dashLogout') || e.target.closest('#dashLogout2')){
    state.user = null; save(); syncNav(); goto('#/');
    toast('Logged out of demo session', 'Your local sample data stays on this device.', 'info');
    return;
  }
});
document.addEventListener('change', e => {
  const n = e.target.closest('[data-notif]');
  if (n){
    state.profile[n.dataset.notif] = n.checked; save();
    toast('Preference saved (demo)', n.checked ? 'You will receive these updates.' : 'These updates are muted.', 'info');
  }
});
/* ============================================================
   SpaceShare — boot
   ============================================================ */
'use strict';

/* ===== js/trip-planner.js ===== */
/* SpaceShare — interactive trip map (Leaflet + OSRM routing + Nominatim geocoding) */
(function(){
  window.ssTiles=function(m){
    var esri=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:18,attribution:'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, OpenStreetMap contributors'}).addTo(m),errs=0;
    esri.on('tileerror',function(){ if(++errs===4){ m.removeLayer(esri); L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; OpenStreetMap contributors, HOT'}).addTo(m); } });
  };
  var CITIES={
    'delhi':[28.6139,77.2090],'new delhi':[28.6139,77.2090],'gurugram':[28.4595,77.0266],'gurgaon':[28.4595,77.0266],'noida':[28.5355,77.3910],
    'ghaziabad':[28.6692,77.4538],'faridabad':[28.4089,77.3178],'manali':[32.2432,77.1892],'shimla':[31.1048,77.1734],'chandigarh':[30.7333,76.7794],
    'jaipur':[26.9124,75.7873],'agra':[27.1767,78.0081],'mathura':[27.4924,77.6737],'vrindavan':[27.5800,77.7000],'lucknow':[26.8467,80.9462],
    'dehradun':[30.3165,78.0322],'rishikesh':[30.0869,78.2676],'haridwar':[29.9457,78.1642],'mussoorie':[30.4598,78.0644],'nainital':[29.3919,79.4542],
    'jim corbett':[29.5300,78.7747],'amritsar':[31.6340,74.8723],'ludhiana':[30.9010,75.8573],'jalandhar':[31.3260,75.5762],'meerut':[28.9845,77.7064],
    'kanpur':[26.4499,80.3319],'varanasi':[25.3176,82.9739],'udaipur':[24.5854,73.7125],'jodhpur':[26.2389,73.0243],'ajmer':[26.4499,74.6399],
    'pushkar':[26.4897,74.5511],'bhopal':[23.2599,77.4126],'indore':[22.7196,75.8577],'ahmedabad':[23.0225,72.5714],'mumbai':[19.0760,72.8777],
    'pune':[18.5204,73.8567],'bengaluru':[12.9716,77.5946],'bangalore':[12.9716,77.5946],'hyderabad':[17.3850,78.4867],'chennai':[13.0827,80.2707],
    'kolkata':[22.5726,88.3639],'srinagar':[34.0837,74.7973],'leh':[34.1526,77.5771],'dharamshala':[32.2190,76.3234],'kasauli':[30.8980,76.9644],
    'kasol':[32.0100,77.3140],'chail':[30.9667,77.2000],'panipat':[29.3909,76.9635],'karnal':[29.6857,76.9905],'ambala':[30.3782,76.7767]
  };
  var cap=function(s){return s.replace(/\b\w/g,function(c){return c.toUpperCase();});};
  var state={map:null,route:null,flow:null,casing:null,markers:[],stops:[],car:null,raf:null,coords:[],cum:[],total:0,dist:0,time:0,approx:false,ready:false,busy:false,drawn:false};

  var CAR_SVG='<svg viewBox="4 20 22 17" fill="none"><path d="M5.5 34v-4.2c0-1.3.9-2.3 2.1-2.6l2.1-.6 2-2.6c.5-.7 1.3-1.1 2.1-1.1h4.2c.9 0 1.7.4 2.2 1.1l1.9 2.5c1.6.3 2.6 1.4 2.6 2.9V34a1 1 0 0 1-1 1H6.5a1 1 0 0 1-1-1Z" fill="#fff"/><path d="M12.6 26.2l1.3-1.8c.2-.3.5-.4.8-.4h2.9c.3 0 .6.1.8.4l1.4 1.8Z" fill="#1B6FD1"/><circle cx="10.2" cy="35" r="2.4" fill="#0E3F63" stroke="#fff" stroke-width="1.3"/><circle cx="20.4" cy="35" r="2.4" fill="#0E3F63" stroke="#fff" stroke-width="1.3"/></svg>';
  var BOLT_SVG='<svg viewBox="0 0 24 24" fill="#fff"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/></svg>';

  function $(id){return document.getElementById(id);}
  function reduced(){return window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;}
  function fmtTime(s){var h=Math.floor(s/3600),m=Math.round((s%3600)/60);if(m===60){h++;m=0;}return h?h+'h '+(m<10?'0':'')+m+'m':m+' min';}
  function hav(a,b){var R=6371,t=Math.PI/180,dLa=(b[0]-a[0])*t,dLo=(b[1]-a[1])*t;var x=Math.sin(dLa/2)*Math.sin(dLa/2)+Math.cos(a[0]*t)*Math.cos(b[0]*t)*Math.sin(dLo/2)*Math.sin(dLo/2);return 2*R*Math.asin(Math.sqrt(x));}
  function warn(t,m){try{toast(t,m,'warn');}catch(e){}}

  function fetchJSON(url,ms){
    var ctl=('AbortController' in window)?new AbortController():null,tm=null;
    if(ctl) tm=setTimeout(function(){ctl.abort();},ms||9000);
    return fetch(url,ctl?{signal:ctl.signal}:{}).then(function(r){clearTimeout(tm);if(!r.ok) throw new Error('http '+r.status);return r.json();});
  }

  async function geocode(q){
    var key=q.trim().toLowerCase().replace(/,?\s*india$/,'');
    if(CITIES[key]) return {lat:CITIES[key][0],lon:CITIES[key][1],name:cap(key)};
    try{
      var r=await fetchJSON('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q='+encodeURIComponent(q));
      if(r&&r[0]) return {lat:+r[0].lat,lon:+r[0].lon,name:(r[0].display_name||q).split(',')[0]};
    }catch(e){}
    return null;
  }

  async function getRoute(a,b){
    try{
      var u='https://router.project-osrm.org/route/v1/driving/'+a.lon+','+a.lat+';'+b.lon+','+b.lat+'?overview=full&geometries=geojson';
      var r=await fetchJSON(u,12000);
      if(r&&r.routes&&r.routes[0]){
        var rt=r.routes[0];
        return {coords:rt.geometry.coordinates.map(function(c){return [c[1],c[0]];}),dist:rt.distance/1000,time:rt.duration,approx:false};
      }
    }catch(e){}
    // fallback: straight line, estimated road distance
    var d=hav([a.lat,a.lon],[b.lat,b.lon]);
    var pts=[],n=60;
    for(var i=0;i<=n;i++){pts.push([a.lat+(b.lat-a.lat)*i/n,a.lon+(b.lon-a.lon)*i/n]);}
    return {coords:pts,dist:d*1.25,time:d*1.25/55*3600,approx:true};
  }

  function initMap(){
    if(state.ready||typeof L==='undefined'){return state.ready;}
    var el=$('ssTripMap'); if(!el) return false;
    var m=L.map(el,{zoomControl:false,scrollWheelZoom:false,attributionControl:true}).setView([27.8,77.6],6);
    L.control.zoom({position:'topright'}).addTo(m);
    window.ssTiles(m);
    // scroll-zoom only after clicking the map (so the page still scrolls normally)
    m.on('click',function(){m.scrollWheelZoom.enable();});
    el.addEventListener('mouseleave',function(){m.scrollWheelZoom.disable();});
    state.map=m;state.ready=true;
    if('ResizeObserver' in window) new ResizeObserver(function(){m.invalidateSize();}).observe(el);
    setTimeout(function(){m.invalidateSize();},300);
    return true;
  }

  function clearRoute(){
    var m=state.map; if(!m) return;
    cancelAnimationFrame(state.raf);
    [state.route,state.flow,state.casing,state.car].forEach(function(l){if(l) m.removeLayer(l);});
    state.markers.concat(state.stops).forEach(function(l){m.removeLayer(l);});
    state.route=state.flow=state.casing=state.car=null;state.markers=[];state.stops=[];
  }

  function pin(latlng,label,cls,title){
    var ic=L.divIcon({className:'',html:'<div class="ss-pin '+cls+'"><i></i><b>'+label+'</b></div>',iconSize:[34,34],iconAnchor:[17,34],popupAnchor:[0,-30]});
    return L.marker(latlng,{icon:ic,title:title}).addTo(state.map);
  }

  function buildCum(coords){
    var cum=[0];
    for(var i=1;i<coords.length;i++) cum.push(cum[i-1]+hav(coords[i-1],coords[i]));
    state.cum=cum;state.total=cum[cum.length-1]||1;
  }
  function pointAt(frac){
    var target=Math.max(0,Math.min(1,frac))*state.total,c=state.cum,lo=0,hi=c.length-1;
    while(lo<hi-1){var mid=(lo+hi)>>1;if(c[mid]<=target) lo=mid; else hi=mid;}
    var span=(c[hi]-c[lo])||1,t=(target-c[lo])/span,a=state.coords[lo],b=state.coords[hi];
    return {ll:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],west:b[1]<a[1]};
  }

  function drawRoute(a,b,r){
    return new Promise(function(resolve){
      var m=state.map;
      clearRoute();
      state.coords=r.coords;buildCum(r.coords);
      var startLL=[a.lat,a.lon],endLL=[b.lat,b.lon];
      state.casing=L.polyline([],{color:'#FFFFFF',weight:9,opacity:.95,lineCap:'round',lineJoin:'round'}).addTo(m);
      state.route=L.polyline([],{color:'#1B6FD1',weight:5,opacity:1,lineCap:'round',lineJoin:'round'}).addTo(m);
      state.flow=L.polyline([],{color:'#7CF0C3',weight:3,opacity:.95,lineCap:'round',className:'ss-route-flow'}).addTo(m);
      state.markers.push(pin(startLL,'A','start','Start').bindPopup('<b>Start</b><br>'+a.name));
      m.fitBounds(L.latLngBounds(r.coords),{padding:[50,70],animate:!reduced()});

      var N=r.coords.length,dur=reduced()?0:1500,t0=performance.now();
      function step(now){
        var p=dur?Math.min(1,(now-t0)/dur):1,eased=1-Math.pow(1-p,3),k=Math.max(2,Math.floor(N*eased));
        var seg=r.coords.slice(0,k);
        state.casing.setLatLngs(seg);state.route.setLatLngs(seg);state.flow.setLatLngs(seg);
        if(p<1) state.raf=requestAnimationFrame(step);
        else{
          state.markers.push(pin(endLL,'B','end','Destination').bindPopup('<b>Destination</b><br>'+b.name));
          startCar();resolve();
        }
      }
      state.raf=requestAnimationFrame(step);
    });
  }

  function startCar(){
    if(reduced()||!state.map) return;
    var ic=L.divIcon({className:'',html:'<div class="ss-car" id="ssCarEl">'+CAR_SVG+'</div>',iconSize:[40,40],iconAnchor:[20,20]});
    state.car=L.marker(state.coords[0],{icon:ic,interactive:false,zIndexOffset:900}).addTo(state.map);
    var dur=Math.max(7000,Math.min(16000,state.total*38)),t0=performance.now();
    function loop(now){
      var f=((now-t0)%(dur+1200))/dur; if(f>1) f=1;
      var p=pointAt(f);state.car.setLatLng(p.ll);
      var el=document.getElementById('ssCarEl'); if(el) el.classList.toggle('flip',p.west);
      state.raf=requestAnimationFrame(loop);
    }
    state.raf=requestAnimationFrame(loop);
  }

  function setStops(n){
    var m=state.map; if(!m||!state.coords.length) {var s=$('ssMiStops'); if(s) s.textContent=n; return;}
    state.stops.forEach(function(l){m.removeLayer(l);});state.stops=[];
    for(var i=0;i<n;i++){
      (function(i){
        var f=(i+1)/(n+1),p=pointAt(f),km=Math.round(state.dist*f);
        var ic=L.divIcon({className:'',html:'<div class="ss-stop" style="animation-delay:'+(i*.18)+'s">'+BOLT_SVG+'</div>',iconSize:[34,34],iconAnchor:[17,17],popupAnchor:[0,-18]});
        var mk=L.marker(p.ll,{icon:ic,title:'Suggested charging stop '+(i+1)}).addTo(m)
          .bindPopup('<b>Suggested charging stop '+(i+1)+'</b><br>About '+km+' km from start.<br><small>Spacing suggestion only &mdash; verify a compatible charger nearby before you leave.</small>');
        state.stops.push(mk);
      })(i);
    }
    var el=$('ssMiStops'); if(el) el.textContent=n;
  }

  function showInfo(r){
    $('ssMiDist').textContent=Math.round(r.dist)+' km'+(r.approx?'*':'');
    $('ssMiTime').textContent=fmtTime(r.time);
    $('ssMiStops').textContent='—';
    $('ssMapInfo').hidden=false;
    $('ssMapEmpty').classList.add('hide');
  }

  async function plan(){
    if(state.busy) return false;
    var fromQ=$('tripFrom').value.trim(),toQ=$('tripTo').value.trim();
    if(!fromQ||!toQ){warn('Add both places','Enter a start point and a destination.');return false;}
    state.busy=true;
    var btn=$('ssTripBtn'),mapEl=$('ssTripMap');
    btn.classList.add('busy');if(mapEl) mapEl.classList.add('is-loading');
    try{
      var a=await geocode(fromQ),b=await geocode(toQ);
      if(!a||!b){warn('Place not found','We couldn’t find '+(!a?'“'+fromQ+'”':'“'+toQ+'”')+'. Try a nearby city name.');return false;}
      var r=await getRoute(a,b);
      state.dist=r.dist;state.time=r.time;state.approx=r.approx;
      $('tripDistance').value=Math.max(1,Math.round(r.dist));
      var hint=$('ssDistHint'); if(hint) hint.textContent=r.approx?'Estimated from straight-line distance (road routing unavailable). You can edit it.':'Auto-filled from the map route. You can still edit it.';
      if(initMap()){
        showInfo(r);
        if(mapEl) mapEl.classList.remove('is-loading');
        await drawRoute(a,b,r);
        state.drawn=true;
      }else{
        var em=$('ssMapEmpty');
        em.innerHTML='<b>Map couldn’t load</b><span>Check your internet connection. Route distance was still estimated: about '+Math.round(r.dist)+' km.</span>';
        em.classList.remove('hide');
      }
      return true;
    }catch(e){
      warn('Route unavailable','Please try again in a moment.');return false;
    }finally{
      state.busy=false;btn.classList.remove('busy');if(mapEl) mapEl.classList.remove('is-loading');
    }
  }

  window.SSTrip={plan:plan,setStops:setStops};

  function boot(){
    var dl=$('ssCities'); if(!dl) return;
    var seen={};
    Object.keys(CITIES).forEach(function(k){var n=cap(k);if(seen[n]||k==='gurgaon'||k==='bangalore'||k==='new delhi') return;seen[n]=1;var o=document.createElement('option');o.value=n;dl.appendChild(o);});

    var sw=$('ssSwap');
    if(sw) sw.addEventListener('click',function(){var f=$('tripFrom'),t=$('tripTo'),v=f.value;f.value=t.value;t.value=v;});
    var q=$('ssQuick');
    if(q) q.addEventListener('click',function(e){
      var b=e.target.closest('button[data-from]'); if(!b) return;
      $('tripFrom').value=b.dataset.from;$('tripTo').value=b.dataset.to;
      var f=$('tripPlannerForm'); if(f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
    });

    // initialise the map and preview the default route when the section scrolls into view
    var sec=document.getElementById('trip-planner');
    if(sec&&'IntersectionObserver' in window){
      var io=new IntersectionObserver(function(es){
        if(es[0].isIntersecting){
          io.disconnect();initMap();
          if(!state.drawn&&!state.busy) plan();
        }
      },{threshold:.25});
      io.observe(sec);
    }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();

/* ---------- SpaceShare trip planner (local estimate, no live routing API) ---------- */
(function(){
  const form = document.getElementById('tripPlannerForm');
  if (!form) return;
  form.addEventListener('submit', async function(e){
    e.preventDefault();
    if (window.SSTrip && !(await window.SSTrip.plan())) return;
    const capacity = Number(document.getElementById('tripVehicle').value);
    const battery = Number(document.getElementById('tripBattery').value);
    const efficiency = Number(document.getElementById('tripEfficiency').value);
    const distance = Number(document.getElementById('tripDistance').value);
    const from = document.getElementById('tripFrom').value.trim();
    const to = document.getElementById('tripTo').value.trim();
    if (!from || !to || battery < 5 || battery > 100 || efficiency < 2 || efficiency > 12 || distance < 1 || distance > 3000){
      toast('Check your trip details','Enter valid battery, efficiency and distance values.','warn'); return;
    }
    const usable = capacity * battery / 100;
    const required = distance / efficiency;
    const reserve = capacity * .15;
    const usableBeforeReserve = Math.max(0, usable - reserve);
    const chargeStops = Math.max(0, Math.ceil(required / Math.max(1, capacity * .8)) - 1);
    if (window.SSTrip) window.SSTrip.setStops(chargeStops);
    const energy = Math.round(required);
    const rangeNow = Math.round(usable * efficiency);
    const stopMarkup = chargeStops
      ? Array.from({length:chargeStops},(_,i)=>{
          const km = Math.round(Math.min(distance-20, (i+1)*distance/(chargeStops+1)));
          return '<div class="trip-stop"><strong>Suggested stop '+(i+1)+'</strong><br>Around '+km+' km from '+from+'<br><small>Check compatible chargers nearby</small></div>';
        }).join('')
      : '<div class="trip-stop"><strong>No planned en-route stop</strong><br>Estimated range covers this trip with the selected inputs. Keep a safety buffer.</div>';
    const result=document.getElementById('tripResults');
    result.innerHTML='<div class="trip-result-top"><div><span class="badge badge-glass">YOUR TRIP ESTIMATE</span><h3>'+from.replace(/[<>]/g,'')+' → '+to.replace(/[<>]/g,'')+'</h3><p style="color:#D6DDCF;font-size:.85rem">Based on the values you entered · illustrative estimate</p></div><span class="trip-step">NOT LIVE ROUTE DATA</span></div>'+
      '<div class="trip-result-grid"><div class="trip-metric"><b>'+energy+' kWh</b><span>Estimated journey energy</span></div><div class="trip-metric"><b>'+rangeNow+' km</b><span>Estimated range at current charge</span></div><div class="trip-metric"><b>'+chargeStops+'</b><span>Suggested charging breaks*</span></div></div>'+
      '<h4 style="margin-bottom:12px;color:#F5F0E6">Suggested journey checkpoints</h4><div class="trip-stop-list">'+stopMarkup+'</div>'+
      '<p style="margin-top:16px;color:#D6DDCF;font-size:.72rem;line-height:1.5">*Stops are spacing suggestions only, not verified charger locations or reservations. Actual energy use can be higher, especially on hilly routes. Plan with a larger buffer and verify chargers before departure.</p>';
    result.hidden=false;
    result.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest'});
  });
})();

/* ===== js/effects.js ===== */
/* Showcase Motion & Intersection Observer */
(function(){
  var ICONS=[
    '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M9 19.5v-5h6v5"/>',
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 16v-5.5a2.5 2.5 0 0 1 5 0V16"/><path d="M9 10.5h3.5a2 2 0 0 1 0 4H9"/>',
    '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/>',
    '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><path d="m12.6 5.8-2.6 3.5h2l-.6 3.4 2.8-3.7h-2z"/>',
    '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15m6-12v15"/>'
  ];
  function init(){
    var list=document.querySelector('.ss-showcase-list');
    if(!list) return;
    var rows=[].slice.call(list.querySelectorAll('.ss-showcase-row'));
    if(!rows.length) return;
    var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var timer=null;

    rows.forEach(function(row,i){
      var title=(row.querySelector('h3')||{}).textContent||'';
      row.setAttribute('tabindex','0');
      row.setAttribute('aria-expanded','false');
      var icon=document.createElement('span');
      icon.className='ss-icon';icon.setAttribute('aria-hidden','true');
      icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+ICONS[i%ICONS.length]+'</svg>';
      var rail=document.createElement('div');
      rail.className='ss-rail';rail.setAttribute('aria-hidden','true');
      rail.innerHTML='<span class="ss-rail-title">'+title+'</span><span class="ss-rail-num">0'+(i+1)+'</span>';
      row.appendChild(icon);row.appendChild(rail);

      row.addEventListener('mouseenter',function(){
        if(window.matchMedia('(max-width:850px)').matches) return;
        clearTimeout(timer);timer=setTimeout(function(){activate(row);},70);
      });
      row.addEventListener('mouseleave',function(){clearTimeout(timer);row.style.setProperty('--mx',0);row.style.setProperty('--my',0);});
      row.addEventListener('click',function(){activate(row);});
      row.addEventListener('focus',function(){activate(row);});
      row.addEventListener('mousemove',function(e){
        var r=row.getBoundingClientRect();
        var px=(e.clientX-r.left)/r.width, py=(e.clientY-r.top)/r.height;
        row.style.setProperty('--sx',(px*100)+'%');row.style.setProperty('--sy',(py*100)+'%');
        if(!reduce){row.style.setProperty('--mx',(px-.5).toFixed(3));row.style.setProperty('--my',(py-.5).toFixed(3));}
      });
      row.addEventListener('keydown',function(e){
        var k=e.key,idx=rows.indexOf(row),n=null;
        if(k==='ArrowRight'||k==='ArrowDown') n=rows[(idx+1)%rows.length];
        else if(k==='ArrowLeft'||k==='ArrowUp') n=rows[(idx-1+rows.length)%rows.length];
        if(n){e.preventDefault();n.focus();}
      });
    });

    function activate(row){
      rows.forEach(function(r){
        var on=(r===row);
        r.classList.toggle('is-active',on);
        r.setAttribute('aria-expanded',on?'true':'false');
      });
    }
    activate(rows[0]);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init); else init();
})();

(function(){var c=document.querySelectorAll('.ss-sc');if(!('IntersectionObserver' in window)){c.forEach(function(e){e.classList.add('live');});return;}
  var io=new IntersectionObserver(function(es){es.forEach(function(x){x.target.classList.toggle('live',x.isIntersecting);});},{threshold:.15});c.forEach(function(e){io.observe(e);});})();

/* SpaceShare — extra interactions: scroll-progress car, magnetic buttons, hero parallax, back-to-top */
(function(){
  var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine=window.matchMedia&&window.matchMedia('(hover:hover) and (pointer:fine)').matches;

  // progress bar + car riding on it
  var bar=document.createElement('div');bar.className='ss-progress';bar.setAttribute('aria-hidden','true');
  bar.innerHTML='<div class="ss-progress-fill"></div><div class="ss-progress-car"><svg viewBox="4 20 22 17" fill="none"><path d="M5.5 34v-4.2c0-1.3.9-2.3 2.1-2.6l2.1-.6 2-2.6c.5-.7 1.3-1.1 2.1-1.1h4.2c.9 0 1.7.4 2.2 1.1l1.9 2.5c1.6.3 2.6 1.4 2.6 2.9V34a1 1 0 0 1-1 1H6.5a1 1 0 0 1-1-1Z" fill="#22C08A"/><path d="M12.6 26.2l1.3-1.8c.2-.3.5-.4.8-.4h2.9c.3 0 .6.1.8.4l1.4 1.8Z" fill="#fff"/><circle cx="10.2" cy="35" r="2.4" fill="#0E3F63" stroke="#fff" stroke-width="1.2"/><circle cx="20.4" cy="35" r="2.4" fill="#0E3F63" stroke="#fff" stroke-width="1.2"/></svg></div>';
  document.body.appendChild(bar);
  var fill=bar.firstChild,car=bar.lastChild;

  var top=document.createElement('button');top.className='ss-top';top.type='button';top.setAttribute('aria-label','Back to top');
  top.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>';
  top.addEventListener('click',function(){window.scrollTo({top:0,behavior:reduce?'auto':'smooth'});});
  document.body.appendChild(top);

  var ticking=false;
  function onScroll(){
    if(ticking) return;ticking=true;
    requestAnimationFrame(function(){
      var h=document.documentElement,max=(h.scrollHeight-h.clientHeight)||1,p=Math.min(1,Math.max(0,window.scrollY/max));
      fill.style.width=(p*100)+'%';car.style.left=(p*100)+'%';
      top.classList.toggle('show',window.scrollY>700);
      ticking=false;
    });
  }
  window.addEventListener('scroll',onScroll,{passive:true});window.addEventListener('resize',onScroll);onScroll();

  if(!fine||reduce) return;

  // magnetic buttons (uses the independent `translate` property so hover transforms keep working)
  var sel='.btn-lime,.btn-trip,.getstarted,.ss-showcase-cta,.btn-dark';
  document.addEventListener('mousemove',function(e){
    var el=e.target.closest&&e.target.closest(sel);
    if(!el) return;
    var r=el.getBoundingClientRect(),x=e.clientX-(r.left+r.width/2),y=e.clientY-(r.top+r.height/2);
    el.style.translate=(x*.18).toFixed(1)+'px '+(y*.28).toFixed(1)+'px';
  });
  document.addEventListener('mouseout',function(e){
    var el=e.target.closest&&e.target.closest(sel);
    if(el&&!el.contains(e.relatedTarget)) el.style.translate='';
  });

  // hero glow parallax
  var hero=document.querySelector('.hero');
  if(hero){
    var ga=hero.querySelector('.glow-a'),gb=hero.querySelector('.glow-b');
    hero.addEventListener('mousemove',function(e){
      var r=hero.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
      if(ga) ga.style.translate=(x*-70)+'px '+(y*-50)+'px';
      if(gb) gb.style.translate=(x*60)+'px '+(y*40)+'px';
    });
  }
})();

(function init(){
  const heroImg = $('#heroImg');
  if (heroImg && SS.hero) heroImg.src = SS.hero;
  renderHIW('renters');
  Market.renderResults();
  Market.refresh(true);          // skeleton → cards on first paint
  showView(currentRoute());
  watchReveals(document);
  watchCounters(document);
  syncNav();
  $('#userChip').addEventListener('click', () => goto('#/dashboard'));
  window.addEventListener('scroll', () => {
    const nav = $('#nav');
    if (currentRoute() === 'home' && window.scrollY > 40) nav.classList.add('scrolled');
  }, { passive:true });
})();

/* ===== js/selene-experience.js ===== */
/* Selene Experience, EV Arrival, Park & Charge Game, Interactive Hero */
/* SELENE-INSPIRED SCROLL ENGINE — one requestAnimationFrame loop for scroll effects. */
(function(){
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hero=document.querySelector('.hero');
  const veil=document.querySelector('.ss-cosmic-veil');
  const heroInner=document.querySelector('.hero-inner');
  const heroVisual=document.querySelector('.hero-visual');
  const showcase=document.querySelector('.ss-showcase');
  const reel=document.querySelector('.ss-showcase-list');
  const journey=document.querySelector('.ss-trajectory');
  const route=document.querySelector('.ss-route-progress');
  const steps=[...document.querySelectorAll('[data-journey-step]')];
  const progressLabel=document.querySelector('.ss-journey-progress b');
  let dirty=true,raf=0,lastY=-1;
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const smooth=t=>{t=clamp(t);return t*t*(3-2*t)};
  const sectionProgress=el=>{if(!el)return 0;const r=el.getBoundingClientRect();return clamp(-r.top/Math.max(1,r.height-innerHeight));};
  function paint(){
    raf=0;const y=window.scrollY||0;
    if(y!==lastY)dirty=true;lastY=y;if(!dirty)return;dirty=false;
    if(hero){
      const p=sectionProgress(hero),clear=smooth(p/.19);
      if(veil){veil.style.opacity=String(1-clear);veil.style.transform=`translate3d(0,${-p*7}vh,0) scale(${1+p*.08})`;}
      if(heroInner){heroInner.style.transform=`translate3d(0,${-smooth((p-.58)/.42)*5}vh,0)`;heroInner.style.opacity=String(1-smooth((p-.74)/.26)*.18);}
      if(heroVisual){heroVisual.style.transform=`translate3d(0,${p*-7}vh,0) scale(${1+p*.045})`;}
    }
    if(journey&&route){
      const p=sectionProgress(journey),len=route.getTotalLength?route.getTotalLength():1;
      route.style.strokeDasharray=String(len);route.style.strokeDashoffset=String(len*(1-smooth(p)));
      const pct=Math.round(p*100);if(progressLabel)progressLabel.textContent=String(pct).padStart(2,'0')+'%';
      const active=Math.min(3,Math.floor(p*4));steps.forEach((step,i)=>step.classList.toggle('is-active',i===active));
    }
  }
  function request(){if(!raf)raf=requestAnimationFrame(paint);}
  window.addEventListener('scroll',()=>{dirty=true;request();},{passive:true});
  window.addEventListener('resize',()=>{dirty=true;request();},{passive:true});
  if(!reduce){
    const canvas=document.querySelector('.ss-dust-canvas');
    if(canvas){const ctx=canvas.getContext('2d');let w=0,h=0,dpr=1,seed=29;const rand=()=>((seed=(seed*16807)%2147483647)/2147483647);const motes=Array.from({length:180},()=>({x:rand(),y:rand(),r:.35+rand()*1.5,v:.12+rand()*.55,a:.12+rand()*.55}));
      const size=()=>{dpr=Math.min(devicePixelRatio||1,2);w=canvas.clientWidth;h=canvas.clientHeight;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);};size();window.addEventListener('resize',size,{passive:true});
      let dustRaf=0;const draw=()=>{ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.fillStyle='#EAF1E9';for(const m of motes){m.x+=m.v*.00045;if(m.x>1)m.x=0;ctx.globalAlpha=m.a;ctx.beginPath();ctx.arc(m.x*w,m.y*h,m.r,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;dustRaf=requestAnimationFrame(draw);};draw();
      document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(dustRaf);}else if(!dustRaf)draw();});
    }
  }
  // Recompute the route dash length after layout and image dimensions settle.
  window.addEventListener('load',()=>{dirty=true;request();},{once:true});
  request();
})();

(function(){
  const hero=document.querySelector('.hero');
  if(!hero) return;
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce){hero.classList.add('ss-arrival-started');return;}
  let started=false;
  function check(){
    if(started) return;
    const r=hero.getBoundingClientRect();
    const progress=Math.max(0,Math.min(1,-r.top/Math.max(1,r.height-innerHeight)));
    if(progress>.035){started=true;hero.classList.add('ss-arrival-started');window.removeEventListener('scroll',check);}
  }
  window.addEventListener('scroll',check,{passive:true});
  window.addEventListener('load',check,{once:true});
})();

(function(){
 const scene=document.getElementById('ssGameScene');if(!scene)return;
 const car=document.getElementById('ssGameCar'),bay=document.getElementById('ssGameBay'),plug=document.getElementById('ssGamePlug'),port=document.getElementById('ssGamePort'),charger=document.getElementById('ssGameCharger'),led=document.getElementById('ssGameLed'),path=document.getElementById('ssGameCablePath'),svg=document.getElementById('ssGameCable'),instruction=document.getElementById('ssGameInstruction'),step=document.getElementById('ssGameStep'),success=document.getElementById('ssGameSuccess'),reset=document.getElementById('ssGameReset');
 let parked=false,charged=false,drag=null,carPos=null,plugPos=null;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 function rect(el){return el.getBoundingClientRect()}
 function localPoint(e){const r=rect(scene);return{x:e.clientX-r.left,y:e.clientY-r.top}}
 function place(el,x,y){el.style.left=x+'px';el.style.top=y+'px';el.style.bottom='auto'}
 function center(el){const r=rect(el),s=rect(scene);return{x:r.left-s.left+r.width/2,y:r.top-s.top+r.height/2}}
 function drawCable(){const s=rect(scene),a=center(charger),b=center(plug);svg.setAttribute('viewBox',`0 0 ${s.width} ${s.height}`);const start={x:a.x+8,y:a.y-4};const bend=Math.max(25,Math.abs(b.x-start.x)*.38);path.setAttribute('d',`M ${start.x} ${start.y} C ${start.x+bend} ${start.y-20}, ${b.x-bend} ${b.y+24}, ${b.x} ${b.y}`)}
 function initial(){const s=rect(scene);carPos={x:s.width*.07,y:s.height*.64};place(car,carPos.x,carPos.y);plugPos={x:s.width*.07+42,y:s.height*.65-54};place(plug,plugPos.x,plugPos.y);car.style.width=window.innerWidth<600?'112px':'clamp(112px,17vw,174px)';car.style.height='auto';parked=false;charged=false;car.classList.remove('is-parked');bay.classList.remove('is-parked');bay.classList.add('is-target');port.classList.remove('is-visible','is-ready');plug.style.display='grid';plug.style.pointerEvents='auto';led.classList.remove('is-on');success.classList.remove('is-visible');instruction.textContent='Step 1 · Drag the car into the highlighted parking bay.';step.textContent='01 / PARK';drawCable()}
 function overlap(a,b){return a.right>b.left+20&&a.left<b.right-20&&a.bottom>b.top+15&&a.top<b.bottom-10}
 function start(e,kind,el){if((kind==='car'&&parked)||(kind==='plug'&&!parked)||charged)return;e.preventDefault();drag={kind,el,id:e.pointerId};el.classList.add('is-dragging');el.setPointerCapture(e.pointerId)}
 function move(e){if(!drag||drag.id!==e.pointerId)return;const p=localPoint(e),r=rect(scene),w=drag.el.getBoundingClientRect().width,h=drag.el.getBoundingClientRect().height;const x=clamp(p.x-w/2,0,r.width-w),y=clamp(p.y-h/2,0,r.height-h);place(drag.el,x,y);if(drag.kind==='car')carPos={x,y};else plugPos={x,y};drawCable();if(drag.kind==='car')bay.classList.add('is-target')}
 function end(e){if(!drag||drag.id!==e.pointerId)return;const kind=drag.kind,el=drag.el;el.classList.remove('is-dragging');drag=null;if(kind==='car'){if(overlap(rect(car),rect(bay))){const s=rect(scene),b=rect(bay),c=rect(car);const x=b.left-s.left+(b.width-c.width)/2,y=b.bottom-s.top-c.height*.94;place(car,x,y);carPos={x,y};parked=true;car.classList.add('is-parked');bay.classList.remove('is-target');bay.classList.add('is-parked');port.classList.add('is-visible');instruction.textContent='Step 2 · Drag the charger plug onto the glowing port on the car.';step.textContent='02 / CONNECT';drawCable()}else{instruction.textContent='Almost! Drop the car inside the dashed parking bay.'}}
 else{const pr=rect(port),pl=rect(plug),cx=pl.left+pl.width/2,cy=pl.top+pl.height/2,tx=pr.left+pr.width/2,ty=pr.top+pr.height/2;if(Math.hypot(cx-tx,cy-ty)<75){const s=rect(scene);place(plug,tx-s.left-14,ty-s.top-12);plug.style.pointerEvents='none';plug.style.cursor='default';port.classList.add('is-ready');led.classList.add('is-on');charged=true;instruction.textContent='Connection complete · Your EV is charging.';step.textContent='03 / CHARGING';success.classList.add('is-visible');drawCable()}else{instruction.textContent='Bring the plug closer to the glowing charging port.'}}}
 car.addEventListener('pointerdown',e=>start(e,'car',car));plug.addEventListener('pointerdown',e=>start(e,'plug',plug));[car,plug].forEach(el=>{el.addEventListener('pointermove',move);el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end)});
 plug.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&parked){e.preventDefault();const p=center(port),s=rect(scene);place(plug,p.x-14,p.y-12);plug.style.pointerEvents='none';port.classList.add('is-ready');led.classList.add('is-on');charged=true;instruction.textContent='Connection complete · Your EV is charging.';step.textContent='03 / CHARGING';success.classList.add('is-visible');drawCable()}});
 reset.addEventListener('click',initial);window.addEventListener('resize',()=>{if(!drag)initial()},{passive:true});initial();
})();

(function(){
 const car=document.getElementById('ssHeroCar'),scene=document.getElementById('ssHeroRoad');
 if(!car||!scene)return;
 const charge=document.getElementById('ssHeroCharge'),bar=document.getElementById('ssHeroChargeBar'),state=document.getElementById('ssHeroChargeState'),kw=document.getElementById('ssHeroChargeKw'),range=document.getElementById('ssHeroRange'),note=document.getElementById('ssHeroStatusNote'),tether=document.getElementById('ssHeroTetherPath');
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 let offset=0,target=0,pct=87,raf=0;
 const maxOffset=()=>Math.max(0,scene.clientWidth*.37);
 function paint(){
   raf=0;
   const diff=target-offset;
   offset+=diff*.16;
   if(Math.abs(diff)<.35)offset=target;
   const max=Math.max(1,maxOffset()),progress=clamp(offset/max,0,1);
   pct=Math.round(87-progress*75);
   car.style.transform=`translate3d(${offset}px,${Math.sin(progress*Math.PI)*-5}px,0) scaleX(${1+progress*.055})`;
   car.setAttribute('aria-valuenow',pct);
   charge.textContent=pct;bar.style.width=pct+'%';range.textContent=Math.round(pct*4)+' km';
   const safeSpot=document.getElementById('ssSafeSpotToast');
   if(safeSpot)safeSpot.classList.toggle('is-visible',progress>=.48);
   if(progress>=.48){state.textContent='SAFE PARKING REACHED';kw.textContent='BAY 02';note.textContent='You reached a safe parking spot. Park with confidence, then plug in to charge.'}
   else if(progress>.04){state.textContent='ON THE WAY TO PARKING';kw.textContent='7.4 kW';note.textContent='Keep moving your cursor toward the parking bay.'}
   else{state.textContent='CONNECTED · CHARGING';kw.textContent='7.4 kW';note.textContent='Move your cursor across the scene to guide the car to a parking spot.'}
   if(tether){const x=100+progress*225;tether.setAttribute('d',`M105 175 C ${150+progress*55} ${100-progress*25}, ${x-45} ${110+progress*35}, ${x} ${175+progress*progress*45}`);tether.style.opacity=String(1-progress*.75)}
   if(Math.abs(target-offset)>=.35)raf=requestAnimationFrame(paint);
 }
 function setTargetFromPointer(e){
   const r=scene.getBoundingClientRect();
   const x=clamp((e.clientX-r.left)/Math.max(1,r.width),0,1);
   target=x*maxOffset();
   if(!raf)raf=requestAnimationFrame(paint);
 }
 function resetPosition(){target=0;if(!raf)raf=requestAnimationFrame(paint)}
 // Hover-to-drive: no click, grab, or dragging required. Touch users can tap/move across the scene.
 scene.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')setTargetFromPointer(e)});
 scene.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'||e.pointerType==='pen'||e.pointerType==='touch')setTargetFromPointer(e)});
 scene.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')resetPosition()});
 car.style.pointerEvents='none';
 car.setAttribute('aria-label','EV moves as you hover across the scene. Use arrow keys to move it too.');
 car.setAttribute('tabindex','0');
 car.addEventListener('keydown',e=>{if(e.key==='ArrowRight'){e.preventDefault();target=clamp(target+24,0,maxOffset());if(!raf)raf=requestAnimationFrame(paint)}if(e.key==='ArrowLeft'){e.preventDefault();target=clamp(target-24,0,maxOffset());if(!raf)raf=requestAnimationFrame(paint)}if(e.key==='Home'){e.preventDefault();resetPosition()}if(e.key==='End'){e.preventDefault();target=maxOffset();if(!raf)raf=requestAnimationFrame(paint)}});
 window.addEventListener('resize',()=>{target=clamp(target,0,maxOffset());if(!raf)raf=requestAnimationFrame(paint)});
 paint();
})();
