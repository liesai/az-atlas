// Runs entirely on the local snapshot. No remote script, REST call or storage service.
const snapshot = JSON.parse(document.getElementById('atlas-data').textContent);
const { icons, gallery } = snapshot;
const sampleKey = gallery && (Object.hasOwn(gallery,location.hash.slice(1)) ? location.hash.slice(1) : Object.keys(gallery)[0]);
const model = gallery ? gallery[sampleKey] : snapshot.model;
const $ = id => document.getElementById(id);
const all = sel => [...document.querySelectorAll(sel)];
if (gallery) {
  document.title = 'Atlas · ' + model.subscription.name;
  const options = Object.entries(gallery);
  const bar = $('examples');
  bar.hidden = false;
  bar.innerHTML = '<strong>Exemples fictifs</strong>' +
    options.map(([key,m])=>`<a href="#${key}" ${key===sampleKey?'aria-current="page"':''}>${esc(m.subscription.name)}</a>`).join('') +
    '<select aria-label="Exemple fictif">' + options.map(([key,m])=>
      `<option value="${key}" ${key===sampleKey?'selected':''}>${esc(m.subscription.name)}</option>`).join('') + '</select>';
  bar.querySelector('select').onchange = e => { location.hash = e.target.value; };
  window.addEventListener('hashchange', () => location.reload());
}
const symbols = {
  panel:'M3 4h18v16H3z M9 4v16', map:'M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3z M9 2v17M15 5v17',
  list:'M3 4h18v16H3zM3 9h18M3 14h18M9 9v11',
  route:'M5 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6z M19 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6z M8 5h8a3.5 3.5 0 0 1 0 7H8a3.5 3.5 0 0 0 0 7h8',
  clock:'M12 3a9 9 0 1 1-9 9 9 9 0 0 1 9-9z M12 7v5l3.5 2.5',
  help:'M12 2a10 10 0 1 1-10 10A10 10 0 0 1 12 2zM9 9a3 3 0 1 1 4.5 2.6q-1.5.9-1.5 2M12 17v.1',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  down:'m6 9 6 6 6-6', up:'m6 15 6-6 6 6', right:'m9 6 6 6-6 6', x:'m6 6 12 12M6 18 18 6',
  picture:'M3 3h18v18H3zM3 17l6-6 5 5 3-3 4 4M15 8a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
  pen:'m4 16-1 5 5-1L21 7l-4-4zM14 6l4 4', code:'m7 6-6 6 6 6M17 6l6 6-6 6M14 3l-4 18',
  cloud:'M6 18a5 5 0 0 1-1-9.9A7 7 0 0 1 18.6 10 4 4 0 1 1 19 18z',
  search:'M10 3a7 7 0 1 1-7 7 7 7 0 0 1 7-7z M15 15l6 6',
  globe:'M12 2a10 10 0 1 1-10 10A10 10 0 0 1 12 2zM2 12h20M12 2a16 16 0 0 1 0 20 16 16 0 0 1 0-20',
  layers:'m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  cube:'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5M12 12v10',
  shield:'m12 2 8 3v7q0 6-8 10-8-4-8-10V5zM8.5 12l2.5 2.5 5-5',
  network:'M9 3h6v5H9z M2 16h6v5H2z M16 16h6v5h-6z M12 8v4M5 16v-4h14v4',
  expand:'M3 9V3h6M15 3h6v6M3 15v6h6M15 21h6v-6', fit:'M8 3H3v5M3 16v5h5M16 21h5v-5M21 8V3h-5M7 7h10v10H7z',
  minus:'M5 12h14', plus:'M5 12h14M12 5v14', menu:'M3 6h18M3 12h18M3 18h18',
  folder:'M2 19V5q0-1 1-1h6l2.5 3H21q1 0 1 1v11q0 1-1 1H3q-1 0-1-1zM2 10h20',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  external:'M14 4h6v6M20 4l-9 9M11 5H4v15h15v-7',
  copy:'M9 9h12v12H9zM15 6V3H3v12h3',
};
const icon = key => `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${symbols[key]}"/></svg>`;
const pict = name => '<i>' + icon(name) + '</i>';
const product = n => `<img alt="" src="data:image/svg+xml;base64,${icons[n.icon]}">`;
all('[data-i]').forEach(el => { el.innerHTML = icon(el.dataset.i); });

const byKey = new Map(model.nodes.map(n => [n.key, n]));
const groupByKey = new Map(model.groups.map(g => [g.key, g]));
const edgesByKey = new Map(model.links.map(e => [e.key, e]));
const memberList = new Map(model.groups.map(g => [g.key, []]));
const adjacency = new Map(model.nodes.map(n => [n.key, []]));
for (const n of model.nodes) memberList.get(n.group).push(n);
for (const e of model.links) { adjacency.get(e.from).push(e); adjacency.get(e.to).push(e); }
const topology = analyze(model.nodes,model.links);
let componentKeys = null, pathEdges = null;
const blanks = model.groups.filter(g => !memberList.get(g.key).length);
const embedded = model.nodes.filter(n => n.embedded).length;
const counts = (total, subnets) => [plural(total - subnets, 'ressource'), ...(subnets ? [plural(subnets, 'sous-réseau', 'sous-réseaux')] : [])].join(' · ');
const fold = s => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const terms = new Map(model.nodes.map(n => [n.key, fold([n.name, n.service, n.type, families[n.family], roles[topology.role.get(n.key)].name, n.location, locations(n.location), groupByKey.get(n.group).name, ...Object.values(n.info), n.id].join(' '))]));
const activeGroups = new Set(), hiddenKinds = new Set();
let tab = 'map', selected = '', focus = '', showEmpty = !model.nodes.length, network = false;
let current, displayed, geometry, lastFit = true, sortBy = 'name', order = 1;

if (!model.nodes.length) $('mode').value = 'group';
if (model.nodes.length > 200 && architectureView(makeView(model)).nodes.length > 200) {
  $('mode').value = model.groups.length > 1 ? 'groups' : 'services';
}
$('sub').textContent = model.subscription.name;
$('sub').title = model.subscription.name;
$('scope-totals').textContent = counts(model.nodes.length, embedded);
$('subnet-count').textContent = embedded;
$('group-count').textContent = model.groups.length;
$('stamp').querySelector('span').textContent = when(model);
$('source').textContent = model.coverage.source + (model.anonymized ? ' · masqué' : '');
if (model.coverage.demo) $('coverage').querySelector('b').textContent = 'Exemple fictif';
$('subnets').closest('label').hidden = !embedded;

