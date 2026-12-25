import { $, $$, canWrite, daysUntil, downloadCsv, esc, formatDate, matchesContext, openModal, toast, todayStr } from './utils.js';

const PHASES = [
  '12 Bulan Sebelum',
  '6 Bulan Sebelum',
  '3 Bulan Sebelum',
  '1 Bulan Sebelum',
  '2 Minggu Sebelum',
  '1 Minggu Sebelum',
  'H-1',
  'Hari H',
  'Setelah Pernikahan',
];

let taskPhase = 'all';
let taskStatus = 'all';
let timelineTab = 'calendar';
let calOffsetMonths = 0;
let rundownEventId = '';

export function renderTasks(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'tasks');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));
  const today = todayStr();

  const scoped = snap.tasks.filter((t) => matchesContext(t, filter, eventsById));
  const doneCount = scoped.filter((t) => t.status === 'Selesai').length;
  const overdueCount = scoped.filter((t) => t.status !== 'Selesai' && t.due_date && t.due_date < today).length;
  const urgentCount = scoped.filter((t) => {
    if (t.status === 'Selesai' || !t.due_date) return false;
    const d = daysUntil(t.due_date);
    return d !== null && d >= 0 && d <= 7;
  }).length;
  const pct = scoped.length ? Math.round((doneCount / scoped.length) * 100) : 0;

  const filtered = scoped.filter((t) => {
    if (taskPhase !== 'all' && t.timeline_phase !== taskPhase) return false;
    if (taskStatus === 'overdue') return t.status !== 'Selesai' && t.due_date && t.due_date < today;
    if (taskStatus !== 'all' && t.status !== taskStatus) return false;
    return true;
  });

  // Group filtered tasks by timeline phase
  const grouped = new Map();
  for (const p of PHASES) grouped.set(p, []);
  for (const t of filtered) {
    if (!grouped.has(t.timeline_phase)) grouped.set(t.timeline_phase, []);
    grouped.get(t.timeline_phase).push(t);
  }

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <div class="toolbar">
        <select id="t-phase">
          <option value="all">Semua Tahapan</option>
          ${PHASES.map((p) => `<option ${taskPhase === p ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
        <select id="t-status">
          <option value="all">Semua Status</option>
          <option value="overdue" ${taskStatus === 'overdue' ? 'selected' : ''}>Terlambat (${overdueCount})</option>
          ${['Belum mulai', 'Proses', 'Selesai'].map((s) => `<option ${taskStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
      ${editable ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" id="btn-seed-tasks">+ Muat Template</button>
          <button class="btn btn-primary btn-sm" id="btn-add-task">+ Tugas</button>
        </div>
      ` : ''}
    </div>

    <div class="grid-4 compact-2">
      <div class="metric-card"><span class="metric-label">Progres Selesai</span><strong class="metric-value sage">${pct}%</strong><span class="metric-sub">${doneCount}/${scoped.length} tugas</span></div>
      <div class="metric-card"><span class="metric-label">Terlambat</span><strong class="metric-value ${overdueCount ? 'danger' : ''}">${overdueCount}</strong><span class="metric-sub">Melewati tenggat</span></div>
      <div class="metric-card"><span class="metric-label">Mendesak (7 Hari)</span><strong class="metric-value wine">${urgentCount}</strong><span class="metric-sub">Segera dikerjakan</span></div>
      <div class="metric-card"><span class="metric-label">Akan Datang</span><strong class="metric-value">${Math.max(0, scoped.length - doneCount - overdueCount - urgentCount)}</strong><span class="metric-sub">Dalam jadwal</span></div>
    </div>

    ${filtered.length ? [...grouped.entries()].filter(([, arr]) => arr.length > 0).map(([phase, arr]) => {
      const pDone = arr.filter((x) => x.status === 'Selesai').length;
      return `
        <div class="card">
          <div class="card-head" style="margin-bottom:8px">
            <div>
              <h3>${esc(phase)}</h3>
              <p class="card-sub">${pDone}/${arr.length} selesai</p>
            </div>
            <div style="width:120px"><div class="progress"><i style="width:${Math.round((pDone / arr.length) * 100)}%"></i></div></div>
          </div>
          <div class="list-stack">
            ${arr.map((t) => {
              const late = t.status !== 'Selesai' && t.due_date && t.due_date < today;
              const ev = t.event_id ? eventsById.get(t.event_id) : null;
              return `
                <div class="list-row">
                  <div style="display:flex;align-items:flex-start;gap:10px;min-width:0;flex:1">
                    ${editable ? `<input type="checkbox" ${t.status === 'Selesai' ? 'checked' : ''} data-toggle-t="${esc(t.id)}">` : ''}
                    <div class="list-row-main">
                      <strong style="${t.status === 'Selesai' ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(t.title)}</strong>
                      <small>${ev ? `${esc(ev.name)} · ` : ''}${t.due_date ? formatDate(t.due_date, true) : 'Tanpa tenggat'} · PIC: ${esc(t.assignee_name || t.assignee_role)}</small>
                    </div>
                  </div>
                  <div class="list-row-actions">
                    <span class="pill ${late ? 'pill-danger' : t.priority === 'Tinggi' ? 'pill-warn' : ''}">${late ? 'Terlambat' : esc(t.priority)}</span>
                    ${editable ? `<button class="btn btn-secondary btn-sm" data-edit-t="${esc(t.id)}">Ubah</button><button class="btn btn-danger btn-sm" data-del-t="${esc(t.id)}">✕</button>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }).join('') : `
      <div class="card empty-state">
        <h3>Checklist masih kosong</h3>
        <p>Muat template checklist pernikahan Indonesia (12 bulan hingga setelah hari H) atau buat tugas khusus Anda.</p>
        ${editable ? `<button class="btn btn-primary" id="btn-seed-tasks-empty">Muat Template Checklist</button>` : ''}
      </div>
    `}
  `;

  $('#t-phase', el).onchange = (e) => { taskPhase = e.target.value; renderTasks(el, ctx); };
  $('#t-status', el).onchange = (e) => { taskStatus = e.target.value; renderTasks(el, ctx); };
  const doSeed = () => mutate({ action: 'seedTaskTemplates', eventId: filter.startsWith('event:') ? filter.slice(6) : null }, 'Template checklist ditambahkan');
  if ($('#btn-seed-tasks', el)) $('#btn-seed-tasks', el).onclick = doSeed;
  if ($('#btn-seed-tasks-empty', el)) $('#btn-seed-tasks-empty', el).onclick = doSeed;

  const openTaskModal = (existing = null) => {
    openModal(existing ? 'Ubah Tugas' : 'Tambah Tugas Checklist', `
      <label class="field">Nama Tugas<input name="title" value="${esc(existing?.title || '')}" required></label>
      <div class="form-row-2">
        <label class="field">Tahapan Waktu<select name="timelinePhase">${PHASES.map((p) => `<option ${(existing?.timeline_phase || '3 Bulan Sebelum') === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
        <label class="field">Acara (opsional)<select name="eventId"><option value="">Bersama / Umum</option>${snap.events.map((e) => `<option value="${esc(e.id)}" ${(existing?.event_id || (filter.startsWith('event:') ? filter.slice(6) : '')) === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
      </div>
      <div class="form-row-2">
        <label class="field">Tenggat Waktu<input name="dueDate" type="date" value="${esc(existing?.due_date || '')}"></label>
        <label class="field">Prioritas<select name="priority">${['Tinggi', 'Sedang', 'Rendah'].map((p) => `<option ${(existing?.priority || 'Sedang') === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      </div>
      <div class="form-row-2">
        <label class="field">PIC / Penanggung Jawab<select name="assigneeRole">${['Bersama', 'Calon Pengantin Laki-laki', 'Calon Pengantin Perempuan', 'Keluarga', 'WO / Panitia'].map((r) => `<option ${(existing?.assignee_role || 'Bersama') === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
        <label class="field">Nama PIC (opsional)<input name="assigneeName" value="${esc(existing?.assignee_name || '')}"></label>
      </div>
      <div class="form-row-2">
        <label class="field">Kategori<input name="category" value="${esc(existing?.category || 'Umum')}"></label>
        <label class="field">Status<select name="status">${['Belum mulai', 'Proses', 'Selesai'].map((s) => `<option ${(existing?.status || 'Belum mulai') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      </div>
      <label class="field">Catatan<textarea name="notes">${esc(existing?.notes || '')}</textarea></label>
    `, async (fd, _f, modal) => {
      await mutate({
        action: 'upsertTask',
        id: existing?.id,
        title: fd.get('title'),
        timelinePhase: fd.get('timelinePhase'),
        eventId: fd.get('eventId') || null,
        dueDate: fd.get('dueDate'),
        priority: fd.get('priority'),
        assigneeRole: fd.get('assigneeRole'),
        assigneeName: fd.get('assigneeName'),
        category: fd.get('category'),
        status: fd.get('status'),
        notes: fd.get('notes'),
      });
      modal.close();
    });
  };

  if ($('#btn-add-task', el)) $('#btn-add-task', el).onclick = () => openTaskModal();
  $$('[data-toggle-t]', el).forEach((cb) => {
    cb.onchange = () => mutate({ action: 'toggleTask', id: cb.dataset.toggleT }, 'Progres checklist diperbarui');
  });
  $$('[data-edit-t]', el).forEach((b) => {
    b.onclick = () => openTaskModal(snap.tasks.find((x) => x.id === b.dataset.editT));
  });
  $$('[data-del-t]', el).forEach((b) => {
    b.onclick = () => { if (confirm('Hapus tugas ini?')) mutate({ action: 'deleteTask', id: b.dataset.delT }, 'Tugas dihapus'); };
  });
}

export function renderTimeline(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editableAct = canWrite(snap, 'timeline_activities');
  const editableRun = canWrite(snap, 'event_rundowns');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));
  const citiesById = new Map(snap.cities.map((c) => [c.id, c]));

  if (!rundownEventId || !eventsById.has(rundownEventId)) {
    rundownEventId = (filter.startsWith('event:') && eventsById.has(filter.slice(6))) ? filter.slice(6) : (snap.events[0]?.id || '');
  }

  const scopedActs = snap.timelineActivities.filter((a) => matchesContext(a, filter, eventsById));
  const mergedEvents = [
    ...snap.events.filter((e) => e.event_date).map((e) => ({ date: e.event_date, title: e.name, kind: 'Acara', tone: 'sage' })),
    ...scopedActs.map((a) => ({ date: a.activity_date, title: a.title, kind: a.activity_type, tone: '' })),
    ...snap.budgetItems.filter((b) => b.due_date && matchesContext(b, filter, eventsById)).map((b) => ({ date: b.due_date, title: `JT: ${b.title}`, kind: 'Pembayaran', tone: 'gold' })),
  ];

  // Calendar math
  const baseDate = new Date();
  baseDate.setDate(1);
  baseDate.setMonth(baseDate.getMonth() + calOffsetMonths);
  const year = baseDate.getFullYear();
  const month = baseDate.getMonth();
  const monthName = baseDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // Monday start
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = todayStr();

  const rundownRows = snap.eventRundowns
    .filter((r) => r.event_id === rundownEventId)
    .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div class="tabs">
        <button class="tab-btn ${timelineTab === 'calendar' ? 'active' : ''}" data-ttab="calendar">Kalender Persiapan</button>
        <button class="tab-btn ${timelineTab === 'agenda' ? 'active' : ''}" data-ttab="agenda">Daftar Agenda (${scopedActs.length})</button>
        <button class="tab-btn ${timelineTab === 'rundown' ? 'active' : ''}" data-ttab="rundown">Rundown Hari H</button>
      </div>
      ${timelineTab === 'rundown' ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" id="btn-print-rundown">Cetak / Bagikan</button>
          <button class="btn btn-secondary btn-sm" id="btn-export-rundown">Ekspor CSV</button>
          ${editableRun && rundownEventId ? `<button class="btn btn-primary btn-sm" id="btn-add-rundown">+ Sesi Rundown</button>` : ''}
        </div>
      ` : editableAct ? `<button class="btn btn-primary btn-sm" id="btn-add-act">+ Agenda</button>` : ''}
    </div>

    ${timelineTab === 'calendar' ? `
      <div class="card">
        <div class="card-head">
          <button class="btn btn-secondary btn-sm" id="cal-prev">← Bulan lalu</button>
          <h3 style="text-transform:capitalize">${esc(monthName)}</h3>
          <button class="btn btn-secondary btn-sm" id="cal-next">Bulan depan →</button>
        </div>
        <div class="calendar-grid">
          ${['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => `<div class="cal-head">${d}</div>`).join('')}
          ${Array.from({ length: firstDow }).map(() => `<div class="cal-day muted"></div>`).join('')}
          ${Array.from({ length: daysInMonth }).map((_, idx) => {
            const day = idx + 1;
            const dateIso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const hits = mergedEvents.filter((m) => m.date === dateIso);
            return `
              <div class="cal-day ${dateIso === today ? 'today' : ''}">
                <span class="cal-day-num">${day}</span>
                ${hits.slice(0, 3).map((h) => `<div class="cal-dot ${h.tone}" title="${esc(h.kind)}: ${esc(h.title)}">${esc(h.title)}</div>`).join('')}
                ${hits.length > 3 ? `<span style="font-size:9.5px;color:var(--muted)">+${hits.length - 3} lagi</span>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    ` : timelineTab === 'agenda' ? `
      <div class="card">
        ${scopedActs.length ? `
          <div class="list-stack">
            ${scopedActs.map((a) => `
              <div class="list-row">
                <div class="list-row-main">
                  <strong>${esc(a.title)}</strong>
                  <small>${formatDate(a.activity_date, true)}${a.start_time ? ` · ${esc(a.start_time)}` : ''}${a.location ? ` · ${esc(a.location)}` : ''}${a.pic ? ` · PIC: ${esc(a.pic)}` : ''}</small>
                </div>
                <div class="list-row-actions">
                  <span class="pill ${a.status === 'Selesai' ? 'pill-sage' : ''}">${esc(a.activity_type)}</span>
                  ${editableAct ? `<button class="btn btn-secondary btn-sm" data-edit-act="${esc(a.id)}">Ubah</button><button class="btn btn-danger btn-sm" data-del-act="${esc(a.id)}">✕</button>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        ` : `<div class="empty-state"><h3>Belum ada agenda</h3><p>Catat jadwal meeting vendor, fitting busana, perjalanan keluarga, atau pengurusan KUA.</p></div>`}
      </div>
    ` : `
      <div class="card">
        <div class="toolbar" style="margin-bottom:14px">
          <label style="font-size:12px;font-weight:700;color:var(--muted)">PILIH ACARA:</label>
          <select id="rd-event" style="min-width:220px">
            ${snap.events.map((e) => `<option value="${esc(e.id)}" ${rundownEventId === e.id ? 'selected' : ''}>${esc(e.name)} (${esc(citiesById.get(e.city_id)?.name || '')})</option>`).join('')}
          </select>
        </div>
        ${rundownRows.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Jam</th><th>Durasi</th><th>Kegiatan</th><th>Segmen</th><th>PIC &amp; Area</th><th>Catatan Teknis</th>${editableRun ? '<th>Aksi</th>' : ''}</tr></thead>
              <tbody>
                ${rundownRows.map((r) => `
                  <tr>
                    <td class="cell-primary"><strong>${esc(r.start_time)}${r.end_time ? ` – ${esc(r.end_time)}` : ''}</strong></td>
                    <td data-label="Durasi">${r.duration_minutes} mnt</td>
                    <td data-label="Kegiatan"><strong>${esc(r.title)}</strong></td>
                    <td data-label="Segmen"><span class="pill pill-sage">${esc(r.segment)}</span></td>
                    <td data-label="PIC">${esc(r.pic || '—')}${r.location_area ? `<br><small class="muted">${esc(r.location_area)}</small>` : ''}</td>
                    <td data-label="Teknis">${esc(r.technical_notes || '—')}</td>
                    ${editableRun ? `<td class="cell-actions"><button class="btn btn-secondary btn-sm" data-edit-rd="${esc(r.id)}">Ubah</button><button class="btn btn-danger btn-sm" data-del-rd="${esc(r.id)}">✕</button></td>` : ''}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="empty-state"><h3>Belum ada rundown acara ini</h3><p>Susun urutan waktu kegiatan dari persiapan, acara utama, hingga penutup agar siap dibagikan ke panitia &amp; WO.</p></div>`}
      </div>
    `}
  `;

  $$('[data-ttab]', el).forEach((b) => { b.onclick = () => { timelineTab = b.dataset.ttab; renderTimeline(el, ctx); }; });
  if ($('#cal-prev', el)) $('#cal-prev', el).onclick = () => { calOffsetMonths -= 1; renderTimeline(el, ctx); };
  if ($('#cal-next', el)) $('#cal-next', el).onclick = () => { calOffsetMonths += 1; renderTimeline(el, ctx); };
  if ($('#rd-event', el)) $('#rd-event', el).onchange = (e) => { rundownEventId = e.target.value; renderTimeline(el, ctx); };

  const openActModal = (existing = null) => {
    openModal(existing ? 'Ubah Agenda' : 'Tambah Agenda Persiapan', `
      <label class="field">Judul Agenda<input name="title" value="${esc(existing?.title || '')}" required placeholder="Mis. Fitting Busana / Meeting WO"></label>
      <div class="form-row-2">
        <label class="field">Jenis<select name="activityType">${['Meeting Vendor', 'Fitting', 'Pembayaran', 'Perjalanan', 'Lamaran', 'Akad Nikah', 'Resepsi', 'Kegiatan Keluarga', 'Lainnya'].map((t) => `<option ${(existing?.activity_type || 'Meeting Vendor') === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="field">Acara (opsional)<select name="eventId"><option value="">Bersama</option>${snap.events.map((e) => `<option value="${esc(e.id)}" ${existing?.event_id === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
      </div>
      <div class="form-row-2">
        <label class="field">Tanggal<input name="activityDate" type="date" value="${esc(existing?.activity_date || today)}" required></label>
        <label class="field">Status<select name="status">${['Terjadwal', 'Selesai', 'Dibatalkan'].map((s) => `<option ${(existing?.status || 'Terjadwal') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      </div>
      <div class="form-row-2">
        <label class="field">Jam Mulai<input name="startTime" type="time" value="${esc(existing?.start_time || '')}"></label>
        <label class="field">Lokasi<input name="location" value="${esc(existing?.location || '')}"></label>
      </div>
      <label class="field">PIC<input name="pic" value="${esc(existing?.pic || '')}"></label>
      <label class="field">Catatan<textarea name="notes">${esc(existing?.notes || '')}</textarea></label>
    `, async (fd, _f, modal) => {
      await mutate({
        action: 'upsertActivity',
        id: existing?.id,
        title: fd.get('title'),
        activityType: fd.get('activityType'),
        eventId: fd.get('eventId') || null,
        activityDate: fd.get('activityDate'),
        status: fd.get('status'),
        startTime: fd.get('startTime'),
        location: fd.get('location'),
        pic: fd.get('pic'),
        notes: fd.get('notes'),
      });
      modal.close();
    });
  };
  if ($('#btn-add-act', el)) $('#btn-add-act', el).onclick = () => openActModal();
  $$('[data-edit-act]', el).forEach((b) => { b.onclick = () => openActModal(snap.timelineActivities.find((x) => x.id === b.dataset.editAct)); });
  $$('[data-del-act]', el).forEach((b) => { b.onclick = () => { if (confirm('Hapus agenda ini?')) mutate({ action: 'deleteActivity', id: b.dataset.delAct }); }; });

  const openRdModal = (existing = null) => {
    openModal(existing ? 'Ubah Sesi Rundown' : 'Tambah Sesi Rundown', `
      <label class="field">Acara<select name="eventId" required>${snap.events.map((e) => `<option value="${esc(e.id)}" ${(existing?.event_id || rundownEventId) === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
      <label class="field">Nama Kegiatan<input name="title" value="${esc(existing?.title || '')}" required placeholder="Mis. Ijab Qabul / Sambutan Keluarga"></label>
      <div class="form-row-2">
        <label class="field">Jam Mulai<input name="startTime" type="time" value="${esc(existing?.start_time || '08:00')}" required></label>
        <label class="field">Jam Selesai<input name="endTime" type="time" value="${esc(existing?.end_time || '')}"></label>
      </div>
      <div class="form-row-2">
        <label class="field">Durasi (menit)<input name="durationMinutes" type="number" min="1" value="${existing?.duration_minutes ?? 30}"></label>
        <label class="field">Segmen<select name="segment">${['Persiapan', 'Acara Utama', 'Sesi Foto', 'Ramah Tamah', 'Penutup'].map((s) => `<option ${(existing?.segment || 'Acara Utama') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      </div>
      <div class="form-row-2">
        <label class="field">PIC<input name="pic" value="${esc(existing?.pic || '')}"></label>
        <label class="field">Area / Ruangan<input name="locationArea" value="${esc(existing?.location_area || '')}"></label>
      </div>
      <label class="field">Catatan Teknis<textarea name="technicalNotes">${esc(existing?.technical_notes || '')}</textarea></label>
    `, async (fd, _f, modal) => {
      await mutate({
        action: 'upsertRundown',
        id: existing?.id,
        eventId: fd.get('eventId'),
        title: fd.get('title'),
        startTime: fd.get('startTime'),
        endTime: fd.get('endTime'),
        durationMinutes: fd.get('durationMinutes'),
        segment: fd.get('segment'),
        pic: fd.get('pic'),
        locationArea: fd.get('locationArea'),
        technicalNotes: fd.get('technicalNotes'),
      });
      modal.close();
    });
  };
  if ($('#btn-add-rundown', el)) $('#btn-add-rundown', el).onclick = () => openRdModal();
  $$('[data-edit-rd]', el).forEach((b) => { b.onclick = () => openRdModal(snap.eventRundowns.find((x) => x.id === b.dataset.editRd)); });
  $$('[data-del-rd]', el).forEach((b) => { b.onclick = () => { if (confirm('Hapus sesi rundown ini?')) mutate({ action: 'deleteRundown', id: b.dataset.delRd }); }; });

  if ($('#btn-export-rundown', el)) {
    $('#btn-export-rundown', el).onclick = () => {
      const ev = eventsById.get(rundownEventId);
      downloadCsv(`rundown-${(ev?.name || 'acara').toLowerCase().replace(/\s+/g, '-')}.csv`, ['Mulai', 'Selesai', 'Durasi (mnt)', 'Kegiatan', 'Segmen', 'PIC', 'Area', 'Catatan Teknis'], rundownRows.map((r) => [r.start_time, r.end_time, r.duration_minutes, r.title, r.segment, r.pic, r.location_area, r.technical_notes]));
    };
  }
  if ($('#btn-print-rundown', el)) {
    $('#btn-print-rundown', el).onclick = () => {
      const ev = eventsById.get(rundownEventId);
      const city = citiesById.get(ev?.city_id);
      const w = window.open('', '_blank', 'width=840,height=700');
      if (!w) return toast('Izinkan pop-up browser untuk mencetak rundown', true);
      w.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Rundown ${esc(ev?.name || '')}</title>
        <style>body{font-family:Arial,sans-serif;padding:28px;color:#2A2321}h1{margin:0;color:#6E354B}p{color:#666}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #ddd;padding:9px;text-align:left;font-size:13px}th{background:#f5f0ea}</style></head>
        <body><h1>Rundown — ${esc(ev?.name || 'Acara')}</h1>
        <p>${esc(snap.project.title)} · ${esc(city?.name || '')} · ${formatDate(ev?.event_date)} · ${esc(ev?.venue_name || '')}</p>
        <table><thead><tr><th>Waktu</th><th>Durasi</th><th>Kegiatan</th><th>Segmen</th><th>PIC</th><th>Area</th><th>Catatan</th></tr></thead>
        <tbody>${rundownRows.map((r) => `<tr><td>${esc(r.start_time)}${r.end_time ? `–${esc(r.end_time)}` : ''}</td><td>${r.duration_minutes} mnt</td><td><b>${esc(r.title)}</b></td><td>${esc(r.segment)}</td><td>${esc(r.pic)}</td><td>${esc(r.location_area)}</td><td>${esc(r.technical_notes)}</td></tr>`).join('')}</tbody></table>
        <script>setTimeout(()=>window.print(),300);</script></body></html>`);
      w.document.close();
    };
  }
}

export function renderDocuments(el, ctx) {
  const { snap, filter, mutate } = ctx;
  const editable = canWrite(snap, 'documents');
  const eventsById = new Map(snap.events.map((e) => [e.id, e]));
  const scoped = snap.documents.filter((d) => matchesContext(d, filter, eventsById));
  const done = scoped.filter((d) => d.status === 'Selesai').length;

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <div>
        <span class="pill pill-sage">${done}/${scoped.length} dokumen selesai</span>
        <span class="card-sub" style="margin-left:8px">Dokumen bertanda Privat hanya tampil untuk Pasangan (Owner &amp; Partner).</span>
      </div>
      ${editable ? `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-secondary btn-sm" id="btn-seed-docs">+ Template KUA</button><button class="btn btn-primary btn-sm" id="btn-add-doc">+ Dokumen</button></div>` : ''}
    </div>

    <div class="card">
      ${scoped.length ? `
        <div class="list-stack">
          ${scoped.map((d) => `
            <div class="list-row">
              <div class="list-row-main">
                <strong>${d.is_private ? '🔒 ' : ''}${esc(d.title)}</strong>
                <small>${esc(d.doc_category)} · ${esc(d.owner_side)}${d.due_date ? ` · Tenggat ${formatDate(d.due_date, true)}` : ''}${d.notes ? ` · ${esc(d.notes)}` : ''}</small>
              </div>
              <div class="list-row-actions">
                ${d.file_url ? `<a class="btn btn-secondary btn-sm" href="${esc(d.file_url)}" target="_blank" rel="noopener">Buka</a>` : ''}
                <span class="pill ${d.status === 'Selesai' ? 'pill-sage' : d.status === 'Proses' ? 'pill-gold' : ''}">${esc(d.status)}</span>
                ${editable ? `<button class="btn btn-secondary btn-sm" data-edit-doc="${esc(d.id)}">Ubah</button><button class="btn btn-danger btn-sm" data-del-doc="${esc(d.id)}">✕</button>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      ` : `<div class="empty-state"><h3>Belum ada catatan dokumen</h3><p>Muat template administrasi KUA / pra-nikah atau tambahkan kontrak vendor &amp; bukti penting Anda.</p>${editable ? `<button class="btn btn-primary" id="btn-seed-docs-empty">Muat Template KUA</button>` : ''}</div>`}
    </div>
  `;

  const doSeed = () => mutate({ action: 'seedDocumentTemplates' }, 'Template dokumen KUA ditambahkan');
  if ($('#btn-seed-docs', el)) $('#btn-seed-docs', el).onclick = doSeed;
  if ($('#btn-seed-docs-empty', el)) $('#btn-seed-docs-empty', el).onclick = doSeed;

  const openDocModal = (existing = null) => {
    openModal(existing ? 'Ubah Dokumen' : 'Tambah Dokumen & Administrasi', `
      <label class="field">Nama Dokumen<input name="title" value="${esc(existing?.title || '')}" required></label>
      <div class="form-row-2">
        <label class="field">Kategori<select name="docCategory">${['Administrasi KUA', 'Dokumen Pribadi', 'Dokumen Kesehatan', 'Kontrak Vendor', 'Invoice & Bukti', 'Lainnya'].map((c) => `<option ${(existing?.doc_category || 'Administrasi KUA') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label class="field">Pihak<select name="ownerSide">${['Bersama', 'Calon Pengantin Laki-laki', 'Calon Pengantin Perempuan'].map((s) => `<option ${(existing?.owner_side || 'Bersama') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      </div>
      <div class="form-row-2">
        <label class="field">Status<select name="status">${['Belum mulai', 'Proses', 'Selesai'].map((s) => `<option ${(existing?.status || 'Belum mulai') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        <label class="field">Tenggat<input name="dueDate" type="date" value="${esc(existing?.due_date || '')}"></label>
      </div>
      <label class="field">Tautan Berkas / Drive (opsional)<input name="fileUrl" value="${esc(existing?.file_url || '')}" placeholder="https://..."></label>
      <label class="field-check"><input type="checkbox" name="isPrivate" ${existing?.is_private ? 'checked' : ''}> Dokumen Privat (hanya terlihat oleh Owner &amp; Partner)</label>
      <label class="field">Catatan<textarea name="notes">${esc(existing?.notes || '')}</textarea></label>
    `, async (fd, _f, modal) => {
      await mutate({
        action: 'upsertDocument',
        id: existing?.id,
        title: fd.get('title'),
        docCategory: fd.get('docCategory'),
        ownerSide: fd.get('ownerSide'),
        status: fd.get('status'),
        dueDate: fd.get('dueDate'),
        fileUrl: fd.get('fileUrl'),
        isPrivate: Boolean(fd.get('isPrivate')),
        notes: fd.get('notes'),
      });
      modal.close();
    });
  };
  if ($('#btn-add-doc', el)) $('#btn-add-doc', el).onclick = () => openDocModal();
  $$('[data-edit-doc]', el).forEach((b) => { b.onclick = () => openDocModal(snap.documents.find((x) => x.id === b.dataset.editDoc)); });
  $$('[data-del-doc]', el).forEach((b) => { b.onclick = () => { if (confirm('Hapus dokumen ini?')) mutate({ action: 'deleteDocument', id: b.dataset.delDoc }); }; });
}
