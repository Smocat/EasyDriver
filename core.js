// Καθαρή λογική: αναζήτηση, ανάγνωση τοποθεσιών, εισαγωγή, βελτιστοποίηση, links.
'use strict';

const GREEKLISH = {α:'a',β:'v',γ:'g',δ:'d',ε:'e',ζ:'z',η:'i',θ:'th',ι:'i',κ:'k',λ:'l',μ:'m',ν:'n',ξ:'x',ο:'o',π:'p',ρ:'r',σ:'s',ς:'s',τ:'t',υ:'i',φ:'f',χ:'x',ψ:'ps',ω:'o'};

// Κοινή "φωνητική" μορφή ώστε "Γιώργος" = "γιωργοσ" = "giorgos" = "yiorgos".
function fold(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ου/g, 'u').replace(/ει|οι/g, 'i').replace(/αι/g, 'e')
    .replace(/μπ/g, 'b').replace(/ντ/g, 'd').replace(/γκ|γγ/g, 'g')
    .replace(/[α-ω]/g, c => GREEKLISH[c] || c)
    .replace(/ou/g, 'u').replace(/ei|oi/g, 'i').replace(/ai/g, 'e')
    .replace(/mp/g, 'b').replace(/nt/g, 'd').replace(/gk|gg/g, 'g')
    .replace(/ck/g, 'k').replace(/ph/g, 'f').replace(/ks/g, 'x').replace(/ch|h/g, 'x')
    .replace(/yi/g, 'gi').replace(/y/g, 'i').replace(/w/g, 'o').replace(/b/g, 'v')
    .replace(/(.)\1+/g, '$1');
}

function matches(place, term) {
  const hay = fold(place.name + ' ' + (place.note || '') + ' ' + (place.query || ''));
  return fold(term).split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

function validCoords(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)
    ? { lat, lng } : null;
}