function fillSelect(id, title, values, display = v => v) {
  const sorted = [...new Set(values)].sort((a, b) => display(a).localeCompare(display(b), 'fr'));
  $(id).add(new Option(title, ''));
  for (const v of sorted) $(id).add(new Option(display(v), v || '(non précisée)'));
}
fillSelect('region', 'Toutes les régions', model.nodes.map(n => n.location), locations);
fillSelect('family', 'Toutes les catégories', model.nodes.map(n => n.family), v => families[v]);
fillSelect('role', 'Tous les rôles', [...topology.role.values()], key => roles[key].name);
fillSelect('service', 'Tous les services', model.nodes.map(n => n.service));

function renderGroups() {
  const colors = new Map(current.groups.map(b => [b.key, b.color[0]]));
  const item = (key, title, count, symbol, color) => `<button data-group="${key}" aria-pressed="${key ? activeGroups.has(key) : !activeGroups.size}" title="${esc(title)}">
    <i style="color:${color}">${icon(symbol)}</i><span class="truncate">${esc(title)}</span><b>${count}</b></button>`;
  $('groups').innerHTML = item('', 'Tous les groupes', model.nodes.length, 'grid', 'currentColor') +
    model.groups.filter(g => showEmpty || memberList.get(g.key).length || activeGroups.has(g.key)).map(g =>
      item(g.key, g.name, memberList.get(g.key).length, 'folder', colors.get(g.key) || '#788ba3')).join('');
  $('empty-toggle').hidden = !blanks.length;
  $('empty-toggle').innerHTML = pict(showEmpty ? 'up' : 'down') +
    (showEmpty ? 'Masquer ' : 'Voir ') + (blanks.length === 1 ? 'le groupe vide' : 'les ' + blanks.length + ' groupes vides');
}

function filter() {
  const words = fold($('search').value).trim().split(/\s+/).filter(Boolean);
  const region = $('region').value, family = $('family').value, service = $('service').value;
  const keep = new Set(), showSubs = $('subnets').checked;
  const candidates = pathEdges ? model.links.filter(e => pathEdges.has(e.key)) : model.links;
  const links = candidates.filter(e => !hiddenKinds.has(e.kind));
  const networkNodes = new Set(model.nodes.filter(n => n.family === 'network').map(n => n.key));
  if (network) for (const e of links) if (e.kind === 'network') { networkNodes.add(e.from); networkNodes.add(e.to); }
  for (const n of model.nodes) {
    if (!showSubs && n.embedded) continue;
    if (focus) { if (componentKeys ? componentKeys.has(n.key) : n.key === focus) keep.add(n.key); continue; }
    if (activeGroups.size && !activeGroups.has(n.group)) continue;
    if (network && !networkNodes.has(n.key)) continue;
    if ($('role').value && topology.role.get(n.key) !== $('role').value) continue;
    if (region && (n.location || '(non précisée)') !== region) continue;
    if ((family && family !== n.family) || (service && service !== n.service)) continue;
    if (words.some(w => !terms.get(n.key).includes(w))) continue;
    keep.add(n.key);
  }
  if (!componentKeys && (focus || $('neighbors').checked)) {
    const initial = new Set(keep);
    for (const e of links) {
      if (initial.has(e.from) || initial.has(e.to)) {
        for (const key of [e.from, e.to]) if (showSubs || !byKey.get(key).embedded) keep.add(key);
      }
    }
  }
  const nodes = model.nodes.filter(n => keep.has(n.key));
  const edges = links.filter(e => keep.has(e.from) && keep.has(e.to));
  const possible = candidates.filter(e => keep.has(e.from) && keep.has(e.to));
  const allowedGroups = new Set(nodes.map(n => n.group));
  if (!focus && !region && !family && !service && !$('role').value && !network) {
    for (const g of blanks) {
      if ((showEmpty || activeGroups.has(g.key) || words.length) && (!activeGroups.size || activeGroups.has(g.key))
        && words.every(w => fold(g.name).includes(w))) allowedGroups.add(g.key);
    }
  }
  const mode = $('mode').value;
  const view = makeView(model, { nodes, links: edges, mode: ['groups', 'services', 'architecture'].includes(mode) ? 'group' : mode, allowedGroups, showEmpty: true });
  return { ...view, nodes, keep, possible, missing: model.unresolved.filter(r => keep.has(r.from)) };
}

