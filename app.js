'use strict';

const KEY = 'easydriver.v1';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

let places = [];
try { places = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { places = []; }
let selected = [];   // ids με τη σειρά που επιλέχθηκαν
let editing = null;
let fixed = null;    // συντεταγμένες από το "Είμαι εδώ"
let tab = '';        // '' = όλοι, 'agency' ή 'client'

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(places)); }
  catch (e) { alert('Δεν αποθηκεύτηκε: ' + e.message); }
}
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const byId = id => places.find(p => p.id === id);

function render() {
  const term = $('search').value;
  // Η αναζήτηση ψάχνει πάντα και στις δύο κατηγορίες.
  const searching = term.trim() !== '';
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === (searching ? '' : tab)));
  const shown = places.filter(p => searching ? matches(p, term) : !tab || catOf(p) === tab).sort((a, b) => a.name.localeCompare(b.name, 'el'));
  $('list').replaceChildren(...shown.map(p => {
    const pos = selected.indexOf(p.id);
    const sub = [catOf(p) === 'agency' && '🚚 Πρακτορείο', p.note, !hasCoords(p) && '⚠ χωρίς συντεταγμένες'].filter(Boolean).join(' · ');
    return el('li', { className: pos >= 0 ? 'on' : '' },
      el('button', { className: 'pick', ariaLabel: 'Επιλογή ' + p.name, textContent: pos >= 0 ? pos + 1 : '', onclick: () => toggle(p.id) }),
      el('div', { className: 'info', onclick: () => openEdit(p) }, el('b', { textContent: p.name }), el('small', { textContent: sub })),
      el('a', { className: 'go', href: placeUrl(p), target: '_blank', rel: 'noopener', textContent: 'Πάμε ➜' }));
  }));
  $('empty').hidden = shown.length > 0;
  $('empty').textContent = places.length ? (searching ? 'Δεν βρέθηκε κανείς.' : 'Δεν υπάρχει κανείς σε αυτή την κατηγορία.') : 'Δεν έχεις πελάτες ακόμα.\nΠάτα ＋ ή κάνε εισαγωγή από το ⋯';
  $('bar').hidden = !selected.length;
  $('count').textContent = selected.length + (selected.length === 1 ? ' επιλεγμένος' : ' επιλεγμένοι');
}

function toggle(id) {
  selected = selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id];
  render();
}

/* ---------- προσθήκη / επεξεργασία ---------- */

const locText = p => hasCoords(p) ? `${p.lat}, ${p.lng}` : (p.url || p.query || '');

function openEdit(p) {
  editing = p || null;
  fixed = null;
  $('editTitle').textContent = p ? 'Επεξεργασία' : 'Νέος πελάτης';
  $('fName').value = p ? p.name : $('search').value;
  $('fNote').value = p ? p.note : '';
  $('fCat').value = p ? catOf(p) : (tab || 'client');
  $('fLoc').value = p ? locText(p) : '';
  $('del').hidden = !p;
  describe();
  $('editDlg').showModal();
}

function describe() {
  const v = $('fLoc').value.trim();
  const loc = parseLocation(v);
  $('locInfo').textContent = !v ? '' : loc.lat !== null
    ? '✓ Βρέθηκαν συντεταγμένες, μπαίνει κανονικά σε βέλτιστη διαδρομή.'
    : '⚠ Χωρίς συντεταγμένες: δεν μπαίνει στη βέλτιστη σειρά. Στο Google Maps κράτα πατημένο το σημείο και αντίγραψε τους αριθμούς.';
}

$('fLoc').oninput = () => { fixed = null; describe(); };

$('here').onclick = async () => {
  $('locInfo').textContent = 'Ψάχνω τη θέση σου…';
  try {
    const here = await position();
    fixed = here;
    $('fLoc').value = `${here.lat}, ${here.lng}`;
    describe();
    $('locInfo').textContent += ` (ακρίβεια ~${Math.round(here.accuracy)} μ.)`;
  } catch (e) {
    $('locInfo').textContent = 'Δεν πήρα τη θέση σου. Έλεγξε την άδεια τοποθεσίας.';
  }
};

$('editForm').onsubmit = ev => {
  ev.preventDefault();
  const name = $('fName').value.trim();
  if (!name) return;
  const text = $('fLoc').value.trim();
  let loc;
  if (editing && text === locText(editing)) {
    const { lat, lng, url, query } = editing;
    loc = { lat, lng, url, query };
  } else {
    loc = parseLocation(text);
    if (fixed) Object.assign(loc, { lat: fixed.lat, lng: fixed.lng });
    if (!text) loc.query = name;
  }
  const data = { name, note: $('fNote').value.trim(), cat: $('fCat').value, ...loc };
  if (editing) Object.assign(editing, data);
  else places.push({ id: newId(), ...data });
  save();
  $('search').value = '';
  $('editDlg').close();
  render();
};

$('del').onclick = () => {
  if (!confirm(`Να διαγραφεί ο πελάτης «${editing.name}»;`)) return;
  places = places.filter(p => p !== editing);
  selected = selected.filter(id => id !== editing.id);
  save();
  $('editDlg').close();
  render();
};

/* ---------- διαδρομή ---------- */

function position() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('no geolocation'));
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), accuracy: p.coords.accuracy }),
      reject, { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
  });
}

