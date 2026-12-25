import { $, $$, api, esc, openModal, toast } from './js/utils.js';
import { renderOnboarding } from './js/onboarding.js';
import { renderOverview } from './js/views-overview.js';
import { renderFinance } from './js/views-finance.js';
import { renderGuests } from './js/views-guests.js';
import { renderVendors } from './js/views-vendors.js';
import { renderDocuments, renderTasks, renderTimeline } from './js/views-execution.js';
import { renderDowry, renderMoodboard, renderSettings } from './js/views-creative.js';

const NAV_GROUPS = [
  {
    label: 'Utama',
    items: [
      { id: 'overview', icon: '◈', label: 'Overview' },
      { id: 'finance', icon: '▤', label: 'Budget & Keuangan' },
      { id: 'guests', icon: '♙', label: 'Guest List' },
      { id: 'vendors', icon: '▧', label: 'Vendor' },
    ],
  },
  {
    label: 'Eksekusi',
    items: [
      { id: 'tasks', icon: '☑', label: 'Checklist' },
      { id: 'timeline', icon: '◷', label: 'Calendar & Timeline' },
      { id: 'documents', icon: '□', label: 'Dokumen' },
    ],
  },
  {
    label: 'Konsep & Tim',
    items: [
      { id: 'dowry', icon: '♡', label: 'Mahar & Seserahan' },
      { id: 'moodboard', icon: '✿', label: 'Moodboard' },
      { id: 'settings', icon: '⚙', label: 'Pengaturan' },
    ],
  },
];

const ALL_NAV = NAV_GROUPS.flatMap((g) => g.items);

let state = {
  snap: null,
  dbKind: '',
  projectId: localStorage.getItem('mh_project_id') || '',
  page: 'overview',
  filter: 'all',
  authMode: 'login',
  inviteFromUrl: new URLSearchParams(window.location.search).get('invite') || '',
};

if (state.inviteFromUrl) state.authMode = 'register';

