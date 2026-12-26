import { $, $$, agendaLocationLabel, canWrite, esc, formatDate, matchesAgenda, normalizeHref, openModal, rupiah, toast } from './utils.js';

// ---------- SESERAHAN (3 simple inputs: Nama barang, Link Shopee opsional, Harga) ----------
export function renderDowry(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'dowry_items');
  const items = snap.dowryItems.filter((d) => matchesAgenda(d, filter));

  const totalCount = items.length;
  const boughtCount = items.filter((d) => d.purchase_status === 'Sudah dibeli').length;
  const totalCost = items.reduce((n, d) => n + Number(d.actual_price ?? d.estimated_price ?? 0), 0);

  el.innerHTML = `
    <div class="summary-strip">
      <div class="metric-card">
        <span class="metric-label">Jumlah Barang</span>
        <strong class="metric-value">${totalCount} Barang</strong>
        <span class="metric-sub">${boughtCount} sudah dibeli</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Total Biaya Seserahan</span>
        <strong class="metric-value wine">${rupiah(totalCost)}</strong>
        <span class="metric-sub">Otomatis dijumlahkan</span>
      </div>
    </div>

    ${editable ? `
      <form id="dowry-quick" class="quick-form">
        <div class="quick-row cols-3-btn">
          <input id="dw-title" name="title" placeholder="Nama barang (mis. Tas / Skincare / Alat shalat)" required>
          <input name="shopUrl" placeholder="Link Shopee / toko (opsional)">
          <input name="price" type="number" min="0" placeholder="Harga barang (Rp)">
          <button type="submit" class="btn btn-primary">+ Tambah</button>
        </div>
      </form>
    ` : ''}

    <div class="card">
      ${items.length ? `
        <div class="list-stack">
          ${items.map((d) => {
            const price = Number(d.actual_price ?? d.estimated_price ?? 0);
            const rawLink = d.shop_url || (d.photo_url && !d.photo_url.startsWith('data:') ? d.photo_url : '');
            const href = normalizeHref(rawLink);
            const bought = d.purchase_status === 'Sudah dibeli';
            return `
              <div class="list-row">
                <div class="list-row-left">
                  ${editable ? `<input type="checkbox" ${bought ? 'checked' : ''} data-toggle-dw="${esc(d.id)}" title="Tandai sudah dibeli">` : ''}
                  <div class="list-row-main">
                    <strong style="${bought ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(d.title)}</strong>
                    <small>
                      ${href ? `<a href="${esc(href)}" target="_blank" rel="noopener">Buka Link Pembelian ↗</a>` : 'Tanpa link'}
                      ${d.item_kind === 'mahar' ? ' · <span class="pill pill-wine" style="padding:2px 7px">Mahar</span>' : ''}
                    </small>
                  </div>
                </div>
                <div class="list-row-actions">
                  <strong style="font-family:var(--font-display);font-size:21px;color:var(--wine);margin-right:6px">${rupiah(price)}</strong>
                  ${editable ? `
                    <button type="button" class="btn btn-secondary btn-sm" data-edit-dw="${esc(d.id)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-dw="${esc(d.id)}">Hapus</button>
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
        <div class="total-footer">
          <span>Total (${totalCount} Barang)</span>
          <strong>${rupiah(totalCost)}</strong>
        </div>
      ` : `
        <div class="empty-state">
          <h3>Belum ada daftar seserahan</h3>
          <p>Isi nama barang, tempel link Shopee (opsional), dan harganya — total biaya langsung terhitung otomatis.</p>
        </div>
      `}
    </div>
  `;

  if ($('#dowry-quick', el)) {
    $('#dowry-quick', el).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const btn = e.target.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await mutate({
          action: 'upsertDowryItem',
          itemKind: 'seserahan',
          title: fd.get('title'),
          shopUrl: fd.get('shopUrl'),
          price: fd.get('price') || 0,
          eventId: filter !== 'all' ? filter : null,
          syncBudget: true,
        }, 'Barang seserahan ditambahkan');
        const input = $('#dw-title');
        if (input) input.focus();
      } catch (err) {
        toast(err.message || 'Gagal menambah barang', true);
        btn.disabled = false;
      }
    };
  }

  $$('[data-toggle-dw]', el).forEach((cb) => {
    cb.onchange = () => mutate({ action: 'toggleDowryStatus', id: cb.dataset.toggleDw }, 'Status diperbarui');
  });

  $$('[data-edit-dw]', el).forEach((b) => {
    b.onclick = () => {
      const existing = snap.dowryItems.find((x) => x.id === b.dataset.editDw);
      if (!existing) return;
      const priceVal = existing.actual_price ?? existing.estimated_price ?? 0;
      const linkVal = existing.shop_url || (existing.photo_url && !existing.photo_url.startsWith('data:') ? existing.photo_url : '');
      openModal('Edit Seserahan', `
        <label class="field">Nama Barang
          <input name="title" value="${esc(existing.title)}" required>
        </label>
        <label class="field">Link Pembelian (opsional)
          <input name="shopUrl" value="${esc(linkVal)}" placeholder="Link Shopee / Tokopedia">
        </label>
        <label class="field">Harga Barang (Rp)
          <input name="price" type="number" min="0" value="${priceVal}">
        </label>
      `, async (fd, _f, modal) => {
        await mutate({
          action: 'upsertDowryItem',
          id: existing.id,
          title: fd.get('title'),
          shopUrl: fd.get('shopUrl'),
          price: fd.get('price') || 0,
        }, 'Perubahan tersimpan');
        modal.close();
      });
    };
  });

  $$('[data-del-dw]', el).forEach((b) => {
    b.onclick = () => {
      if (confirm('Hapus barang ini dari daftar seserahan?')) {
        mutate({ action: 'deleteDowryItem', id: b.dataset.delDw }, 'Barang dihapus');
      }
    };
  });
}

