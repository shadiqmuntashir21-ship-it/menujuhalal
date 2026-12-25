import { $, $$, canWrite, compressImageFile, esc, formatDate, matchesContext, openModal, rupiah, rupiahShort, toast } from './utils.js';

let dowryFilter = 'all';
let moodCat = 'all';
const MOOD_CATS = ['Dekorasi', 'Busana', 'Makeup', 'Palet Warna', 'Venue', 'Fotografi', 'Undangan', 'Souvenir', 'Seserahan', 'Lainnya'];

export function renderDowry(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'dowry_items');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));
  const scoped = snap.dowryItems.filter((d) => matchesContext(d, filter, eventsById));
  const filtered = dowryFilter === 'all' ? scoped : scoped.filter((d) => d.item_kind === dowryFilter);

  const totalEst = scoped.reduce((n, d) => n + Number(d.estimated_price || 0), 0);
  const totalAct = scoped.reduce((n, d) => n + Number(d.actual_price ?? d.estimated_price ?? 0), 0);
  const purchased = scoped.filter((d) => d.purchase_status === 'Sudah dibeli').length;
  const packed = scoped.filter((d) => d.packaging_status === 'Sudah dikemas').length;

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div class="tabs">
        <button class="tab-btn ${dowryFilter === 'all' ? 'active' : ''}" data-dtab="all">Semua (${scoped.length})</button>
        <button class="tab-btn ${dowryFilter === 'mahar' ? 'active' : ''}" data-dtab="mahar">Mahar</button>
        <button class="tab-btn ${dowryFilter === 'seserahan' ? 'active' : ''}" data-dtab="seserahan">Seserahan</button>
      </div>
      ${editable ? `<button class="btn btn-primary btn-sm" id="btn-add-dowry">+ Item Mahar / Seserahan</button>` : ''}
    </div>

    <div class="grid-4 compact-2">
      <div class="metric-card"><span class="metric-label">Estimasi Total</span><strong class="metric-value">${rupiahShort(totalEst)}</strong><span class="metric-sub">${rupiah(totalEst)}</span></div>
      <div class="metric-card"><span class="metric-label">Harga Aktual</span><strong class="metric-value wine">${rupiahShort(totalAct)}</strong><span class="metric-sub">Tersinkron ke Anggaran</span></div>
      <div class="metric-card"><span class="metric-label">Sudah Dibeli</span><strong class="metric-value sage">${purchased}/${scoped.length}</strong><span class="metric-sub">Progres pembelian</span></div>
      <div class="metric-card"><span class="metric-label">Sudah Dikemas</span><strong class="metric-value">${packed}/${scoped.length}</strong><span class="metric-sub">Siap hari H</span></div>
    </div>

    ${filtered.length ? `
      <div class="gallery-grid">
        ${filtered.map((d) => `
          <div class="media-card">
            ${d.photo_url ? `<img class="media-card-img" src="${esc(d.photo_url)}" alt="${esc(d.title)}" loading="lazy">` : `<div class="media-card-img">${d.item_kind === 'mahar' ? 'Mahar' : 'Seserahan'}</div>`}
            <div class="media-card-body">
              <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap">
                <span class="pill ${d.item_kind === 'mahar' ? 'pill-wine' : 'pill-gold'}">${d.item_kind === 'mahar' ? 'Mahar' : 'Seserahan'} · ×${d.quantity}</span>
                ${d.sync_budget ? '<span class="pill pill-sage">Sync Budget</span>' : ''}
              </div>
              <strong style="font-size:15px">${esc(d.title)}</strong>
              <div style="font-family:var(--font-display);font-size:22px;color:var(--wine)">${rupiah(d.actual_price ?? d.estimated_price)}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <span class="pill ${d.purchase_status === 'Sudah dibeli' ? 'pill-sage' : 'pill-warn'}">${esc(d.purchase_status)}</span>
                <span class="pill ${d.packaging_status === 'Sudah dikemas' ? 'pill-sage' : ''}">${esc(d.packaging_status)}</span>
              </div>
              ${d.pic ? `<small class="muted">PIC: ${esc(d.pic)}</small>` : ''}
              ${editable ? `<div style="display:flex;gap:6px;margin-top:auto;padding-top:6px"><button class="btn btn-secondary btn-sm" style="flex:1" data-edit-dw="${esc(d.id)}">Ubah</button><button class="btn btn-danger btn-sm" data-del-dw="${esc(d.id)}">✕</button></div>` : ''}
            </div>
          </div>
        `).join('')}
      </div>
    ` : `<div class="card empty-state"><h3>Belum ada daftar mahar &amp; seserahan</h3><p>Catat seperangkat alat shalat, perhiasan, logam mulia, atau hantaran lengkap dengan foto referensi &amp; sinkronisasi anggaran.</p></div>`}
  `;

  $$('[data-dtab]', el).forEach((b) => { b.onclick = () => { dowryFilter = b.dataset.dtab; renderDowry(el, ctx); }; });

  const openDowryModal = (existing = null) => {
    openModal(existing ? 'Ubah Mahar / Seserahan' : 'Tambah Mahar / Seserahan', `
      <div class="form-row-2">
        <label class="field">Jenis<select name="itemKind"><option value="mahar" ${existing?.item_kind === 'mahar' ? 'selected' : ''}>Mahar</option><option value="seserahan" ${(existing?.item_kind || 'seserahan') === 'seserahan' ? 'selected' : ''}>Seserahan</option></select></label>
        <label class="field">Jumlah<input name="quantity" type="number" min="1" value="${existing?.quantity ?? 1}"></label>
      </div>
      <label class="field">Nama Barang<input name="title" value="${esc(existing?.title || '')}" required placeholder="Mis. Logam Mulia 10gr / Set Skincare"></label>
      <div class="form-row-2">
        <label class="field">Estimasi Harga (Rp)<input name="estimatedPrice" type="number" min="0" value="${existing?.estimated_price ?? 0}"></label>
        <label class="field">Harga Aktual (Rp)<input name="actualPrice" type="number" min="0" value="${existing?.actual_price ?? ''}" placeholder="Kosong jika belum beli"></label>
      </div>
      <div class="form-row-2">
        <label class="field">Status Pembelian<select name="purchaseStatus">${['Belum dibeli', 'Sedang dipesan', 'Sudah dibeli'].map((s) => `<option ${(existing?.purchase_status || 'Belum dibeli') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        <label class="field">Status Pengemasan<select name="packagingStatus">${['Belum dikemas', 'Sedang dihias', 'Sudah dikemas'].map((s) => `<option ${(existing?.packaging_status || 'Belum dikemas') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      </div>
      <div class="form-row-2">
        <label class="field">Acara (opsional)<select name="eventId"><option value="">Bersama</option>${snap.events.map((e) => `<option value="${esc(e.id)}" ${existing?.event_id === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
        <label class="field">PIC<input name="pic" value="${esc(existing?.pic || '')}"></label>
      </div>
      <label class="field">Foto Referensi (Unggah / Tautan)
        <input type="file" accept="image/*" id="dw-file">
        <input name="photoUrl" id="dw-url" value="${esc(existing?.photo_url || '')}" placeholder="https://...">
      </label>
      <label class="field-check"><input type="checkbox" name="syncBudget" ${(existing ? existing.sync_budget : 1) ? 'checked' : ''}> Hubungkan otomatis ke Anggaran (kategori Mahar / Seserahan)</label>
      <label class="field">Catatan<textarea name="notes">${esc(existing?.notes || '')}</textarea></label>
    `, async (fd, _f, modal) => {
      await mutate({
        action: 'upsertDowryItem',
        id: existing?.id,
        itemKind: fd.get('itemKind'),
        quantity: fd.get('quantity'),
        title: fd.get('title'),
        estimatedPrice: fd.get('estimatedPrice'),
        actualPrice: fd.get('actualPrice'),
        purchaseStatus: fd.get('purchaseStatus'),
        packagingStatus: fd.get('packagingStatus'),
        eventId: fd.get('eventId') || null,
        pic: fd.get('pic'),
        photoUrl: fd.get('photoUrl'),
        syncBudget: Boolean(fd.get('syncBudget')),
        notes: fd.get('notes'),
      }, 'Mahar/seserahan tersimpan & disinkron ke anggaran');
      modal.close();
    }, {
      onOpen: (modal) => {
        $('#dw-file', modal).onchange = async (e) => {
          if (!e.target.files[0]) return;
          try { $('#dw-url', modal).value = await compressImageFile(e.target.files[0], 640, 0.72); toast('Foto terkompresi siap disimpan'); }
          catch (err) { toast(err.message, true); }
        };
      },
    });
  };

  if ($('#btn-add-dowry', el)) $('#btn-add-dowry', el).onclick = () => openDowryModal();
  $$('[data-edit-dw]', el).forEach((b) => { b.onclick = () => openDowryModal(snap.dowryItems.find((x) => x.id === b.dataset.editDw)); });
  $$('[data-del-dw]', el).forEach((b) => { b.onclick = () => { if (confirm('Hapus item ini?')) mutate({ action: 'deleteDowryItem', id: b.dataset.delDw }); }; });
}

export function renderMoodboard(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'moodboard_items');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));
  const scoped = snap.moodboardItems.filter((m) => matchesContext(m, filter, eventsById));
  const filtered = moodCat === 'all' ? scoped : scoped.filter((m) => m.category === moodCat);

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div class="toolbar">
        <select id="mb-cat">
          <option value="all">Semua Inspirasi</option>
          ${MOOD_CATS.map((c) => `<option ${moodCat === c ? 'selected' : ''}>${c}</option>`).join('')}
        </select>
      </div>
      ${editable ? `<button class="btn btn-primary btn-sm" id="btn-add-mood">+ Tambah Inspirasi</button>` : ''}
    </div>

    ${filtered.length ? `
      <div class="gallery-grid">
        ${filtered.map((m) => {
          const swatches = String(m.color_palette || '').split(',').map((s) => s.trim()).filter((s) => /^#[0-9a-f]{3,8}$/i.test(s));
          return `
            <div class="media-card">
              ${m.image_url ? `<img class="media-card-img" src="${esc(m.image_url)}" alt="${esc(m.title)}" loading="lazy">` : `<div class="media-card-img">${esc(m.category)}</div>`}
              <div class="media-card-body">
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <span class="pill pill-wine">${esc(m.category)}</span>
                  ${m.event_id ? `<span class="pill">${esc(eventsById.get(m.event_id)?.name || '')}</span>` : ''}
                </div>
                <strong style="font-size:15px">${esc(m.title)}</strong>
                ${swatches.length ? `<div class="swatch-row">${swatches.map((hex) => `<span class="swatch" style="background:${esc(hex)}" title="${esc(hex)}"></span>`).join('')}</div>` : ''}
                ${m.notes ? `<small style="color:var(--muted)">${esc(m.notes)}</small>` : ''}
                <div style="display:flex;gap:6px;margin-top:auto;padding-top:6px">
                  ${m.source_link ? `<a class="btn btn-secondary btn-sm" href="${esc(m.source_link)}" target="_blank" rel="noopener">Sumber</a>` : ''}
                  ${editable ? `<button class="btn btn-secondary btn-sm" data-edit-mb="${esc(m.id)}">Ubah</button><button class="btn btn-danger btn-sm" data-del-mb="${esc(m.id)}">✕</button>` : ''}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    ` : `<div class="card empty-state"><h3>Moodboard masih kosong</h3><p>Kumpulkan referensi dekorasi, kebaya/jas, palet warna, undangan, dan inspirasi pernikahan impian Anda.</p></div>`}
  `;

  $('#mb-cat', el).onchange = (e) => { moodCat = e.target.value; renderMoodboard(el, ctx); };
  const openMoodModal = (existing = null) => {
    openModal(existing ? 'Ubah Inspirasi Moodboard' : 'Tambah Inspirasi Moodboard', `
      <label class="field">Judul Inspirasi<input name="title" value="${esc(existing?.title || '')}" required placeholder="Mis. Pelaminan Sage & Ivory"></label>
      <div class="form-row-2">
        <label class="field">Kategori<select name="category">${MOOD_CATS.map((c) => `<option ${(existing?.category || 'Dekorasi') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label class="field">Acara (opsional)<select name="eventId"><option value="">Semua Acara</option>${snap.events.map((e) => `<option value="${esc(e.id)}" ${existing?.event_id === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
      </div>
      <label class="field">Gambar Inspirasi (Unggah / Tautan)
        <input type="file" accept="image/*" id="mb-file">
        <input name="imageUrl" id="mb-url" value="${esc(existing?.image_url || '')}" placeholder="https://...">
      </label>
      <label class="field">Palet Warna (hex dipisah koma)<input name="colorPalette" value="${esc(existing?.color_palette || '#4E6B58, #FAF7F2, #B68D52')}" placeholder="#4E6B58, #FAF7F2, #B68D52"></label>
      <label class="field">Tautan Sumber (Pinterest/Instagram)<input name="sourceLink" value="${esc(existing?.source_link || '')}" placeholder="https://..."></label>
      <label class="field">Catatan Konsep<textarea name="notes">${esc(existing?.notes || '')}</textarea></label>
    `, async (fd, _f, modal) => {
      await mutate({
        action: 'upsertMoodboardItem',
        id: existing?.id,
        title: fd.get('title'),
        category: fd.get('category'),
        eventId: fd.get('eventId') || null,
        imageUrl: fd.get('imageUrl'),
        colorPalette: fd.get('colorPalette'),
        sourceLink: fd.get('sourceLink'),
        notes: fd.get('notes'),
      });
      modal.close();
    }, {
      onOpen: (modal) => {
        $('#mb-file', modal).onchange = async (e) => {
          if (!e.target.files[0]) return;
          try { $('#mb-url', modal).value = await compressImageFile(e.target.files[0], 720, 0.72); toast('Gambar siap disimpan'); }
          catch (err) { toast(err.message, true); }
        };
      },
    });
  };
  if ($('#btn-add-mood', el)) $('#btn-add-mood', el).onclick = () => openMoodModal();
  $$('[data-edit-mb]', el).forEach((b) => { b.onclick = () => openMoodModal(snap.moodboardItems.find((x) => x.id === b.dataset.editMb)); });
  $$('[data-del-mb]', el).forEach((b) => { b.onclick = () => { if (confirm('Hapus inspirasi ini?')) mutate({ action: 'deleteMoodboardItem', id: b.dataset.delMb }); }; });
}

export function renderSettings(el, ctx) {
  const { snap, mutate } = ctx;
  const isOwner = snap.member.role === 'owner';
  const canEditProject = canWrite(snap, 'project');
  const citiesById = new Map(snap.cities.map((c) => [c.id, c]));

  el.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <h3>Profil Pernikahan</h3>
          ${canEditProject ? `<button class="btn btn-secondary btn-sm" id="btn-edit-profile">Ubah Profil</button>` : ''}
        </div>
        <div class="list-stack">
          <div class="list-row"><span class="muted">Pasangan</span><strong>${esc(snap.project.bride_name || '—')} &amp; ${esc(snap.project.groom_name || '—')}</strong></div>
          <div class="list-row"><span class="muted">Tanggal Utama</span><strong>${formatDate(snap.project.wedding_date)}</strong></div>
          <div class="list-row"><span class="muted">Target Anggaran</span><strong>${rupiah(snap.project.target_budget)}</strong></div>
          <div class="list-row"><span class="muted">Estimasi Tamu</span><strong>${snap.project.estimated_guests || 0} pax</strong></div>
          <div class="list-row"><span class="muted">Konsep</span><strong>${esc(snap.project.wedding_concept || '—')}</strong></div>
          <div class="list-row"><span class="muted">Database Backend</span><span class="pill pill-sage">${esc(ctx.dbKind === 'vercel-cloud-sqlite' ? 'Vercel Cloud SQLite (Encrypted)' : ctx.dbKind === 'cloudflare-d1' ? 'Cloudflare D1 Live' : 'Local SQLite Dev')}</span></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h3>Kolaborasi Pasangan &amp; Tim</h3>
          ${isOwner ? `<button class="btn btn-primary btn-sm" id="btn-invite-member">+ Undang Anggota</button>` : ''}
        </div>
        <div class="list-stack">
          ${snap.members.map((m) => `
            <div class="list-row">
              <div class="list-row-main">
                <strong>${esc(m.name)} ${m.user_id === snap.user.id ? '<span class="pill pill-sage">Anda</span>' : ''}</strong>
                <small>${esc(m.email)} · ${esc(m.role)}${m.city_scope !== 'all' ? ` · Kota dibatasi` : ''}${m.event_scope !== 'all' ? ` · Acara dibatasi` : ''}</small>
              </div>
              ${isOwner && m.role !== 'owner' ? `<button class="btn btn-danger btn-sm" data-revoke-m="${esc(m.user_id)}">Cabut</button>` : ''}
            </div>
          `).join('')}
        </div>
        ${snap.invites?.length ? `
          <div style="border-top:1px solid var(--border);margin-top:12px;padding-top:10px">
            <strong style="font-size:11.5px;color:var(--muted);text-transform:uppercase">Undangan Aktif (${snap.invites.length})</strong>
            ${snap.invites.map((i) => `
              <div class="list-row" style="padding:7px 0">
                <div class="list-row-main"><strong>Kode ${esc(i.code_hint)} · ${esc(i.role)}</strong><small>Berlaku s/d ${formatDate(i.expires_at.slice(0, 10), true)}</small></div>
                <button class="btn btn-danger btn-sm" data-del-inv="${esc(i.id)}">Batal</button>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3>Kota Pelaksanaan &amp; Alokasi Anggaran</h3>
          <p class="card-sub">Kelola seluruh kota tempat rangkaian acara dilaksanakan.</p>
        </div>
        ${canEditProject ? `<button class="btn btn-primary btn-sm" id="btn-add-city">+ Tambah Kota</button>` : ''}
      </div>
      <div class="grid-3">
        ${snap.cities.map((c) => `
          <div class="card card-soft" style="padding:14px">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="pill pill-sage">${esc(c.side_label)}</span>
              <small class="muted">${esc(c.timezone)}</small>
            </div>
            <h3 style="margin:8px 0 4px;font-size:21px">${esc(c.name)}</h3>
            <div style="font-size:12.5px;color:var(--muted)">Alokasi: <strong>${rupiah(c.budget_allocation)}</strong></div>
            ${canEditProject ? `<div style="display:flex;gap:6px;margin-top:10px"><button class="btn btn-secondary btn-sm" data-edit-city="${esc(c.id)}">Ubah</button><button class="btn btn-danger btn-sm" data-del-city="${esc(c.id)}">Hapus</button></div>` : ''}
          </div>
        `).join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3>Rangkaian Acara</h3>
          <p class="card-sub">Setiap acara terhubung ke satu kota dan memiliki tamu, vendor, anggaran, serta rundown sendiri.</p>
        </div>
        ${canEditProject && snap.cities.length ? `<button class="btn btn-primary btn-sm" id="btn-add-ev">+ Tambah Acara</button>` : ''}
      </div>
      <div class="list-stack">
        ${snap.events.map((ev) => `
          <div class="list-row">
            <div class="list-row-main">
              <strong>${esc(ev.name)}</strong>
              <small>${esc(citiesById.get(ev.city_id)?.name || '')} · ${formatDate(ev.event_date, true)} · ${esc(ev.venue_name || 'Venue belum diatur')} · Target ${ev.target_guests || 0} pax · Alokasi ${rupiah(ev.budget_allocation)}</small>
            </div>
            ${canEditProject ? `<div class="list-row-actions"><button class="btn btn-secondary btn-sm" data-edit-ev="${esc(ev.id)}">Ubah</button><button class="btn btn-danger btn-sm" data-del-ev="${esc(ev.id)}">✕</button></div>` : ''}
          </div>
        `).join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3>Riwayat Aktivitas (Audit Log)</h3>
        <button class="btn btn-secondary btn-sm" id="btn-restore-reminders">Pulihkan Semua Pengingat</button>
      </div>
      <div class="list-stack" style="max-height:300px;overflow-y:auto">
        ${snap.activityLogs.length ? snap.activityLogs.map((l) => `
          <div class="list-row" style="padding:8px 0">
            <div class="list-row-main"><strong>${esc(l.summary)}</strong><small>${esc(l.actor_name || l.actor_email)} · ${new Date(l.created_at).toLocaleString('id-ID')}</small></div>
            <span class="pill">${esc(l.action)}</span>
          </div>
        `).join('') : '<p class="card-sub">Belum ada aktivitas tercatat.</p>'}
      </div>
    </div>
  `;

  if ($('#btn-edit-profile', el)) {
    $('#btn-edit-profile', el).onclick = () => {
      openModal('Ubah Profil Pernikahan', `
        <div class="form-row-2">
          <label class="field">Nama Calon Pengantin Perempuan<input name="brideName" value="${esc(snap.project.bride_name)}" required></label>
          <label class="field">Nama Calon Pengantin Laki-laki<input name="groomName" value="${esc(snap.project.groom_name)}" required></label>
        </div>
        <div class="form-row-2">
          <label class="field">Tanggal Utama (Akad)<input name="weddingDate" type="date" value="${esc(snap.project.wedding_date || '')}"></label>
          <label class="field">Konsep Pernikahan<input name="weddingConcept" value="${esc(snap.project.wedding_concept || '')}"></label>
        </div>
        <div class="form-row-2">
          <label class="field">Target Anggaran Total (Rp)<input name="targetBudget" type="number" min="0" value="${snap.project.target_budget || 0}"></label>
          <label class="field">Estimasi Total Tamu (Pax)<input name="estimatedGuests" type="number" min="0" value="${snap.project.estimated_guests || 0}"></label>
        </div>
      `, async (fd, _f, modal) => {
        await mutate({
          action: 'updateProject',
          brideName: fd.get('brideName'),
          groomName: fd.get('groomName'),
          weddingDate: fd.get('weddingDate'),
          weddingConcept: fd.get('weddingConcept'),
          targetBudget: fd.get('targetBudget'),
          estimatedGuests: fd.get('estimatedGuests'),
        }, 'Profil pernikahan diperbarui');
        modal.close();
      });
    };
  }

  const openCityModal = (existing = null) => {
    openModal(existing ? 'Ubah Kota' : 'Tambah Kota', `
      <label class="field">Nama Kota<input name="name" value="${esc(existing?.name || '')}" required placeholder="Mis. Bandung"></label>
      <div class="form-row-2">
        <label class="field">Pihak Keluarga<select name="sideLabel">${['Pihak Perempuan', 'Pihak Laki-laki', 'Bersama'].map((s) => `<option ${(existing?.side_label || 'Bersama') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        <label class="field">Zona Waktu<select name="timezone">${['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'].map((z) => `<option ${(existing?.timezone || 'Asia/Jakarta') === z ? 'selected' : ''}>${z}</option>`).join('')}</select></label>
      </div>
      <label class="field">Alokasi Anggaran Kota (Rp)<input name="budgetAllocation" type="number" min="0" value="${existing?.budget_allocation ?? 0}"></label>
      <label class="field">Catatan<textarea name="notes">${esc(existing?.notes || '')}</textarea></label>
    `, async (fd, _f, modal) => {
      await mutate({ action: 'upsertCity', id: existing?.id, name: fd.get('name'), sideLabel: fd.get('sideLabel'), timezone: fd.get('timezone'), budgetAllocation: fd.get('budgetAllocation'), notes: fd.get('notes') });
      modal.close();
    });
  };
  if ($('#btn-add-city', el)) $('#btn-add-city', el).onclick = () => openCityModal();
  $$('[data-edit-city]', el).forEach((b) => { b.onclick = () => openCityModal(citiesById.get(b.dataset.editCity)); });
  $$('[data-del-city]', el).forEach((b) => { b.onclick = () => { if (confirm('Hapus kota ini?')) mutate({ action: 'deleteCity', id: b.dataset.delCity }); }; });

  const openEvModal = (existing = null) => {
    openModal(existing ? 'Ubah Acara' : 'Tambah Acara', `
      <div class="form-row-2">
        <label class="field">Kota<select name="cityId" required>${snap.cities.map((c) => `<option value="${esc(c.id)}" ${existing?.city_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label class="field">Nama Acara<input name="name" value="${esc(existing?.name || '')}" required placeholder="Mis. Akad Nikah"></label>
      </div>
      <div class="form-row-2">
        <label class="field">Tanggal<input name="eventDate" type="date" value="${esc(existing?.event_date || '')}"></label>
        <label class="field">Jam Mulai<input name="startTime" type="time" value="${esc(existing?.start_time || '')}"></label>
      </div>
      <label class="field">Venue / Lokasi<input name="venueName" value="${esc(existing?.venue_name || '')}"></label>
      <div class="form-row-2">
        <label class="field">Alokasi Anggaran Acara (Rp)<input name="budgetAllocation" type="number" min="0" value="${existing?.budget_allocation ?? 0}"></label>
        <label class="field">Target Tamu (Pax)<input name="targetGuests" type="number" min="0" value="${existing?.target_guests ?? 0}"></label>
      </div>
    `, async (fd, _f, modal) => {
      await mutate({ action: 'upsertEvent', id: existing?.id, cityId: fd.get('cityId'), name: fd.get('name'), eventType: fd.get('name'), eventDate: fd.get('eventDate'), startTime: fd.get('startTime'), venueName: fd.get('venueName'), budgetAllocation: fd.get('budgetAllocation'), targetGuests: fd.get('targetGuests') });
      modal.close();
    });
  };
  if ($('#btn-add-ev', el)) $('#btn-add-ev', el).onclick = () => openEvModal();
  $$('[data-edit-ev]', el).forEach((b) => { b.onclick = () => openEvModal(snap.events.find((e) => e.id === b.dataset.editEv)); });
  $$('[data-del-ev]', el).forEach((b) => { b.onclick = () => { if (confirm('Hapus acara ini?')) mutate({ action: 'deleteEvent', id: b.dataset.delEv }); }; });

  if ($('#btn-invite-member', el)) {
    $('#btn-invite-member', el).onclick = () => {
      openModal('Undang Pasangan / Keluarga / WO', `
        <div class="form-row-2">
          <label class="field">Peran Akses
            <select name="role">
              <option value="partner">Pasangan (Akses penuh bersama)</option>
              <option value="treasurer">Bendahara (Anggaran &amp; Keuangan)</option>
              <option value="family">Keluarga (Tamu, Tugas, Seserahan)</option>
              <option value="wo">Wedding Organizer (Vendor, Tugas, Rundown)</option>
              <option value="viewer">Pembaca (Lihat jadwal &amp; rundown)</option>
            </select>
          </label>
          <label class="field">Label Nama (opsional)<input name="label" placeholder="Mis. Calon Istri / WO Bandung"></label>
        </div>
        <div class="form-row-2">
          <label class="field">Batasi Kota (opsional)<select name="cityScope"><option value="all">Semua Kota</option>${snap.cities.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>
          <label class="field">Batasi Acara (opsional)<select name="eventScope"><option value="all">Semua Acara</option>${snap.events.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}</select></label>
        </div>
      `, async (fd) => {
        const res = await ctx.rawMutate({
          action: 'createInvite',
          role: fd.get('role'),
          label: fd.get('label'),
          cityScope: fd.get('cityScope'),
          eventScope: fd.get('eventScope'),
        });
        const inviteUrl = `${window.location.origin}/?invite=${res.code}`;
        openModal('Tautan & Kode Undangan Siap', `
          <p class="card-sub">Bagikan secara privat kepada pasangan atau tim Anda. Berlaku 7 hari untuk sekali pakai.</p>
          <label class="field">Kode Undangan<input readonly value="${esc(res.code)}"></label>
          <label class="field">Tautan Langsung<input readonly value="${esc(inviteUrl)}"></label>
          <button type="button" class="btn btn-primary" id="btn-copy-inv">Salin Tautan Undangan</button>
        `, null, {
          onOpen: (m) => {
            $('#btn-copy-inv', m).onclick = async () => {
              try { await navigator.clipboard.writeText(inviteUrl); toast('Tautan undangan disalin'); }
              catch { toast('Salin tautan secara manual'); }
            };
          },
        });
      }, { submitLabel: 'Buat Kode Undangan' });
    };
  }

  $$('[data-revoke-m]', el).forEach((b) => { b.onclick = () => { if (confirm('Cabut akses anggota ini?')) mutate({ action: 'revokeMember', userId: b.dataset.revokeM }, 'Akses dicabut'); }; });
  $$('[data-del-inv]', el).forEach((b) => { b.onclick = () => { mutate({ action: 'deleteInvite', id: b.dataset.delInv }, 'Undangan dibatalkan'); }; });
  if ($('#btn-restore-reminders', el)) {
    $('#btn-restore-reminders', el).onclick = () => mutate({ action: 'restoreReminders' }, 'Semua pengingat dipulihkan');
  }
}
