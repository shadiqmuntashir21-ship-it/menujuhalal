export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

export const rupiah = (value) => {
  const n = Math.round(Number(value || 0));
  return 'Rp ' + n.toLocaleString('id-ID');
};

export const rupiahShort = (value) => {
  const n = Number(value || 0);
  if (Math.abs(n) >= 1_000_000_000) return `Rp ${(n / 1_000_000_000).toFixed(1)} M`;
  if (Math.abs(n) >= 1_000_000) return `Rp ${(n / 1_000_000).toFixed(1)} jt`;
  if (Math.abs(n) >= 1_000) return `Rp ${Math.round(n / 1_000)} rb`;
  return `Rp ${n}`;
};

export const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

export function formatDate(dateStr, short = false) {
  if (!dateStr) return 'Belum ditentukan';
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', short
    ? { day: 'numeric', month: 'short', year: 'numeric' }
    : { day: 'numeric', month: 'long', year: 'numeric' }
  );
}

export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T12:00:00Z`).getTime();
  const today = new Date(`${todayStr()}T12:00:00Z`).getTime();
  if (Number.isNaN(target)) return null;
  return Math.round((target - today) / 86400000);
}

export function toast(msg, isError = false) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.style.background = isError ? '#8D2F3F' : '#2A2321';
  el.style.display = 'block';
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.style.display = 'none'; }, 3800);
}

export async function api(body = null, query = '') {
  const url = `/api/planner${query ? `?${query}` : ''}`;
  const res = await fetch(
    url,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { method: 'GET', cache: 'no-store' }
  );
  const data = await res.json().catch(() => ({ error: 'Respon server tidak valid' }));
  if (!res.ok) {
    const err = new Error(data.error || `Gagal (HTTP ${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export function openModal(title, bodyHtml, onSubmit, { submitLabel = 'Simpan', width = 580, onOpen = null } = {}) {
  const modal = $('#modal');
  modal.style.width = `min(${width}px, calc(100vw - 24px))`;
  modal.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px">
      <h2 style="margin:0">${esc(title)}</h2>
      <button type="button" class="icon-btn" id="modal-close-x" aria-label="Tutup">✕</button>
    </div>
    <form id="modal-form" class="form-grid">
      ${bodyHtml}
      ${onSubmit ? `
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="modal-cancel">Batal</button>
        <button type="submit" class="btn btn-primary">${esc(submitLabel)}</button>
      </div>` : ''}
    </form>
  `;
  modal.showModal();
  const close = () => modal.close();
  $('#modal-close-x', modal).onclick = close;
  if ($('#modal-cancel', modal)) $('#modal-cancel', modal).onclick = close;
  if (onOpen) onOpen(modal);
  if (onSubmit) {
    $('#modal-form', modal).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const submitBtn = modal.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        await onSubmit(fd, e.target, modal);
      } catch (err) {
        toast(err.message || 'Gagal menyimpan', true);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    };
  }
}

export function downloadCsv(filename, headers, rows) {
  const q = (v) => `"${String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
  const csv = [headers, ...rows].map((r) => r.map(q).join(',')).join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function parseCsvText(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim());
  if (!lines.length) return { headers: [], rows: [] };
  const splitLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]).map((h) => h.replace(/^\uFEFF/, '').trim());
  const rows = lines.slice(1).map((line) => {
    const cols = splitLine(line);
    const obj = {};
    headers.forEach((h, idx) => { obj[h.toLowerCase()] = cols[idx] ?? ''; });
    return obj;
  });
  return { headers, rows };
}

export async function compressImageFile(file, maxWidth = 720, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 280000) {
          resolve(canvas.toDataURL('image/jpeg', 0.5));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function scopeLabel(snap, filter) {
  if (!filter || filter === 'all') return 'Seluruh Rangkaian';
  if (filter === 'shared') return 'Kebutuhan Bersama';
  if (filter.startsWith('city:')) {
    const id = filter.slice(5);
    const c = snap.cities.find((x) => x.id === id);
    return c ? `Kota: ${c.name}` : 'Kota';
  }
  if (filter.startsWith('event:')) {
    const id = filter.slice(6);
    const ev = snap.events.find((x) => x.id === id);
    return ev ? `Acara: ${ev.name}` : 'Acara';
  }
  return 'Seluruh Rangkaian';
}

export function matchesContext(row, filter, eventsById) {
  if (!filter || filter === 'all') return true;
  if (filter === 'shared') return !row.city_id && !row.event_id;
  if (filter.startsWith('city:')) {
    const cityId = filter.slice(5);
    if (row.city_id === cityId) return true;
    if (row.event_id) {
      const ev = eventsById.get(row.event_id);
      return ev ? ev.city_id === cityId : false;
    }
    return false;
  }
  if (filter.startsWith('event:')) {
    return row.event_id === filter.slice(6);
  }
  return true;
}

export function itemFinancials(item, paidByItem) {
  const est = Number(item.estimated_amount || 0);
  const hasAgreed = item.agreed_amount !== null && item.agreed_amount !== undefined;
  const agreed = hasAgreed ? Number(item.agreed_amount) : null;
  const commitment = hasAgreed ? Number(item.agreed_amount) : est;
  const paid = Math.max(0, Number(paidByItem.get(item.id) || 0));
  const remaining = Math.max(0, commitment - paid);
  let status = 'Belum bayar';
  let pillClass = 'pill-warn';
  if (paid > commitment && commitment > 0) {
    status = 'Lebih bayar';
    pillClass = 'pill-danger';
  } else if (paid > 0 && remaining === 0) {
    status = 'Lunas';
    pillClass = 'pill-sage';
  } else if (paid > 0) {
    status = 'DP / Cicilan';
    pillClass = 'pill-gold';
  }
  return { est, agreed, commitment, paid, remaining, status, pillClass };
}

export function buildPaidMap(payments) {
  const map = new Map();
  for (const p of payments || []) {
    const prev = map.get(p.budget_item_id) || 0;
    const delta = p.payment_type === 'refund' ? -Number(p.amount || 0) : Number(p.amount || 0);
    map.set(p.budget_item_id, prev + delta);
  }
  return map;
}

export function canWrite(snap, entity) {
  const role = snap?.member?.role;
  const map = {
    owner: true,
    partner: true,
    treasurer: ['budget_categories', 'budget_items', 'payments', 'funding_sources', 'savings_transactions', 'dowry_items'].includes(entity),
    family: ['guests', 'event_invitations', 'tasks', 'timeline_activities', 'dowry_items', 'moodboard_items'].includes(entity),
    wo: ['vendors', 'tasks', 'timeline_activities', 'event_rundowns'].includes(entity),
    viewer: false,
  };
  return Boolean(map[role]);
}
