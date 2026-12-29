import { readFileSync } from 'node:fs';
import { development } from './data.mjs';

export function raster(trials, result) {
  const rows = result.rows.filter(t => t.recorded > 0).sort((a, b) => a.pA - b.pA || a.donor - b.donor);
  const elements = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="830" viewBox="0 0 1180 830" role="img" aria-labelledby="name desc">',
    '<title id="name">Development forecasts on all 14 active steps</title>',
    '<desc id="desc">Upper blue ticks mark recorded spikes. Lower rust ticks show adaptive predictions. The model stayed silent on all seven active 70 pA sweeps.</desc>',
    '<rect width="1180" height="830" fill="#fff"/>',
    '<g font-family="system-ui,sans-serif" fill="#152e3a" font-size="15">',
  ];
  const label = (x, y, t, style = '') => elements.push('<text x="' + x + '" y="' + y + '" ' + style + '>' + t + '</text>');
  label(26, 40, 'The calibrated model missed every weak response', 'font-size="27" font-weight="bold"');
  label(26, 72, 'Recorded spikes above', 'fill="#085881" font-weight="bold"');
  label(237, 72, 'Adaptive predictions below', 'fill="#a83d1a" font-weight="bold"');
  label(502, 72, 'Each row is one second from step onset. Active targets only.');
  label(26, 113, 'Mouse / sweep');
  label(212, 113, 'pA');
  label(963, 113, 'Real');
  label(1025, 113, 'Model');
  label(1102, 113, 'Pairs');
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], y = 144 + i * 44;
    const trial = trials.find(t => t.donor === row.donor && t.sweep === row.sweep);
    const model = row.arms.cellAdaptive;
    elements.push('<rect x="15" y="' + (y-21) + '" width="1150" height="42" fill="' +
      (row.pA === 70 ? '#edf4fa' : '#f5f6f5') + '"/>');
    label(26, y+5, row.donor + ' / ' + row.sweep);
    label(212, y+5, row.pA);
    label(968, y+5, row.recorded);
    label(1034, y+5, model.events.length);
    label(1112, y+5, model.hit);
    for (const [train, offset, color] of [[trial.events, -16, '#085881'], [model.events, 2, '#a83d1a']]) {
      for (const t of train) {
        elements.push('<path d="M' + (280 + 0.64*t).toFixed(2) + ' ' + (y+offset) +
          'v14" stroke="' + color + '" stroke-width="2.1"/>');
      }
    }
  }
  for (let ms = 0; ms <= 1000; ms += 250) {
    const x = 280 + 0.64*ms;
    elements.push('<path d="M' + x + ' 122v617" stroke="#626e7a" opacity=".22"/>');
    label(x, 113, ms + ' ms', 'text-anchor="middle"');
  }
  label(26, 774, 'Pairs are one-to-one matches within ±5 ms. All seven silent targets were also silent in this model.');
  label(26, 803, 'Allen Institute for Brain Science  ·  Development mice only  ·  Sources in research/calibration/development.json.gz and results.json');
  return elements.concat('</g></svg>').join('\n') + '\n';
}

process.stdout.write(raster(development(), JSON.parse(readFileSync(new URL('results.json', import.meta.url)))));
