import { $, $$, buildPaidMap, canWrite, compressImageFile, downloadCsv, esc, formatDate, itemFinancials, matchesContext, openModal, rupiah, rupiahShort, scopeLabel, toast, todayStr } from './utils.js';
import { renderBudgetComparisonChart, renderCashflowProjectionChart, renderCategoryDistributionChart } from './charts.js';

let activeTab = 'budget';
let catFilter = 'all';
let statusFilter = 'all';
let search = '';

export function renderFinance(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'budget_items');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));
  const citiesById = new Map(snap.cities.map((c) => [c.id, c]));
  const catsById = new Map(snap.budgetCategories.map((c) => [c.id, c]));
  const vendorsById = new Map(snap.vendors.map((v) => [v.id, v]));
  const paidByItem = buildPaidMap(snap.payments);

  const scopedItems = snap.budgetItems.filter((i) => matchesContext(i, filter, eventsById));
  let totEst = 0, totAgreed = 0, totCommit = 0, totPaid = 0, totRem = 0;
  const catAgg = new Map(snap.budgetCategories.map((c) => [c.id, { ...c, commitment: 0, paid: 0 }]));

  for (const item of scopedItems) {
    const f = itemFinancials(item, paidByItem);
    totEst += f.est;
    totAgreed += f.agreed || 0;
    totCommit += f.commitment;
    totPaid += f.paid;
    totRem += f.remaining;
    if (item.category_id && catAgg.has(item.category_id)) {
      catAgg.get(item.category_id).commitment += f.commitment;
      catAgg.get(item.category_id).paid += f.paid;
    }
  }

  let targetAlloc = Number(snap.project?.target_budget || 0);
  if (filter.startsWith('city:')) targetAlloc = Number(citiesById.get(filter.slice(5))?.budget_allocation || 0);
  else if (filter.startsWith('event:')) targetAlloc = Number(eventsById.get(filter.slice(6))?.budget_allocation || 0);
  else if (filter === 'shared') targetAlloc = 0;

  const filteredItems = scopedItems
    .map((item) => ({ item, fin: itemFinancials(item, paidByItem) }))
    .filter(({ item, fin }) => {
      if (catFilter !== 'all' && item.category_id !== catFilter) return false;
      if (statusFilter !== 'all' && fin.status !== statusFilter) return false;
      if (search && !`${item.title} ${catsById.get(item.category_id)?.name || ''} ${item.pic || ''} ${item.notes || ''}`.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });

  // Funding calculations
  const sourceTotals = new Map();
  for (const s of snap.fundingSources) sourceTotals.set(s.id, Number(s.initial_balance || 0));
  for (const tx of snap.savingsTransactions) {
    const delta = tx.direction === 'out' ? -Number(tx.amount || 0) : Number(tx.amount || 0);
    sourceTotals.set(tx.funding_source_id, (sourceTotals.get(tx.funding_source_id) || 0) + delta);
  }
  const availableFunds = [...sourceTotals.values()].reduce((a, b) => a + b, 0);
  const overallCommit = snap.metrics.totalCommitment || 0;
  const overallPaid = snap.metrics.totalPaid || 0;
  const fundingGap = Math.max(0, overallCommit - availableFunds);
  const daysLeft = snap.metrics.daysToWedding;
  const monthsLeft = daysLeft !== null && daysLeft > 0 ? Math.max(1, Math.ceil(daysLeft / 30)) : 6;
  const monthlyTarget = Number(snap.metrics.totalMonthlyTarget || 0);

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div class="tabs">
        <button class="tab-btn ${activeTab === 'budget' ? 'active' : ''}" data-tab="budget">Anggaran &amp; Pembayaran</button>
        <button class="tab-btn ${activeTab === 'planning' ? 'active' : ''}" data-tab="planning">Financial Planning &amp; Arus Kas</button>
      </div>
      ${editable && activeTab === 'budget' ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" id="btn-manage-cats">Kategori (${snap.budgetCategories.length})</button>
          <button class="btn btn-secondary btn-sm" id="btn-export-budget">Ekspor CSV</button>
          <button class="btn btn-primary btn-sm" id="btn-add-budget">+ Item Anggaran</button>
        </div>
      ` : editable && activeTab === 'planning' ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" id="btn-add-source">+ Sumber Dana</button>
          <button class="btn btn-primary btn-sm" id="btn-add-saving">+ Catat Dana / Tabungan</button>
        </div>
      ` : ''}
    </div>

    ${activeTab === 'budget' ? `
      ${targetAlloc > 0 && totCommit > targetAlloc ? `
        <div class="alert alert-danger">
          <span>⚠</span>
          <div><strong>Anggaran Terlampaui:</strong> Total komitmen pada ${esc(scopeLabel(snap, filter))} (<strong>${rupiah(totCommit)}</strong>) melewati alokasi <strong>${rupiah(targetAlloc)}</strong> sebesar ${rupiah(totCommit - targetAlloc)}.</div>
        </div>
      ` : ''}

      <div class="grid-4 compact-2">
        <div class="metric-card">
          <span class="metric-label">Alokasi / Estimasi</span>
          <strong class="metric-value">${targetAlloc > 0 ? rupiahShort(targetAlloc) : rupiahShort(totEst)}</strong>
          <span class="metric-sub">Estimasi item: ${rupiah(totEst)}</span>
        </div>
        <div class="metric-card">
          <span class="metric-label">Nilai Kesepakatan</span>
          <strong class="metric-value wine">${rupiahShort(totCommit)}</strong>
          <span class="metric-sub">Deal aktual tercatat: ${rupiah(totAgreed)}</span>
        </div>
        <div class="metric-card">
          <span class="metric-label">Sudah Dibayarkan</span>
          <strong class="metric-value sage">${rupiahShort(totPaid)}</strong>
          <span class="metric-sub">${totCommit > 0 ? Math.round((totPaid / totCommit) * 100) : 0}% terbayar</span>
        </div>
        <div class="metric-card">
          <span class="metric-label">Sisa Kewajiban</span>
          <strong class="metric-value ${totRem > 0 ? 'danger' : ''}">${rupiahShort(totRem)}</strong>
          <span class="metric-sub">${rupiah(totRem)}</span>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-head"><h3>Distribusi per Kategori</h3></div>
          ${renderCategoryDistributionChart([...catAgg.values()])}
        </div>
        <div class="card">
          <div class="card-head"><h3>Perbandingan Kota &amp; Bersama</h3></div>
          ${renderBudgetComparisonChart([
            ...snap.insights.byCity.map((c) => ({ label: c.name, budget: c.budgetAllocation, commitment: c.commitment, paid: c.paid })),
            ...(snap.metrics.sharedCommitment > 0 ? [{ label: 'Kebutuhan Bersama', budget: 0, commitment: snap.metrics.sharedCommitment, paid: snap.metrics.sharedPaid }] : []),
          ])}
        </div>
      </div>

      <div class="card">
        <div class="toolbar" style="margin-bottom:14px">
          <input class="search-input" id="budget-search" placeholder="Cari kebutuhan, kategori, PIC..." value="${esc(search)}">
          <select id="budget-cat">
            <option value="all">Semua Kategori</option>
            ${snap.budgetCategories.map((c) => `<option value="${esc(c.id)}" ${catFilter === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="budget-status">
            <option value="all">Semua Status</option>
            ${['Belum bayar', 'DP / Cicilan', 'Lunas', 'Lebih bayar'].map((s) => `<option value="${s}" ${statusFilter === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>

        ${filteredItems.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Kebutuhan</th>
                  <th>Kota / Acara</th>
                  <th>Kategori</th>
                  <th>Estimasi</th>
                  <th>Kesepakatan</th>
                  <th>Dibayar</th>
                  <th>Sisa</th>
                  <th>Status</th>
                  ${editable ? '<th>Aksi</th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${filteredItems.map(({ item, fin }) => {
                  const ev = item.event_id ? eventsById.get(item.event_id) : null;
                  const city = item.city_id ? citiesById.get(item.city_id) : (ev ? citiesById.get(ev.city_id) : null);
                  const locLabel = ev ? `${city?.name || ''} · ${ev.name}` : (city ? `${city.name} (Kota)` : 'Kebutuhan Bersama');
                  const cat = catsById.get(item.category_id);
                  const vend = item.vendor_id ? vendorsById.get(item.vendor_id) : null;
                  return `
                    <tr>
                      <td class="cell-primary">
                        <strong>${esc(item.title)}</strong>
                        <small style="color:var(--muted);display:block">
                          ${vend ? `🔗 ${esc(vend.name)} · ` : ''}${item.dowry_item_id ? '♡ Mahar/Seserahan · ' : ''}${item.due_date ? `JT: ${formatDate(item.due_date, true)}` : ''}
                        </small>
                      </td>
                      <td data-label="Lokasi">${esc(locLabel)}</td>
                      <td data-label="Kategori">${esc(cat?.name || '—')}</td>
                      <td data-label="Estimasi">${rupiah(fin.est)}</td>
                      <td data-label="Kesepakatan">${fin.agreed !== null ? rupiah(fin.agreed) : '<span style="color:var(--muted)">Belum deal</span>'}</td>
                      <td data-label="Dibayar"><strong style="color:var(--sage)">${rupiah(fin.paid)}</strong></td>
                      <td data-label="Sisa"><strong style="color:${fin.remaining > 0 ? 'var(--wine)' : 'var(--muted)'}">${rupiah(fin.remaining)}</strong></td>
                      <td data-label="Status"><span class="pill ${fin.pillClass}">${esc(fin.status)}</span></td>
                      ${editable ? `
                        <td class="cell-actions">
                          <button class="btn btn-primary btn-sm" data-pay-item="${esc(item.id)}">Bayar</button>
                          <button class="btn btn-secondary btn-sm" data-edit-item="${esc(item.id)}">Ubah</button>
                          <button class="btn btn-danger btn-sm" data-del-item="${esc(item.id)}">✕</button>
                        </td>
                      ` : ''}
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="empty-state">
            <h3>Belum ada item anggaran</h3>
            <p>Catat kebutuhan gedung, catering, dekorasi, atau kebutuhan bersama lintas kota.</p>
            ${editable ? `<button class="btn btn-primary" id="btn-add-budget-empty">+ Tambah Item Pertama</button>` : ''}
          </div>
        `}
      </div>
    ` : `
      <div class="grid-4 compact-2">
        <div class="metric-card">
          <span class="metric-label">Dana Tersedia (Tabungan)</span>
          <strong class="metric-value sage">${rupiahShort(availableFunds)}</strong>
          <span class="metric-sub">Saldo tabungan saat ini</span>
        </div>
        <div class="metric-card">
          <span class="metric-label">Total Komitmen</span>
          <strong class="metric-value wine">${rupiahShort(overallCommit)}</strong>
          <span class="metric-sub">Terbayar: ${rupiahShort(overallPaid)}</span>
        </div>
        <div class="metric-card">
          <span class="metric-label">Kekurangan Dana</span>
          <strong class="metric-value ${fundingGap > 0 ? 'danger' : 'sage'}">${fundingGap > 0 ? rupiahShort(fundingGap) : 'Cukup'}</strong>
          <span class="metric-sub">${fundingGap > 0 ? `Saran nabung ${rupiahShort(snap.metrics.neededPerMonth)}/bln` : 'Dana memenuhi komitmen'}</span>
        </div>
        <div class="metric-card">
          <span class="metric-label">Target Nabung / Bln</span>
          <strong class="metric-value">${rupiahShort(monthlyTarget)}</strong>
          <span class="metric-sub">Proyeksi ${monthsLeft} bulan ke Hari H</span>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3>Proyeksi Kecukupan Arus Kas</h3>
            <p class="card-sub">Perkiraan akumulasi dana menuju Hari H dibandingkan total komitmen pengeluaran.</p>
          </div>
        </div>
        ${renderCashflowProjectionChart({ availableFunds, monthlyTarget, totalCommitment: overallCommit, monthsLeft })}
      </div>

      <div class="grid-2">
        ${snap.fundingSources.map((s) => {
          const bal = sourceTotals.get(s.id) || 0;
          const pct = s.target_amount > 0 ? Math.min(100, Math.round((bal / s.target_amount) * 100)) : 0;
          const labelType = { groom: 'Calon Pengantin Pria', bride: 'Calon Pengantin Wanita', family: 'Keluarga', other: 'Lainnya' }[s.source_type] || 'Dana';
          return `
            <div class="card">
              <div class="card-head" style="margin-bottom:8px">
                <div>
                  <span class="pill pill-sage">${labelType}</span>
                  <h3 style="margin-top:6px">${esc(s.name)}</h3>
                </div>
                ${editable ? `<button class="btn btn-secondary btn-sm" data-edit-source="${esc(s.id)}">Ubah</button>` : ''}
              </div>
              <div style="font-family:var(--font-display);font-size:30px;color:var(--sage);font-weight:600">${rupiah(bal)}</div>
              <div class="card-sub">Target: ${s.target_amount > 0 ? rupiah(s.target_amount) : 'Belum diatur'} · Nabung/bln: ${rupiah(s.monthly_saving_target)}</div>
              <div class="progress" style="margin-top:10px"><i style="width:${pct}%"></i></div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="card">
        <div class="card-head"><h3>Riwayat Penambahan / Penarikan Dana</h3></div>
        ${snap.savingsTransactions.length ? `
          <div class="list-stack">
            ${snap.savingsTransactions.map((tx) => {
              const src = snap.fundingSources.find((s) => s.id === tx.funding_source_id);
              return `
                <div class="list-row">
                  <div class="list-row-main">
                    <strong>${esc(tx.title)}</strong>
                    <small>${esc(src?.name || 'Sumber dana')} · ${formatDate(tx.transaction_date, true)}${tx.notes ? ` · ${esc(tx.notes)}` : ''}</small>
                  </div>
                  <div class="list-row-actions">
                    <strong style="color:${tx.direction === 'out' ? 'var(--danger)' : 'var(--sage)'}">${tx.direction === 'out' ? '-' : '+'}${rupiah(tx.amount)}</strong>
                    ${editable ? `<button class="btn btn-danger btn-sm" data-del-saving="${esc(tx.id)}">✕</button>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : `<div class="empty-state" style="padding:20px"><h3>Belum ada mutasi tabungan</h3><p>Catat setoran tabungan bulanan atau kontribusi keluarga di sini.</p></div>`}
      </div>
    `}
  `;

  $$('[data-tab]', el).forEach((b) => { b.onclick = () => { activeTab = b.dataset.tab; renderFinance(el, ctx); }; });

  if ($('#budget-search', el)) {
    $('#budget-search', el).oninput = (e) => {
      search = e.target.value;
      const pos = e.target.selectionStart;
      renderFinance(el, ctx);
      const next = $('#budget-search', el);
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    };
  }
  if ($('#budget-cat', el)) $('#budget-cat', el).onchange = (e) => { catFilter = e.target.value; renderFinance(el, ctx); };
  if ($('#budget-status', el)) $('#budget-status', el).onchange = (e) => { statusFilter = e.target.value; renderFinance(el, ctx); };

  const openBudgetModal = (existing = null) => {
    const defaultEv = filter.startsWith('event:') ? filter.slice(6) : '';
    const defaultCity = filter.startsWith('city:') ? filter.slice(5) : '';
    const selectedLoc = existing?.event_id ? `event:${existing.event_id}` : (existing?.city_id ? `city:${existing.city_id}` : (defaultEv ? `event:${defaultEv}` : (defaultCity ? `city:${defaultCity}` : 'shared')));
    openModal(existing ? 'Ubah Item Anggaran' : 'Tambah Item Anggaran', `
      <label class="field">Nama Kebutuhan
        <input name="title" value="${esc(existing?.title || '')}" placeholder="Mis. Sewa Gedung, Catering Akad" required>
      </label>
      <div class="form-row-2">
        <label class="field">Lingkup (Kota / Acara / Bersama)
          <select name="scope">
            <option value="shared" ${selectedLoc === 'shared' ? 'selected' : ''}>Kebutuhan Bersama (lintas kota)</option>
            ${snap.cities.map((c) => `<option value="city:${esc(c.id)}" ${selectedLoc === `city:${c.id}` ? 'selected' : ''}>Seluruh Kota: ${esc(c.name)}</option>`).join('')}
            ${snap.events.map((e) => `<option value="event:${esc(e.id)}" ${selectedLoc === `event:${e.id}` ? 'selected' : ''}>Acara: ${esc(e.name)} (${esc(citiesById.get(e.city_id)?.name || '')})</option>`).join('')}
          </select>
        </label>
        <label class="field">Kategori
          <select name="categoryId">
            <option value="">Pilih kategori</option>
            ${snap.budgetCategories.map((c) => `<option value="${esc(c.id)}" ${existing?.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="form-row-2">
        <label class="field">Estimasi Anggaran (Rp)
          <input name="estimatedAmount" type="number" min="0" value="${existing?.estimated_amount ?? 0}" required>
        </label>
        <label class="field">Nilai Kesepakatan Aktual (Rp)
          <input name="agreedAmount" type="number" min="0" value="${existing?.agreed_amount ?? ''}" placeholder="Kosongkan jika belum deal">
        </label>
      </div>
      <div class="form-row-2">
        <label class="field">Jatuh Tempo
          <input name="dueDate" type="date" value="${esc(existing?.due_date || '')}">
        </label>
        <label class="field">Vendor Terkait (opsional)
          <select name="vendorId">
            <option value="">Tanpa vendor</option>
            ${snap.vendors.map((v) => `<option value="${esc(v.id)}" ${existing?.vendor_id === v.id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="form-row-2">
        <label class="field">Penanggung Jawab (PIC)
          <input name="pic" value="${esc(existing?.pic || '')}" placeholder="Mis. Shadiq / Bendahara">
        </label>
        <label class="field">Tautan Bukti / Invoice (opsional)
          <input name="proofUrl" value="${esc(existing?.proof_url || '')}" placeholder="https://...">
        </label>
      </div>
      <label class="field">Catatan
        <textarea name="notes">${esc(existing?.notes || '')}</textarea>
      </label>
    `, async (fd, _form, modal) => {
      const sc = String(fd.get('scope') || 'shared');
      await mutate({
        action: 'upsertBudgetItem',
        id: existing?.id,
        title: fd.get('title'),
        cityId: sc.startsWith('city:') ? sc.slice(5) : null,
        eventId: sc.startsWith('event:') ? sc.slice(6) : null,
        categoryId: fd.get('categoryId') || null,
        vendorId: fd.get('vendorId') || null,
        estimatedAmount: fd.get('estimatedAmount'),
        agreedAmount: fd.get('agreedAmount'),
        dueDate: fd.get('dueDate'),
        pic: fd.get('pic'),
        proofUrl: fd.get('proofUrl'),
        notes: fd.get('notes'),
      });
      modal.close();
    });
  };

  if ($('#btn-add-budget', el)) $('#btn-add-budget', el).onclick = () => openBudgetModal();
  if ($('#btn-add-budget-empty', el)) $('#btn-add-budget-empty', el).onclick = () => openBudgetModal();
  $$('[data-edit-item]', el).forEach((b) => {
    b.onclick = () => openBudgetModal(snap.budgetItems.find((x) => x.id === b.dataset.editItem));
  });
  $$('[data-del-item]', el).forEach((b) => {
    b.onclick = () => {
      if (confirm('Hapus item anggaran ini?')) mutate({ action: 'deleteBudgetItem', id: b.dataset.delItem }, 'Item dihapus');
    };
  });

  // Payment drawer modal with full payment history
  $$('[data-pay-item]', el).forEach((b) => {
    b.onclick = () => {
      const item = snap.budgetItems.find((x) => x.id === b.dataset.payItem);
      const hist = snap.payments.filter((p) => p.budget_item_id === item.id);
      const fin = itemFinancials(item, paidByItem);
      openModal(`Pembayaran — ${item.title}`, `
        <div class="alert alert-sage" style="justify-content:space-between;flex-wrap:wrap">
          <span>Komitmen: <strong>${rupiah(fin.commitment)}</strong></span>
          <span>Dibayar: <strong>${rupiah(fin.paid)}</strong></span>
          <span>Sisa: <strong>${rupiah(fin.remaining)}</strong></span>
        </div>
        <div class="form-row-2">
          <label class="field">Nominal (Rp)
            <input name="amount" type="number" min="1" value="${fin.remaining > 0 ? fin.remaining : ''}" required>
          </label>
          <label class="field">Jenis Pembayaran
            <select name="paymentType">
              <option value="dp">DP</option>
              <option value="installment" selected>Cicilan / Termin</option>
              <option value="final">Pelunasan</option>
              <option value="refund">Pengembalian (Refund)</option>
            </select>
          </label>
        </div>
        <div class="form-row-2">
          <label class="field">Tanggal Bayar
            <input name="paymentDate" type="date" value="${todayStr()}" required>
          </label>
          <label class="field">Sumber Dana
            <select name="fundingSourceId">
              <option value="">Tidak ditentukan</option>
              ${snap.fundingSources.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="form-row-2">
          <label class="field">Metode
            <input name="method" value="Transfer Bank">
          </label>
          <label class="field">No. Referensi / Catatan
            <input name="reference" placeholder="Mis. Termin 1 / BCA">
          </label>
        </div>
        <label class="field">Bukti Pembayaran (Unggah foto / tautan)
          <input name="proofFile" type="file" accept="image/*" id="pay-proof-file">
          <input name="proofUrl" id="pay-proof-url" placeholder="Atau tempel tautan https://...">
        </label>
        ${hist.length ? `
          <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:4px">
            <strong style="font-size:12px;color:var(--muted);text-transform:uppercase">Riwayat Transaksi (${hist.length})</strong>
            <div class="list-stack" style="margin-top:6px">
              ${hist.map((p) => `
                <div class="list-row" style="padding:7px 0">
                  <div class="list-row-main">
                    <strong>${p.payment_type === 'refund' ? 'Refund' : p.payment_type.toUpperCase()} · ${formatDate(p.payment_date, true)}</strong>
                    <small>${esc(p.method)}${p.reference ? ` · ${esc(p.reference)}` : ''}</small>
                  </div>
                  <div class="list-row-actions">
                    <strong style="color:${p.payment_type === 'refund' ? 'var(--danger)' : 'var(--sage)'}">${p.payment_type === 'refund' ? '-' : ''}${rupiah(p.amount)}</strong>
                    <button type="button" class="btn btn-danger btn-sm" data-rm-pay="${esc(p.id)}">✕</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      `, async (fd, _f, modal) => {
        await mutate({
          action: 'recordPayment',
          budgetItemId: item.id,
          amount: fd.get('amount'),
          paymentType: fd.get('paymentType'),
          paymentDate: fd.get('paymentDate'),
          fundingSourceId: fd.get('fundingSourceId') || null,
          method: fd.get('method'),
          reference: fd.get('reference'),
          proofUrl: fd.get('proofUrl'),
        }, 'Pembayaran berhasil dicatat');
        modal.close();
      }, {
        submitLabel: 'Catat Pembayaran',
        onOpen: (modal) => {
          const fi = $('#pay-proof-file', modal);
          if (fi) fi.onchange = async () => {
            if (!fi.files[0]) return;
            try { $('#pay-proof-url', modal).value = await compressImageFile(fi.files[0], 640, 0.7); toast('Foto bukti siap disimpan'); }
            catch (e) { toast(e.message, true); }
          };
          $$('[data-rm-pay]', modal).forEach((rb) => {
            rb.onclick = async () => {
              if (!confirm('Hapus catatan pembayaran ini?')) return;
              await mutate({ action: 'deletePayment', id: rb.dataset.rmPay }, 'Pembayaran dihapus');
              modal.close();
            };
          });
        },
      });
    };
  });

  if ($('#btn-manage-cats', el)) {
    $('#btn-manage-cats', el).onclick = () => {
      openModal('Kelola Kategori Anggaran', `
        <div class="form-row-2">
          <input name="name" placeholder="Nama kategori baru" required>
          <input name="budgetLimit" type="number" min="0" placeholder="Batas anggaran (Rp, opsional)">
        </div>
        <button type="submit" class="btn btn-primary btn-sm" style="justify-self:start">+ Tambah Kategori</button>
        <div class="list-stack" style="border-top:1px solid var(--border);padding-top:10px;max-height:260px;overflow:auto">
          ${snap.budgetCategories.map((c) => `
            <div class="list-row" style="padding:7px 0">
              <div class="list-row-main"><strong>${esc(c.name)}</strong><small>${c.budget_limit > 0 ? `Batas: ${rupiah(c.budget_limit)}` : 'Tanpa batas khusus'}</small></div>
              <button type="button" class="btn btn-danger btn-sm" data-del-cat="${esc(c.id)}">Hapus</button>
            </div>
          `).join('')}
        </div>
      `, async (fd, _f, modal) => {
        await mutate({ action: 'upsertCategory', name: fd.get('name'), budgetLimit: fd.get('budgetLimit') || 0 }, 'Kategori ditambahkan');
        modal.close();
      }, {
        onOpen: (modal) => {
          $$('[data-del-cat]', modal).forEach((db) => {
            db.onclick = async () => {
              if (!confirm('Hapus kategori ini?')) return;
              await mutate({ action: 'deleteCategory', id: db.dataset.delCat }, 'Kategori dihapus');
              modal.close();
            };
          });
        },
      });
    };
  }

  if ($('#btn-export-budget', el)) {
    $('#btn-export-budget', el).onclick = () => {
      downloadCsv(
        'anggaran-menujuhalal.csv',
        ['Kebutuhan', 'Kota', 'Acara', 'Kategori', 'Estimasi', 'Kesepakatan', 'Dibayar', 'Sisa', 'Jatuh Tempo', 'Status', 'PIC'],
        filteredItems.map(({ item, fin }) => {
          const ev = item.event_id ? eventsById.get(item.event_id) : null;
          const city = item.city_id ? citiesById.get(item.city_id) : (ev ? citiesById.get(ev.city_id) : null);
          return [item.title, city?.name || 'Bersama', ev?.name || 'Bersama', catsById.get(item.category_id)?.name || '', fin.est, fin.agreed ?? '', fin.paid, fin.remaining, item.due_date || '', fin.status, item.pic || ''];
        })
      );
    };
  }

  // Funding sources & savings modals
  const openSourceModal = (existing = null) => {
    openModal(existing ? 'Ubah Sumber Dana' : 'Tambah Sumber Dana', `
      <label class="field">Nama Sumber Dana<input name="name" value="${esc(existing?.name || '')}" required></label>
      <div class="form-row-2">
        <label class="field">Jenis
          <select name="sourceType">
            <option value="groom" ${existing?.source_type === 'groom' ? 'selected' : ''}>Tabungan CPP</option>
            <option value="bride" ${existing?.source_type === 'bride' ? 'selected' : ''}>Tabungan CPW</option>
            <option value="family" ${existing?.source_type === 'family' ? 'selected' : ''}>Kontribusi Keluarga</option>
            <option value="other" ${existing?.source_type === 'other' ? 'selected' : ''}>Lainnya</option>
          </select>
        </label>
        <label class="field">Target Dana (Rp)<input name="targetAmount" type="number" min="0" value="${existing?.target_amount ?? 0}"></label>
      </div>
      <div class="form-row-2">
        <label class="field">Saldo Awal (Rp)<input name="initialBalance" type="number" min="0" value="${existing?.initial_balance ?? 0}"></label>
        <label class="field">Target Nabung Bulanan (Rp)<input name="monthlySavingTarget" type="number" min="0" value="${existing?.monthly_saving_target ?? 0}"></label>
      </div>
      <label class="field">Catatan<textarea name="notes">${esc(existing?.notes || '')}</textarea></label>
    `, async (fd, _f, modal) => {
      await mutate({
        action: 'upsertFundingSource',
        id: existing?.id,
        name: fd.get('name'),
        sourceType: fd.get('sourceType'),
        targetAmount: fd.get('targetAmount'),
        initialBalance: fd.get('initialBalance'),
        monthlySavingTarget: fd.get('monthlySavingTarget'),
        notes: fd.get('notes'),
      });
      modal.close();
    });
  };
  if ($('#btn-add-source', el)) $('#btn-add-source', el).onclick = () => openSourceModal();
  $$('[data-edit-source]', el).forEach((b) => {
    b.onclick = () => openSourceModal(snap.fundingSources.find((x) => x.id === b.dataset.editSource));
  });
  if ($('#btn-add-saving', el)) {
    $('#btn-add-saving', el).onclick = () => {
      openModal('Catat Mutasi Dana / Tabungan', `
        <label class="field">Sumber Dana
          <select name="fundingSourceId" required>
            ${snap.fundingSources.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
          </select>
        </label>
        <div class="form-row-2">
          <label class="field">Arah<select name="direction"><option value="in">Penambahan (+)</option><option value="out">Penarikan (-)</option></select></label>
          <label class="field">Nominal (Rp)<input name="amount" type="number" min="1" required></label>
        </div>
        <div class="form-row-2">
          <label class="field">Tanggal<input name="transactionDate" type="date" value="${todayStr()}" required></label>
          <label class="field">Keterangan<input name="title" placeholder="Mis. Gaji Desember / Hadiah Keluarga" required></label>
        </div>
        <label class="field">Catatan<textarea name="notes"></textarea></label>
      `, async (fd, _f, modal) => {
        await mutate({
          action: 'addSavingsTransaction',
          fundingSourceId: fd.get('fundingSourceId'),
          direction: fd.get('direction'),
          amount: fd.get('amount'),
          transactionDate: fd.get('transactionDate'),
          title: fd.get('title'),
          notes: fd.get('notes'),
        }, 'Mutasi dana tercatat');
        modal.close();
      });
    };
  }
  $$('[data-del-saving]', el).forEach((b) => {
    b.onclick = () => {
      if (confirm('Hapus riwayat tabungan ini?')) mutate({ action: 'deleteSavingsTransaction', id: b.dataset.delSaving }, 'Riwayat dihapus');
    };
  });
}