const sample = kind => `<span class="sample ${kinds[kind].dash ? 'dash' : ''}" style="--c:${kinds[kind].color}"></span>`;
function renderLegend() {
  const groupOnly = $('mode').value === 'groups';
  const available = new Set(current.possible.filter(e => !groupOnly || byKey.get(e.from).group !== byKey.get(e.to).group).map(e => e.kind));
  $('legend').innerHTML = Object.entries(kinds).filter(([k]) => available.has(k)).map(([k, item]) =>
    `<button data-layer="${k}" aria-pressed="${!hiddenKinds.has(k)}" title="Afficher ou masquer ces liens">${sample(k)}${item.name}</button>`).join('');
  $('legend').hidden = !available.size;
}
const rowNode = n => `<button data-jump="${n.key}">${product(n)}<span>${esc(n.name)}<small>${esc(n.service)}</small></span></button>`;
function tableHTML(columns, body) {
  return '<table><thead><tr>' + columns.map(c => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>' + body.join('') + '</tbody></table>';
}

function renderTable() {
  if (tab === 'inventory') {
    const cols = { name: 'Ressource', group: 'Groupe', location: 'Région', service: 'Type ARM', status: 'État', degree: 'Liens' };
    const value = n => ({ group: groupByKey.get(n.group).name, service: n.type, location: locations(n.location), name: n.name,
      status: n.info['État'] || '', degree: adjacency.get(n.key).length })[sortBy];
    const sorter = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
    const nodes = [...current.nodes].sort((a, b) => order * sorter.compare(value(a), value(b)));
    const headers = Object.entries(cols).map(([k, label]) => `<button data-sort="${k}">${label}${sortBy === k ? (order === 1 ? ' ↑' : ' ↓') : ''}</button>`);
    const rows = nodes.map(n => `<tr>
      <td>${rowNode(n)}${n.embedded ? '<small>Sous-réseau intégré</small>' : ''}</td>
      <td>${esc(groupByKey.get(n.group).name)}</td>
      <td>${esc(locations(n.location))}</td><td>${esc(n.type)}</td>
      <td>${esc(n.info['État'] || '—')}</td><td>${adjacency.get(n.key).length}</td>
    </tr>`);
    $('table').innerHTML = tableHTML(headers, rows);
    return;
  }
  const rows = current.edges.map(e => `<tr>
    <td>${rowNode(byKey.get(e.from))}</td><td><button data-see-edge="${e.key}">${sample(e.kind)}${esc(e.label)} →</button></td>
    <td>${rowNode(byKey.get(e.to))}</td><td>${e.evidence.map(v => '<code>' + esc(v.path) + '</code>').join('<br>')}</td>
    </tr>`);
  $('table').innerHTML = (rows.length ? tableHTML(['Source', 'Relation', 'Cible', 'Propriété ou origine'], rows) : '') +
    (current.missing.length ? `<h2>Références hors inventaire (${current.missing.length})</h2>` + tableHTML(['Source', 'Portée', 'Propriété', 'Cible non résolue'],
      current.missing.map(r => `<tr><td>${rowNode(byKey.get(r.from))}</td><td>${esc(r.reason)}</td><td><code>${esc(r.evidence.join(', '))}</code></td><td>${esc(r.id || 'Masquée')}</td></tr>`)) : '');
}

let zoom = 1, tx = 0, ty = 0;
function transform() {
  $('scene').setAttribute('transform', `translate(${tx} ${ty}) scale(${zoom})`);
  $('scale').textContent = Math.round(zoom * 100) + ' %';
}
function room() {
  const frame = $('canvas').getBoundingClientRect();
  const legend = $('legend').getBoundingClientRect();
  let width = frame.width, height = frame.height - (legend.height ? frame.bottom - legend.top : 59);
  if (!$('details').hidden && getComputedStyle($('details')).position === 'absolute') {
    const inspector = $('details').getBoundingClientRect();
    if (window.innerWidth > 740) width = Math.min(width, inspector.left - frame.left);
  }
  return { width: Math.max(140, width), height: Math.max(100, height) };
}
function fit() {
  if (tab !== 'map' || !geometry) return;
  const { width, height } = room(), margin = window.innerWidth < 740 ? 13 : 25;
  zoom = Math.min((width - 2 * margin) / (geometry.width + 24), (height - margin * 1.4) / (geometry.height + 24), 1.26);
  tx = (width - geometry.width * zoom) / 2;
  ty = (height - geometry.height * zoom) / 2 + 3;
  lastFit = true;
  transform();
}
function setZoom(factor, x, y) {
  if (tab !== 'map') return;
  if (x == null) { const space = room(); x = space.width / 2; y = space.height / 2; }
  const next = Math.max(Math.min(zoom, 0.025), Math.min(5, factor * zoom));
  tx = x - (x - tx) * next / zoom;
  ty = y - (y - ty) * next / zoom;
  zoom = next;
  lastFit = false;
  transform();
}

function highlight() {
  const edge = edgesByKey.get(selected) || displayed.combined?.get(selected);
  const keys = new Set(), links = new Set();
  if (edge) { links.add(selected); keys.add(edge.from); keys.add(edge.to); }
  if (byKey.has(selected)) {
    keys.add(selected);
    for (const e of adjacency.get(selected)) { links.add(e.key); keys.add(e.from); keys.add(e.to); }
  }
  if (displayed.clusters) {
    const match = [...displayed.clusters.values()].find(c => c.key === selected || c.members.some(n => n.key === selected));
    if (match) keys.add(match.key);
    const parent = [...displayed.combined.values()].find(e => e.items.some(item => item.key === selected));
    if (parent) { keys.add(parent.from); keys.add(parent.to); links.add(parent.key); }
    for (const e of displayed.edges) {
      if ([e.from,e.to].includes(match?.key || selected)) { links.add(e.key); keys.add(e.from); keys.add(e.to); }
    }
  }
  for (const boundary of $('scene').querySelectorAll('[data-container]')) {
    const key = boundary.dataset.container;
    boundary.classList.toggle('active', keys.has(key) || displayed.semantic?.children.get(key)?.some(n => keys.has(n.key)));
  }
  const related = $('scene').querySelectorAll('.node,.edge');
  for (const item of related) {
    const k = item.dataset.node || item.dataset.edge, close = keys.has(k) || links.has(k);
    item.classList.toggle('selected', k === selected || links.has(k));
    item.classList.toggle('adjacent', close);
    item.classList.toggle('dim', !!keys.size && !close);
  }
  for (const el of $('scene').querySelectorAll('.edge.selected')) el.parentNode.insertBefore(el, el.parentNode.querySelector('.node'));
}

function redraw() {
  if (!focus) { componentKeys = null; pathEdges = null; }
  current = filter();
  const architectural = $('mode').value === 'architecture';
  displayed = architectural ? architectureView(current, $('compact').checked) : summarize(current, $('mode').value, model.subscription.name);
  $('map').classList.toggle('architecture', architectural);
  $('arch-options').hidden = !architectural;
  $('explain').hidden = tab !== 'map';
  $('explain').disabled = !current.nodes.length;
  renderGroups();
  renderLegend();
  $('network').setAttribute('aria-pressed', String(network));
  $('leave-focus').hidden = !focus;
  $('leave-focus').querySelector('span').textContent = focus ? (pathEdges ? 'Chaîne · ' : componentKeys ? 'Ensemble · ' : '') + byKey.get(focus).name : '';
  $('modebox').hidden = tab !== 'map';
  $('totals').innerHTML = `<span>${pict('cube')}<b>${current.nodes.length}</b>élément${current.nodes.length > 1 ? 's' : ''}</span>
    <span>${pict('route')}<b>${current.edges.length}</b>lien${current.edges.length > 1 ? 's' : ''}</span>`;
  $('totals').title = architectural ? displayed.semantic.inside.size + ' relations par imbrication et ' + displayed.edges.length + ' par flèche' : '';
  if (tab === 'map' && !architectural && displayed.clusters) {
    $('totals').innerHTML = '<span><b>' + (displayed.mode === 'groups' ? plural(displayed.clusters.size, 'groupe') : plural(displayed.groups.reduce((s,g) => s + g.nodes.length, 0), 'bloc')) +
      '</b></span><span>' + plural(displayed.edges.length, 'flèche') + '</span>';
  }
  $('map').hidden = tab !== 'map';
  $('table').hidden = tab === 'map';
  for (const button of all('[data-tab]')) {
    if (button.dataset.tab === tab) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  }
  const noResults = tab === 'map' ? !current.groups.length : tab === 'inventory' ? !current.nodes.length : !(current.edges.length + current.missing.length);
  $('empty').hidden = !noResults;
  $('empty-text').textContent = tab === 'links' ? 'Aucun lien visible entre les ressources de cette sélection. Essayez d’inclure les voisins directs.'
    : model.nodes.length ? 'Modifiez les filtres ou le texte recherché.' : 'Aucune ressource visible dans ce périmètre.';
  $('clear').hidden = !model.nodes.length && !model.groups.length;
  if (tab === 'map') {
    const { width, height } = room();
    geometry = drawSelection(width/height);
    $('scene').innerHTML = art(geometry, icons, displayed.mode);
    fit(); highlight();
  } else {
    geometry = null;
    renderTable();
    $('table').scrollTop = 0;
  }
  $('reset').disabled = !(activeGroups.size || $('search').value || $('family').value || $('role').value || $('service').value || $('region').value
    || network || hiddenKinds.size || focus || $('neighbors').checked || !$('subnets').checked || showEmpty !== !model.nodes.length);
  for (const btn of all('[data-out]')) {
    const kind = btn.dataset.out;
    btn.disabled = kind === 'json' ? false : kind === 'links' ? !current.edges.length && !current.missing.length
      : kind === 'inventory' || kind === 'mmd' ? !current.nodes.length : !current.groups.length;
  }
}


function fields(entries) {
  return '<dl>' + entries.filter(([,v]) => v !== undefined && v !== '').map(([k, v]) =>
    `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('') + '</dl>';
}
function drawer(kind, html) {
  $('detail-kind').textContent = kind;
  $('detail-body').innerHTML = html;
  $('detail-body').scrollTop = 0;
  $('details').hidden = false;
  closeMobile();
  highlight();
  fit();
}
function hideDrawer() {
  selected = '';
  $('details').hidden = true;
  if (tab === 'map') { highlight(); if (lastFit) fit(); }
}
function neighbor(node, subtitle) {
  return `<button class="neighbor" data-jump="${node.key}">${product(node)}<span>${esc(node.name)}<small>${esc(subtitle || node.service)}</small></span>${pict('right')}</button>`;
}
function proof(e) {
  return e.evidence.map(v =>
    `<div class="proof">${esc(byKey.get(v.node).name)}<code>${esc(v.path)}${v.via ? '\n↳ ' + esc(v.via) : ''}</code></div>`).join('');
}
const portals = { AzureCloud: 'portal.azure.com', AzureChinaCloud: 'portal.azure.cn', AzureUSGovernment: 'portal.azure.us' };
function portal(n) {
  const host = portals[model.subscription.cloud];
  if (!host || !n.id || model.coverage.demo || model.anonymized || !Object.hasOwn(portals, model.subscription.cloud)) return '';
  const href = 'https://' + host + '/#resource' + n.id.split('/').map(encodeURIComponent).join('/') + '/overview';
  return `<a href="${esc(href)}" rel="noopener noreferrer" target="_blank">${pict('external')}Portail Azure</a>`;
}
function explainVisible() {
  const g = analyze(current.nodes, current.edges, true);
  const byRole = new Map();
  for (const n of current.nodes) {
    const key = g.role.get(n.key);
    if (!byRole.has(key)) byRole.set(key, []);
    byRole.get(key).push(n);
  }
  const groups = g.components.filter(row => row.length > 1);
  const unlinked = g.components.length - groups.length;
  const names = (list, limit = 3) => [...new Set(list.map(n => n.service))].slice(0, limit).map(esc).join(', ');
  const captions = [...byRole.entries()].sort(([a],[b]) => roles[a].order - roles[b].order);
  modal('Lecture de l’architecture', `<p class="summary-counts">${plural(current.nodes.length,'élément')} · ${plural(current.edges.length,'relation')} · ${plural(groups.length,'ensemble connecté','ensembles connectés')}</p>
    ${model.nodes.length > 1 ? '<button class="secondary" data-find-path="">Chercher un lien entre deux ressources</button>' : ''}
    <h3>Rôles détectés</h3>
    ${captions.map(([key, nodes]) => `<button class="summary-item" data-role-filter="${key}"><i style="background:${roles[key].color}"></i>
      <span>${esc(roles[key].name)}<small>${names(nodes)}</small></span><span class="count">${nodes.length}</span>${pict('right')}</button>`).join('') || '<p>Aucune ressource sélectionnée.</p>'}
    ${groups.length ? '<h3>Ensembles reliés</h3><p>Chaque ensemble suit les références visibles, même entre groupes de ressources. Sélectionnez un ensemble pour l’isoler.</p>' : ''}
    ${groups.sort((a,b)=>b.length-a.length).map(keys => {
      const nodes = keys.map(k => byKey.get(k));
      const anchor = nodes.reduce((a,b) => g.incident.get(a.key).length >= g.incident.get(b.key).length ? a : b);
      return `<button class="neighbor" data-connected="${anchor.key}">${product(anchor)}<span>${esc(anchor.name)} · ${plural(keys.length, 'élément')}<small>${names(nodes)}</small></span>${pict('right')}</button>`;
    }).join('')}
    <h3>Ce que représente le dessin</h3>
    <p>Les cadres représentent une hiérarchie, un hébergement ou une implantation réseau déclarée. Les flèches indiquent les autres dépendances. Un lien DNS signifie que deux propriétés ont le même nom d’hôte. Aucun trafic n’est mesuré.</p>
    ${fields([['Liens rendus par imbrication', g.inside.size], ['Autres relations', current.edges.length-g.inside.size], ['Éléments sans lien visible', unlinked],['Cibles hors inventaire',current.missing.length]])}`);
}

function interpretation(n) {
  const parent = topology.parent.get(n.key);
  const members = topology.children.get(n.key);
  const other = adjacency.get(n.key).filter(e => !topology.inside.has(e.key));
  const points = [];
  if (parent) points.push(`<button class="related" data-see-edge="${parent.edge.key}">${esc(parent.reason)} · ${esc(byKey.get(parent.parent).name)} ${pict('right')}</button>`);
  if (members.length) {
    const list = [...new Set(members.map(child => child.service))];
    points.push(`<p>${plural(members.length,'élément rattaché','éléments rattachés')} · ${esc(list.slice(0,4).join(', '))}</p>`);
  }
  if (other.length) {
    const services = [...new Set(other.map(e => topology.titles.get(e.key)))];
    points.push(`<p>${esc(services.slice(0,6).join(' · '))}</p>`);
  }
  if (!points.length) points.push('<p>Aucune relation détectée dans cette capture.</p>');
  return `<div class="interpretation"><b>${esc(roles[topology.role.get(n.key)].name)}</b>${points.join('')}</div>`;
}

function findPath(start) {
  const choices = model.groups.map(g => {
    const nodes = memberList.get(g.key);
    if (!nodes.length) return '';
    return `<optgroup label="${esc(g.name)}">${nodes.map(n =>
      `<option value="${n.key}">${esc(n.name)} · ${esc(n.service)}</option>`).join('')}</optgroup>`;
  }).join('');
  const chooser = (id, label) => `<label for="${id}">${label}</label><div class="selectbox">${pict('cube')}
    <select id="${id}"><option value="">Choisir une ressource…</option>${choices}</select>${pict('down')}</div>`;
  if ($('modal').open) $('modal').close();
  modal('Liens entre deux ressources', `<p>Recherche dans toute la capture. Atlas suit les références dans les deux sens et présente une des chaînes les plus courtes. Les flèches gardent leur sens d’origine.</p>
    <div id="chain">${chooser('path-start','Départ')}${chooser('path-end','Arrivée')}
    <label class="check" ${model.links.some(e=>e.kind === 'dns') ? '' : 'hidden'}><input type="checkbox" id="path-dns">Inclure les correspondances DNS</label>
    <label class="check" ${model.links.some(e=>e.kind === 'monitor' || e.kind === 'identity') ? '' : 'hidden'}><input type="checkbox" id="path-support">Inclure l’identité et la supervision</label>
    <div id="path-result" aria-live="polite"></div></div>`);
  $('path-start').value = start;
  function update() {
    const a = $('path-start').value, b = $('path-end').value;
    const result = $('path-result');
    if (!a || !b) { result.innerHTML=''; return; }
    if (a === b) { result.textContent='Choisissez deux ressources différentes.'; return; }
    const route = associations(topology, a, b, {dns:$('path-dns').checked, support:$('path-support').checked});
    if (!route) {
      result.innerHTML = topology.component.get(a).includes(b)
        ? '<p>Aucune chaîne avec ces options. Une relation existe en incluant les types de liens écartés.</p>'
        : '<p>Aucune référence ne relie ces ressources dans la capture. Des échanges applicatifs peuvent tout de même exister.</p>';
      return;
    }
    const rows = route.keys.map((key,i) => {
      const n = byKey.get(key), e = route.edges[i];
      return `<div class="path-node">${product(n)}<span><b>${esc(n.name)}</b><small>${esc(n.service)} · ${esc(groupByKey.get(n.group).name)}</small></span></div>`
        + (e ? `<div class="path-link" style="color:${kinds[e.kind].color}"><b>${e.from===key?'↓':'↑'}</b>${esc(topology.titles.get(e.key))}</div>` : '');
    });
    result.innerHTML = `<p>${plural(route.edges.length,'relation')} · Une chaîne de configuration ne prouve pas la circulation de trafic.</p>
      <button id="isolate-path" class="primary">${pict('map')}Isoler sur la carte</button>${rows.join('')}`;
    $('isolate-path').onclick = () => {
      $('modal').close(); reset();
      componentKeys = new Set(route.keys);
      pathEdges = new Set(route.edges.map(e=>e.key));
      focus = a; tab = 'map'; $('mode').value = 'architecture';
      redraw();
    };
  }
  $('chain').onchange = update;
}


function connected(key) {
  const scope = current.keep.has(key) ? analyze(current.nodes,current.edges,true) : topology;
  const keys = scope.component.get(key);
  if (!keys) return;
  $('modal').close();
  reset();
  componentKeys = new Set(keys);
  focus = key;
  $('mode').value = 'architecture';
  tab = 'map';
  redraw();
}

function drawSelection(ratio) {
  return displayed.semantic ? architectureDiagram(displayed,ratio,$('captions').checked) : diagram(displayed,ratio);
}

function showNode(key) {
  if (displayed.clusters?.has(key)) return showCluster(key);
  const n = byKey.get(key);
  if (!n) return;
  selected = key;
  const g = groupByKey.get(n.group), neighbors = adjacency.get(key);
  const outside = model.unresolved.filter(r => r.from === key);
  const actions = `<div class="actions">${n.id ? `<button data-copy="${key}">${pict('copy')}Copier l’ID</button>` : ''}${portal(n)}
    ${neighbors.length ? `<button data-focus="${key}">${pict('network')}Isoler avec les voisins</button>` : ''}
    ${neighbors.length ? `<button data-find-path="${key}">${pict('route')}Relier à une autre ressource</button>` : ''}
    ${topology.component.get(key).length > neighbors.length + 1 ? `<button data-connected="${key}">${pict('layers')}Explorer l’ensemble relié</button>` : ''}
    ${tab !== 'map' || !current.keep.has(key) || (displayed.semantic ? displayed.folded.has(key) : displayed.clusters) ? `<button data-locate="${key}">${pict('map')}Voir sur la carte</button>` : ''}</div>`;
  drawer(n.embedded ? 'Sous-réseau intégré' : 'Ressource', `<div class="detail-head">${product(n)}
    <div><h2>${esc(n.name)}</h2><p>${esc(n.service)}</p></div></div>${interpretation(n)}${actions}
    ${fields([['Groupe', g.name], ['Région', locations(n.location)], ['Type ARM', n.type],
      ['Groupe géré', groupByKey.get(n.managedGroup)?.name],
      ['Groupes référencés', n.relatedGroups?.map(k => groupByKey.get(k)?.name).join(', ')], ...Object.entries(n.info)])}
    <h3>Relations détectées (${neighbors.length})</h3>
    ${neighbors.length ? neighbors.map(e => {
        const out = e.from === key, other = byKey.get(out ? e.to : e.from);
        return `<button class="neighbor" data-see-edge="${e.key}">${product(other)}<span>${esc(other.name)}
          <small>${out ? '→' : '←'} ${esc(topology.titles.get(e.key))} · ${esc(groupByKey.get(other.group).name)}</small></span>${pict('right')}</button>`;
      }).join('') : '<p>Aucune relation détectée dans cette capture.</p>'}
    ${outside.length ? `<h3>Hors inventaire (${outside.length})</h3>` + outside.map(r => `<div class="proof">${esc(r.reason)}
      <code>${esc(r.evidence.join(' · '))}</code><code>${esc(r.id || 'Masquée')}</code></div>`).join('') : ''}`);
}
function showEdge(key) {
  if (displayed.combined?.has(key)) return showCombined(key);
  const e = edgesByKey.get(key);
  if (!e) return;
  selected = key;
  const a = byKey.get(e.from), b = byKey.get(e.to);
  drawer('Relation', `<h2>${sample(e.kind)}&nbsp; ${esc(topology.titles.get(key))}</h2>
    ${topology.inside.has(key) ? '<p>Cette relation est représentée par un cadre englobant dans la vue Architecture.</p>' : ''}
    ${e.kind === 'dns' ? '<p>Les noms d’hôte de ces deux propriétés correspondent exactement. Il s’agit d’une association déduite, sans résolution DNS ni test réseau.</p>' : ''}
    <h3>Source</h3>${neighbor(a, groupByKey.get(a.group).name)}<h3>Cible</h3>${neighbor(b, groupByKey.get(b.group).name)}
    <h3>Origine de la relation</h3>${proof(e)}
    <p>La flèche décrit ${e.kind === 'contain' ? 'la hiérarchie Azure' : 'une association de configuration'}. Elle ne prouve ni une connexion active ni l’autorisation d’un flux.</p>
    <h3>Explorer</h3><div class="actions"><button data-focus="${a.key}">${pict('network')}Voisins de la source</button></div>`);
}
function showCluster(key) {
  const c = displayed.clusters.get(key);
  selected = key;
  const allLinks = new Set(c.members.flatMap(n => adjacency.get(n.key).map(e => e.key)));
  drawer(c.grouped ? 'Groupe de ressources' : 'Service', `<div class="detail-head">${product(c)}
    <div><h2>${esc(c.name)}</h2><p>${esc(c.service)} · ${esc(nodeLabel(c))}</p></div></div>
    <div class="actions"><button data-unfold="${key}">${pict('map')}Détailler sur la carte</button>${c.grouped ? portal(groupByKey.get(c.group)) : ''}</div>
    ${fields([['Groupe', groupByKey.get(c.group).name], ['Liens dans la capture', allLinks.size]])}
    <h3>Éléments regroupés</h3>${c.members.map(n => neighbor(n)).join('')}`);
}
function showCombined(key) {
  const e = displayed.combined.get(key);
  selected = key;
  drawer('Relations regroupées', `<h2>${sample(e.kind)}&nbsp; ${esc(e.label)}</h2>
    <p>Chaque ligne correspond à une relation déclarée entre deux ressources de la sélection.</p>
    ${e.items.map(item => `<button class="neighbor" data-see-edge="${item.key}"><span>${esc(byKey.get(item.from).name)} → ${esc(byKey.get(item.to).name)}
      <small>${esc(item.label)}</small></span>${pict('right')}</button>`).join('')}`);
}

function showGroup(i) {
  if (displayed.mode === 'groups') return coverage();
  const box = geometry.boxes[i].b;
  const b = current.groups.find(g => g.key === box.key), g = current.mode === 'group' ? groupByKey.get(b.key) : null;
  selected = '';
  const members = new Set(b.nodes.map(n => n.key)), embedded = b.nodes.filter(n => n.embedded).length;
  const cross = model.links.filter(e => members.has(e.from) !== members.has(e.to));
  drawer(g ? 'Groupe de ressources' : current.mode === 'family' ? 'Catégorie' : 'Région',
    `<div class="detail-head"><div><h2>${esc(b.title)}</h2><p>${counts(members.size, embedded)}</p></div></div>
    <div class="actions"><button data-isolate="${i}">${pict('fit')}Isoler cette sélection</button>${g ? portal(g) : ''}</div>
    ${fields([['Région du groupe', g?.location ? locations(g.location) : undefined], ['Liens internes', b.links.length], ['Liens externes', cross.length]])}
    <h3>Éléments visibles</h3>${b.nodes.map(n => neighbor(n)).join('') || '<p>Ce groupe ne contient aucune ressource visible.</p>'}
    ${cross.length ? '<h3>Vers les autres ensembles</h3>' + cross.map(e =>
      `<button class="neighbor" data-see-edge="${e.key}">${sample(e.kind)}<span>${esc(byKey.get(e.from).name)} → ${esc(byKey.get(e.to).name)}<small>${esc(e.label)}</small></span></button>`).join('') : ''}`);
}

function modal(title, html) {
  $('modal-title').textContent = title;
  $('modal-body').innerHTML = html;
  $('modal-body').scrollTop = 0;
  $('modal').showModal();
}
function coverage() {
  const c = model.coverage, d = c.diagnostics, check = c.check;
  const report = item => item.arm + ' visibles · ' + (item.onlyGraph + item.onlyArm) + ' écart(s)';
  modal('Périmètre de la capture', fields([
    ['Abonnement', model.subscription.name], ['Source', c.source], ['Génération', when(model)],
    ['Périmètre', c.scoped ? 'Groupes sélectionnés' : 'Abonnement'],
    ['Groupes', model.groups.length + ' dont ' + blanks.length + ' sans ressource visible'],
    ['Ressources', model.nodes.length - embedded], ['Sous-réseaux intégrés', embedded],
    ['Liens de hiérarchie', model.links.filter(e => e.kind === 'contain').length],
    ['Autres relations', model.links.filter(e => e.kind !== 'contain').length],
    ['Références non résolues', model.unresolved.length],
  ]) + (c.demo ? '<p>Jeu de données fictif. Cette carte n’interroge aucun compte Azure.</p>' : '') +
  (model.anonymized ? '<p>Les noms, ID et attributs détaillés ont été masqués. Les régions et les types de service restent visibles.</p>' : '') +
  (check ? '<h3>Recoupement des identifiants ARM</h3>' + fields([
    ['az group list', report(check.groups)], ['az resource list', report(check.resources)],
  ]) : '') + (d ? '<h3>Paramètres de diagnostic Azure Monitor</h3>' + fields([
    ['Ressources lues', d.read + ' / ' + d.requested], ['Non prises en charge', d.unsupported],
    ['Échecs', d.failed], ['Paramètres trouvés', d.settings],
  ]) : (!c.demo ? '<p>Destinations Azure Monitor non interrogées. Utiliser <code>--diagnostics</code> pour les inclure.</p>' : '')) +
  '<h3>Interpréter la carte</h3><p>Les résultats dépendent des droits de lecture et des propriétés disponibles lors de la collecte. Un groupe sans élément visible peut contenir des ressources non accessibles.</p><p>Les liens décrivent des relations de configuration. Aucun trafic réseau, droit effectif ni contenu interne des applications n’est mesuré.</p>');
}
function help() {
  modal('Explorer la carte', `<p>La vue <strong>Architecture</strong> affiche les limites de ressources, les services hébergés et leurs dépendances. Cliquez sur <strong>Analyse</strong> pour filtrer par rôle ou isoler un ensemble connecté. Les cadres et les flèches reposent sur les propriétés Azure visibles.</p><p>Sélectionnez un groupe pour l’isoler. Utilisez Ctrl ou ⌘ pour en combiner plusieurs. Les compteurs des groupes incluent les sous-réseaux intégrés.</p>
    <p>Cliquez sur une ressource pour en examiner les propriétés, sur une flèche pour en retrouver l’origine, ou sur le titre d’un groupe pour voir ses relations externes.</p>
    <p>Pour les grands abonnements, les vues <strong>Services par groupe</strong> et <strong>Liens entre groupes</strong> rassemblent les éléments. Cliquez sur un bloc pour le déplier, sur une flèche pour retrouver les liens individuels.</p>
    <p>Le filtre <strong>Réseau</strong> retient les services réseau et leurs voisins réseau directs. Dans la légende, cliquez sur une catégorie de liens pour la masquer ou la rétablir.</p>
    <h3>Navigation</h3>${fields([['Molette ou pincement', 'Zoom'], ['Glisser le fond', 'Déplacer'], ['F', 'Ajuster la vue'], ['+ ou −', 'Modifier le zoom'], ['/', 'Rechercher'], ['Échap', 'Fermer la fiche ou quitter le voisinage']])}
    <h3>Fichiers locaux</h3><p>Les exports suivent la sélection visible, sauf le modèle JSON complet. Les liens vers le portail s’ouvrent uniquement à votre demande.</p>
    <p>Icônes Azure © Microsoft, utilisées pour les schémas d’architecture.</p>`);
}

let toastTimer;
function notifyUser(msg) {
  $('toast').textContent = msg;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3300);
}
function save(name, content, type) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function png() {
  const url = URL.createObjectURL(new Blob([svgFile(model, geometry, icons, displayed.mode)], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(2, 12000 / image.width, 12000 / image.height, Math.sqrt(48e6 / image.width / image.height));
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG');
    save('architecture.png', blob);
  } finally { URL.revokeObjectURL(url); }
}
async function download(out) {
  menu(false);
  if (!geometry && ['drawio', 'svg', 'png'].includes(out)) geometry = drawSelection();
  try {
    switch (out) {
      case 'svg': save('architecture.svg', svgFile(model, geometry, icons, displayed.mode), 'image/svg+xml'); break;
      case 'png': await png(); break;
      case 'drawio': save('architecture.drawio', drawioFile(model, geometry, icons), 'application/xml'); break;
      case 'mmd': save('architecture.mmd', mermaidFile(displayed), 'text/plain'); break;
      case 'json': save('architecture.json', JSON.stringify(model, null, 2), 'application/json'); break;
      case 'inventory': save('inventaire.csv', inventoryCSV(model, current.nodes), 'text/csv'); break;
      case 'links': save('relations.csv', linksCSV(model, current.edges, current.missing), 'text/csv'); break;
    }
  } catch { notifyUser('Export impossible. Essayez le format SVG.'); }
}
function menu(open) {
  $('export').setAttribute('aria-expanded', String(open));
  $('menu').hidden = !open;
}
function closeMobile() {
  document.body.classList.remove('mobile-open');
  $('veil').hidden = true;
}
function openMobile() {
  if (window.innerWidth <= 940) {
    document.body.classList.add('mobile-open');
    $('veil').hidden = false;
  } else document.body.classList.remove('fold');
}
function reset() {
  for (const id of ['family', 'region', 'search', 'role', 'service']) $(id).value = '';
  network = false; focus = ''; componentKeys = null; pathEdges = null; showEmpty = !model.nodes.length;
  $('neighbors').checked = false; $('subnets').checked = true;
  activeGroups.clear(); hiddenKinds.clear();
  hideDrawer();
}
function isolate(key) {
  reset();
  focus = key;
  if ($('mode').value !== 'architecture') $('mode').value = 'group';
  tab = 'map';
  redraw();
  selected = key;
  highlight();
}

document.addEventListener('click', async event => {
  const t = event.target.closest('button');
  if (!event.target.closest('.menu-wrap')) menu(false);
  if (!t) return;
  const d = t.dataset;
  if (d.tab) { tab = d.tab; hideDrawer(); closeMobile(); redraw(); }
  if (d.out) await download(d.out);
  if (d.group !== undefined) {
    const wasOnly = activeGroups.size === 1 && activeGroups.has(d.group);
    focus = '';
    if (d.group && (event.ctrlKey || event.metaKey)) {
      if (activeGroups.has(d.group)) activeGroups.delete(d.group); else activeGroups.add(d.group);
    } else {
      activeGroups.clear();
      if (d.group && !wasOnly) activeGroups.add(d.group);
    }
    hideDrawer(); closeMobile(); redraw();
  }
  if (d.sort) { order = sortBy === d.sort ? -order : 1; sortBy = d.sort; renderTable(); }
  if (d.layer) {
    if (hiddenKinds.has(d.layer)) hiddenKinds.delete(d.layer); else hiddenKinds.add(d.layer);
    hideDrawer(); redraw();
  }
  if (d.jump) showNode(d.jump);
  if (d.seeEdge) showEdge(d.seeEdge);
  if (d.focus) isolate(d.focus);
  if (d.connected) connected(d.connected);
  if (d.findPath !== undefined) findPath(d.findPath);
  if (d.roleFilter) {
    $('modal').close();
    focus = ''; componentKeys = null;
    $('role').value = d.roleFilter;
    hideDrawer(); redraw();
  }
  if (d.unfold) {
    const cluster = displayed.clusters.get(d.unfold);
    if (displayed.semantic) {
      $('compact').checked = false;
      hideDrawer(); redraw(); return;
    }
    activeGroups.clear(); activeGroups.add(cluster.group);
    if (!cluster.grouped) $('service').value = cluster.name;
    $('neighbors').checked = false;
    $('mode').value = 'group';
    hideDrawer(); redraw();
  }
  if (d.locate) {
    if (displayed.semantic) $('compact').checked = false;
    else $('mode').value = 'group';
    if (!current.keep.has(d.locate)) reset();
    tab = 'map'; redraw(); showNode(d.locate);
  }
  if (d.copy) {
    const id = byKey.get(d.copy).id;
    try { await navigator.clipboard.writeText(id); notifyUser('Identifiant copié'); }
    catch { modal('Identifiant ARM', `<div class="proof"><code>${esc(id)}</code></div>`); }
  }
  if (d.isolate != null) {
    const k = geometry.boxes[+d.isolate].b.key, mode = current.mode;
    reset();
    if (mode === 'group') activeGroups.add(k);
    else $(mode).value = k || '(non précisée)';
    redraw();
  }
});
$('export').onclick = () => menu($('menu').hidden);
$('help').onclick = help;
$('explain').onclick = explainVisible;
$('coverage').onclick = $('stamp').onclick = coverage;
$('dismiss').onclick = () => $('modal').close();
$('modal').onclick = e => { if (e.target === $('modal')) $('modal').close(); };
$('close').onclick = hideDrawer;
$('mobile-filters').onclick = openMobile;
$('close-filters').onclick = $('veil').onclick = closeMobile;
$('collapse').onclick = () => document.body.classList.add('fold');
$('expand').onclick = openMobile;
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { notifyUser('Le navigateur ne permet pas le plein écran ici.'); }
};
$('reset').onclick = $('clear').onclick = () => { reset(); closeMobile(); redraw(); };
$('leave-focus').onclick = () => { focus = ''; hideDrawer(); redraw(); };
$('empty-toggle').onclick = () => {
  showEmpty = !showEmpty;
  if (showEmpty && $('mode').value === 'architecture') $('mode').value = 'group';
  if (!showEmpty) for (const g of blanks) activeGroups.delete(g.key);
  hideDrawer(); redraw();
};
$('network').onclick = () => { network = !network; focus = ''; hideDrawer(); redraw(); };
$('captions').onchange = $('compact').onchange = $('mode').onchange = () => { hideDrawer(); redraw(); };
for (const id of ['family', 'region', 'service', 'role', 'neighbors', 'subnets', 'search']) {
  $(id).addEventListener(id === 'search' ? 'input' : 'change', () => { focus = ''; hideDrawer(); redraw(); });
}
$('fit').onclick = fit;
$('scale').onclick = () => setZoom(1 / zoom);
$('minus').onclick = () => setZoom(1 / 1.23);
$('plus').onclick = () => setZoom(1.23);

const canvas = $('canvas');
function activate(item) {
  const node = item.closest('[data-node]'), edge = item.closest('[data-edge]'), box = item.closest('.group-title');
  if (node) showNode(node.dataset.node);
  else if (edge) showEdge(edge.dataset.edge);
  else if (box) showGroup(+box.closest('[data-box]').dataset.box);
  else hideDrawer();
}
let moved = false;
const pointers = new Map();
const metric = () => {
  const [a, b] = [...pointers.values()];
  return b ? [(a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(a.x - b.x, a.y - b.y)] : [a.x, a.y, 0];
};
canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  if (!pointers.size) moved = false;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
  e.target.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const [x0, y0, r0] = metric();
  p.x = e.clientX; p.y = e.clientY;
  if (Math.hypot(p.x - p.startX, p.y - p.startY) < 4 && !moved && pointers.size === 1) return;
  moved = true; lastFit = false;
  canvas.classList.add('panning');
  const [x, y, r] = metric();
  tx += x - x0; ty += y - y0;
  if (r && r0) {
    const b = canvas.getBoundingClientRect();
    setZoom(r / r0, x - b.x, y - b.y);
  } else transform();
});
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, e => {
  pointers.delete(e.pointerId);
  if (!pointers.size) canvas.classList.remove('panning');
});
canvas.addEventListener('click', e => { if (!moved) activate(e.target); });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const b = canvas.getBoundingClientRect();
  setZoom(Math.exp(-Math.sign(e.deltaY) * Math.min(.24, Math.abs(e.deltaY) * (e.deltaMode ? .08 : .0025))), e.clientX - b.x, e.clientY - b.y);
}, { passive: false });
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || $('modal').open) return;
  if (e.key === 'Escape') {
    if (!$('menu').hidden) menu(false);
    else if (document.body.classList.contains('mobile-open')) closeMobile();
    else if (!$('details').hidden) hideDrawer();
    else if (focus) { focus = ''; hideDrawer(); redraw(); }
    return;
  }
  if (e.target.matches('input, select')) {
    if (e.target === $('search') && e.key === 'Enter') closeMobile();
    return;
  }
  if (e.key === '/') { e.preventDefault(); openMobile(); $('search').focus(); }
  if (e.key === 'f' || e.key === 'F') fit();
  if (['+', '=', '-'].includes(e.key)) setZoom(e.key === '-' ? 1/1.23 : 1.23);
  if (['Enter', ' '].includes(e.key) && e.target.closest('.node,.edge,.group-title')) {
    e.preventDefault();
    activate(e.target);
    $('close').focus();
  }
});
new ResizeObserver(() => { if (lastFit) fit(); }).observe($('content'));
window.addEventListener('resize', () => { if (window.innerWidth > 940) closeMobile(); if (lastFit) fit(); });
redraw();
