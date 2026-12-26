import { $, $$, esc, toast } from './utils.js';

export function renderOnboarding(container, snap, onComplete) {
  const agendas = [
    { name: 'Akad Nikah', eventDate: '', location: '' },
    { name: 'Resepsi', eventDate: '', location: '' },
    { name: 'Ngunduh Mantu', eventDate: '', location: '' },
  ];

  function draw() {
    container.innerHTML = `
      <div class="onboarding-wrap" style="max-width:600px">
        <div class="brand" style="margin-bottom:8px">
          <span class="brand-title">Menuju Halal</span>
          <span class="brand-sub">Asisten Persiapan Pernikahan</span>
        </div>
        <h1 style="font-size:clamp(30px,4vw,38px);margin-top:10px">Siapkan ruang pernikahan Anda</h1>
        <p class="card-sub" style="font-size:14px;margin-bottom:20px">Cukup isi informasi dasar ini. Semua bisa diubah kapan saja nanti.</p>

        <form id="simple-ob-form" class="card form-grid" style="padding:24px;gap:18px">
          <div class="form-row-2">
            <label class="field">Nama Calon Pengantin Wanita
              <input id="ob-bride" value="${esc(snap.project?.bride_name || '')}" placeholder="Mis. Aisyah" required>
            </label>
            <label class="field">Nama Calon Pengantin Pria
              <input id="ob-groom" value="${esc(snap.project?.groom_name || '')}" placeholder="Mis. Shadiq" required>
            </label>
          </div>

          <label class="field">Tanggal Pernikahan Utama (opsional)
            <input id="ob-date" type="date" value="${esc(snap.project?.wedding_date || '')}">
          </label>

          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
              <strong style="font-size:13px;color:var(--ink)">3 Agenda Utama</strong>
              <span class="card-sub" style="font-size:11.5px">Lokasi / kota cukup ditulis sebagai detail</span>
            </div>
            <div class="form-grid" style="gap:10px">
              ${agendas.map((a, idx) => `
                <div class="ob-agenda-row">
                  <input data-ag-name="${idx}" value="${esc(a.name)}" placeholder="Nama agenda (mis. Akad Nikah)">
                  <input data-ag-loc="${idx}" value="${esc(a.location)}" placeholder="Lokasi / kota (opsional)">
                </div>
              `).join('')}
            </div>
          </div>

          <button type="submit" class="btn btn-primary" style="width:100%;min-height:44px">Mulai Persiapan ✨</button>
        </form>
      </div>
    `;

    $('#simple-ob-form', container).onsubmit = async (e) => {
      e.preventDefault();
      const brideName = $('#ob-bride', container).value.trim();
      const groomName = $('#ob-groom', container).value.trim();
      const weddingDate = $('#ob-date', container).value;
      $$('[data-ag-name]', container).forEach((el) => { agendas[Number(el.dataset.agName)].name = el.value.trim(); });
      $$('[data-ag-loc]', container).forEach((el) => { agendas[Number(el.dataset.agLoc)].location = el.value.trim(); });
      const cleanAgendas = agendas.filter((a) => a.name).map((a) => ({
        name: a.name,
        location: a.location,
        eventDate: weddingDate || '',
      }));
      if (!cleanAgendas.length) {
        return toast('Isi minimal satu nama agenda', true);
      }
      const btn = e.target.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await onComplete({
          brideName,
          groomName,
          weddingDate,
          agendas: cleanAgendas,
          seedTasks: false,
          seedDocuments: false,
        });
      } catch (err) {
        toast(err.message || 'Gagal memulai proyek', true);
        btn.disabled = false;
      }
    };
  }

  draw();
}
