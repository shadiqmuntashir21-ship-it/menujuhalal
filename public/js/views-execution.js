import { $, $$, canWrite, esc, formatDate, matchesAgenda, openModal, toast } from './utils.js';

let taskView = 'all';
let activeRundownEv = '';

export function renderTasks(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'tasks');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));

  const scoped = snap.tasks.filter((t) => matchesAgenda(t, filter));
  const doneCount = scoped.filter((t) => t.status === 'Selesai').length;
  const pct = scoped.length ? Math.round((doneCount / scoped.length) * 100) : 0;
  const shown = taskView === 'todo' ? scoped.filter((t) => t.status !== 'Selesai') : scoped;

  el.innerHTML = `
    <div class="card" style="padding:14px 18px;display:flex;flex-direction:column;gap:8px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <strong style="font-size:14px">${doneCount} dari ${scoped.length} selesai (${pct}%)</strong>
        <div class="tabs">
          <button type="button" class="tab-btn ${taskView === 'all' ? 'active' : ''}" data-tv="all">Semua</button>
          <button type="button" class="tab-btn ${taskView === 'todo' ? 'active' : ''}" data-tv="todo">Belum Selesai</button>
        </div>
      </div>
      <div class="progress"><i style="width:${pct}%"></i></div>
    </div>

    ${editable ? `
      <form id="task-quick" class="quick-form">
        <div class="quick-row cols-2-btn">
          <input id="t-title" name="title" placeholder="Tambah tugas persiapan..." required>
          <input name="dueDate" type="date" aria-label="Target tanggal (opsional)">
          <button type="submit" class="btn btn-primary">+ Tambah</button>
        </div>
      </form>
    ` : ''}

    <div class="card">
      ${shown.length ? `
        <div class="list-stack">
          ${shown.map((t) => {
            const done = t.status === 'Selesai';
            const evName = t.event_id ? eventsById.get(t.event_id)?.name : '';
            return `
              <div class="list-row">
                <label class="list-row-left" style="cursor:pointer">
                  ${editable ? `<input type="checkbox" ${done ? 'checked' : ''} data-toggle-t="${esc(t.id)}">` : ''}
                  <span class="list-row-main">
                    <strong style="${done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(t.title)}</strong>
                    ${t.due_date || evName ? `<small>${t.due_date ? formatDate(t.due_date, true) : ''}${t.due_date && evName ? ' · ' : ''}${evName ? esc(evName) : ''}</small>` : ''}
                  </span>
                </label>
                ${editable ? `
                  <div class="list-row-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-edit-t="${esc(t.id)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-t="${esc(t.id)}">Hapus</button>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="empty-state">
          <h3>${taskView === 'todo' ? 'Semua tugas sudah selesai!' : 'Belum ada checklist'}</h3>
          <p>${taskView === 'todo' ? 'Selamat, tidak ada tugas tersisa.' : 'Tambahkan tugas sendiri di atas atau pakai 10 contoh checklist dasar.'}</p>
          ${editable && scoped.length === 0 ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-seed-simple">+ Contoh Checklist Dasar (10 Item)</button>` : ''}
        </div>
      `}
    </div>
  `;

  $$('[data-tv]', el).forEach((b) => { b.onclick = () => { taskView = b.dataset.tv; renderTasks(el, ctx); }; });
  if ($('#btn-seed-simple', el)) {
    $('#btn-seed-simple', el).onclick = () => mutate({ action: 'seedTaskTemplates', simple: true }, '10 checklist dasar ditambahkan');
  }
  if ($('#task-quick', el)) {
    $('#task-quick', el).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const btn = e.target.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await mutate({
          action: 'upsertTask',
          title: fd.get('title'),
          dueDate: fd.get('dueDate'),
          eventId: filter !== 'all' ? filter : null,
        }, 'Tugas ditambahkan');
        const inp = $('#t-title');
        if (inp) inp.focus();
      } catch (err) {
        toast(err.message || 'Gagal menambah tugas', true);
        btn.disabled = false;
      }
    };
  }
  $$('[data-toggle-t]', el).forEach((cb) => {
    cb.onchange = () => mutate({ action: 'toggleTask', id: cb.dataset.toggleT }, 'Status diperbarui');
  });
  $$('[data-edit-t]', el).forEach((b) => {
    b.onclick = () => {
      const t = snap.tasks.find((x) => x.id === b.dataset.editT);
      if (!t) return;
      openModal('Edit Tugas', `
        <label class="field">Nama Tugas<input name="title" value="${esc(t.title)}" required></label>
        <label class="field">Target Tanggal (opsional)<input name="dueDate" type="date" value="${esc(t.due_date || '')}"></label>
        <label class="field">Catatan (opsional)<textarea name="notes">${esc(t.notes || '')}</textarea></label>
      `, async (fd, _f, modal) => {
        await mutate({ action: 'upsertTask', id: t.id, title: fd.get('title'), dueDate: fd.get('dueDate'), notes: fd.get('notes') }, 'Tugas diperbarui');
        modal.close();
      });
    };
  });
  $$('[data-del-t]', el).forEach((b) => {
    b.onclick = () => { if (confirm('Hapus tugas ini?')) mutate({ action: 'deleteTask', id: b.dataset.delT }, 'Tugas dihapus'); };
  });
}

export function renderTimeline(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'event_rundowns');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));

  const currentEvId = filter !== 'all'
    ? filter
    : (activeRundownEv && eventsById.has(activeRundownEv) ? activeRundownEv : (snap.events[0]?.id || ''));
  activeRundownEv = currentEvId;
  const currentEv = eventsById.get(currentEvId);

  const rows = snap.eventRundowns
    .filter((r) => r.event_id === currentEvId)
    .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      ${filter === 'all' && snap.events.length ? `
        <div class="tabs">
          ${snap.events.map((ev) => `<button type="button" class="tab-btn ${currentEvId === ev.id ? 'active' : ''}" data-rd-ev="${esc(ev.id)}">${esc(ev.name)}</button>`).join('')}
        </div>
      ` : `<div><strong style="font-size:14px">Susunan Acara: ${esc(currentEv?.name || 'Belum ada agenda')}</strong></div>`}
      ${rows.length ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-print-rd">Cetak / PDF</button>` : ''}
    </div>

    ${editable && currentEvId ? `
      <form id="rd-quick" class="quick-form">
        <div class="quick-row cols-rd-btn">
          <input name="startTime" type="time" value="08:00" required aria-label="Jam">
          <input id="rd-title" name="title" placeholder="Kegiatan (mis. Ijab Qabul / Ramah Tamah)" required>
          <input name="pic" placeholder="PIC / Catatan (opsional)">
          <button type="submit" class="btn btn-primary">+ Tambah</button>
        </div>
      </form>
    ` : ''}

    <div class="card">
      ${rows.length ? `
        <div class="list-stack">
          ${rows.map((r) => `
            <div class="list-row">
              <div class="list-row-left">
                <span class="pill pill-wine" style="font-variant-numeric:tabular-nums">${esc(r.start_time)}</span>
                <div class="list-row-main">
                  <strong>${esc(r.title)}</strong>
                  ${r.pic || r.technical_notes ? `<small>${esc(r.pic || '')}${r.pic && r.technical_notes ? ' · ' : ''}${esc(r.technical_notes || '')}</small>` : ''}
                </div>
              </div>
              ${editable ? `
                <div class="list-row-actions">
                  <button type="button" class="btn btn-secondary btn-sm" data-edit-rd="${esc(r.id)}">Edit</button>
                  <button type="button" class="btn btn-danger btn-sm" data-del-rd="${esc(r.id)}">Hapus</button>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
      ` : `
        <div class="empty-state">
          <h3>Belum ada rundown${currentEv ? ` untuk ${esc(currentEv.name)}` : ''}</h3>
          <p>Masukkan jam, kegiatan, dan PIC (opsional) — siap dicetak atau dibagikan ke keluarga.</p>
        </div>
      `}
    </div>
  `;

  $$('[data-rd-ev]', el).forEach((b) => { b.onclick = () => { activeRundownEv = b.dataset.rdEv; renderTimeline(el, ctx); }; });
  if ($('#rd-quick', el)) {
    $('#rd-quick', el).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const btn = e.target.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await mutate({
          action: 'upsertRundown',
          eventId: currentEvId,
          startTime: fd.get('startTime'),
          title: fd.get('title'),
          pic: fd.get('pic'),
          durationMinutes: 30,
        }, 'Sesi ditambahkan');
        const inp = $('#rd-title');
        if (inp) inp.focus();
      } catch (err) {
        toast(err.message || 'Gagal menambah sesi', true);
        btn.disabled = false;
      }
    };
  }
  $$('[data-edit-rd]', el).forEach((b) => {
    b.onclick = () => {
      const r = snap.eventRundowns.find((x) => x.id === b.dataset.editRd);
      if (!r) return;
      openModal('Edit Rundown', `
        <div class="form-row-2">
          <label class="field">Jam Mulai<input name="startTime" type="time" value="${esc(r.start_time)}" required></label>
          <label class="field">PIC (opsional)<input name="pic" value="${esc(r.pic || '')}"></label>
        </div>
        <label class="field">Kegiatan<input name="title" value="${esc(r.title)}" required></label>
        <label class="field">Catatan (opsional)<textarea name="technicalNotes">${esc(r.technical_notes || '')}</textarea></label>
      `, async (fd, _f, modal) => {
        await mutate({ action: 'upsertRundown', id: r.id, eventId: r.event_id, startTime: fd.get('startTime'), title: fd.get('title'), pic: fd.get('pic'), technicalNotes: fd.get('technicalNotes') }, 'Rundown diperbarui');
        modal.close();
      });
    };
  });
  $$('[data-del-rd]', el).forEach((b) => {
    b.onclick = () => { if (confirm('Hapus sesi rundown ini?')) mutate({ action: 'deleteRundown', id: b.dataset.delRd }, 'Sesi dihapus'); };
  });
  if ($('#btn-print-rd', el)) {
    $('#btn-print-rd', el).onclick = () => {
      const w = window.open('', '_blank', 'width=760,height=640');
      if (!w) return toast('Izinkan pop-up browser untuk mencetak', true);
      w.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Rundown ${esc(currentEv?.name || '')}</title>
        <style>body{font-family:Arial,sans-serif;padding:28px;color:#2A2321}h1{margin:0;color:#6E354B}p{color:#666}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #ddd;padding:9px;text-align:left;font-size:13px}th{background:#f5f0ea}</style></head>
        <body><h1>Rundown — ${esc(currentEv?.name || 'Acara')}</h1>
        <p>${esc(snap.project.title)}${currentEv?.event_date ? ` · ${formatDate(currentEv.event_date)}` : ''}${currentEv?.venue_name ? ` · ${esc(currentEv.venue_name)}` : ''}</p>
        <table><thead><tr><th>Jam</th><th>Kegiatan</th><th>PIC / Catatan</th></tr></thead>
        <tbody>${rows.map((r) => `<tr><td><b>${esc(r.start_time)}</b></td><td>${esc(r.title)}</td><td>${esc(r.pic || '')}${r.technical_notes ? ` — ${esc(r.technical_notes)}` : ''}</td></tr>`).join('')}</tbody></table>
        <script>setTimeout(()=>window.print(),250);</script></body></html>`);
      w.document.close();
    };
  }
}