function parseCoords(text) {
  let s = String(text || '').trim();
  try { s = decodeURIComponent(s); } catch (e) { /* μένει ως έχει */ }
  const N = '(-?\\d{1,3}\\.\\d{3,})';
  const SEP = '\\s*,[\\s+]*';
  const patterns = [
    `!3d${N}!4d${N}`,
    `[?&](?:q|query|ll|destination|daddr)=(?:loc:)?${N}${SEP}${N}`,
    `/(?:search|place|dir)/\\+?${N}${SEP}\\+?${N}`,
    `@${N},${N}`,
    `^\\(?${N}(?:\\s*,\\s*|\\s+)${N}\\)?$`,
  ];
  for (const p of patterns) {
    const m = s.match(new RegExp(p));
    if (m) return validCoords(+m[1], +m[2]);
  }
  // Μοίρες/λεπτά/δευτερόλεπτα: 38°11'42.3"N 23°47'22.6"E
  const d = [...s.matchAll(/(\d{1,3})°\s*(\d{1,2})['′]\s*([\d.]+)["″]\s*([NSEW])/gi)];
  if (d.length === 2) {
    const v = d.map(m => (+m[1] + m[2] / 60 + m[3] / 3600) * (/[SW]/i.test(m[4]) ? -1 : 1));
    return validCoords(v[0], v[1]);
  }
  return null;
}

// Ό,τι κι αν επικολλήσει ο χρήστης: link, συντεταγμένες ή διεύθυνση.
function parseLocation(text) {
  const raw = String(text || '').trim();
  const url = (raw.match(/https?:\/\/\S+/) || [''])[0];
  const c = parseCoords(url || raw);
  let query = '';
  if (url) {
    const m = url.match(/\/(?:place|search)\/([^/@?]+)/);
    if (m) {
      try { query = decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { query = ''; }
    }
  } else if (!c) {
    query = raw;
  }
  return { lat: c ? c.lat : null, lng: c ? c.lng : null, url, query };
}

function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

// Δέχεται: αντίγραφο ασφαλείας της εφαρμογής, GeoJSON ή CSV από το Google Takeout.
function importPlaces(text) {
  const t = text.replace(/^﻿/, '').trim();
  if (t.startsWith('{') || t.startsWith('[')) {
    const j = JSON.parse(t);
    if (j.features) {
      return j.features.map(f => {
        const p = f.properties || {}, loc = p.location || p.Location || {};
        const g = (f.geometry && f.geometry.coordinates) || [];
        const url = p.google_maps_url || p['Google Maps URL'] || '';
        const c = validCoords(+g[1], +g[0]) || parseCoords(url);
        const title = loc.name || loc['Business Name'] || p.Title || '';
        const address = loc.address || loc.Address || '';
        return { name: p.Comment || p.comment || title || address || 'Χωρίς όνομα', note: title,
          lat: c ? c.lat : null, lng: c ? c.lng : null, url, query: address || title };
      });
    }
    const list = Array.isArray(j) ? j : j.places;
    if (!Array.isArray(list)) throw new Error('Άγνωστη μορφή αρχείου');
    return list.filter(p => p && p.name).map(p => {
      const c = validCoords(p.lat, p.lng);
      return { name: String(p.name), note: String(p.note || ''), lat: c ? c.lat : null, lng: c ? c.lng : null,
        url: String(p.url || ''), query: String(p.query || ''), cat: catOf(p) };
    });
  }
  const rows = parseCSV(t);
  const h = rows.findIndex(r => r.some(c => c.trim().toLowerCase() === 'url'));
  if (h < 0) throw new Error('Δεν βρέθηκε στήλη URL στο CSV');
  const head = rows[h].map(c => c.trim().toLowerCase());
  const col = (r, n) => (r[head.indexOf(n)] || '').trim();
  return rows.slice(h + 1).map(r => {
    const loc = parseLocation(col(r, 'url'));
    const title = col(r, 'title'), note = col(r, 'note') || col(r, 'comment');
    return { name: note || title || loc.query, note: note && title ? title : '',
      lat: loc.lat, lng: loc.lng, url: loc.url, query: loc.query || title };
  }).filter(p => p.name);
}

function catOf(p) { return p.cat === 'agency' ? 'agency' : 'client'; }

const hasCoords = p => p.lat !== null && p.lng !== null;
const destText = p => hasCoords(p) ? `${p.lat},${p.lng}` : p.query;

function placeUrl(p) {
  if (!hasCoords(p) && /^https?:\/\//i.test(p.url)) return p.url;
  return 'https://www.google.com/maps/dir/?' +
    new URLSearchParams({ api: '1', destination: destText(p), travelmode: 'driving' });
}

// Το Google Maps δέχεται έως 9 ενδιάμεσες στάσεις + προορισμό ανά link.
function routeLegs(stops, size = 10) {
  const legs = [];
  for (let i = 0; i < stops.length; i += size) {
    const part = stops.slice(i, i + size);
    const q = { api: '1', destination: part[part.length - 1], travelmode: 'driving' };
    if (part.length > 1) q.waypoints = part.slice(0, -1).join('|');
    legs.push({ from: i + 1, to: i + part.length, url: 'https://www.google.com/maps/dir/?' + new URLSearchParams(q) });
  }
  return legs;
}

function haversine(a, b) {
  const R = 6371, r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// m = πίνακας κόστους, κόμβος 0 = αφετηρία. Επιστρέφει τη σειρά των κόμβων 1..n-1.
function pathCost(m, order, roundTrip) {
  let c = 0, prev = 0;
  for (const i of order) { c += m[prev][i]; prev = i; }
  return roundTrip ? c + m[prev][0] : c;
}

function solveOrder(m, roundTrip) {
  const n = m.length - 1;
  if (n <= 1) return n === 1 ? [1] : [];
  return n <= 12 ? exact(m, roundTrip) : heuristic(m, roundTrip);
}

// Held-Karp: ακριβής βέλτιστη λύση για λίγες στάσεις.
function exact(m, roundTrip) {
  const n = m.length - 1, full = (1 << n) - 1;
  const best = Array.from({ length: full + 1 }, () => new Array(n).fill(Infinity));
  const from = Array.from({ length: full + 1 }, () => new Array(n).fill(-1));
  for (let j = 0; j < n; j++) best[1 << j][j] = m[0][j + 1];
  for (let set = 1; set <= full; set++) {
    for (let j = 0; j < n; j++) {
      if (!(set & (1 << j)) || best[set][j] === Infinity) continue;
      for (let k = 0; k < n; k++) {
        if (set & (1 << k)) continue;
        const next = set | (1 << k), c = best[set][j] + m[j + 1][k + 1];
        if (c < best[next][k]) { best[next][k] = c; from[next][k] = j; }
      }
    }
  }
  let end = 0, min = Infinity;
  for (let j = 0; j < n; j++) {
    const c = best[full][j] + (roundTrip ? m[j + 1][0] : 0);
    if (c < min) { min = c; end = j; }
  }
  const order = [];
  for (let set = full, j = end; j >= 0;) {
    order.unshift(j + 1);
    const p = from[set][j];
    set ^= 1 << j;
    j = p;
  }
  return order;
}

// Πλησιέστερος γείτονας και μετά βελτίωση με αναστροφές/μετακινήσεις.
function heuristic(m, roundTrip) {
  const left = new Set(m.map((_, i) => i).slice(1));
  let order = [], at = 0;
  while (left.size) {
    let pick = null;
    for (const i of left) if (pick === null || m[at][i] < m[at][pick]) pick = i;
    order.push(pick); left.delete(pick); at = pick;
  }
  let cost = pathCost(m, order, roundTrip), improved = true;
  const tryOrder = o => {
    const c = pathCost(m, o, roundTrip);
    if (c < cost - 1e-9) { order = o; cost = c; improved = true; }
  };
  while (improved) {
    improved = false;
    for (let i = 0; i < order.length; i++) {
      for (let j = 0; j < order.length; j++) {
        if (j > i) tryOrder([...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)]);
        if (j !== i) { const o = order.slice(); o.splice(j, 0, ...o.splice(i, 1)); tryOrder(o); }
      }
    }
  }
  return order;
}
