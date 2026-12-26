import { $, $$, canWrite, esc, matchesAgenda, normalizeHref, openModal, rupiah, toast } from './utils.js';

const SERVICES = ['Catering', 'Dekorasi', 'MUA & Busana', 'Dokumentasi', 'Gedung / Venue', 'WO', 'Lainnya'];

function simpleStatus(s) {
  if (['Lunas', 'Selesai'].includes(s)) return { label: 'Lunas', cls: 'pill-sage', next: 'Dalam pencarian' };
  if (['Terkonfirmasi', 'DP dibayarkan'].includes(s)) return { label: 'Deal', cls: 'pill-gold', next: 'Lunas' };
  return { label: 'Kandidat', cls: '', next: 'Terkonfirmasi' };
}

export function renderVendors(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'vendors');
  const veByVendor = new Map();
  for (const ve of snap.vendorEvents || []) {
    if (!veByVendor.has(ve.vendor_id)) veByVendor.set(ve.vendor_id, []);
    veByVendor.get(ve.vendor_id).push(ve.event_id);
  }

  const vendors = snap.vendors.filter((v) => {
    if (filter === 'all') return true;
    const extra = veByVendor.get(v.id) || [];
    return matchesAgenda(v, filter) || extra.includes(filter);
  });

  const dealVendors = vendors.filter((v) => ['Terkonfirmasi', 'DP dibayarkan', 'Lunas', 'Selesai'].includes(v.status));
  const totalVendorCost = dealVendors.reduce((n, v) => n + Number(v.agreed_price ?? v.quoted_price ?? 0), 0);

  el.innerHTML = `
    <div class="summary-strip">
      <div class="metric-card">
        <span class="metric-label">Vendor Deal</span>
        <strong class="metric-value sage">${dealVendors.length} / ${vendors.length}</strong>
        <span class="metric-sub">Klik status untuk mengubah</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Total Nilai Vendor Deal</span>
        <strong class="metric-value wine">${rupiah(totalVendorCost)}</strong>
        <span class="metric-sub">Otomatis masuk ke Anggaran</span>
      </div>
    </div>

    ${editable ? `
      <form id="vendor-quick" class="quick-form">
        <div class="quick-row cols-4-btn">
          <input id="v-name" name="name" placeholder="Nama vendor" required>
          <select name="serviceType">${SERVICES.map((s) => `<option>${s}</option>`).join('')}</select>
          <input name="price" type="number" min="0" placeholder="Harga (Rp, opsional)">
          <input name="contact" placeholder="No. HP / IG (opsional)">
          <button type="submit" class="btn btn-primary">+ Tambah</button>
        </div>
      </form>
    ` : ''}

    <div class="card">
      ${vendors.length ? `
        <div class="list-stack">
          ${vendors.map((v) => {
            const st = simpleStatus(v.status);
            const price = Number(v.agreed_price ?? v.quoted_price ?? 0);
            const contact = v.phone || v.social_media || '';
            const isUrl = /^https?:\/\/|\./.test(contact) && !/^[0-9+\s-]+$/.test(contact);
            return `
              <div class="list-row">
                <div class="list-row-main">
                  <strong>${esc(v.name)}</strong>
                  <small>
                    <span class="pill" style="padding:2px 7px">${esc(v.service_type || 'Vendor')}</span>
                    ${contact ? ` · ${isUrl ? `<a href="${esc(normalizeHref(contact))}" target="_blank" rel="noopener">${esc(contact)} ↗</a>` : esc(contact)}` : ''}
                  </small>
                </div>
                <div class="list-row-actions">
                  ${price > 0 ? `<strong style="font-family:var(--font-display);font-size:20px;color:var(--ink);margin-right:4px">${rupiah(price)}</strong>` : ''}
                  ${editable ? `<button type="button" class="pill ${st.cls}" data-cycle-v="${esc(v.id)}" title="Klik untuk ganti status">${st.label}</button>` : `<span class="pill ${st.cls}">${st.label}</span>`}
                  ${editable ? `
                    <button type="button" class="btn btn-secondary btn-sm" data-edit-v="${esc(v.id)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-v="${esc(v.id)}">Hapus</button>
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="empty-state">
          <h3>Belum ada vendor</h3>
          <p>Catat vendor pilihan Anda di atas. Saat status diubah menjadi "Deal", biayanya otomatis tersinkron ke Anggaran.</p>
        </div>
      `}
    </div>
  `;

  if ($('#vendor-quick', el)) {
    $('#vendor-quick', el).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const btn = e.target.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await mutate({
          action: 'upsertVendor',
          name: fd.get('name'),
          serviceType: fd.get('serviceType'),
          price: fd.get('price') || 0,
          contact: fd.get('contact'),
          eventIds: filter !== 'all' ? [filter] : [],
          status: 'Dalam pencarian',
        }, 'Vendor ditambahkan');
        const inp = $('#v-name');
        if (inp) inp.focus();
      } catch (err) {
        toast(err.message || 'Gagal menambah vendor', true);
        btn.disabled = false;
      }
    };
  }

  $$('[data-cycle-v]', el).forEach((b) => {
    b.onclick = () => {
      const v = snap.vendors.find((x) => x.id === b.dataset.cycleV);
      if (!v) return;
      const st = simpleStatus(v.status);
      mutate({
        action: 'upsertVendor',
        id: v.id,
        name: v.name,
        status: st.next,
        syncBudget: ['Terkonfirmasi', 'Lunas'].includes(st.next),
      }, `Status: ${simpleStatus(st.next).label}`);
    };
  });

  $$('[data-edit-v]', el).forEach((b) => {
    b.onclick = () => {
      const v = snap.vendors.find((x) => x.id === b.dataset.editV);
      if (!v) return;
      const st = simpleStatus(v.status);
      openModal('Edit Vendor', `
        <label class="field">Nama Vendor<input name="name" value="${esc(v.name)}" required></label>
        <div class="form-row-2">
          <label class="field">Layanan<select name="serviceType">${SERVICES.map((s) => `<option ${(v.service_type || 'Lainnya') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
          <label class="field">Status
            <select name="status">
              <option value="Dalam pencarian" ${st.label === 'Kandidat' ? 'selected' : ''}>Kandidat</option>
              <option value="Terkonfirmasi" ${st.label === 'Deal' ? 'selected' : ''}>Deal</option>
              <option value="Lunas" ${st.label === 'Lunas' ? 'selected' : ''}>Lunas</option>
            </select>
          </label>
        </div>
        <div class="form-row-2">
          <label class="field">Harga (Rp)<input name="price" type="number" min="0" value="${v.agreed_price ?? v.quoted_price ?? 0}"></label>
          <label class="field">No. HP / Link IG (opsional)<input name="contact" value="${esc(v.phone || v.social_media || '')}"></label>
        </div>
        <label class="field">Catatan (opsional)<textarea name="negotiationNotes">${esc(v.negotiation_notes || '')}</textarea></label>
      `, async (fd, _f, modal) => {
        const nextStatus = fd.get('status');
        await mutate({
          action: 'upsertVendor',
          id: v.id,
          name: fd.get('name'),
          serviceType: fd.get('serviceType'),
          status: nextStatus,
          price: fd.get('price') || 0,
          contact: fd.get('contact'),
          negotiationNotes: fd.get('negotiationNotes'),
          syncBudget: ['Terkonfirmasi', 'Lunas'].includes(nextStatus),
        }, 'Vendor diperbarui');
        modal.close();
      });
    };
  });

  $$('[data-del-v]', el).forEach((b) => {
    b.onclick = () => {
      if (confirm('Hapus vendor ini?')) mutate({ action: 'deleteVendor', id: b.dataset.delV }, 'Vendor dihapus');
    };
  });
}