// ---------- PENGATURAN (Profil, Agenda, Link Pasangan, Berkas Penting) ----------
export function renderSettings(el, ctx) {
  const { snap, mutate } = ctx;
  const isOwner = snap.member.role === 'owner';
  const canEditProject = canWrite(snap, 'project');
  const canEditDocs = canWrite(snap, 'documents');
  const citiesById = new Map(snap.cities.map((c) => [c.id, c]));

  el.innerHTML = `
    <div class="grid-2">
      <form id="profile-form" class="card form-grid">
        <div class="card-head" style="margin-bottom:4px">
          <h3>Profil Pasangan</h3>
          <span class="pill pill-sage">${esc(ctx.dbKind === 'vercel-cloud-sqlite' ? 'Cloud Terenkripsi' : ctx.dbKind === 'cloudflare-d1' ? 'Cloudflare D1' : 'Lokal')}</span>
        </div>
        <div class="form-row-2">
          <label class="field">Mempelai Wanita
            <input name="brideName" value="${esc(snap.project.bride_name || '')}" ${canEditProject ? '' : 'disabled'}>
          </label>
          <label class="field">Mempelai Pria
            <input name="groomName" value="${esc(snap.project.groom_name || '')}" ${canEditProject ? '' : 'disabled'}>
          </label>
        </div>
        <label class="field">Tanggal Pernikahan Utama
          <input name="weddingDate" type="date" value="${esc(snap.project.wedding_date || '')}" ${canEditProject ? '' : 'disabled'}>
        </label>
        ${canEditProject ? `<button type="submit" class="btn btn-primary btn-sm" style="justify-self:start">Simpan Profil</button>` : ''}
      </form>

      <div class="card">
        <div class="card-head">
          <h3>Pasangan &amp; Tim</h3>
          ${isOwner ? `<button type="button" class="btn btn-primary btn-sm" id="btn-invite-partner">+ Undang Pasangan</button>` : ''}
        </div>
        <div class="list-stack">
          ${snap.members.map((m) => `
            <div class="list-row" style="padding:9px 0">
              <div class="list-row-main">
                <strong>${esc(m.name)} ${m.user_id === snap.user.id ? '<span class="pill pill-sage">Anda</span>' : ''}</strong>
                <small>${esc(m.email)} · ${esc(m.role)}</small>
              </div>
              ${isOwner && m.role !== 'owner' ? `<button type="button" class="btn btn-danger btn-sm" data-revoke-m="${esc(m.user_id)}">Cabut</button>` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3>Agenda Pernikahan</h3>
          <p class="card-sub">Atur agenda utama Anda (mis. Akad Nikah, Resepsi, Ngunduh Mantu). Lokasi/kota cukup ditulis pada detail agenda.</p>
        </div>
        ${canEditProject ? `<button type="button" class="btn btn-primary btn-sm" id="btn-add-agenda">+ Tambah Agenda</button>` : ''}
      </div>
      <div class="list-stack">
        ${snap.events.length ? snap.events.map((ev) => {
          const loc = agendaLocationLabel(ev, citiesById);
          return `
            <div class="list-row">
              <div class="list-row-main">
                <strong>${esc(ev.name)}</strong>
                <small>${ev.event_date ? formatDate(ev.event_date, true) : 'Tanggal belum diatur'}${loc ? ` · 📍 ${esc(loc)}` : ''}</small>
              </div>
              ${canEditProject ? `
                <div class="list-row-actions">
                  <button type="button" class="btn btn-secondary btn-sm" data-edit-ag="${esc(ev.id)}">Edit</button>
                  <button type="button" class="btn btn-danger btn-sm" data-del-ag="${esc(ev.id)}">Hapus</button>
                </div>
              ` : ''}
            </div>
          `;
        }).join('') : '<p class="card-sub">Belum ada agenda. Klik "+ Tambah Agenda".</p>'}
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3>Berkas &amp; Dokumen KUA (Opsional)</h3>
          <p class="card-sub">Simpan catatan atau tautan berkas penting Anda.</p>
        </div>
        ${canEditDocs && snap.documents.length === 0 ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-seed-docs">+ Contoh Berkas KUA</button>` : ''}
      </div>
      ${canEditDocs ? `
        <form id="doc-quick" class="quick-row cols-2-btn" style="margin-bottom:12px">
          <input name="title" placeholder="Nama berkas (mis. Pengantar N1–N4)" required>
          <input name="fileUrl" placeholder="Link berkas / Drive (opsional)">
          <button type="submit" class="btn btn-secondary">+ Tambah</button>
        </form>
      ` : ''}
      <div class="list-stack">
        ${snap.documents.length ? snap.documents.map((d) => {
          const done = d.status === 'Selesai';
          const href = normalizeHref(d.file_url);
          return `
            <div class="list-row" style="padding:8px 0">
              <label class="list-row-left" style="cursor:pointer">
                ${canEditDocs ? `<input type="checkbox" ${done ? 'checked' : ''} data-toggle-doc="${esc(d.id)}">` : ''}
                <span class="list-row-main">
                  <strong style="${done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${d.is_private ? '🔒 ' : ''}${esc(d.title)}</strong>
                  ${href ? `<small><a href="${esc(href)}" target="_blank" rel="noopener">Buka Berkas ↗</a></small>` : ''}
                </span>
              </label>
              ${canEditDocs ? `<button type="button" class="btn btn-danger btn-sm" data-del-doc="${esc(d.id)}">Hapus</button>` : ''}
            </div>
          `;
        }).join('') : '<p class="card-sub">Belum ada berkas yang dicatat.</p>'}
      </div>
    </div>
  `;

  if ($('#profile-form', el) && canEditProject) {
    $('#profile-form', el).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await mutate({
        action: 'updateProject',
        brideName: fd.get('brideName'),
        groomName: fd.get('groomName'),
        weddingDate: fd.get('weddingDate'),
      }, 'Profil disimpan');
    };
  }

  const openAgendaModal = (existing = null) => {
    const locDefault = existing ? agendaLocationLabel(existing, citiesById) : '';
    openModal(existing ? 'Edit Agenda' : 'Tambah Agenda', `
      <label class="field">Nama Agenda
        <input name="name" value="${esc(existing?.name || '')}" required placeholder="Mis. Akad Nikah / Resepsi">
      </label>
      <label class="field">Tanggal (opsional)
        <input name="eventDate" type="date" value="${esc(existing?.event_date || '')}">
      </label>
      <label class="field">Lokasi / Kota (opsional)
        <input name="location" value="${esc(locDefault)}" placeholder="Mis. Masjid Agung, Bandung">
      </label>
    `, async (fd, _f, modal) => {
      await mutate({
        action: 'upsertEvent',
        id: existing?.id,
        name: fd.get('name'),
        eventDate: fd.get('eventDate'),
        location: fd.get('location'),
      }, existing ? 'Agenda diperbarui' : 'Agenda ditambahkan');
      modal.close();
    });
  };
  if ($('#btn-add-agenda', el)) $('#btn-add-agenda', el).onclick = () => openAgendaModal();
  $$('[data-edit-ag]', el).forEach((b) => {
    b.onclick = () => openAgendaModal(snap.events.find((e) => e.id === b.dataset.editAg));
  });
  $$('[data-del-ag]', el).forEach((b) => {
    b.onclick = () => {
      if (confirm('Hapus agenda ini? Catatan anggaran/tugas tidak akan hilang.')) {
        mutate({ action: 'deleteEvent', id: b.dataset.delAg }, 'Agenda dihapus');
      }
    };
  });

  if ($('#btn-invite-partner', el)) {
    $('#btn-invite-partner', el).onclick = () => {
      openModal('Undang Pasangan / Keluarga', `
        <label class="field">Peran
          <select name="role">
            <option value="partner">Pasangan (akses penuh bersama)</option>
            <option value="family">Keluarga (undangan, seserahan, checklist)</option>
            <option value="wo">WO / Panitia (vendor, checklist, rundown)</option>
          </select>
        </label>
        <label class="field">Nama / Label (opsional)
          <input name="label" placeholder="Mis. Calon Suami / Kakak">
        </label>
      `, async (fd) => {
        const res = await ctx.rawMutate({ action: 'createInvite', role: fd.get('role'), label: fd.get('label') });
        const url = `${window.location.origin}/?invite=${res.code}`;
        openModal('Link Undangan Siap', `
          <p class="card-sub">Kirim link ini ke pasangan atau keluarga Anda (berlaku 7 hari).</p>
          <input readonly value="${esc(url)}">
          <button type="button" class="btn btn-primary" id="btn-copy-url">Salin Link</button>
        `, null, {
          onOpen: (m) => {
            $('#btn-copy-url', m).onclick = async () => {
              try { await navigator.clipboard.writeText(url); toast('Link disalin'); }
              catch { toast('Salin link secara manual'); }
            };
          },
        });
      }, { submitLabel: 'Buat Link' });
    };
  }
  $$('[data-revoke-m]', el).forEach((b) => {
    b.onclick = () => { if (confirm('Cabut akses anggota ini?')) mutate({ action: 'revokeMember', userId: b.dataset.revokeM }, 'Akses dicabut'); };
  });

  if ($('#btn-seed-docs', el)) {
    $('#btn-seed-docs', el).onclick = () => mutate({ action: 'seedDocumentTemplates' }, 'Contoh berkas KUA ditambahkan');
  }
  if ($('#doc-quick', el)) {
    $('#doc-quick', el).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await mutate({ action: 'upsertDocument', title: fd.get('title'), fileUrl: fd.get('fileUrl') }, 'Berkas ditambahkan');
    };
  }
  $$('[data-toggle-doc]', el).forEach((cb) => {
    cb.onchange = () => {
      const d = snap.documents.find((x) => x.id === cb.dataset.toggleDoc);
      if (!d) return;
      mutate({ action: 'upsertDocument', id: d.id, title: d.title, status: cb.checked ? 'Selesai' : 'Belum mulai' }, 'Status berkas diperbarui');
    };
  });
  $$('[data-del-doc]', el).forEach((b) => {
    b.onclick = () => { if (confirm('Hapus berkas ini?')) mutate({ action: 'deleteDocument', id: b.dataset.delDoc }, 'Berkas dihapus'); };
  });
}