function renderRoute(info = '') {
  const stops = selected.map(byId);
  $('stops').replaceChildren(...stops.map((p, i) => el('li', {},
    el('span', { textContent: `${i + 1}. ${p.name}${hasCoords(p) ? '' : ' ⚠'}` }),
    el('button', { textContent: '↑', ariaLabel: 'Πιο πάνω', disabled: i === 0, onclick: () => move(i, -1) }),
    el('button', { textContent: '↓', ariaLabel: 'Πιο κάτω', disabled: i === stops.length - 1, onclick: () => move(i, 1) }),
    el('button', { textContent: '✕', ariaLabel: 'Αφαίρεση', onclick: () => { toggle(p.id); renderRoute(); } }))));
  const missing = stops.filter(p => !destText(p));
  const legs = missing.length ? [] : routeLegs(stops.map(destText));
  $('legs').replaceChildren(...legs.map(l => el('a', { className: 'go primary', href: l.url, target: '_blank', rel: 'noopener',
    textContent: legs.length === 1 ? 'Άνοιγμα στο Google Maps ➜' : `Στάσεις ${l.from}–${l.to} στο Google Maps ➜` })));
  $('routeInfo').textContent = missing.length ? 'Χωρίς τοποθεσία: ' + missing.map(p => p.name).join(', ') : info;
  $('optimize').disabled = stops.length < 2;
}

function move(i, d) {
  [selected[i], selected[i + d]] = [selected[i + d], selected[i]];
  renderRoute();
  render();
}

// Χρόνοι οδήγησης από τον OSRM, σε δευτερόλεπτα.
async function roadMatrix(points) {
  if (points.length > 100) throw new Error('too many');
  const coords = points.map(p => `${p.lng},${p.lat}`).join(';');
  const res = await fetch(`https://router.project-osrm.org/table/v1/driving/${coords}`, { signal: AbortSignal.timeout(12000) });
  const data = await res.json();
  if (data.code !== 'Ok' || data.durations.some(r => r.includes(null))) throw new Error('OSRM');
  return data.durations;
}

$('optimize').onclick = async () => {
  const stops = selected.map(byId);
  const bad = stops.filter(p => !hasCoords(p));
  if (bad.length) {
    $('routeInfo').textContent = 'Για βέλτιστη σειρά λείπουν συντεταγμένες από: ' + bad.map(p => p.name).join(', ');
    return;
  }
  $('optimize').disabled = true;
  $('routeInfo').textContent = 'Υπολογίζω…';
  const notes = [];
  let start = null;
  try { start = await position(); }
  catch (e) { notes.push('Δεν πήρα τη θέση σου, αφετηρία ο πρώτος της λίστας.'); }
  const points = start ? [start, ...stops] : stops;
  let matrix = null, roads = false;
  if ($('useRoads').checked) {
    try { matrix = await roadMatrix(points); roads = true; }
    catch (e) { notes.push('Ο OSRM δεν απάντησε, υπολόγισα με ευθείες αποστάσεις.'); }
  }
  if (!matrix) matrix = points.map(a => points.map(b => haversine(a, b)));
  const round = $('roundTrip').checked;
  const order = solveOrder(matrix, round);
  const full = start ? order : [0, ...order];
  const total = pathCost(matrix, order, round);
  selected = full.map(i => (start ? stops[i - 1] : stops[i]).id);
  notes.unshift(roads ? `Έτοιμο: περίπου ${Math.round(total / 60)} λεπτά οδήγηση.`
    : `Έτοιμο: περίπου ${total.toFixed(1)} χλμ σε ευθεία (όχι οδικά).`);
  renderRoute(notes.join(' '));
  render();
};

$('route').onclick = () => { renderRoute(); $('routeDlg').showModal(); };
$('clear').onclick = () => { selected = []; render(); };

/* ---------- εισαγωγή / αντίγραφο ---------- */

const keyOf = p => [p.name, p.url, p.lat, p.lng].join('|');

function addImported(list) {
  const seen = new Set(places.map(keyOf));
  let added = 0;
  for (const p of list) {
    if (seen.has(keyOf(p))) continue;
    seen.add(keyOf(p));
    places.push({ id: newId(), ...p });
    added++;
  }
  save();
  render();
  return added;
}

function stats() {
  const missing = places.filter(p => !hasCoords(p)).length;
  $('stats').textContent = `${places.length} πελάτες, ${missing} χωρίς συντεταγμένες.`;
}

$('file').onchange = async ev => {
  const report = [];
  for (const f of ev.target.files) {
    try {
      const list = importPlaces(await f.text());
      report.push(`${f.name}: ${addImported(list)} νέοι από ${list.length}`);
    } catch (e) {
      report.push(`${f.name}: δεν διαβάστηκε (${e.message})`);
    }
  }
  ev.target.value = '';
  stats();
  alert(report.join('\n'));
};

// Ανοίγει το μενού κοινοποίησης του κινητού· αν δεν υπάρχει, κατεβάζει το αρχείο.
async function sendFile(list, label) {
  const name = `easydriver-${label}-${new Date().toISOString().slice(0, 10)}.json`;
  const data = list.map(({ id, ...p }) => p);
  const file = new File([JSON.stringify({ places: data }, null, 1)], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = el('a', { href: URL.createObjectURL(file), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

$('send').onclick = () => sendFile(selected.map(byId), 'epilogi');
$('shareAll').onclick = () => sendFile(places, 'lista');
$('export').onclick = () => sendFile(places, 'antigrafo');

$('menu').onclick = () => { stats(); $('menuDlg').showModal(); };
$('add').onclick = () => openEdit(null);
$('search').oninput = render;
document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => { tab = b.dataset.tab; $('search').value = ''; render(); }; });
document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });

render();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
