import { $, $$, esc, toast } from './utils.js';

export function renderOnboarding(container, snap, onComplete) {
  let step = 1;
  const draft = {
    groomName: snap.project?.groom_name || '',
    brideName: snap.project?.bride_name || '',
    weddingDate: snap.project?.wedding_date || '',
    targetBudget: snap.project?.target_budget || 150000000,
    estimatedGuests: snap.project?.estimated_guests || 400,
    weddingConcept: snap.project?.wedding_concept || 'Intimate Elegan',
    seedTasks: true,
    seedDocuments: true,
    cities: [
      {
        name: 'Kota Pihak Perempuan',
        sideLabel: 'Pihak Perempuan',
        timezone: 'Asia/Jakarta',
        budgetAllocation: 90000000,
        events: [
          { name: 'Lamaran', eventType: 'Lamaran', venueName: '', targetGuests: 80 },
          { name: 'Akad Nikah', eventType: 'Akad Nikah', venueName: '', targetGuests: 120 },
          { name: 'Resepsi Keluarga Perempuan', eventType: 'Resepsi', venueName: '', targetGuests: 250 },
        ],
      },
      {
        name: 'Kota Pihak Laki-laki',
        sideLabel: 'Pihak Laki-laki',
        timezone: 'Asia/Makassar',
        budgetAllocation: 60000000,
        events: [
          { name: 'Ngunduh Mantu / Resepsi', eventType: 'Ngunduh Mantu', venueName: '', targetGuests: 200 },
        ],
      },
    ],
  };

  function draw() {
    container.innerHTML = `
      <div class="onboarding-wrap">
        <div class="brand">
          <span class="brand-title">Menuju Halal</span>
          <span class="brand-sub">Setup Ruang Pernikahan</span>
        </div>
        <h1 style="font-size:clamp(30px,4vw,42px);margin-top:16px">Mari siapkan perjalanan bahagia Anda</h1>
        <p class="card-sub" style="font-size:14px">Tiga langkah singkat untuk membentuk struktur multi-kota, rangkaian acara, anggaran, dan checklist awal. Semua bisa diubah kapan saja di Pengaturan.</p>

        <div class="step-dots">
          <div class="step-dot ${step >= 1 ? 'active' : ''}"></div>
          <div class="step-dot ${step >= 2 ? 'active' : ''}"></div>
          <div class="step-dot ${step >= 3 ? 'active' : ''}"></div>
        </div>

        <div class="card">
          ${step === 1 ? `
            <h2 style="font-size:26px;margin-bottom:4px">1. Profil Pasangan &amp; Target Utama</h2>
            <p class="card-sub" style="margin-bottom:18px">Siapa dua insan yang akan melangkah menuju halal?</p>
            <div class="form-grid">
              <div class="form-row-2">
                <label class="field">Nama Calon Pengantin Perempuan
                  <input id="ob-bride" value="${esc(draft.brideName)}" placeholder="Mis. Aisyah" required>
                </label>
                <label class="field">Nama Calon Pengantin Laki-laki
                  <input id="ob-groom" value="${esc(draft.groomName)}" placeholder="Mis. Shadiq" required>
                </label>
              </div>
              <div class="form-row-2">
                <label class="field">Tanggal Pernikahan Utama (Akad)
                  <input id="ob-date" type="date" value="${esc(draft.weddingDate)}">
                </label>
                <label class="field">Konsep Pernikahan
                  <input id="ob-concept" value="${esc(draft.weddingConcept)}" placeholder="Mis. Sage Garden, Adat Modern">
                </label>
              </div>
              <div class="form-row-2">
                <label class="field">Target Anggaran Total (Rp)
                  <input id="ob-budget" type="number" min="0" step="100000" value="${draft.targetBudget}">
                </label>
                <label class="field">Estimasi Total Tamu (Orang/Pax)
                  <input id="ob-guests" type="number" min="0" value="${draft.estimatedGuests}">
                </label>
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn btn-primary" id="ob-next">Lanjut: Atur Kota →</button>
            </div>
          ` : step === 2 ? `
            <div class="card-head">
              <div>
                <h2 style="font-size:26px">2. Kota Pelaksanaan &amp; Alokasi Dana</h2>
                <p class="card-sub">Pernikahan bisa dilaksanakan di 1, 2, atau lebih kota dengan anggaran terpisah.</p>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="ob-add-city">+ Tambah Kota</button>
            </div>
            <div class="form-grid" id="ob-cities">
              ${draft.cities.map((c, idx) => `
                <div class="card card-soft" style="padding:16px">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                    <strong style="font-size:13.5px">Kota #${idx + 1}</strong>
                    ${draft.cities.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" data-rm-city="${idx}">Hapus</button>` : ''}
                  </div>
                  <div class="form-row-2">
                    <label class="field">Nama Kota
                      <input data-city-name="${idx}" value="${esc(c.name)}" placeholder="Mis. Bandung / Makassar">
                    </label>
                    <label class="field">Pihak Keluarga
                      <select data-city-side="${idx}">
                        ${['Pihak Perempuan', 'Pihak Laki-laki', 'Bersama'].map((s) => `<option ${c.sideLabel === s ? 'selected' : ''}>${s}</option>`).join('')}
                      </select>
                    </label>
                  </div>
                  <div class="form-row-2" style="margin-top:10px">
                    <label class="field">Alokasi Anggaran Kota (Rp)
                      <input type="number" min="0" step="100000" data-city-budget="${idx}" value="${c.budgetAllocation}">
                    </label>
                    <label class="field">Zona Waktu
                      <select data-city-tz="${idx}">
                        <option value="Asia/Jakarta" ${c.timezone === 'Asia/Jakarta' ? 'selected' : ''}>WIB (Asia/Jakarta)</option>
                        <option value="Asia/Makassar" ${c.timezone === 'Asia/Makassar' ? 'selected' : ''}>WITA (Asia/Makassar)</option>
                        <option value="Asia/Jayapura" ${c.timezone === 'Asia/Jayapura' ? 'selected' : ''}>WIT (Asia/Jayapura)</option>
                      </select>
                    </label>
                  </div>
                </div>
              `).join('')}
            </div>
            <div class="modal-actions">
              <button type="button" class="btn btn-secondary" id="ob-prev">← Kembali</button>
              <button type="button" class="btn btn-primary" id="ob-next">Lanjut: Rangkaian Acara →</button>
            </div>
          ` : `
            <h2 style="font-size:26px;margin-bottom:4px">3. Rangkaian Acara &amp; Template Awal</h2>
            <p class="card-sub" style="margin-bottom:16px">Setiap acara akan memiliki daftar tamu, vendor, anggaran, dan rundown tersendiri.</p>
            <div class="form-grid">
              ${draft.cities.map((c, ci) => `
                <div class="card card-soft" style="padding:16px">
                  <div class="card-head" style="margin-bottom:10px">
                    <strong style="font-size:14px">📍 ${esc(c.name)}</strong>
                    <button type="button" class="btn btn-secondary btn-sm" data-add-ev="${ci}">+ Acara</button>
                  </div>
                  <div class="form-grid">
                    ${c.events.map((ev, ei) => `
                      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                        <input style="flex:1 1 180px" data-ev-name="${ci}:${ei}" value="${esc(ev.name)}" placeholder="Nama acara">
                        <input style="width:120px" type="number" min="0" data-ev-guests="${ci}:${ei}" value="${ev.targetGuests}" placeholder="Target pax" title="Target tamu (pax)">
                        ${c.events.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" data-rm-ev="${ci}:${ei}">✕</button>` : ''}
                      </div>
                    `).join('')}
                  </div>
                </div>
              `).join('')}
              <div class="card card-soft" style="padding:14px 16px;display:grid;gap:10px">
                <label class="field-check">
                  <input type="checkbox" id="ob-seed-tasks" ${draft.seedTasks ? 'checked' : ''}>
                  <span>Buatkan template Checklist pernikahan (12 Bulan s/d Setelah Pernikahan)</span>
                </label>
                <label class="field-check">
                  <input type="checkbox" id="ob-seed-docs" ${draft.seedDocuments ? 'checked' : ''}>
                  <span>Buatkan template Dokumen Administrasi KUA &amp; Pra-Nikah</span>
                </label>
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn btn-secondary" id="ob-prev">← Kembali</button>
              <button type="button" class="btn btn-primary" id="ob-finish">Mulai Persiapan ✨</button>
            </div>
          `}
        </div>
      </div>
    `;

    const syncStep1 = () => {
      draft.brideName = $('#ob-bride', container).value.trim();
      draft.groomName = $('#ob-groom', container).value.trim();
      draft.weddingDate = $('#ob-date', container).value;
      draft.weddingConcept = $('#ob-concept', container).value.trim();
      draft.targetBudget = Number($('#ob-budget', container).value || 0);
      draft.estimatedGuests = Number($('#ob-guests', container).value || 0);
    };
    const syncStep2 = () => {
      $$('[data-city-name]', container).forEach((el) => { draft.cities[el.dataset.cityName].name = el.value.trim(); });
      $$('[data-city-side]', container).forEach((el) => { draft.cities[el.dataset.citySide].sideLabel = el.value; });
      $$('[data-city-budget]', container).forEach((el) => { draft.cities[el.dataset.cityBudget].budgetAllocation = Number(el.value || 0); });
      $$('[data-city-tz]', container).forEach((el) => { draft.cities[el.dataset.cityTz].timezone = el.value; });
    };
    const syncStep3 = () => {
      $$('[data-ev-name]', container).forEach((el) => {
        const [ci, ei] = el.dataset.evName.split(':').map(Number);
        draft.cities[ci].events[ei].name = el.value.trim();
        draft.cities[ci].events[ei].eventType = el.value.trim();
      });
      $$('[data-ev-guests]', container).forEach((el) => {
        const [ci, ei] = el.dataset.evGuests.split(':').map(Number);
        draft.cities[ci].events[ei].targetGuests = Number(el.value || 0);
      });
      draft.seedTasks = $('#ob-seed-tasks', container).checked;
      draft.seedDocuments = $('#ob-seed-docs', container).checked;
    };

    if ($('#ob-add-city', container)) {
      $('#ob-add-city', container).onclick = () => {
        syncStep2();
        draft.cities.push({
          name: `Kota #${draft.cities.length + 1}`,
          sideLabel: 'Bersama',
          timezone: 'Asia/Jakarta',
          budgetAllocation: 0,
          events: [{ name: 'Acara Keluarga', eventType: 'Acara Keluarga', venueName: '', targetGuests: 100 }],
        });
        draw();
      };
    }
    $$('[data-rm-city]', container).forEach((b) => {
      b.onclick = () => { syncStep2(); draft.cities.splice(Number(b.dataset.rmCity), 1); draw(); };
    });
    $$('[data-add-ev]', container).forEach((b) => {
      b.onclick = () => { syncStep3(); draft.cities[Number(b.dataset.addEv)].events.push({ name: 'Acara Baru', eventType: 'Resepsi', venueName: '', targetGuests: 100 }); draw(); };
    });
    $$('[data-rm-ev]', container).forEach((b) => {
      b.onclick = () => {
        syncStep3();
        const [ci, ei] = b.dataset.rmEv.split(':').map(Number);
        draft.cities[ci].events.splice(ei, 1);
        draw();
      };
    });
    if ($('#ob-prev', container)) {
      $('#ob-prev', container).onclick = () => {
        if (step === 2) syncStep2();
        if (step === 3) syncStep3();
        step -= 1;
        draw();
      };
    }
    if ($('#ob-next', container)) {
      $('#ob-next', container).onclick = () => {
        if (step === 1) {
          syncStep1();
          if (!draft.brideName || !draft.groomName) {
            toast('Isi nama calon pengantin perempuan dan laki-laki terlebih dahulu', true);
            return;
          }
        } else if (step === 2) {
          syncStep2();
          if (draft.cities.some((c) => !c.name)) {
            toast('Setiap kota harus memiliki nama', true);
            return;
          }
        }
        step += 1;
        draw();
      };
    }
    if ($('#ob-finish', container)) {
      $('#ob-finish', container).onclick = async (e) => {
        syncStep3();
        e.currentTarget.disabled = true;
        try {
          await onComplete(draft);
        } catch (err) {
          toast(err.message || 'Gagal menyelesaikan setup', true);
          e.currentTarget.disabled = false;
        }
      };
    }
  }

  draw();
}
