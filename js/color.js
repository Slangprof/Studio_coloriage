export const hex = rgb => '#' + rgb.map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
export const rgb = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
export const validHex = value => /^#[0-9a-f]{6}$/i.test(value);
export function lab(color) {
  const [r, g, b] = color.map(v => {
    v /= 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  });
  const [x, y, z] = [
    (.4124564*r + .3575761*g + .1804375*b)/.95047,
    .2126729*r + .7151522*g + .072175*b,
    (.0193339*r + .119192*g + .9503041*b)/1.08883
  ].map(v => v > .008856 ? Math.cbrt(v) : 7.787*v + 16/116);
  return [116*y - 16, 500*(x-y), 200*(y-z)];
}
export const distance = (a, b) => (a[0]-b[0])**2 + (a[1]-b[1])**2 + (a[2]-b[2])**2;
export function closest(value, candidates) {
  let best = 0, score = Infinity;
  candidates.forEach((candidate, i) => {
    const d = distance(value, candidate);
    if (d < score) { best = i; score = d; }
  });
  return best;
}

export function csvRows(source, separator = ',') {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '"') {
      if (quoted && source[i+1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === separator || c === '\n' || c === '\r')) {
      row.push(cell);
      cell = '';
      if (c !== separator) {
        if (c === '\r' && source[i+1] === '\n') i++;
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  if (quoted) throw Error('Guillemet non fermé dans le CSV.');
  row.push(cell);
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function pencils(input) {
  if (!Array.isArray(input)) throw Error('Le nuancier doit contenir une liste de crayons.');
  const ids = new Set();
  return input.map(item => {
    const number = String(item.number ?? '').trim();
    const name = String(item.name ?? '').trim();
    const brand = String(item.brand ?? '').trim();
    const collection = String(item.collection ?? '').trim();
    const color = String(item.hex ?? '').trim().toLowerCase();
    const key = JSON.stringify([brand, collection, number]);
    if (!number || !name || !validHex(color) || ids.has(key)) throw Error('Chaque crayon doit avoir un numéro, un nom et un HEX valides. Vérifiez aussi les doublons.');
    ids.add(key);
    const values = rgb(color);
    return {number, name, brand, collection, hex:color, rgb:values, lab:lab(values), enabled:item.enabled !== false && item.enabled !== 'false'};
  });
}

export const csv = rows => rows.map(row => row.map(v => '"' + String(v ?? '').replaceAll('"','""') + '"').join(',')).join('\r\n');
export function readPalette(source, json) {
  if (json) return pencils(JSON.parse(source));
  source = source.replace(/^\uFEFF/, '');
  const [header, ...rows] = csvRows(source, source.split(/\r?\n/,1)[0].includes(';') ? ';' : ',');
  if (!header) throw Error('Nuancier CSV vide.');
  return pencils(rows.map(row => Object.fromEntries(header.map((key,i) => [key.trim().toLowerCase(), row[i]]))));
}
