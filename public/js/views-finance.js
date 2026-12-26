import { $, $$, buildPaidMap, canWrite, esc, itemFinancials, matchesAgenda, openModal, rupiah, toast } from './utils.js';

export function renderFinance(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'budget_items');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));
  const paidByItem = buildPaidMap(snap.payments);

  const items = snap.budgetItems
    .filter((i) => matchesAgenda(i, filter))
    .map((item) => ({ item, fin: itemFinancials(item, paidByItem) }));

  const totalCost = items.reduce((n, x) => n + x.fin.commitment, 0);
  const totalPaid = items.reduce((n, x) => n + x.fin.paid, 0);
  const totalRem = items.reduce((n, x) => n + x.fin.remaining, 0);

  el.innerHTML = `
    <div class="summary-strip">
      <div class="metric-card">
        <span class="metric-label">Total Anggaran</span>
        <strong class="metric-value wine">${rupiah(totalCost)}</strong>
        <span class="metric-sub">${items.length} kebutuhan</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Sudah Dibayar</span>
        <strong class="metric-value sage">${rupiah(totalPaid)}</strong>
        <span class="metric-sub">${totalCost > 0 ? Math.round((totalPaid / totalCost) * 100) : 0}% terbayar</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Sisa Pembayaran</span>
        <strong class="metric-value ${totalRem > 0 ? 'danger' : ''}">${rupiah(totalRem)}</strong>
        <span class="metric-sub">${totalRem > 0 ? 'Perlu dilunasi' : 'Semua lunas'}</span>
      </div>
    </div>

    ${editable ? `
      <form id="budget-quick" class="quick-form">
        <div class="quick-row cols-3-btn">
          <input id="b-title" name="title" placeholder="Nama kebutuhan (mis. Catering / Gedung)" required>
          <input name="amount" type="number" min="0" placeholder="Total biaya (Rp)" required>
          <input name="paidAmount" type="number" min="0" placeholder="Sudah dibayar (opsional)">
          <button type="submit" class="btn btn-primary">+ Tambah</button>
        </div>
      </form>
    ` : ''}

    <div class="card">
      ${items.length ? `
        <div class="list-stack">
          ${items.map(({ item, fin }) => {
            const evName = item.event_id ? eventsById.get(item.event_id)?.name : '';
            return `
              <div class="list-row">
                <div class="list-row-main">
                  <strong>${esc(item.title)}</strong>
                  <small>
                    Dibayar ${rupiah(fin.paid)} · Sisa ${rupiah(fin.remaining)}
                    ${evName ? ` · <span class="pill" style="padding:2px 7px">${esc(evName)}</span>` : ''}
                    ${item.dowry_item_id ? ' · <span class="pill pill-gold" style="padding:2px 7px">Seserahan</span>' : ''}
                    ${item.vendor_id ? ' · <span class="pill pill-sage" style="padding:2px 7px">Vendor</span>' : ''}
                  </small>
                </div>
                <div class="list-row-actions">
                  <strong style="font-family:var(--font-display);font-size:21px;color:var(--ink);margin-right:4px">${rupiah(fin.commitment)}</strong>
                  ${fin.remaining === 0 && fin.commitment > 0 ? `<span class="pill pill-sage">Lunas</span>` : (editable ? `<button type="button" class="btn btn-primary btn-sm" data-payoff="${esc(item.id)}">✓ Lunasi</button>` : '')}
                  ${editable ? `
                    <button type="button" class="btn btn-secondary btn-sm" data-edit-b="${esc(item.id)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-b="${esc(item.id)}">Hapus</button>
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
        <div class="total-footer">
          <span>Total Anggaran</span>
          <strong>${rupiah(totalCost)}</strong>
        </div>
      ` : `
        <div class="empty-state">
          <h3>Belum ada catatan anggaran</h3>
          <p>Masukkan nama kebutuhan dan biayanya — total, terbayar, dan sisa langsung dihitung otomatis.</p>
        </div>
      `}
    </div>
  `;

  if ($('#budget-quick', el)) {
    $('#budget-quick', el).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const btn = e.target.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await mutate({
          action: 'upsertBudgetItem',
          title: fd.get('title'),
          amount: fd.get('amount'),
          paidAmount: fd.get('paidAmount'),
          eventId: filter !== 'all' ? filter : null,
        }, 'Kebutuhan ditambahkan');
        const t = $('#b-title');
        if (t) t.focus();
      } catch (err) {
        toast(err.message || 'Gagal menyimpan', true);
        btn.disabled = false;
      }
    };
  }

  $$('[data-payoff]', el).forEach((b) => {
    b.onclick = () => {
      const found = items.find((x) => x.item.id === b.dataset.payoff);
      if (!found) return;
      mutate({
        action: 'upsertBudgetItem',
        id: found.item.id,
        title: found.item.title,
        paidAmount: found.fin.commitment,
      }, 'Ditandai lunas ✓');
    };
  });

  $$('[data-edit-b]', el).forEach((b) => {
    b.onclick = () => {
      const found = items.find((x) => x.item.id === b.dataset.editB);
      if (!found) return;
      const { item, fin } = found;
      openModal('Edit Anggaran', `
        <label class="field">Nama Kebutuhan<input name="title" value="${esc(item.title)}" required></label>
        <div class="form-row-2">
          <label class="field">Total Biaya (Rp)<input name="amount" type="number" min="0" value="${fin.commitment}" required></label>
          <label class="field">Sudah Dibayar (Rp)<input name="paidAmount" type="number" min="0" value="${fin.paid}"></label>
        </div>
        ${snap.events.length ? `
          <label class="field">Agenda (opsional)
            <select name="eventId">
              <option value="">Umum / Semua Agenda</option>
              ${snap.events.map((ev) => `<option value="${esc(ev.id)}" ${item.event_id === ev.id ? 'selected' : ''}>${esc(ev.name)}</option>`).join('')}
            </select>
          </label>
        ` : ''}
        <label class="field">Catatan (opsional)<textarea name="notes">${esc(item.notes || '')}</textarea></label>
      `, async (fd, _f, modal) => {
        await mutate({
          action: 'upsertBudgetItem',
          id: item.id,
          title: fd.get('title'),
          amount: fd.get('amount'),
          paidAmount: fd.get('paidAmount'),
          eventId: fd.has('eventId') ? (fd.get('eventId') || null) : undefined,
          notes: fd.get('notes'),
        }, 'Anggaran diperbarui');
        modal.close();
      });
    };
  });

  $$('[data-del-b]', el).forEach((b) => {
    b.onclick = () => {
      if (confirm('Hapus item anggaran ini?')) {
        mutate({ action: 'deleteBudgetItem', id: b.dataset.delB }, 'Item dihapus');
      }
    };
  });
}