function renderAuth(errorMsg = '') {
  const app = $('#app');
  const isReg = state.authMode === 'register';
  app.innerHTML = `
    <div class="auth-screen">
      <aside class="auth-visual">
        <div class="brand">
          <span class="brand-title" style="color:#FFFFFF">Menuju Halal</span>
          <span class="brand-sub" style="color:#EBD2B0">Wedding Management System</span>
        </div>
        <div>
          <h1>Merencanakan hari bahagia, menata perjalanan bersama.</h1>
          <p>Satu ruang kendali elegan untuk seluruh rangkaian pernikahan lintas kota — dari anggaran, arus kas, tamu per acara, vendor, mahar, hingga rundown Hari H.</p>
          <div class="auth-points" style="margin-top:24px">
            <span>✦ Multi-Kota &amp; Multi-Acara terstruktur dengan Kebutuhan Bersama</span>
            <span>✦ Integrasi otomatis Vendor, Mahar, Anggaran &amp; Pembayaran</span>
            <span>✦ Database tamu unik tanpa duplikasi lintas acara</span>
            <span>✦ Kolaborasi aman bersama pasangan, keluarga, dan WO</span>
          </div>
        </div>
        <small style="opacity:0.75">Relational Cloud Database Terenkripsi · Mobile-First</small>
      </aside>
      <main class="auth-form-side">
        <div class="auth-card">
          <div class="brand" style="margin-bottom:18px">
            <span class="brand-title" style="font-size:26px">Menuju Halal</span>
            <span class="brand-sub">Ruang Pasangan</span>
          </div>
          <h2>${isReg ? 'Buat Akun Pasangan' : 'Selamat Datang Kembali'}</h2>
          <p class="card-sub" style="margin-bottom:18px">${isReg ? (state.inviteFromUrl ? 'Anda diundang untuk berkolaborasi dalam proyek pernikahan bersama.' : 'Mulai rencanakan seluruh tahapan pernikahan Anda dalam satu tempat.') : 'Masuk untuk melanjutkan persiapan pernikahan Anda.'}</p>
          ${errorMsg ? `<div class="alert alert-danger" style="margin-bottom:14px">${esc(errorMsg)}</div>` : ''}
          <form id="auth-form" class="form-grid">
            ${isReg ? `<label class="field">Nama Lengkap<input name="name" required placeholder="Mis. Aisyah / Shadiq" autocomplete="name"></label>` : ''}
            <label class="field">Email<input name="email" type="email" required placeholder="nama@email.com" autocomplete="email"></label>
            <label class="field">Kata Sandi<input name="password" type="password" minlength="8" required placeholder="Minimal 8 karakter" autocomplete="${isReg ? 'new-password' : 'current-password'}"></label>
            ${isReg ? `<label class="field">Kode Undangan Pasangan / Tim (opsional)<input name="inviteCode" value="${esc(state.inviteFromUrl)}" placeholder="Kosongkan jika membuat proyek baru"></label>` : ''}
            <button type="submit" class="btn btn-primary" style="width:100%;margin-top:4px">${isReg ? 'Daftar &amp; Masuk' : 'Masuk'}</button>
          </form>
          <div style="text-align:center;margin-top:16px">
            <button type="button" class="btn btn-ghost btn-sm" id="toggle-auth">
              ${isReg ? 'Sudah punya akun? Masuk di sini' : 'Belum punya akun? Buat ruang pernikahan'}
            </button>
          </div>
        </div>
      </main>
    </div>
  `;

  $('#toggle-auth', app).onclick = () => {
    state.authMode = isReg ? 'login' : 'register';
    renderAuth();
  };
  $('#auth-form', app).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const res = await api({
        action: isReg ? 'register' : 'login',
        name: fd.get('name') || '',
        email: fd.get('email'),
        password: fd.get('password'),
        inviteCode: fd.get('inviteCode') || '',
      });
      state.snap = res.snapshot;
      state.dbKind = res.dbKind || '';
      state.projectId = res.snapshot.project.id;
      localStorage.setItem('mh_project_id', state.projectId);
      if (state.inviteFromUrl) {
        window.history.replaceState({}, '', '/');
        state.inviteFromUrl = '';
      }
      renderApp();
    } catch (err) {
      renderAuth(err.message);
    }
  };
}

async function rawMutate(payload) {
  const res = await api({ ...payload, projectId: state.projectId });
  if (res.snapshot) {
    state.snap = res.snapshot;
    if (res.dbKind) state.dbKind = res.dbKind;
  }
  return res;
}

async function mutate(payload, successMsg = 'Perubahan tersimpan') {
  const res = await rawMutate(payload);
  renderApp();
  if (successMsg) toast(successMsg);
  return res;
}

function openNotifications() {
  const reminders = state.snap?.reminders || [];
  openModal(`Pengingat Pintar (${reminders.length})`, reminders.length ? `
    <div class="list-stack">
      ${reminders.map((r) => `
        <div class="list-row" style="align-items:flex-start">
          <div class="list-row-main">
            <span class="pill ${r.severity === 'urgent' ? 'pill-danger' : r.severity === 'warning' ? 'pill-warn' : 'pill-sage'}" style="margin-bottom:4px">${esc(r.category)}</span>
            <strong>${esc(r.title)}</strong>
            <small>${esc(r.message)}</small>
          </div>
          <div class="list-row-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-nav-rem="${esc(r.targetPage)}">Buka</button>
            <button type="button" class="btn btn-ghost btn-sm" data-dismiss-rem="${esc(r.key)}">✕</button>
          </div>
        </div>
      `).join('')}
    </div>
  ` : `<div class="empty-state" style="padding:18px"><h3>Tidak ada pengingat aktif</h3><p>Semua jadwal, tagihan, dan checklist penting sedang terkendali.</p></div>`, null, {
    onOpen: (modal) => {
      $$('[data-nav-rem]', modal).forEach((b) => {
        b.onclick = () => { modal.close(); state.page = b.dataset.navRem; renderApp(); };
      });
      $$('[data-dismiss-rem]', modal).forEach((b) => {
        b.onclick = async () => {
          await mutate({ action: 'dismissReminder', reminderKey: b.dataset.dismissRem }, 'Pengingat disembunyikan');
          openNotifications();
        };
      });
    },
  });
}

