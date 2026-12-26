import { $, $$, canWrite, downloadCsv, esc, formatDate, matchesAgenda, openModal, toast } from './utils.js';

let search = '';

export function renderGuests(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'guests');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));

  const scopedInvs = snap.eventInvitations.filter((inv) => matchesAgenda({ event_id: inv.event_id }, filter));
  const invByGuest = new Map();
  for (const inv of scopedInvs) {
    if (!invByGuest.has(inv.guest_id)) invByGuest.set(inv.guest_id, []);
    invByGuest.get(inv.guest_id).push(inv);
  }

  const baseGuests = filter === 'all'
    ? snap.guests
    : snap.guests.filter((g) => invByGuest.has(g.id));

  const filtered = baseGuests.filter((g) => {
    if (!search) return true;
    return `${g.name} ${g.address || ''} ${g.phone || ''}`.toLowerCase().includes(search.toLowerCase());
  });

  const defaultSelectedIds = new Set(filter !== 'all' ? [filter] : (snap.events[0] ? [snap.events[0].id] : []));

  el.innerHTML = `
    <div class="summary-strip">
      <div class="metric-card">
        <span class="metric-label">Jumlah Undangan</span>
        <strong class="metric-value wine">${baseGuests.length} Tamu</strong>
        <span class="metric-sub">${filter === 'all' ? 'Total seluruh tamu unik' : `Di agenda ${esc(eventsById.get(filter)?.name || '')}`}</span>
      </div>
      ${filter === 'all' && snap.events.length ? snap.events.map((ev) => {
        const cnt = new Set(snap.eventInvitations.filter((i) => i.event_id === ev.id).map((i) => i.guest_id)).size;
        return `
          <div class="metric-card">
            <span class="metric-label">${esc(ev.name)}</span>
            <strong class="metric-value">${cnt}</strong>
            <span class="metric-sub">undangan</span>
          </div>
        `;
      }).join('') : ''}
    </div>

    ${editable ? `
      <form id="guest-quick" class="quick-form">
        <div class="quick-row cols-3-btn">
          <input id="g-name" name="name" placeholder="Nama tamu (wajib)" required>
          <input name="address" placeholder="Alamat">
          <input name="phone" type="tel" placeholder="Nomor HP (opsional)">
          <button type="submit" class="btn btn-primary">+ Tambah</button>
        </div>
        ${snap.events.length ? `
          <div class="check-pills">
            <span>Diundang ke:</span>
            ${snap.events.map((ev) => `
              <label class="check-pill">
                <input type="checkbox" name="ev_${esc(ev.id)}" ${defaultSelectedIds.has(ev.id) ? 'checked' : ''}>
                ${esc(ev.name)}
              </label>
            `).join('')}
          </div>
        ` : ''}
      </form>
    ` : ''}

    <div class="card">
      <div class="toolbar" style="margin-bottom:12px">
        <input class="search-input" id="guest-search" placeholder="Cari nama, alamat, atau nomor HP..." value="${esc(search)}">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-export-guests">Ekspor CSV</button>
      </div>

      ${filtered.length ? `
        <div class="list-stack">
          ${filtered.map((g) => {
            const gInvs = invByGuest.get(g.id) || [];
            const allSent = gInvs.length > 0 && gInvs.every((i) => i.invitation_status === 'Terkirim');
            return `
              <div class="list-row">
                <div class="list-row-main">
                  <strong>${esc(g.name)}</strong>
                  <small>
                    ${g.address ? `📍 ${esc(g.address)}` : 'Alamat belum diisi'}
                    ${g.phone ? ` · 📞 ${esc(g.phone)}` : ''}
                  </small>
                  ${gInvs.length ? `
                    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:5px">
                      ${gInvs.map((inv) => `<span class="pill ${inv.invitation_status === 'Terkirim' ? 'pill-sage' : ''}">${esc(eventsById.get(inv.event_id)?.name || 'Agenda')}</span>`).join('')}
                    </div>
                  ` : ''}
                </div>
                <div class="list-row-actions">
                  ${g.phone ? `<button type="button" class="btn btn-secondary btn-sm" data-wa="${esc(g.id)}">WA</button>` : ''}
                  ${editable && gInvs.length ? `<button type="button" class="pill ${allSent ? 'pill-sage' : ''}" data-toggle-sent="${esc(g.id)}" title="Tandai terkirim">${allSent ? '✓ Terkirim' : 'Kirim?'}</button>` : ''}
                  ${editable ? `
                    <button type="button" class="btn btn-secondary btn-sm" data-edit-g="${esc(g.id)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-g="${esc(g.id)}">Hapus</button>
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="empty-state">
          <h3>Belum ada daftar undangan</h3>
          <p>Cukup masukkan nama tamu, alamat, dan nomor HP (boleh dikosongkan) — jumlah undangan otomatis terhitung.</p>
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

  if ($('#guest-quick', el)) {
    $('#guest-quick', el).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const eventIds = snap.events.filter((ev) => fd.get(`ev_${ev.id}`)).map((ev) => ev.id);
      const btn = e.target.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await mutate({
          action: 'upsertGuest',
          name: fd.get('name'),
          address: fd.get('address'),
          phone: fd.get('phone'),
          eventIds,
        }, 'Undangan ditambahkan');
        const nameInput = $('#g-name');
        if (nameInput) nameInput.focus();
      } catch (err) {
        toast(err.message || 'Gagal menambah undangan', true);
        btn.disabled = false;
      }
    };
  }

  $$('[data-edit-g]', el).forEach((b) => {
    b.onclick = () => {
      const g = snap.guests.find((x) => x.id === b.dataset.editG);
      if (!g) return;
      const gEvSet = new Set(snap.eventInvitations.filter((i) => i.guest_id === g.id).map((i) => i.event_id));
      openModal('Edit Undangan', `
        <label class="field">Nama Tamu<input name="name" value="${esc(g.name)}" required></label>
        <label class="field">Alamat<input name="address" value="${esc(g.address || '')}"></label>
        <label class="field">Nomor HP (opsional)<input name="phone" type="tel" value="${esc(g.phone || '')}"></label>
        ${snap.events.length ? `
          <div class="field">Diundang ke Agenda
            <div class="check-pills">
              ${snap.events.map((ev) => `
                <label class="check-pill">
                  <input type="checkbox" name="ev_${esc(ev.id)}" ${gEvSet.has(ev.id) ? 'checked' : ''}>
                  ${esc(ev.name)}
                </label>
              `).join('')}
            </div>
          </div>
        ` : ''}
      `, async (fd, _f, modal) => {
        const eventIds = snap.events.filter((ev) => fd.get(`ev_${ev.id}`)).map((ev) => ev.id);
        await mutate({
          action: 'upsertGuest',
          id: g.id,
          name: fd.get('name'),
          address: fd.get('address'),
          phone: fd.get('phone'),
          eventIds,
        }, 'Undangan diperbarui');
        modal.close();
      });
    };
  });

  $$('[data-del-g]', el).forEach((b) => {
    b.onclick = () => {
      if (confirm('Hapus tamu ini?')) mutate({ action: 'deleteGuest', id: b.dataset.delG }, 'Tamu dihapus');
    };
  });

  $$('[data-toggle-sent]', el).forEach((b) => {
    b.onclick = async () => {
      const gInvs = invByGuest.get(b.dataset.toggleSent) || [];
      const next = gInvs.every((i) => i.invitation_status === 'Terkirim') ? 'Belum dikirim' : 'Terkirim';
      for (const inv of gInvs) {
        await ctx.rawMutate({ action: 'updateInvitation', id: inv.id, invitationStatus: next });
      }
      ctx.setFilter(ctx.filter);
      toast(`Status: ${next}`);
    };
  });

  $$('[data-wa]', el).forEach((b) => {
    b.onclick = () => {
      const g = snap.guests.find((x) => x.id === b.dataset.wa);
      if (!g || !g.phone) return;
      let phone = g.phone.replace(/\D/g, '');
      if (phone.startsWith('0')) phone = `62${phone.slice(1)}`;
      const gInvs = invByGuest.get(g.id) || [];
      const ev = eventsById.get(gInvs[0]?.event_id);
      const msg = `Assalamu'alaikum ${g.name}, kami mengundang Anda untuk menghadiri acara *${ev?.name || 'Pernikahan kami'}*${ev?.event_date ? ` pada ${formatDate(ev.event_date)}` : ''}${ev?.venue_name ? ` di ${ev.venue_name}` : ''}.`;
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
    };
  });

  $('#btn-export-guests', el).onclick = () => {
    downloadCsv(
      'undangan-menujuhalal.csv',
      ['Nama Tamu', 'Alamat', 'Nomor HP', 'Agenda'],
      filtered.map((g) => {
        const names = (invByGuest.get(g.id) || []).map((i) => eventsById.get(i.event_id)?.name || '').filter(Boolean).join('; ');
        return [g.name, g.address || '', g.phone || '', names];
      })
    );
  };
}
