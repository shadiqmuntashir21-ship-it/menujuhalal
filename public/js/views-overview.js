import { $$, agendaLocationLabel, buildPaidMap, esc, formatDate, itemFinancials, matchesAgenda, rupiah, rupiahShort, scopeLabel } from './utils.js';

export function renderOverview(el, ctx) {
  const { snap, filter, navigate, setFilter, mutate } = ctx;
  const citiesById = new Map(snap.cities.map((c) => [c.id, c]));
  const paidByItem = buildPaidMap(snap.payments);

  const scBudget = snap.budgetItems.filter((i) => matchesAgenda(i, filter));
  const scTasks = snap.tasks.filter((t) => matchesAgenda(t, filter));
  const scDowry = snap.dowryItems.filter((d) => matchesAgenda(d, filter));
  const scInvs = snap.eventInvitations.filter((inv) => matchesAgenda({ event_id: inv.event_id }, filter));
  const guestCount = filter === 'all' ? snap.guests.length : new Set(scInvs.map((i) => i.guest_id)).size;

  let totalBudget = 0, totalPaid = 0, totalRem = 0;
  for (const item of scBudget) {
    const f = itemFinancials(item, paidByItem);
    totalBudget += f.commitment;
    totalPaid += f.paid;
    totalRem += f.remaining;
  }
  const dowryTotal = scDowry.reduce((n, d) => n + Number(d.actual_price ?? d.estimated_price ?? 0), 0);
  const tasksDone = scTasks.filter((t) => t.status === 'Selesai').length;
  const nextTasks = scTasks.filter((t) => t.status !== 'Selesai').slice(0, 5);
  const unpaidItems = scBudget
    .map((item) => ({ item, fin: itemFinancials(item, paidByItem) }))
    .filter((x) => x.fin.remaining > 0)
    .slice(0, 5);

  const coupleTitle = snap.project.bride_name && snap.project.groom_name
    ? `${snap.project.bride_name} & ${snap.project.groom_name}`
    : (snap.project.title || 'Menuju Halal');
  const days = snap.metrics.daysToWedding;
  const heroSubtitle = filter === 'all'
    ? `${formatDate(snap.project.wedding_date)}${snap.events.length ? ` · ${snap.events.length} agenda` : ''}`
    : (() => {
        const ev = snap.events.find((e) => e.id === filter);
        const loc = agendaLocationLabel(ev, citiesById);
        return `${formatDate(ev?.event_date)}${loc ? ` · ${loc}` : ''}`;
      })();

  el.innerHTML = `
    <section class="hero">
      <div>
        <div class="hero-eyebrow">${esc(scopeLabel(snap, filter))}</div>
        <h2 class="hero-title">${esc(coupleTitle)}</h2>
        <div class="hero-meta">${esc(heroSubtitle)}</div>
      </div>
      <div class="countdown-box">
        <strong>${days === null ? '—' : Math.max(0, days)}</strong>
        <span>${days === null ? 'Atur Tanggal' : days < 0 ? 'Telah Selesai' : 'Hari Lagi'}</span>
      </div>
    </section>

    <div class="summary-strip">
      <button class="metric-card" style="text-align:left;cursor:pointer" data-go="finance">
        <span class="metric-label">Total Anggaran</span>
        <strong class="metric-value wine">${rupiahShort(totalBudget)}</strong>
        <span class="metric-sub">Dibayar ${rupiahShort(totalPaid)} · Sisa ${rupiahShort(totalRem)}</span>
      </button>
      <button class="metric-card" style="text-align:left;cursor:pointer" data-go="dowry">
        <span class="metric-label">Seserahan</span>
        <strong class="metric-value">${scDowry.length} Barang</strong>
        <span class="metric-sub">Total ${rupiah(dowryTotal)}</span>
      </button>
      <button class="metric-card" style="text-align:left;cursor:pointer" data-go="guests">
        <span class="metric-label">Undangan</span>
        <strong class="metric-value">${guestCount} Tamu</strong>
        <span class="metric-sub">${filter === 'all' ? 'Tercatat otomatis' : `Di agenda ${esc(scopeLabel(snap, filter))}`}</span>
      </button>
      <button class="metric-card" style="text-align:left;cursor:pointer" data-go="tasks">
        <span class="metric-label">Checklist</span>
        <strong class="metric-value sage">${tasksDone}/${scTasks.length}</strong>
        <span class="metric-sub">${scTasks.length ? Math.round((tasksDone / scTasks.length) * 100) : 0}% selesai</span>
      </button>
    </div>

    ${snap.events.length ? `
      <div>
        <div class="card-head" style="margin-bottom:10px">
          <h2>Agenda Pernikahan</h2>
          <button class="btn btn-secondary btn-sm" data-go="settings">Atur Agenda</button>
        </div>
        <div class="grid-${Math.min(3, Math.max(1, snap.events.length))}">
          ${snap.events.map((ev) => {
            const loc = agendaLocationLabel(ev, citiesById);
            const evGuests = new Set(snap.eventInvitations.filter((i) => i.event_id === ev.id).map((i) => i.guest_id)).size;
            const evCost = snap.budgetItems
              .filter((i) => i.event_id === ev.id)
              .reduce((n, i) => n + itemFinancials(i, paidByItem).commitment, 0);
            return `
              <button class="agenda-card ${filter === ev.id ? 'selected' : ''}" data-pick-ev="${esc(ev.id)}">
                <h3>${esc(ev.name)}</h3>
                <div class="agenda-meta">
                  <span>📅 ${ev.event_date ? formatDate(ev.event_date, true) : 'Tanggal belum diatur'}</span>
                  ${loc ? `<span>📍 ${esc(loc)}</span>` : ''}
                </div>
                <div class="agenda-stats">
                  <span>${evGuests} undangan</span>
                  <span>${rupiahShort(evCost)}</span>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    ` : ''}

    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <h3>Checklist Selanjutnya</h3>
          <button class="btn btn-secondary btn-sm" data-go="tasks">Lihat Semua</button>
        </div>
        ${nextTasks.length ? `
          <div class="list-stack">
            ${nextTasks.map((t) => `
              <div class="list-row">
                <label class="list-row-left" style="cursor:pointer">
                  <input type="checkbox" data-toggle-task="${esc(t.id)}">
                  <span class="list-row-main">
                    <strong>${esc(t.title)}</strong>
                    ${t.due_date ? `<small>Target: ${formatDate(t.due_date, true)}</small>` : ''}
                  </span>
                </label>
              </div>
            `).join('')}
          </div>
        ` : `<div class="empty-state" style="padding:18px"><p>Belum ada tugas tersisa.</p><button class="btn btn-secondary btn-sm" data-go="tasks">+ Tambah Checklist</button></div>`}
      </div>

      <div class="card">
        <div class="card-head">
          <h3>Belum Lunas</h3>
          <button class="btn btn-secondary btn-sm" data-go="finance">Lihat Anggaran</button>
        </div>
        ${unpaidItems.length ? `
          <div class="list-stack">
            ${unpaidItems.map(({ item, fin }) => `
              <div class="list-row">
                <div class="list-row-main">
                  <strong>${esc(item.title)}</strong>
                  <small>Total ${rupiah(fin.commitment)} · Dibayar ${rupiah(fin.paid)}</small>
                </div>
                <strong style="color:var(--wine);white-space:nowrap">Sisa ${rupiahShort(fin.remaining)}</strong>
              </div>
            `).join('')}
          </div>
        ` : `<div class="empty-state" style="padding:18px"><p>Tidak ada tagihan yang belum lunas.</p><button class="btn btn-secondary btn-sm" data-go="finance">+ Catat Anggaran</button></div>`}
      </div>
    </div>
  `;

  $$('[data-go]', el).forEach((b) => { b.onclick = () => navigate(b.dataset.go); });
  $$('[data-pick-ev]', el).forEach((b) => {
    b.onclick = () => setFilter(filter === b.dataset.pickEv ? 'all' : b.dataset.pickEv);
  });
  $$('[data-toggle-task]', el).forEach((cb) => {
    cb.onchange = () => mutate({ action: 'toggleTask', id: cb.dataset.toggleTask }, 'Selesai ✓');
  });
}
