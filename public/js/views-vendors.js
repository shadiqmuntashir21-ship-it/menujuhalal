import { $, $$, buildPaidMap, canWrite, esc, formatDate, matchesContext, openModal, rupiah, todayStr } from './utils.js';

const VENDOR_STATUSES = [
  'Dalam pencarian',
  'Sudah dihubungi',
  'Dalam perbandingan',
  'Negosiasi',
  'Terkonfirmasi',
  'DP dibayarkan',
  'Lunas',
  'Selesai',
  'Dibatalkan',
];

let activeTab = 'list';
let statusFilter = 'all';
let serviceFilter = 'all';
let search = '';

const statusPill = (s) => {
  if (['Lunas', 'Selesai'].includes(s)) return 'pill-sage';
  if (['Terkonfirmasi', 'DP dibayarkan'].includes(s)) return 'pill-gold';
  if (s === 'Dibatalkan') return 'pill-danger';
  if (['Negosiasi', 'Dalam perbandingan'].includes(s)) return 'pill-wine';
  return '';
};

export function renderVendors(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'vendors');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));
  const citiesById = new Map(snap.cities.map((c) => [c.id, c]));
  const paidByItem = buildPaidMap(snap.payments);
  const budgetByVendor = new Map(snap.budgetItems.filter((i) => i.vendor_id).map((i) => [i.vendor_id, i]));
  const veMap = new Map();
  for (const ve of snap.vendorEvents || []) {
    if (!veMap.has(ve.vendor_id)) veMap.set(ve.vendor_id, []);
    veMap.get(ve.vendor_id).push(ve.event_id);
  }

  const services = [...new Set(snap.vendors.map((v) => v.service_type).filter(Boolean))];
  const scopedVendors = snap.vendors.filter((v) => matchesContext(v, filter, eventsById));
  const filtered = scopedVendors.filter((v) => {
    if (statusFilter !== 'all' && v.status !== statusFilter) return false;
    if (serviceFilter !== 'all' && v.service_type !== serviceFilter) return false;
    if (search && !`${v.name} ${v.service_type} ${v.contact_name} ${v.package_name}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const compareVendors = filtered.filter((v) => v.status !== 'Dibatalkan');

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div class="tabs">
        <button class="tab-btn ${activeTab === 'list' ? 'active' : ''}" data-vtab="list">Daftar Vendor (${scopedVendors.length})</button>
        <button class="tab-btn ${activeTab === 'compare' ? 'active' : ''}" data-vtab="compare">Bandingkan Penawaran</button>
      </div>
      ${editable ? `<button class="btn btn-primary btn-sm" id="btn-add-vendor">+ Tambah Vendor</button>` : ''}
    </div>

    <div class="toolbar">
      <input class="search-input" id="v-search" placeholder="Cari vendor, layanan, kontak..." value="${esc(search)}">
      <select id="v-service">
        <option value="all">Semua Layanan</option>
        ${services.map((s) => `<option ${serviceFilter === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
      </select>
      <select id="v-status">
        <option value="all">Semua Status</option>
        ${VENDOR_STATUSES.map((s) => `<option ${statusFilter === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
      </select>
    </div>

    ${activeTab === 'list' ? `
      <div class="card">
        ${filtered.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Vendor</th>
                  <th>Kota / Acara</th>
                  <th>Penawaran / Deal</th>
                  <th>Terbayar</th>
                  <th>Sisa</th>
                  <th>Status</th>
                  ${editable ? '<th>Aksi</th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${filtered.map((v) => {
                  const bi = budgetByVendor.get(v.id);
                  const netPaid = bi ? Math.max(0, Number(paidByItem.get(bi.id) || 0)) : Number(v.dp_amount || 0);
                  const target = v.agreed_price !== null && v.agreed_price !== undefined ? Number(v.agreed_price) : Number(v.quoted_price || 0);
                  const rem = Math.max(0, target - netPaid);
                  const evIds = veMap.get(v.id) || (v.event_id ? [v.event_id] : []);
                  const evLabel = evIds.length ? evIds.map((id) => eventsById.get(id)?.name || '').filter(Boolean).join(', ') : (citiesById.get(v.city_id)?.name || 'Lintas Kota');
                  return `
                    <tr>
                      <td class="cell-primary">
                        <strong>${esc(v.name)}</strong>
                        <small style="color:var(--muted);display:block">${esc(v.service_type)}${v.package_name ? ` · ${esc(v.package_name)}` : ''}${v.phone ? ` · ${esc(v.phone)}` : ''}</small>
                      </td>
                      <td data-label="Acara">${esc(evLabel)}</td>
                      <td data-label="Harga">${v.agreed_price !== null && v.agreed_price !== undefined ? `<strong>${rupiah(v.agreed_price)}</strong><br><small class="muted">Awal: ${rupiah(v.quoted_price)}</small>` : rupiah(v.quoted_price)}</td>
                      <td data-label="Terbayar"><strong style="color:var(--sage)">${rupiah(netPaid)}</strong></td>
                      <td data-label="Sisa"><strong style="color:${rem > 0 ? 'var(--wine)' : 'var(--muted)'}">${rupiah(rem)}</strong></td>
                      <td data-label="Status"><span class="pill ${statusPill(v.status)}">${esc(v.status)}</span></td>
                      ${editable ? `
                        <td class="cell-actions">
                          <button class="btn btn-primary btn-sm" data-pay-vendor="${esc(v.id)}">Bayar</button>
                          <button class="btn btn-secondary btn-sm" data-quote-vendor="${esc(v.id)}">Paket</button>
                          <button class="btn btn-secondary btn-sm" data-edit-vendor="${esc(v.id)}">Ubah</button>
                          <button class="btn btn-danger btn-sm" data-del-vendor="${esc(v.id)}">✕</button>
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
            <h3>Belum ada data vendor</h3>
            <p>Catat kandidat venue, catering, MUA, dekorasi, dan dokumentasi. Vendor yang dikonfirmasi otomatis masuk ke Anggaran tanpa pencatatan ganda.</p>
            ${editable ? `<button class="btn btn-primary" id="btn-add-vendor-empty">+ Tambah Vendor Pertama</button>` : ''}
          </div>
        `}
      </div>
    ` : `
      <div class="grid-3">
        ${compareVendors.length ? compareVendors.map((v) => {
          const quotes = snap.vendorQuotations.filter((q) => q.vendor_id === v.id);
          return `
            <div class="card" style="display:flex;flex-direction:column;gap:10px">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                <div>
                  <span class="pill">${esc(v.service_type)}</span>
                  <h3 style="margin-top:6px;font-size:22px">${esc(v.name)}</h3>
                </div>
                <span class="pill ${statusPill(v.status)}">${esc(v.status)}</span>
              </div>
              <div style="font-family:var(--font-display);font-size:24px;color:var(--wine)">${rupiah(v.agreed_price ?? v.quoted_price)}</div>
              <div class="card-sub">Rating: ${v.rating > 0 ? '★'.repeat(v.rating) + '☆'.repeat(5 - v.rating) : 'Belum dinilai'} · ${esc(citiesById.get(v.city_id)?.name || 'Semua kota')}</div>
              ${v.pros_notes ? `<div style="font-size:12px;color:var(--sage-dark)">✓ ${esc(v.pros_notes)}</div>` : ''}
              ${v.cons_notes ? `<div style="font-size:12px;color:var(--danger)">− ${esc(v.cons_notes)}</div>` : ''}
              <div style="border-top:1px solid var(--border);padding-top:8px;display:grid;gap:6px">
                <strong style="font-size:11.5px;color:var(--muted);text-transform:uppercase">Paket Penawaran (${quotes.length})</strong>
                ${quotes.length ? quotes.map((q) => `
                  <div style="padding:8px;border:1px solid ${q.is_selected ? 'var(--sage)' : 'var(--border)'};background:${q.is_selected ? 'var(--sage-soft)' : 'var(--bg-elevated)'};border-radius:10px">
                    <div style="display:flex;justify-content:space-between;gap:8px">
                      <strong style="font-size:12.5px">${esc(q.package_title)}</strong>
                      <strong style="font-size:12.5px;color:var(--wine)">${rupiah(q.price)}</strong>
                    </div>
                    ${q.inclusions ? `<small style="color:var(--muted);display:block;margin:3px 0">${esc(q.inclusions)}</small>` : ''}
                    ${editable && !q.is_selected ? `<button class="btn btn-primary btn-sm" style="margin-top:6px;width:100%" data-select-quote="${esc(q.id)}">Pilih &amp; Konfirmasi Paket</button>` : q.is_selected ? `<span class="pill pill-sage" style="margin-top:4px">Paket Terpilih</span>` : ''}
                  </div>
                `).join('') : '<span class="card-sub">Belum ada detail paket pembanding.</span>'}
              </div>
              ${editable ? `<button class="btn btn-secondary btn-sm" style="margin-top:auto" data-quote-vendor="${esc(v.id)}">+ Tambah Paket Penawaran</button>` : ''}
            </div>
          `;
        }).join('') : `<div class="card empty-state" style="grid-column:1/-1"><h3>Tidak ada vendor untuk dibandingkan</h3><p>Tambahkan beberapa kandidat vendor pada layanan yang sama untuk membandingkan paket dan harga.</p></div>`}
      </div>
    `}
  `;

  $$('[data-vtab]', el).forEach((b) => { b.onclick = () => { activeTab = b.dataset.vtab; renderVendors(el, ctx); }; });
  if ($('#v-search', el)) {
    $('#v-search', el).oninput = (e) => {
      search = e.target.value;
      const pos = e.target.selectionStart;
      renderVendors(el, ctx);
      const next = $('#v-search', el);
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    };
  }
  $('#v-service', el).onchange = (e) => { serviceFilter = e.target.value; renderVendors(el, ctx); };
  $('#v-status', el).onchange = (e) => { statusFilter = e.target.value; renderVendors(el, ctx); };

  const openVendorModal = (existing = null) => {
    const selectedEvs = new Set(veMap.get(existing?.id) || (existing?.event_id ? [existing.event_id] : (filter.startsWith('event:') ? [filter.slice(6)] : [])));
    openModal(existing ? `Ubah Vendor — ${existing.name}` : 'Tambah Vendor', `
      <div class="form-row-2">
        <label class="field">Nama Vendor<input name="name" value="${esc(existing?.name || '')}" required placeholder="Mis. Maharani Catering"></label>
        <label class="field">Jenis Layanan<input name="serviceType" value="${esc(existing?.service_type || '')}" placeholder="Catering, Dekorasi, MUA..." required></label>
      </div>
      <div class="form-row-2">
        <label class="field">Kota<select name="cityId"><option value="">Semua / Lintas Kota</option>${snap.cities.map((c) => `<option value="${esc(c.id)}" ${(existing?.city_id || (filter.startsWith('city:') ? filter.slice(5) : '')) === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label class="field">Kategori Anggaran<select name="categoryId"><option value="">Pilih kategori</option>${snap.budgetCategories.map((c) => `<option value="${esc(c.id)}" ${existing?.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      </div>
      <div class="field">Acara yang Dilayani
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${snap.events.map((e) => `<label class="field-check" style="background:var(--bg-elevated);padding:6px 10px;border:1px solid var(--border);border-radius:8px;font-size:12px"><input type="checkbox" name="ev_${esc(e.id)}" ${selectedEvs.has(e.id) ? 'checked' : ''}>${esc(e.name)}</label>`).join('')}
        </div>
      </div>
      <div class="form-row-2">
        <label class="field">Harga Penawaran (Rp)<input name="quotedPrice" type="number" min="0" value="${existing?.quoted_price ?? 0}"></label>
        <label class="field">Harga Kesepakatan (Rp)<input name="agreedPrice" type="number" min="0" value="${existing?.agreed_price ?? ''}" placeholder="Isi jika sudah deal"></label>
      </div>
      <div class="form-row-2">
        <label class="field">Status Kerja Sama<select name="status">${VENDOR_STATUSES.map((s) => `<option ${(existing?.status || 'Dalam pencarian') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        <label class="field">Jatuh Tempo Pembayaran<input name="paymentDueDate" type="date" value="${esc(existing?.payment_due_date || '')}"></label>
      </div>
      <div class="form-row-2">
        <label class="field">Kontak / WhatsApp<input name="phone" value="${esc(existing?.phone || '')}"></label>
        <label class="field">Media Sosial / IG<input name="socialMedia" value="${esc(existing?.social_media || '')}" placeholder="@vendor"></label>
      </div>
      <div class="form-row-2">
        <label class="field">Nama Paket<input name="packageName" value="${esc(existing?.package_name || '')}"></label>
        <label class="field">Rating (0–5)<input name="rating" type="number" min="0" max="5" value="${existing?.rating ?? 0}"></label>
      </div>
      <div class="form-row-2">
        <label class="field">Kelebihan<input name="prosNotes" value="${esc(existing?.pros_notes || '')}"></label>
        <label class="field">Kekurangan<input name="consNotes" value="${esc(existing?.cons_notes || '')}"></label>
      </div>
      <label class="field">Tautan Kontrak / Dokumen<input name="contractUrl" value="${esc(existing?.contract_url || '')}" placeholder="https://..."></label>
      <label class="field">Catatan Negosiasi<textarea name="negotiationNotes">${esc(existing?.negotiation_notes || '')}</textarea></label>
      <label class="field-check"><input type="checkbox" name="syncBudget" checked> Otomatis sinkronkan ke Anggaran saat status Terkonfirmasi / DP / Lunas</label>
    `, async (fd, _f, modal) => {
      const eventIds = snap.events.filter((e) => fd.get(`ev_${e.id}`)).map((e) => e.id);
      await mutate({
        action: 'upsertVendor',
        id: existing?.id,
        name: fd.get('name'),
        serviceType: fd.get('serviceType'),
        cityId: fd.get('cityId') || null,
        categoryId: fd.get('categoryId') || null,
        eventIds,
        quotedPrice: fd.get('quotedPrice'),
        agreedPrice: fd.get('agreedPrice'),
        status: fd.get('status'),
        paymentDueDate: fd.get('paymentDueDate'),
        phone: fd.get('phone'),
        socialMedia: fd.get('socialMedia'),
        packageName: fd.get('packageName'),
        rating: fd.get('rating'),
        prosNotes: fd.get('prosNotes'),
        consNotes: fd.get('consNotes'),
        contractUrl: fd.get('contractUrl'),
        negotiationNotes: fd.get('negotiationNotes'),
        syncBudget: Boolean(fd.get('syncBudget')) && ['Terkonfirmasi', 'DP dibayarkan', 'Lunas', 'Selesai'].includes(fd.get('status')),
      }, 'Data vendor tersimpan & tersinkron ke anggaran');
      modal.close();
    }, { width: 620 });
  };

  if ($('#btn-add-vendor', el)) $('#btn-add-vendor', el).onclick = () => openVendorModal();
  if ($('#btn-add-vendor-empty', el)) $('#btn-add-vendor-empty', el).onclick = () => openVendorModal();
  $$('[data-edit-vendor]', el).forEach((b) => {
    b.onclick = () => openVendorModal(snap.vendors.find((v) => v.id === b.dataset.editVendor));
  });
  $$('[data-del-vendor]', el).forEach((b) => {
    b.onclick = () => {
      if (confirm('Hapus vendor ini?')) mutate({ action: 'deleteVendor', id: b.dataset.delVendor }, 'Vendor dihapus');
    };
  });

  $$('[data-pay-vendor]', el).forEach((b) => {
    b.onclick = () => {
      const v = snap.vendors.find((x) => x.id === b.dataset.payVendor);
      openModal(`Pembayaran Vendor — ${v.name}`, `
        <p class="card-sub">Pembayaran langsung tercatat pada sistem Anggaran tanpa perlu input dua kali.</p>
        <div class="form-row-2">
          <label class="field">Nominal (Rp)<input name="amount" type="number" min="1" required></label>
          <label class="field">Jenis<select name="paymentType"><option value="dp">DP</option><option value="installment">Termin</option><option value="final">Pelunasan</option></select></label>
        </div>
        <div class="form-row-2">
          <label class="field">Tanggal<input name="paymentDate" type="date" value="${todayStr()}" required></label>
          <label class="field">Sumber Dana<select name="fundingSourceId"><option value="">Tidak ditentukan</option>${snap.fundingSources.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label>
        </div>
        <label class="field">Referensi / Bukti<input name="reference" placeholder="Mis. DP 30%"></label>
      `, async (fd, _f, modal) => {
        await mutate({
          action: 'recordPayment',
          vendorId: v.id,
          amount: fd.get('amount'),
          paymentType: fd.get('paymentType'),
          paymentDate: fd.get('paymentDate'),
          fundingSourceId: fd.get('fundingSourceId') || null,
          reference: fd.get('reference'),
        }, 'Pembayaran vendor dicatat & status diperbarui');
        modal.close();
      });
    };
  });

  $$('[data-quote-vendor]', el).forEach((b) => {
    b.onclick = () => {
      const v = snap.vendors.find((x) => x.id === b.dataset.quoteVendor);
      const quotes = snap.vendorQuotations.filter((q) => q.vendor_id === v.id);
      openModal(`Paket Penawaran — ${v.name}`, `
        <div class="form-row-2">
          <label class="field">Nama Paket<input name="packageTitle" required placeholder="Mis. Paket Gold 300 Pax"></label>
          <label class="field">Harga (Rp)<input name="price" type="number" min="0" required></label>
        </div>
        <label class="field">Fasilitas / Inclusions<textarea name="inclusions" placeholder="Buffet, stall, dekorasi akad..."></textarea></label>
        ${quotes.length ? `<div style="border-top:1px solid var(--border);padding-top:10px;display:grid;gap:6px">${quotes.map((q) => `
          <div class="list-row" style="padding:6px 0">
            <div class="list-row-main"><strong>${esc(q.package_title)}</strong><small>${rupiah(q.price)}${q.inclusions ? ` · ${esc(q.inclusions)}` : ''}</small></div>
            <div class="list-row-actions">
              <button type="button" class="btn btn-primary btn-sm" data-pick-q="${esc(q.id)}">Pilih</button>
              <button type="button" class="btn btn-danger btn-sm" data-rm-q="${esc(q.id)}">✕</button>
            </div>
          </div>
        `).join('')}</div>` : ''}
      `, async (fd, _f, modal) => {
        await mutate({
          action: 'upsertVendorQuotation',
          vendorId: v.id,
          packageTitle: fd.get('packageTitle'),
          price: fd.get('price'),
          inclusions: fd.get('inclusions'),
        }, 'Paket penawaran ditambahkan');
        modal.close();
      }, {
        submitLabel: 'Tambah Paket',
        onOpen: (modal) => {
          $$('[data-pick-q]', modal).forEach((pb) => {
            pb.onclick = async () => { await mutate({ action: 'selectVendorQuotation', id: pb.dataset.pickQ }, 'Paket dipilih & disinkron ke anggaran'); modal.close(); };
          });
          $$('[data-rm-q]', modal).forEach((rb) => {
            rb.onclick = async () => { await mutate({ action: 'deleteVendorQuotation', id: rb.dataset.rmQ }, 'Paket dihapus'); modal.close(); };
          });
        },
      });
    };
  });

  $$('[data-select-quote]', el).forEach((b) => {
    b.onclick = () => mutate({ action: 'selectVendorQuotation', id: b.dataset.selectQuote }, 'Vendor dikonfirmasi & disinkron ke anggaran');
  });
}
