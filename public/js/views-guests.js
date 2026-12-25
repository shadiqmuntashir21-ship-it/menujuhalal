import { $, $$, canWrite, downloadCsv, esc, formatDate, matchesContext, openModal, parseCsvText, toast } from './utils.js';

let search = '';
let groupFilter = 'all';
let sideFilter = 'all';
let rsvpFilter = 'all';

const GROUPS = ['Keluarga', 'Sahabat', 'Teman sekolah', 'Teman kuliah', 'Rekan kerja', 'Organisasi', 'Tetangga', 'Tamu kehormatan', 'Lainnya'];

export function renderGuests(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'guests');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));
  const citiesById = new Map(snap.cities.map((c) => [c.id, c]));
  const guestsById = new Map(snap.guests.map((g) => [g.id, g]));

  // Invitation list scoped by active city/event filter
  const scopedInvs = snap.eventInvitations.filter((inv) => matchesContext({ event_id: inv.event_id }, filter, eventsById));
  const invByGuest = new Map();
  for (const inv of scopedInvs) {
    if (!invByGuest.has(inv.guest_id)) invByGuest.set(inv.guest_id, []);
    invByGuest.get(inv.guest_id).push(inv);
  }

  // Unique guest rows matching current context
  const baseGuests = filter === 'all'
    ? snap.guests
    : (filter === 'shared' ? snap.guests.filter((g) => !snap.eventInvitations.some((i) => i.guest_id === g.id)) : snap.guests.filter((g) => invByGuest.has(g.id)));

  const totalUnique = baseGuests.length;
  const totalInvCount = scopedInvs.length;
  const totalPaxInvited = scopedInvs.reduce((n, i) => n + Number(i.pax_invited || 0), 0);
  const totalSent = scopedInvs.filter((i) => i.invitation_status === 'Terkirim').length;
  const totalConfirmed = scopedInvs.filter((i) => i.rsvp_status === 'Hadir').length;
  const totalPaxEst = scopedInvs.reduce((n, i) => n + (i.rsvp_status === 'Hadir' ? Number(i.pax_estimated || i.pax_invited || 0) : 0), 0);
  const totalUnconfirmed = scopedInvs.filter((i) => i.rsvp_status === 'Belum konfirmasi').length;

  const displayRows = baseGuests.filter((g) => {
    if (groupFilter !== 'all' && g.guest_group !== groupFilter) return false;
    if (sideFilter !== 'all' && g.side !== sideFilter) return false;
    const gInvs = invByGuest.get(g.id) || [];
    if (rsvpFilter !== 'all' && !gInvs.some((i) => i.rsvp_status === rsvpFilter)) return false;
    if (search && !`${g.name} ${g.phone} ${g.origin_city} ${g.relationship} ${g.guest_group}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <p class="card-sub" style="font-size:13px">Database tamu utama tanpa duplikasi. Satu tamu dapat diundang ke beberapa acara lintas kota.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${editable ? `<button class="btn btn-secondary btn-sm" id="btn-import-guests">Impor CSV</button>` : ''}
        <button class="btn btn-secondary btn-sm" id="btn-export-guests">Ekspor CSV</button>
        ${editable ? `<button class="btn btn-primary btn-sm" id="btn-add-guest">+ Tambah Tamu</button>` : ''}
      </div>
    </div>

    <div class="grid-4 compact-2">
      <div class="metric-card">
        <span class="metric-label">Undangan Unik</span>
        <strong class="metric-value">${totalUnique}</strong>
        <span class="metric-sub">${totalInvCount} undangan acara</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Total Orang Diundang</span>
        <strong class="metric-value wine">${totalPaxInvited} pax</strong>
        <span class="metric-sub">Terkirim: ${totalSent}/${totalInvCount}</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Konfirmasi Hadir</span>
        <strong class="metric-value sage">${totalPaxEst} pax</strong>
        <span class="metric-sub">${totalConfirmed} undangan hadir</span>
      </div>
      <div class="metric-card">
        <span class="metric-label">Belum Konfirmasi</span>
        <strong class="metric-value">${totalUnconfirmed}</strong>
        <span class="metric-sub">Undangan menunggu RSVP</span>
      </div>
    </div>

    <div class="card">
      <div class="toolbar" style="margin-bottom:14px">
        <input class="search-input" id="guest-search" placeholder="Cari nama, WA, kota asal..." value="${esc(search)}">
        <select id="guest-group">
          <option value="all">Semua Kelompok</option>
          ${GROUPS.map((g) => `<option ${groupFilter === g ? 'selected' : ''}>${g}</option>`).join('')}
        </select>
        <select id="guest-side">
          <option value="all">Semua Pihak</option>
          ${['Laki-laki', 'Perempuan', 'Bersama'].map((s) => `<option ${sideFilter === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
        <select id="guest-rsvp">
          <option value="all">Semua RSVP</option>
          ${['Belum konfirmasi', 'Hadir', 'Tidak hadir'].map((s) => `<option ${rsvpFilter === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>

      ${displayRows.length ? `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tamu</th>
                <th>Kelompok / Pihak</th>
                <th>Undangan Acara &amp; Status RSVP</th>
                ${editable ? '<th>Aksi</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${displayRows.map((g) => {
                const gInvs = invByGuest.get(g.id) || [];
                return `
                  <tr>
                    <td class="cell-primary">
                      <strong>${g.is_vip ? '★ ' : ''}${esc(g.name)}</strong>
                      <small style="color:var(--muted);display:block">${esc(g.phone || 'Tanpa WA')}${g.origin_city ? ` · ${esc(g.origin_city)}` : ''}${g.relationship ? ` · ${esc(g.relationship)}` : ''}</small>
                    </td>
                    <td data-label="Kelompok">
                      <span class="pill">${esc(g.guest_group)}</span>
                      <span class="pill pill-gold" style="margin-left:4px">${esc(g.side)}</span>
                    </td>
                    <td data-label="Acara">
                      ${gInvs.length ? gInvs.map((inv) => {
                        const ev = eventsById.get(inv.event_id);
                        return `
                          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:4px 0;padding:5px 8px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:9px">
                            <strong style="font-size:12px">${esc(ev?.name || 'Acara')}</strong>
                            <span style="font-size:11px;color:var(--muted)">(${inv.pax_invited} pax)</span>
                            <button type="button" class="pill ${inv.invitation_status === 'Terkirim' ? 'pill-sage' : ''}" data-cycle-sent="${esc(inv.id)}" title="Klik untuk ubah status kirim">${esc(inv.invitation_status)}</button>
                            <button type="button" class="pill ${inv.rsvp_status === 'Hadir' ? 'pill-sage' : inv.rsvp_status === 'Tidak hadir' ? 'pill-danger' : 'pill-warn'}" data-cycle-rsvp="${esc(inv.id)}" title="Klik untuk ubah RSVP">${esc(inv.rsvp_status)}${inv.rsvp_status === 'Hadir' ? ` (${inv.pax_estimated})` : ''}</button>
                            ${g.phone ? `<button type="button" class="btn btn-secondary btn-sm" style="min-height:26px;padding:2px 8px;font-size:11px" data-wa="${esc(g.id)}:${esc(inv.event_id)}">WA</button>` : ''}
                          </div>
                        `;
                      }).join('') : '<span class="muted">Belum terhubung ke acara</span>'}
                    </td>
                    ${editable ? `
                      <td class="cell-actions">
                        <button class="btn btn-secondary btn-sm" data-edit-guest="${esc(g.id)}">Ubah</button>
                        <button class="btn btn-danger btn-sm" data-del-guest="${esc(g.id)}">✕</button>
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
          <h3>Belum ada daftar tamu</h3>
          <p>Tambahkan tamu secara manual atau impor file CSV dari Excel/Spreadsheet Anda.</p>
          ${editable ? `<button class="btn btn-primary" id="btn-add-guest-empty">+ Tambah Tamu Pertama</button>` : ''}
        </div>
      `}
    </div>
  `;

  if ($('#guest-search', el)) {
    $('#guest-search', el).oninput = (e) => {
      search = e.target.value;
      const pos = e.target.selectionStart;
      renderGuests(el, ctx);
      const next = $('#guest-search', el);
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    };
  }
  $('#guest-group', el).onchange = (e) => { groupFilter = e.target.value; renderGuests(el, ctx); };
  $('#guest-side', el).onchange = (e) => { sideFilter = e.target.value; renderGuests(el, ctx); };
  $('#guest-rsvp', el).onchange = (e) => { rsvpFilter = e.target.value; renderGuests(el, ctx); };

  const openGuestModal = (existing = null) => {
    const existingInvMap = new Map(
      snap.eventInvitations.filter((i) => existing && i.guest_id === existing.id).map((i) => [i.event_id, i])
    );
    const defaultEventId = filter.startsWith('event:') ? filter.slice(6) : '';
    openModal(existing ? `Ubah Tamu — ${existing.name}` : 'Tambah Tamu & Undangan Acara', `
      <div class="form-row-2">
        <label class="field">Nama Lengkap Tamu<input name="name" value="${esc(existing?.name || '')}" required placeholder="Mis. Bapak Ahmad & Keluarga"></label>
        <label class="field">Nomor WhatsApp<input name="phone" type="tel" value="${esc(existing?.phone || '')}" placeholder="0812..."></label>
      </div>
      <div class="form-row-2">
        <label class="field">Kelompok
          <select name="guestGroup">${GROUPS.map((g) => `<option ${existing?.guest_group === g ? 'selected' : ''}>${g}</option>`).join('')}</select>
        </label>
        <label class="field">Pihak
          <select name="side">${['Laki-laki', 'Perempuan', 'Bersama'].map((s) => `<option ${(existing?.side || 'Bersama') === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </label>
      </div>
      <div class="form-row-2">
        <label class="field">Asal Kota<input name="originCity" value="${esc(existing?.origin_city || '')}"></label>
        <label class="field">Hubungan<input name="relationship" value="${esc(existing?.relationship || '')}" placeholder="Mis. Paman / Rekan kantor"></label>
      </div>
      <div class="form-row-2">
        <label class="field">Default Jumlah Orang (Pax)<input name="defaultPax" type="number" min="1" value="${existing?.default_pax ?? 2}"></label>
        <label class="field-check" style="margin-top:22px"><input type="checkbox" name="isVip" ${existing?.is_vip ? 'checked' : ''}> Tamu Kehormatan / VIP</label>
      </div>
      <label class="field">Alamat<input name="address" value="${esc(existing?.address || '')}"></label>

      <div style="border-top:1px solid var(--border);padding-top:12px">
        <strong style="font-size:12.5px">Pilih Acara yang Diundang (tanpa duplikasi nama tamu):</strong>
        <div class="form-grid" style="margin-top:8px">
          ${snap.events.map((ev) => {
            const inv = existingInvMap.get(ev.id);
            const checked = existing ? Boolean(inv) : (defaultEventId ? ev.id === defaultEventId : false);
            return `
              <div class="card card-soft" style="padding:10px 12px;display:grid;gap:8px">
                <label class="field-check">
                  <input type="checkbox" name="ev_${esc(ev.id)}" ${checked ? 'checked' : ''}>
                  <span><strong>${esc(ev.name)}</strong> <small style="color:var(--muted)">(${esc(citiesById.get(ev.city_id)?.name || '')})</small></span>
                </label>
                <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">
                  <input type="number" min="1" name="pax_${esc(ev.id)}" value="${inv?.pax_invited ?? existing?.default_pax ?? 2}" placeholder="Pax" title="Jumlah orang diundang">
                  <select name="sent_${esc(ev.id)}">
                    <option ${(inv?.invitation_status || 'Belum dikirim') === 'Belum dikirim' ? 'selected' : ''}>Belum dikirim</option>
                    <option ${inv?.invitation_status === 'Terkirim' ? 'selected' : ''}>Terkirim</option>
                  </select>
                  <select name="rsvp_${esc(ev.id)}">
                    <option ${(inv?.rsvp_status || 'Belum konfirmasi') === 'Belum konfirmasi' ? 'selected' : ''}>Belum konfirmasi</option>
                    <option ${inv?.rsvp_status === 'Hadir' ? 'selected' : ''}>Hadir</option>
                    <option ${inv?.rsvp_status === 'Tidak hadir' ? 'selected' : ''}>Tidak hadir</option>
                  </select>
                </div>
              </div>
            `;
          }).join('') || '<p class="card-sub">Belum ada acara. Tambahkan kota & acara terlebih dahulu di Pengaturan.</p>'}
        </div>
      </div>
      <label class="field">Catatan Khusus<textarea name="notes">${esc(existing?.notes || '')}</textarea></label>
    `, async (fd, _f, modal) => {
      const invitations = [];
      for (const ev of snap.events) {
        if (fd.get(`ev_${ev.id}`)) {
          const paxInv = Number(fd.get(`pax_${ev.id}`) || fd.get('defaultPax') || 2);
          const rsvp = fd.get(`rsvp_${ev.id}`) || 'Belum konfirmasi';
          invitations.push({
            eventId: ev.id,
            paxInvited: paxInv,
            invitationStatus: fd.get(`sent_${ev.id}`) || 'Belum dikirim',
            rsvpStatus: rsvp,
            paxEstimated: rsvp === 'Hadir' ? paxInv : 0,
          });
        }
      }
      await mutate({
        action: 'upsertGuest',
        id: existing?.id,
        name: fd.get('name'),
        phone: fd.get('phone'),
        guestGroup: fd.get('guestGroup'),
        side: fd.get('side'),
        originCity: fd.get('originCity'),
        relationship: fd.get('relationship'),
        defaultPax: Number(fd.get('defaultPax') || 2),
        isVip: Boolean(fd.get('isVip')),
        address: fd.get('address'),
        notes: fd.get('notes'),
        invitations,
      }, 'Data tamu tersimpan');
      modal.close();
    }, { width: 640 });
  };

  if ($('#btn-add-guest', el)) $('#btn-add-guest', el).onclick = () => openGuestModal();
  if ($('#btn-add-guest-empty', el)) $('#btn-add-guest-empty', el).onclick = () => openGuestModal();
  $$('[data-edit-guest]', el).forEach((b) => {
    b.onclick = () => openGuestModal(guestsById.get(b.dataset.editGuest));
  });
  $$('[data-del-guest]', el).forEach((b) => {
    b.onclick = () => {
      if (confirm('Hapus tamu ini beserta seluruh undangan acaranya?')) mutate({ action: 'deleteGuest', id: b.dataset.delGuest }, 'Tamu dihapus');
    };
  });

  if (editable) {
    $$('[data-cycle-sent]', el).forEach((b) => {
      b.onclick = () => {
        const inv = snap.eventInvitations.find((x) => x.id === b.dataset.cycleSent);
        if (!inv) return;
        const next = inv.invitation_status === 'Terkirim' ? 'Belum dikirim' : 'Terkirim';
        mutate({ action: 'updateInvitation', id: inv.id, invitationStatus: next }, `Status kirim: ${next}`);
      };
    });
    $$('[data-cycle-rsvp]', el).forEach((b) => {
      b.onclick = () => {
        const inv = snap.eventInvitations.find((x) => x.id === b.dataset.cycleRsvp);
        if (!inv) return;
        const order = ['Belum konfirmasi', 'Hadir', 'Tidak hadir'];
        const next = order[(order.indexOf(inv.rsvp_status) + 1) % order.length];
        mutate({ action: 'updateInvitation', id: inv.id, rsvpStatus: next, paxEstimated: next === 'Hadir' ? inv.pax_invited : 0 }, `RSVP: ${next}`);
      };
    });
  }

  $$('[data-wa]', el).forEach((b) => {
    b.onclick = () => {
      const [gId, evId] = b.dataset.wa.split(':');
      const g = guestsById.get(gId);
      const ev = eventsById.get(evId);
      if (!g || !g.phone) return;
      let phone = g.phone.replace(/\D/g, '');
      if (phone.startsWith('0')) phone = `62${phone.slice(1)}`;
      const msg = `Assalamu'alaikum ${g.name}, kami mengundang Bapak/Ibu/Saudara/i untuk menghadiri acara *${ev?.name || 'Pernikahan kami'}* pada ${formatDate(ev?.event_date)} di ${ev?.venue_name || citiesById.get(ev?.city_id)?.name || 'lokasi acara'}. Merupakan kehormatan bagi kami atas kehadiran dan doa restunya.`;
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
    };
  });

  if ($('#btn-export-guests', el)) {
    $('#btn-export-guests', el).onclick = () => {
      const rows = [];
      for (const g of displayRows) {
        const gInvs = invByGuest.get(g.id) || [];
        if (!gInvs.length) {
          rows.push([g.name, g.phone, g.origin_city, g.guest_group, g.side, g.relationship, '', g.default_pax, '', '', 0]);
        } else {
          for (const inv of gInvs) {
            rows.push([g.name, g.phone, g.origin_city, g.guest_group, g.side, g.relationship, eventsById.get(inv.event_id)?.name || '', inv.pax_invited, inv.invitation_status, inv.rsvp_status, inv.pax_estimated]);
          }
        }
      }
      downloadCsv('tamu-menujuhalal.csv', ['Nama', 'WhatsApp', 'Kota Asal', 'Kelompok', 'Pihak', 'Hubungan', 'Acara', 'Pax Diundang', 'Pengiriman', 'RSVP', 'Estimasi Hadir'], rows);
    };
  }

  if ($('#btn-import-guests', el)) {
    $('#btn-import-guests', el).onclick = () => {
      openModal('Impor Daftar Tamu (CSV)', `
        <p class="card-sub">Format kolom: <code>nama,whatsapp,kota,kelompok,pihak,pax,acara</code> (pisahkan beberapa acara dengan tanda titik koma <code>;</code>). Tamu yang sudah ada tidak akan diduplikasi.</p>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-dl-template" style="justify-self:start">Unduh Template CSV</button>
        <label class="field">Pilih file CSV<input type="file" accept=".csv,text/csv" id="csv-file"></label>
        <label class="field">Acara default (jika kolom acara kosong)
          <select name="defaultEventId">
            <option value="">Tidak ada</option>
            ${snap.events.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}
          </select>
        </label>
        <label class="field">Atau tempel isi CSV<textarea name="csvText" id="csv-text" placeholder="nama,whatsapp,kota,kelompok,pihak,pax,acara&#10;Bapak Ahmad,08123456789,Bandung,Keluarga,Perempuan,4,Akad Nikah;Resepsi"></textarea></label>
      `, async (fd, _f, modal) => {
        const parsed = parseCsvText(fd.get('csvText'));
        if (!parsed.rows.length) return toast('Tidak ada baris valid untuk diimpor', true);
        const mapped = parsed.rows.map((r) => ({
          name: r.nama || r.name || '',
          phone: r.whatsapp || r.phone || r.wa || '',
          originCity: r.kota || r['kota asal'] || r.city || '',
          guestGroup: r.kelompok || r.group || 'Keluarga',
          side: r.pihak || r.side || 'Bersama',
          pax: r.pax || r['jumlah orang'] || 2,
          events: r.acara || r.events || '',
        }));
        const res = await mutate({ action: 'importGuestsCsv', rows: mapped, defaultEventId: fd.get('defaultEventId') }, 'Impor tamu selesai');
        if (res?.createdGuests !== undefined) {
          toast(`Berhasil: ${res.createdGuests} tamu baru & ${res.attachedInvitations} undangan acara`);
        }
        modal.close();
      }, {
        submitLabel: 'Impor Sekarang',
        onOpen: (modal) => {
          $('#btn-dl-template', modal).onclick = () => downloadCsv('template-tamu-menujuhalal.csv', ['nama', 'whatsapp', 'kota', 'kelompok', 'pihak', 'pax', 'acara'], [['Bapak Ahmad', '08123456789', 'Bandung', 'Keluarga', 'Perempuan', '4', snap.events.slice(0, 2).map((e) => e.name).join(';')]]);
          $('#csv-file', modal).onchange = async (e) => {
            if (!e.target.files[0]) return;
            $('#csv-text', modal).value = await e.target.files[0].text();
          };
        },
      });
    };
  }
}