function openMobileMenuSheet() {
  const sheet = $('#sheet');
  sheet.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <h3 style="font-size:24px">Menu Menuju Halal</h3>
      <button type="button" class="icon-btn" id="sheet-close">✕</button>
    </div>
    <div class="sheet-grid">
      ${ALL_NAV.map((n) => `
        <button type="button" class="sheet-tile" data-sheet-nav="${n.id}" style="${state.page === n.id ? 'border-color:var(--sage);background:var(--sage-soft)' : ''}">
          <span>${n.icon}</span>
          <span>${esc(n.label)}</span>
        </button>
      `).join('')}
    </div>
    <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
      <div><strong style="font-size:13px">${esc(state.snap.user.name)}</strong><small style="display:block;color:var(--muted)">${esc(state.snap.member.role)}</small></div>
      <button type="button" class="btn btn-danger btn-sm" id="sheet-logout">Keluar</button>
    </div>
  `;
  sheet.showModal();
  $('#sheet-close', sheet).onclick = () => sheet.close();
  $$('[data-sheet-nav]', sheet).forEach((b) => {
    b.onclick = () => { sheet.close(); state.page = b.dataset.sheetNav; renderApp(); };
  });
  $('#sheet-logout', sheet).onclick = async () => {
    sheet.close();
    await api({ action: 'logout' }).catch(() => {});
    state.snap = null;
    localStorage.removeItem('mh_project_id');
    renderAuth();
  };
}

function renderApp() {
  const app = $('#app');
  const snap = state.snap;
  if (!snap) return renderAuth();

  // Interactive onboarding gate for brand-new unconfigured projects
  if (!snap.project.onboarded && snap.cities.length === 0 && snap.member.role === 'owner') {
    return renderOnboarding(app, snap, async (draft) => {
      await mutate({ action: 'completeOnboarding', ...draft }, 'Proyek pernikahan siap digunakan ✨');
      window.scrollTo(0, 0);
    });
  }

  const currentNav = ALL_NAV.find((n) => n.id === state.page) || ALL_NAV[0];
  const remCount = (snap.reminders || []).length;
  const overdueTasks = snap.metrics?.tasksOverdue || 0;

  app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand">
          <span class="brand-title">Menuju Halal</span>
          <span class="brand-sub">Wedding Planner</span>
        </div>
        <p class="sidebar-tagline">${esc(snap.project.title || 'Menuju Halal')}</p>

        ${NAV_GROUPS.map((g) => `
          <div class="nav-group">
            <div class="nav-group-label">${g.label}</div>
            ${g.items.map((n) => `
              <button class="nav-btn ${state.page === n.id ? 'active' : ''}" data-nav="${n.id}">
                <span class="nav-icon">${n.icon}</span>
                <span>${esc(n.label)}</span>
                ${n.id === 'tasks' && overdueTasks > 0 ? `<span class="nav-badge">${overdueTasks}</span>` : ''}
              </button>
            `).join('')}
          </div>
        `).join('')}

        <div class="sidebar-footer">
          <div class="account-chip">
            <div class="account-chip-info">
              <strong>${esc(snap.user.name)}</strong>
              <small>${esc(snap.member.role)}</small>
            </div>
            <button class="btn btn-ghost btn-sm" id="btn-logout" title="Keluar">Keluar</button>
          </div>
        </div>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            <span class="topbar-eyebrow">${esc(snap.project.title)}</span>
            <h1 class="topbar-title">${esc(currentNav.label)}</h1>
          </div>
          <div class="topbar-right">
            <select id="context-filter" class="context-select" aria-label="Pilih Konteks Kota atau Acara">
              <option value="all" ${state.filter === 'all' ? 'selected' : ''}>Seluruh Rangkaian</option>
              <option value="shared" ${state.filter === 'shared' ? 'selected' : ''}>Kebutuhan Bersama</option>
              ${snap.cities.map((c) => `<option value="city:${esc(c.id)}" ${state.filter === `city:${c.id}` ? 'selected' : ''}>Kota: ${esc(c.name)}</option>`).join('')}
              ${snap.events.map((e) => `<option value="event:${esc(e.id)}" ${state.filter === `event:${e.id}` ? 'selected' : ''}>Acara: ${esc(e.name)}</option>`).join('')}
            </select>
            <button class="icon-btn" id="btn-notifs" aria-label="Pengingat">
              🔔${remCount > 0 ? `<span class="dot-badge">${remCount > 9 ? '9+' : remCount}</span>` : ''}
            </button>
          </div>
        </header>

        <main id="page-root" class="page-content"></main>
      </div>
    </div>

    <nav class="bottom-nav" aria-label="Navigasi utama mobile">
      <button class="${state.page === 'overview' ? 'active' : ''}" data-nav="overview"><span class="b-icon">◈</span><span>Overview</span></button>
      <button class="${state.page === 'finance' ? 'active' : ''}" data-nav="finance"><span class="b-icon">▤</span><span>Keuangan</span></button>
      <button class="${state.page === 'guests' ? 'active' : ''}" data-nav="guests"><span class="b-icon">♙</span><span>Tamu</span></button>
      <button class="${state.page === 'tasks' ? 'active' : ''}" data-nav="tasks"><span class="b-icon">☑</span><span>Checklist</span></button>
      <button id="btn-more-menu" class="${!['overview', 'finance', 'guests', 'tasks'].includes(state.page) ? 'active' : ''}"><span class="b-icon">☰</span><span>Menu</span></button>
    </nav>
  `;

  $$('[data-nav]', app).forEach((b) => {
    b.onclick = () => { state.page = b.dataset.nav; renderApp(); window.scrollTo(0, 0); };
  });
  $('#btn-more-menu', app).onclick = openMobileMenuSheet;
  $('#btn-notifs', app).onclick = openNotifications;
  $('#btn-logout', app).onclick = async () => {
    await api({ action: 'logout' }).catch(() => {});
    state.snap = null;
    localStorage.removeItem('mh_project_id');
    renderAuth();
  };
  $('#context-filter', app).onchange = (e) => {
    state.filter = e.target.value;
    renderApp();
  };

  const root = $('#page-root', app);
  const ctx = {
    snap,
    dbKind: state.dbKind,
    filter: state.filter,
    setFilter: (f) => { state.filter = f; renderApp(); },
    navigate: (p) => { state.page = p; renderApp(); window.scrollTo(0, 0); },
    mutate,
    rawMutate,
  };

  if (state.page === 'overview') renderOverview(root, ctx);
  else if (state.page === 'finance') renderFinance(root, ctx);
  else if (state.page === 'guests') renderGuests(root, ctx);
  else if (state.page === 'vendors') renderVendors(root, ctx);
  else if (state.page === 'tasks') renderTasks(root, ctx);
  else if (state.page === 'timeline') renderTimeline(root, ctx);
  else if (state.page === 'documents') renderDocuments(root, ctx);
  else if (state.page === 'dowry') renderDowry(root, ctx);
  else if (state.page === 'moodboard') renderMoodboard(root, ctx);
  else if (state.page === 'settings') renderSettings(root, ctx);
  else renderOverview(root, ctx);
}

async function boot() {
  try {
    const query = state.projectId ? `projectId=${encodeURIComponent(state.projectId)}` : '';
    const res = await api(null, query);
    state.snap = res.snapshot;
    state.dbKind = res.dbKind || '';
    state.projectId = res.snapshot.project.id;
    renderApp();
  } catch (err) {
    if (err.status === 503) {
      renderAuth(err.message);
    } else if (err.status === 403 && state.projectId) {
      localStorage.removeItem('mh_project_id');
      state.projectId = '';
      boot();
    } else {
      renderAuth();
    }
  }
}

boot();
