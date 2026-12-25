import { $$, buildPaidMap, daysUntil, esc, formatDate, itemFinancials, matchesContext, rupiah, rupiahShort, scopeLabel, todayStr } from './utils.js';
import { renderBudgetComparisonChart, renderReadinessGauge } from './charts.js';

export function renderOverview(el, ctx) {
  const { snap, filter, navigate, setFilter, mutate } = ctx;
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));
  const citiesById = new Map(snap.cities.map((c) => [c.id, c]));
  const paidByItem = buildPaidMap(snap.payments);

  // Scoped datasets matching current global context filter
  const scBudget = snap.budgetItems.filter((i) => matchesContext(i, filter, eventsById));
  const scTasks = snap.tasks.filter((t) => matchesContext(t, filter, eventsById));
  const scVendors = snap.vendors.filter((v) => v.status !== 'Dibatalkan' && matchesContext(v, filter, eventsById));
  const scInvs = snap.eventInvitations.filter((inv) => matchesContext({ event_id: inv.event_id }, filter, eventsById));
  const scAgenda = snap.timelineActivities.filter((a) => a.status !== 'Selesai' && matchesContext(a, filter, eventsById));
  const scDocs = snap.documents.filter((d) => matchesContext(d, filter, eventsById));

  let scEst = 0, scCommit = 0, scPaid = 0, scRem = 0;
  for (const item of scBudget) {
    const f = itemFinancials(item, paidByItem);
    scEst += f.est;
    scCommit += f.commitment;
    scPaid += f.paid;
    scRem += f.remaining;
  }

  let contextBudgetTarget = Number(snap.project?.target_budget || 0);
  if (filter.startsWith('city:')) {
    contextBudgetTarget = Number(citiesById.get(filter.slice(5))?.budget_allocation || 0);
  } else if (filter.startsWith('event:')) {
    contextBudgetTarget = Number(eventsById.get(filter.slice(6))?.budget_allocation || 0);
  } else if (filter === 'shared') {
    contextBudgetTarget = 0;
  }

  const uniqueGuestIds = new Set(scInvs.map((i) => i.guest_id));
  const paxInvited = scInvs.reduce((n, i) => n + Number(i.pax_invited || 0), 0);
  const paxEstimated = scInvs.reduce((n, i) => n + (i.rsvp_status === 'Hadir' ? Number(i.pax_estimated || i.pax_invited || 0) : 0), 0);
  const sentCount = scInvs.filter((i) => i.invitation_status === 'Terkirim').length;

  const confirmedVendors = scVendors.filter((v) => ['Terkonfirmasi', 'DP dibayarkan', 'Lunas', 'Selesai'].includes(v.status));
  const tasksDone = scTasks.filter((t) => t.status === 'Selesai').length;
  const tasksPct = scTasks.length ? Math.round((tasksDone / scTasks.length) * 100) : 0;

  const today = todayStr();
  const todayTasks = scTasks
    .filter((t) => t.status !== 'Selesai')
    .sort((a, b) => {
      const aLate = a.due_date && a.due_date < today ? 0 : (a.priority === 'Tinggi' ? 1 : 2);
      const bLate = b.due_date && b.due_date < today ? 0 : (b.priority === 'Tinggi' ? 1 : 2);
      if (aLate !== bLate) return aLate - bLate;
      return String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'));
    })
    .slice(0, 4);

  const dueItems = scBudget
    .map((item) => ({ item, ...itemFinancials(item, paidByItem) }))
    .filter((x) => x.remaining > 0)
    .sort((a, b) => String(a.item.due_date || '9999').localeCompare(String(b.item.due_date || '9999')))
    .slice(0, 5);

  const days = snap.metrics.daysToWedding;
  const fundsAvail = Number(snap.metrics.availableFunds || 0);
  const fundingGap = Math.max(0, Number(snap.metrics.totalCommitment || 0) - fundsAvail);

  // Scoped readiness calculation (transparent formula matching backend)
  const dims = [];
  if (scTasks.length) dims.push([35, (tasksDone / scTasks.length) * 100]);
  if (scVendors.length) dims.push([25, (confirmedVendors.length / scVendors.length) * 100]);
  if (scCommit > 0 || contextBudgetTarget > 0) {
    const denom = scCommit > 0 ? scCommit : contextBudgetTarget;
    dims.push([20, Math.min(100, (scPaid / denom) * 100)]);
  }
  if (scDocs.length) dims.push([10, (scDocs.filter((d) => d.status === 'Selesai').length / scDocs.length) * 100]);
  if (scInvs.length) {
    const sPct = (sentCount / scInvs.length) * 100;
    const rPct = (scInvs.filter((i) => i.rsvp_status !== 'Belum konfirmasi').length / scInvs.length) * 100;
    dims.push([10, sPct * 0.6 + rPct * 0.4]);
  }
  const wSum = dims.reduce((n, [w]) => n + w, 0);
  const readiness = filter === 'all'
    ? snap.metrics.readiness
    : (wSum > 0 ? Math.round(dims.reduce((n, [w, s]) => n + w * s, 0) / wSum) : 0);

  const coupleTitle = snap.project.bride_name && snap.project.groom_name
    ? `${snap.project.bride_name} & ${snap.project.groom_name}`
    : (snap.project.title || 'Menuju Halal');

  const citySummaries = snap.cities
    .filter((c) => filter === 'all' || filter === `city:${c.id}` || (filter.startsWith('event:') && eventsById.get(filter.slice(6))?.city_id === c.id))
    .map((c) => {
      const cEvents = snap.events.filter((e) => e.city_id === c.id);
      const cBudget = snap.budgetItems.filter((i) => i.city_id === c.id || (i.event_id && eventsById.get(i.event_id)?.city_id === c.id));
      let commit = 0, paid = 0;
      for (const item of cBudget) {
        const f = itemFinancials(item, paidByItem);
        commit += f.commitment;
        paid += f.paid;
      }
      const cTasks = snap.tasks.filter((t) => t.city_id === c.id || (t.event_id && eventsById.get(t.event_id)?.city_id === c.id));
      const tPct = cTasks.length ? Math.round((cTasks.filter((t) => t.status === 'Selesai').length / cTasks.length) * 100) : 0;
      return { city: c, eventCount: cEvents.length, commit, paid, alloc: Number(c.budget_allocation || 0), tasksPct: tPct };
    });

  const eventSummaries = snap.events
    .filter((e) => filter === 'all' || filter === `city:${e.city_id}` || filter === `event:${e.id}`)
    .map((ev) => {
      const eInvs = snap.eventInvitations.filter((i) => i.event_id === ev.id);
      const eTasks = snap.tasks.filter((t) => t.event_id === ev.id);
      const eVendors = snap.vendors.filter((v) => v.event_id === ev.id && ['Terkonfirmasi', 'DP dibayarkan', 'Lunas', 'Selesai'].includes(v.status));
      const eBudget = snap.budgetItems.filter((i) => i.event_id === ev.id);
      let commit = 0, paid = 0;
      for (const item of eBudget) {
        const f = itemFinancials(item, paidByItem);
        commit += f.commitment;
        paid += f.paid;
      }
      return {
        ev,
        cityName: citiesById.get(ev.city_id)?.name || '',
        invitations: eInvs.length,
        paxInvited: eInvs.reduce((n, i) => n + Number(i.pax_invited || 0), 0),
        paxEst: eInvs.reduce((n, i) => n + (i.rsvp_status === 'Hadir' ? Number(i.pax_estimated || i.pax_invited || 0) : 0), 0),
        vendorsConfirmed: eVendors.length,
        tasksPct: eTasks.length ? Math.round((eTasks.filter((t) => t.status === 'Selesai').length / eTasks.length) * 100) : 0,
        commit,
        paid,
      };
    });

  el.innerHTML = `
    <section class="hero">
      <div>
        <div class="hero-eyebrow">${esc(scopeLabel(snap, filter))}${snap.project.wedding_concept ? ` · ${esc(snap.project.wedding_concept)}` : ''}</div>
        <h2 class="hero-title">${esc(coupleTitle)}</h2>
        <div class="hero-meta">
          <span>📅 ${esc(formatDate(snap.project.wedding_date))}</span>
          <span>📍 ${snap.cities.length} kota · ${snap.events.length} acara</span>
          <span>✉ ${snap.metrics.uniqueGuests} tamu unik</span>
        </div>
      </div>
      <div class="hero-right">
        ${renderReadinessGauge(readiness)}
        <div class="countdown-box">
          <strong>${days === null ? '—' : (days >= 0 ? days : '0')}</strong>
          <span>${days === null ? 'Atur Tanggal' : days < 0 ? 'Telah Berlangsung' : 'Hari Menuju Hari H'}</span>
        </div>
      </div>
    </section>

    ${contextBudgetTarget > 0 && scCommit > contextBudgetTarget ? `
      <div class="alert alert-danger">
        <span>⚠</span>
        <div><strong>Peringatan Anggaran Terlampaui:</strong> Komitmen pada <em>${esc(scopeLabel(snap, filter))}</em> sebesar <strong>${rupiah(scCommit)}</strong> melebihi alokasi <strong>${rupiah(contextBudgetTarget)}</strong> (selisih ${rupiah(scCommit - contextBudgetTarget)}).</div>
      </div>
    ` : ''}

    <div class="grid-4 compact-2">
      <div class="metric-card">
        <span class="metric-label">Target Anggaran</span>
        <strong class="metric-value">${contextBudgetTarget > 0 ? rupiahShort(contextBudgetTarget) : '—'}</strong>
        <span class="metric-sub">${contextBudgetTarget > 0 ? rupiah(contextBudgetTarget) : 'Belum dialokasikan'}</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Pengeluaran Aktual</span>
        <strong class="metric-value wine">${rupiahShort(scCommit)}</strong>
        <span class="metric-sub">Estimasi awal: ${rupiahShort(scEst)}</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Sudah Dibayarkan</span>
        <strong class="metric-value sage">${rupiahShort(scPaid)}</strong>
        <span class="metric-sub">${scCommit > 0 ? Math.round((scPaid / scCommit) * 100) : 0}% dari komitmen</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Sisa Kewajiban</span>
        <strong class="metric-value ${scRem > 0 ? 'danger' : ''}">${rupiahShort(scRem)}</strong>
        <span class="metric-sub">Jatuh tempo 30 hr: ${rupiahShort(snap.metrics.dueNext30Days)}</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Undangan &amp; Tamu</span>
        <strong class="metric-value">${filter === 'all' ? snap.metrics.uniqueGuests : uniqueGuestIds.size} <small style="font-size:14px;color:var(--muted)">unik</small></strong>
        <span class="metric-sub">${scInvs.length} und. acara · ${paxInvited} pax (${paxEstimated} konf.)</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Vendor Terkonfirmasi</span>
        <strong class="metric-value sage">${confirmedVendors.length} <small style="font-size:14px;color:var(--muted)">/ ${scVendors.length}</small></strong>
        <span class="metric-sub">Aktif pada konteks ini</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Checklist Selesai</span>
        <strong class="metric-value">${tasksPct}%</strong>
        <span class="metric-sub">${tasksDone}/${scTasks.length} tugas · ${scTasks.filter((t) => t.status !== 'Selesai' && t.due_date && t.due_date < today).length} terlambat</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Dana Tersedia</span>
        <strong class="metric-value ${fundingGap > 0 ? 'wine' : 'sage'}">${rupiahShort(fundsAvail)}</strong>
        <span class="metric-sub">${fundingGap > 0 ? `Kurang ${rupiahShort(fundingGap)}` : 'Mencukupi komitmen'}</span>
      </div>
    </div>

    <div class="grid-asym">
      <div class="card">
        <div class="card-head">
          <div>
            <h3>Apa yang Harus Dikerjakan Hari Ini</h3>
            <p class="card-sub">Tugas prioritas &amp; melewati tenggat sesuai konteks aktif.</p>
          </div>
          <button class="btn btn-secondary btn-sm" data-go="tasks">Semua Checklist</button>
        </div>
        ${todayTasks.length ? `
          <div class="list-stack">
            ${todayTasks.map((t) => {
              const isLate = t.due_date && t.due_date < today;
              return `
                <div class="list-row">
                  <div style="display:flex;align-items:flex-start;gap:10px;min-width:0;flex:1">
                    <input type="checkbox" data-toggle-task="${esc(t.id)}" aria-label="Tandai selesai">
                    <div class="list-row-main">
                      <strong>${esc(t.title)}</strong>
                      <small>${esc(t.timeline_phase)} · ${t.due_date ? formatDate(t.due_date, true) : 'Tanpa tenggat'} ${t.assignee_name || t.assignee_role ? `· ${esc(t.assignee_name || t.assignee_role)}` : ''}</small>
                    </div>
                  </div>
                  <span class="pill ${isLate ? 'pill-danger' : t.priority === 'Tinggi' ? 'pill-warn' : ''}">${isLate ? 'Terlambat' : esc(t.priority)}</span>
                </div>
              `;
            }).join('')}
          </div>
        ` : `<div class="empty-state" style="padding:20px"><h3>Semua terkendali</h3><p>Belum ada tugas mendesak yang tersisa pada konteks ini.</p></div>`}
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3>Tagihan Segera Jatuh Tempo</h3>
            <p class="card-sub">Prioritas pelunasan vendor &amp; kebutuhan.</p>
          </div>
          <button class="btn btn-secondary btn-sm" data-go="finance">Kelola Budget</button>
        </div>
        ${dueItems.length ? `
          <div class="list-stack">
            ${dueItems.map(({ item, remaining }) => {
              const dLeft = daysUntil(item.due_date);
              return `
                <div class="list-row">
                  <div class="list-row-main">
                    <strong>${esc(item.title)}</strong>
                    <small>${item.due_date ? formatDate(item.due_date, true) : 'Jatuh tempo belum diatur'}${dLeft !== null ? ` (${dLeft < 0 ? `${Math.abs(dLeft)} hr lalu` : `${dLeft} hr lagi`})` : ''}</small>
                  </div>
                  <strong style="color:${dLeft !== null && dLeft < 0 ? 'var(--danger)' : 'var(--wine)'};white-space:nowrap">${rupiahShort(remaining)}</strong>
                </div>
              `;
            }).join('')}
          </div>
        ` : `<div class="empty-state" style="padding:20px"><h3>Bebas tagihan</h3><p>Seluruh komitmen anggaran pada konteks ini telah terbayar.</p></div>`}
      </div>
    </div>

    ${citySummaries.length ? `
      <div>
        <div class="card-head" style="margin-bottom:10px">
          <div>
            <h2>Ringkasan Persiapan per Kota</h2>
            <p class="card-sub">Klik kota untuk memfokuskan seluruh dashboard dan modul.</p>
          </div>
          <button class="btn btn-secondary btn-sm" data-go="settings">Atur Kota</button>
        </div>
        <div class="grid-${Math.min(3, Math.max(1, citySummaries.length))}">
          ${citySummaries.map(({ city, eventCount, commit, paid, alloc, tasksPct: tPct }) => {
            const over = alloc > 0 && commit > alloc;
            return `
              <button class="entity-card" data-pick-filter="city:${esc(city.id)}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <span class="pill pill-sage">${esc(city.side_label || 'Bersama')}</span>
                  <span class="muted" style="font-size:12px">${eventCount} acara</span>
                </div>
                <h3>${esc(city.name)}</h3>
                <div class="entity-meta">
                  <span>Realisasi: <strong style="color:${over ? 'var(--danger)' : 'var(--ink)'}">${rupiahShort(commit)}</strong></span>
                  <span>Alokasi: ${alloc > 0 ? rupiahShort(alloc) : '—'}</span>
                </div>
                <div class="progress ${over ? 'danger' : 'wine'}"><i style="width:${alloc > 0 ? Math.min(100, Math.round((commit / alloc) * 100)) : 0}%"></i></div>
                <div class="entity-meta">
                  <span>Dibayar: ${rupiahShort(paid)}</span>
                  <span>Checklist: ${tPct}%</span>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    ` : ''}

    ${eventSummaries.length ? `
      <div>
        <div class="card-head" style="margin-bottom:10px">
          <div>
            <h2>Ringkasan Persiapan per Acara</h2>
            <p class="card-sub">Status undangan, vendor, anggaran, dan tugas masing-masing acara.</p>
          </div>
        </div>
        <div class="grid-${Math.min(3, Math.max(1, eventSummaries.length))}">
          ${eventSummaries.map(({ ev, cityName, invitations, paxInvited: pInv, paxEst: pEst, vendorsConfirmed, tasksPct: tPct, commit }) => `
            <button class="entity-card" data-pick-filter="event:${esc(ev.id)}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <span class="pill">${esc(cityName)}</span>
                <span class="muted" style="font-size:11.5px">${ev.event_date ? formatDate(ev.event_date, true) : 'TBA'}</span>
              </div>
              <h3>${esc(ev.name)}</h3>
              <div class="entity-meta">
                <span>${invitations} undangan (${pInv} pax)</span>
                <span>Hadir: ${pEst} pax</span>
              </div>
              <div class="entity-meta">
                <span>${vendorsConfirmed} vendor deal</span>
                <span>${rupiahShort(commit)}</span>
              </div>
              <div class="progress"><i style="width:${tPct}%"></i></div>
              <div class="entity-meta"><span>Progres checklist</span><strong>${tPct}%</strong></div>
            </button>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="grid-asym">
      <div class="card">
        <div class="card-head">
          <div>
            <h3>Budget vs Realisasi per Kota</h3>
            <p class="card-sub">Perbandingan alokasi, komitmen, dan pembayaran bersih.</p>
          </div>
        </div>
        ${renderBudgetComparisonChart([
          ...snap.insights.byCity.map((c) => ({ label: c.name, budget: c.budgetAllocation, commitment: c.commitment, paid: c.paid })),
          ...(snap.metrics.sharedCommitment > 0 ? [{ label: 'Kebutuhan Bersama', budget: 0, commitment: snap.metrics.sharedCommitment, paid: snap.metrics.sharedPaid }] : []),
        ])}
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3>Agenda Terdekat &amp; Insight</h3>
            <p class="card-sub">Ringkasan berbasis data aktual proyek Anda.</p>
          </div>
          <button class="btn btn-secondary btn-sm" data-go="timeline">Timeline</button>
        </div>
        <div class="list-stack" style="margin-bottom:14px">
          ${snap.insights.topCategory ? `
            <div class="list-row">
              <div class="list-row-main"><strong>Kategori terbesar: ${esc(snap.insights.topCategory.name)}</strong><small>${rupiah(snap.insights.topCategory.commitment)}</small></div>
              <span class="pill pill-wine">Insight</span>
            </div>` : ''}
          ${snap.insights.highestCity ? `
            <div class="list-row">
              <div class="list-row-main"><strong>Kota biaya tertinggi: ${esc(snap.insights.highestCity.name)}</strong><small>${rupiah(snap.insights.highestCity.commitment)}</small></div>
              <span class="pill pill-gold">Kota</span>
            </div>` : ''}
          ${snap.insights.cateringRecommendations.slice(0, 2).map((rec) => `
            <div class="list-row">
              <div class="list-row-main"><strong>Estimasi catering ${esc(rec.eventName)}</strong><small>Dasar ${rec.basePax} pax → saran ${rec.recommendedPortions} porsi (+15%)</small></div>
              <span class="pill pill-sage">Catering</span>
            </div>`).join('')}
          ${scAgenda.slice(0, 3).map((a) => `
            <div class="list-row">
              <div class="list-row-main"><strong>${esc(a.title)}</strong><small>${formatDate(a.activity_date, true)}${a.start_time ? ` · ${esc(a.start_time)}` : ''}${a.location ? ` · ${esc(a.location)}` : ''}</small></div>
              <span class="pill">${esc(a.activity_type)}</span>
            </div>`).join('')}
        </div>
      </div>
    </div>
  `;

  $$('[data-go]', el).forEach((b) => { b.onclick = () => navigate(b.dataset.go); });
  $$('[data-pick-filter]', el).forEach((b) => { b.onclick = () => setFilter(b.dataset.pickFilter); });
  $$('[data-toggle-task]', el).forEach((cb) => {
    cb.onchange = () => mutate({ action: 'toggleTask', id: cb.dataset.toggleTask }, 'Status tugas diperbarui');
  });
}
