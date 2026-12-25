import { esc, rupiah, rupiahShort } from './utils.js';

export function renderReadinessGauge(score, size = 104, stroke = 9) {
  const pct = Math.max(0, Math.min(100, Number(score || 0)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = (pct / 100) * c;
  return `
    <div style="position:relative;width:${size}px;height:${size}px;flex-shrink:0">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="${stroke}"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#EBD2B0" stroke-width="${stroke}"
          stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${c.toFixed(1)}"/>
      </svg>
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff">
        <strong style="font-family:var(--font-display);font-size:${Math.round(size * 0.28)}px;line-height:1">${pct}%</strong>
        <span style="font-size:9px;letter-spacing:0.12em;text-transform:uppercase;opacity:0.85;margin-top:2px">Siap</span>
      </div>
    </div>
  `;
}

export function renderBudgetComparisonChart(items) {
  if (!items || !items.length) {
    return `<p class="card-sub">Tambahkan alokasi kota atau item anggaran untuk melihat perbandingan.</p>`;
  }
  const maxVal = Math.max(1, ...items.map((x) => Math.max(x.budget || 0, x.commitment || 0, x.paid || 0)));
  return `
    <div class="chart-bars">
      ${items.map((x) => {
        const bPct = Math.min(100, ((x.budget || 0) / maxVal) * 100);
        const cPct = Math.min(100, ((x.commitment || 0) / maxVal) * 100);
        const pPct = Math.min(100, ((x.paid || 0) / maxVal) * 100);
        const over = x.budget > 0 && x.commitment > x.budget;
        return `
          <div class="chart-bar-row">
            <div class="chart-bar-head">
              <strong>${esc(x.label)}</strong>
              <span style="color:${over ? 'var(--danger)' : 'var(--muted)'}">
                ${rupiahShort(x.commitment)} ${x.budget > 0 ? `/ ${rupiahShort(x.budget)}` : ''} ${over ? '⚠' : ''}
              </span>
            </div>
            <div class="chart-bar-track" style="height:10px" title="Target: ${rupiah(x.budget)}">
              <div class="chart-bar-fill" style="width:${bPct}%;background:#E2D7C7"></div>
            </div>
            <div class="chart-bar-track" style="height:10px" title="Komitmen: ${rupiah(x.commitment)} | Dibayar: ${rupiah(x.paid)}">
              <div class="chart-bar-fill" style="width:${cPct}%;background:${over ? 'var(--danger)' : 'var(--wine)'};opacity:0.45"></div>
              <div class="chart-bar-fill" style="width:${pPct}%;background:var(--sage)"></div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
    <div class="chart-legend">
      <span><i class="legend-dot" style="background:#D9CDBE"></i>Alokasi Anggaran</span>
      <span><i class="legend-dot" style="background:var(--wine);opacity:0.55"></i>Komitmen Aktual</span>
      <span><i class="legend-dot" style="background:var(--sage)"></i>Sudah Dibayar</span>
    </div>
  `;
}

const CAT_COLORS = ['#4E6B58', '#6E354B', '#B68D52', '#7E8F7B', '#9D6B75', '#C2A884', '#5A6D7E', '#8F6F58'];

export function renderCategoryDistributionChart(categories) {
  const active = (categories || []).filter((c) => c.commitment > 0).sort((a, b) => b.commitment - a.commitment);
  const total = active.reduce((n, c) => n + c.commitment, 0);
  if (!total) {
    return `<p class="card-sub">Belum ada pengeluaran anggaran yang tercatat pada konteks ini.</p>`;
  }
  const top = active.slice(0, 7);
  const restSum = active.slice(7).reduce((n, c) => n + c.commitment, 0);
  if (restSum > 0) top.push({ name: 'Kategori lainnya', commitment: restSum });

  const size = 160;
  const r = 60;
  const c = 2 * Math.PI * r;
  let offset = 0;

  const slices = top.map((item, idx) => {
    const frac = item.commitment / total;
    const len = frac * c;
    const color = CAT_COLORS[idx % CAT_COLORS.length];
    const svg = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="24"
      stroke-dasharray="${len.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" />`;
    offset += len;
    return { svg, color, item, pct: Math.round(frac * 100) };
  });

  return `
    <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap">
      <div style="position:relative;width:${size}px;height:${size}px;flex-shrink:0;margin:auto">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)">
          ${slices.map((s) => s.svg).join('')}
        </svg>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
          <span style="font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:0.08em">Total</span>
          <strong style="font-family:var(--font-display);font-size:18px;line-height:1.1">${rupiahShort(total)}</strong>
        </div>
      </div>
      <div style="flex:1;min-width:190px;display:grid;gap:7px">
        ${slices.map((s) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px">
            <span style="display:flex;align-items:center;gap:7px;min-width:0">
              <i class="legend-dot" style="background:${s.color};margin:0;flex-shrink:0"></i>
              <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.item.name)}</span>
            </span>
            <strong style="white-space:nowrap">${s.pct}% <small style="font-weight:400;color:var(--muted)">(${rupiahShort(s.item.commitment)})</small></strong>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

export function renderCashflowProjectionChart({ availableFunds, monthlyTarget, totalCommitment, monthsLeft }) {
  const m = Math.max(1, Math.min(18, Number(monthsLeft || 6)));
  const points = [];
  for (let i = 0; i <= m; i += 1) {
    points.push({ month: i === 0 ? 'Kini' : i === m ? 'Hari H' : `B+${i}`, projected: availableFunds + monthlyTarget * i });
  }
  const maxY = Math.max(1, totalCommitment * 1.1, ...points.map((p) => p.projected * 1.05));
  const w = 540;
  const h = 165;
  const padL = 12;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const xAt = (i) => padL + (plotW * i) / Math.max(1, m);
  const yAt = (v) => padT + plotH - (Math.min(maxY, Math.max(0, v)) / maxY) * plotH;

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.projected).toFixed(1)}`).join(' ');
  const commitY = yAt(totalCommitment);

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block">
      <line x1="${padL}" y1="${commitY.toFixed(1)}" x2="${w - padR}" y2="${commitY.toFixed(1)}" stroke="var(--wine)" stroke-width="1.5" stroke-dasharray="5 5"/>
      <path d="${path}" fill="none" stroke="var(--sage)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      ${points.map((p, i) => {
        const showLabel = i === 0 || i === m || (m >= 6 && i === Math.floor(m / 2));
        return `
          <circle cx="${xAt(i).toFixed(1)}" cy="${yAt(p.projected).toFixed(1)}" r="${i === 0 || i === m ? 4.5 : 2.8}" fill="var(--sage)"/>
          ${showLabel ? `<text x="${xAt(i).toFixed(1)}" y="${h - 6}" font-size="10.5" fill="#756A65" text-anchor="${i === 0 ? 'start' : i === m ? 'end' : 'middle'}">${p.month}</text>` : ''}
        `;
      }).join('')}
      <text x="${w - padR}" y="${Math.max(12, commitY - 5).toFixed(1)}" font-size="10" fill="var(--wine)" font-weight="600" text-anchor="end">Target Komitmen: ${rupiahShort(totalCommitment)}</text>
    </svg>
    <div class="chart-legend">
      <span><i class="legend-dot" style="background:var(--sage)"></i>Proyeksi Saldo Dana (${rupiahShort(monthlyTarget)}/bln)</span>
      <span><i class="legend-dot" style="background:var(--wine)"></i>Total Komitmen Pengeluaran (${rupiahShort(totalCommitment)})</span>
    </div>
  `;
}
