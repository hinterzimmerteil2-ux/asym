const SIM = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuter: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const SHIFT = {
  protan: [[0, 0, 0], [0.7, 1, 0], [0.7, 0, 1]],
  deuter: [[0, 0, 0], [0.7, 1, 0], [0.7, 0, 1]],
  tritan: [[1, 0, 0.7], [0, 1, 0.7], [0, 0, 0]],
};
const NS = 'http://www.w3.org/2000/svg';
const ID = 'asym-cb-filter';

function correction(kind) {
  const s = SIM[kind];
  const m = SHIFT[kind];
  const out = [];
  for (let r = 0; r < 3; r++) {
    const row = [];
    for (let c = 0; c < 3; c++) {
      let v = r === c ? 1 : 0;
      for (let k = 0; k < 3; k++) v += m[r][k] * ((k === c ? 1 : 0) - s[k][c]);
      row.push(v);
    }
    out.push(row);
  }
  return out;
}

export function applyPalette(kind) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const old = document.getElementById(ID);
  if (old) old.remove();
  if (!SIM[kind]) {
    root.style.filter = '';
    return;
  }
  const m = correction(kind);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('id', ID);
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  const f = document.createElementNS(NS, 'filter');
  f.setAttribute('id', `${ID}-f`);
  f.setAttribute('color-interpolation-filters', 'sRGB');
  const fe = document.createElementNS(NS, 'feColorMatrix');
  fe.setAttribute('type', 'matrix');
  fe.setAttribute('values', `${m[0].join(' ')} 0 0 ${m[1].join(' ')} 0 0 ${m[2].join(' ')} 0 0 0 0 0 1 0`);
  f.appendChild(fe);
  svg.appendChild(f);
  document.body.appendChild(svg);
  root.style.filter = `url(#${ID}-f)`;
}
