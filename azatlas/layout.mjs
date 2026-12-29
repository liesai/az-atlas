// Pure geometry shared by the offline HTML, static SVG and diagrams.net exports.
export const families = {
  network: 'Réseau', compute: 'Calcul et conteneurs', apps: 'Applications et API',
  data: 'Données et stockage', identity: 'Sécurité et identités', ops: 'Supervision',
  ai: 'IA et apprentissage', other: 'Autres services',
};
export const kinds = {
  contain: { name: 'Hiérarchie', color: '#657998', dash: '5 4' },
  network: { name: 'Réseau', color: '#0875d1' },
  service: { name: 'Dépendance', color: '#5062d8' },
  identity: { name: 'Identité et clés', color: '#9455c8' },
  monitor: { name: 'Supervision', color: '#008676', dash: '7 3' },
  dns: { name: 'Cible DNS', color: '#ad5b13', dash: '3 4' },
};
export const palette = [
  ['#2867c6', '#f0f6ff', '#c5d9f7'], ['#087f7b', '#eaf9f6', '#b9e2db'],
  ['#7652bd', '#f5f2ff', '#ddd2f5'], ['#b4631c', '#fff7ec', '#f1d8b4'],
  ['#ac4877', '#fff2f7', '#f0ccde'], ['#476380', '#eef3f9', '#c5d6e7'],
];
export function locations(name) {
  const common = {
    canadacentral: 'Canada Centre', canadaeast: 'Canada Est', eastus: 'USA Est', eastus2: 'USA Est 2',
    unitedstates: 'États-Unis', westus: 'USA Ouest', westus2: 'USA Ouest 2', centralus: 'USA Centre',
    francecentral: 'France Centre', francesouth: 'France Sud', westeurope: 'Europe Ouest',
    northeurope: 'Europe Nord', uksouth: 'Royaume-Uni Sud', global: 'Global',
  };
  return Object.hasOwn(common, name) ? common[name] : name || 'Non précisée';
}

export function makeView(model, opts = {}) {
  const { mode = 'group', nodes = model.nodes, links = model.links, showEmpty = true, allowedGroups } = opts;
  const buckets = new Map();
  if (mode === 'group') {
    const populated = new Set(model.nodes.map(n => n.group));
    let main = 0, empty = populated.size;
    for (const g of model.groups) {
      const color = palette[(populated.has(g.key) ? main++ : empty++) % palette.length];
      if (allowedGroups && !allowedGroups.has(g.key)) continue;
      buckets.set(g.key, { key: g.key, title: g.name, location: g.location, color, nodes: [], links: [] });
    }
  }
  const membership = new Map();
  for (const n of nodes) {
    const key = mode === 'group' ? n.group : mode === 'family' ? n.family : n.location;
    if (!buckets.has(key)) buckets.set(key, { key, title: mode === 'family' ? families[key] : locations(key), nodes: [], links: [] });
    buckets.get(key).nodes.push(n);
    membership.set(n.key, key);
  }
  const edges = [];
  for (const e of links) {
    if (!membership.has(e.from) || !membership.has(e.to)) continue;
    edges.push(e);
    if (membership.get(e.from) === membership.get(e.to)) buckets.get(membership.get(e.from)).links.push(e);
  }
  const groups = [...buckets.values()].filter(b => b.nodes.length || showEmpty);
  groups.forEach((b, i) => { b.color ??= palette[i % palette.length]; });
  return { groups, edges, mode };
}

const W = 246, H = 82, DX = 302, DY = 110, GAP = 24, HEAD = 50, PAD = 16;
const midX = r => r.x + r.w / 2;
const midY = r => r.y + r.h / 2;
const distance = (a, b) => Math.abs(midX(a) - midX(b)) + Math.abs(midY(a) - midY(b));

function sizeOf(b, columns, variant) {
  const n = b.nodes.length;
  let cols = Math.ceil(Math.sqrt(Math.max(n, 1) / 1.4));
  if (n > 3 && n < 7) cols = 2;
  if (n > 1 && n <= 3) cols = n === 3 && !b.links.length && variant === 2 ? 3 : 2;
  if (variant === 1 && n > 3 && !b.links.length) cols = Math.ceil(Math.sqrt(n));
  if (variant === 2 && n > 4 && !b.links.length) cols = Math.min(columns, n);
  if (variant === 3 && n > 8) cols = Math.ceil(Math.sqrt(n / 2));
  if (variant === 4 && n > 5) cols = Math.ceil(Math.sqrt(n * 1.5));
  cols = Math.max(1, Math.min(cols, columns));
  const rows = Math.ceil(n / cols);
  return { b, cols, rows, w: cols * DX - GAP, h: n ? HEAD + rows * DY - (DY - H) + PAD : 84 };
}

function pack(view, ratio) {
  const count = view.groups.reduce((sum, b) => sum + Math.max(b.nodes.length, 1), 0);
  const limit = Math.min(count, Math.ceil(2.2 * Math.sqrt(count * ratio * DY / DX)) + 2);
  let best;
  for (let cols = 1; cols <= limit; cols++) {
    for (let variant = 0; variant < 5; variant++) {
      const rectangles = view.groups.map(b => sizeOf(b, cols, variant));
      rectangles.sort((a, b) => b.h - a.h || b.w - a.w || b.b.links.length - a.b.links.length);
      const heights = Array(cols).fill(0);
      let width = 0;
      for (const r of rectangles) {
        let y = Infinity, col = 0;
        for (let x = 0; x <= cols - r.cols; x++) {
          let top = 0;
          for (let j = x; j < x + r.cols; j++) top = Math.max(top, heights[j]);
          if (top < y) { y = top; col = x; }
        }
        r.x = col * DX;
        r.y = y;
        width = Math.max(width, r.x + r.w);
        heights.fill(y + r.h + GAP, col, col + r.cols);
      }
      const height = Math.max(...heights) - GAP;
      const score = Math.max(width / ratio, height) + 0.14 * Math.min(width / ratio, height);
      if (!best || score < best.score) best = { rectangles, width, height, score };
    }
  }
  return best;
}

function place(box) {
  const { b, cols } = box, points = [];
  const add = (n, col, row) => points.push({ n, x: box.x + PAD + col * DX, y: box.y + HEAD + row * DY, w: W, h: H });
  // A two-column parent → children arrangement is particularly legible for VNets and SQL.
  if (cols === 2 && b.links.length && b.links.every(e => e.kind === 'contain')) {
    const nodes = new Map(b.nodes.map(n => [n.key, n]));
    const family = new Map(), children = new Set();
    for (const edge of b.links) {
      if (!family.has(edge.from)) family.set(edge.from, []);
      family.get(edge.from).push(nodes.get(edge.to));
      children.add(edge.to);
    }
    if (children.size <= box.rows && ![...family.keys()].some(k => children.has(k))) {
      const extra = b.nodes.filter(n => !children.has(n.key) && !family.has(n.key));
      let y = 0;
      for (const [key, kids] of family) {
        const row = extra.length ? 0 : (kids.length - 1) / 2;
        add(nodes.get(key), 0, y + row);
        for (const [i, n] of kids.entries()) {
          add(n, 1, y + i);
          if (i && extra.length) add(extra.shift(), 0, y + i);
        }
        y += kids.length;
      }
      extra.forEach((n, i) => add(n, i % cols, y + Math.floor(i / cols)));
      return points;
    }
  }
  b.nodes.forEach((n, i) => add(n, i % cols, Math.floor(i / cols)));
  return points;
}

function optimize(groups, positions, edges) {
  const incident = new Map([...positions.keys()].map(k => [k, []]));
  for (const e of edges) {
    incident.get(e.from).push(e);
    incident.get(e.to).push(e);
  }
  const cost = e => {
    const a = positions.get(e.from), b = positions.get(e.to);
    const turn = a.x !== b.x && a.y !== b.y;
    return distance(a, b) + (turn ? 115 : 0) + (e.kind === 'contain' && a.x >= b.x ? 120 : 0);
  };
  for (let pass = 0; pass < 3; pass++) {
    for (const box of groups) {
      const ps = box.points;
      if (ps.length > 60 || (box.b.links.length && box.b.links.every(e => e.kind === 'contain'))) continue;
      for (let i = 0; i < ps.length; i++) for (let j = 0; j < i; j++) {
        const a = ps[i], b = ps[j], relevant = [...incident.get(a.n.key), ...incident.get(b.n.key)];
        if (!relevant.length) continue;
        const before = relevant.reduce((s, e) => s + cost(e), 0);
        positions.set(a.n.key, b);
        positions.set(b.n.key, a);
        if (relevant.reduce((s, e) => s + cost(e), 0) < before) [a.n, b.n] = [b.n, a.n];
        else { positions.set(a.n.key, a); positions.set(b.n.key, b); }
      }
    }
  }
}

function simplify(points) {
  const result = [];
  for (const p of points) {
    const [x, y] = p, a = result.at(-2), b = result.at(-1);
    if (b && b[0] === x && b[1] === y) continue;
    if (a && ((a[0] === b[0] && x === b[0]) || (a[1] === b[1] && y === b[1]))) result.pop();
    result.push(p);
  }
  return result;
}

// A sparse orthogonal grid: reserve the header and every node as obstacles.
// A* also penalizes turns and congested tracks. Edge endpoints stay on card borders.
export function router(boxes, positions, edges, architecture = false) {
  const side = architecture ? 14 : (DX - W) / 2;
  const degree = new Map();
  for (const e of edges) {
    for (const k of [e.from, e.to]) degree.set(k, 1 + (degree.get(k) || 0));
  }
  const dense = positions.size < 450 && edges.some(e => e.kind !== 'contain');
  const offsets = r => dense && degree.get(r.n.key) > 1 ? [0, -13, 13] : [0];
  const xs = new Set(), ys = new Set(), obstacles = [];
  const iconPort = r => architecture && !r.header && r.role !== 'subnet' && r.role !== 'fabric';
  const terminalY = r => iconPort(r) ? r.y + 28 : midY(r);
  if (architecture) {
    for (const b of architecture.frames) {
      xs.add(b.x - 10); xs.add(b.x + b.w + 10);
      ys.add(b.y - 10); ys.add(b.y + b.h + 10);
    }
    for (const b of architecture.ribbons) {
      xs.add(b.x + 17); ys.add(b.y + 18);
      obstacles.push({x:b.x+5, y:b.y+6, w:Math.min(140, b.w-10), h:20});
    }
  }
  for (const b of boxes) {
    xs.add(b.x - GAP / 2); xs.add(b.x + b.w + GAP / 2);
    ys.add(b.y - GAP / 2); ys.add(b.y + b.h + GAP / 2);
    // Without a row inside the obstacle two neighboring grid rows can jump over a title.
    ys.add(b.y + 22);
    obstacles.push({ x: b.x + 2, y: b.y + 1, w: b.w - 4, h: b.points.length ? HEAD - 15 : b.h - 2 });
  }
  for (const r of positions.values()) {
    xs.add(midX(r)); xs.add(r.x - side); xs.add(r.x + r.w + side);
    ys.add(terminalY(r)); ys.add(r.y - 9); ys.add(r.y + r.h + 10);
    if (dense) {
      for (const d of [-7, 7]) {
        xs.add(r.x - side + d); xs.add(r.x + r.w + side + d);
      }
      for (const d of offsets(r)) { xs.add(midX(r) + 2 * d); ys.add(terminalY(r) + d); }
    }
    obstacles.push(r);
  }
  const X = [...xs].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b);
  const width = X.length, size = width * Y.length;
  const xi = new Map(X.map((x, i) => [x, i])), yi = new Map(Y.map((y, i) => [y, i]));
  const closed = new Uint8Array(size);
  function lowerBound(array, val) {
    let lo = 0, hi = array.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (array[mid] < val) lo = mid + 1; else hi = mid;
    }
    return lo;
  }
  for (const ob of obstacles) {
    const start = lowerBound(X, ob.x - 3), stop = lowerBound(X, ob.x + ob.w + 4);
    for (let j = lowerBound(Y, ob.y - 3); j < Y.length && Y[j] <= ob.y + ob.h + 3; j++) {
      closed.fill(1, j * width + start, j * width + stop);
    }
  }
  const zones = architecture && new Uint32Array(size);
  const zonesByKey = new Map();
  if (architecture) {
    architecture.frames.forEach((rect,i) => {
      zonesByKey.set(rect.n.key, i+1);
      const lo = lowerBound(X, rect.x-2), hi = lowerBound(X, rect.x+rect.w+3);
      for (let j = lowerBound(Y, rect.y-2); j < Y.length && Y[j] <= rect.y+rect.h+2; j++) {
        zones.fill(i+1,j*width+lo,j*width+hi);
      }
    });
  }
  const portsTaken = new Set();
  const used = new Uint16Array(size * 2);
  const prev = new Int32Array(size * 2), best = new Float64Array(size * 2);
  const touched = [];
  best.fill(Infinity);
  function ports(r) {
    const x = midX(r), y = terminalY(r);
    const inner = iconPort(r) ? (r.w / 2 - 28) : 0;
    return offsets(r).flatMap(d => [
      [r.x - side, y + d, 0, r.x + inner, y + d],
      [r.x + r.w + side, y + d, 0, r.x + r.w - inner, y + d],
      [x + 2 * d, r.y - 9, 1, x + 2 * d, r.y],
      [x + 2 * d, r.y + r.h + 10, 1, x + 2 * d, r.y + r.h],
    ].map(([a, b, dir, sx, sy]) => {
      const cell = yi.get(b) * width + xi.get(a);
      return { cell, dir, x: sx, y: sy,
        cost: Math.abs(a - sx) + Math.abs(b - sy) - (!dir ? inner : 0) + (d ? 15 : 0) + (architecture && portsTaken.has(sx + ":" + sy) ? 180 : 0) + (dense ? used[cell * 2 + dir] * 24 : 0) };
    }));
  }
  function push(heap, item) {
    let i = heap.length;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= item.f) break;
      heap[i] = heap[p]; i = p;
    }
    heap[i] = item;
  }
  function pop(heap) {
    const first = heap[0], last = heap.pop();
    if (!heap.length) return first;
    let i = 0;
    while (i * 2 + 1 < heap.length) {
      let next = i * 2 + 1;
      if (next + 1 < heap.length && heap[next + 1].f < heap[next].f) next++;
      if (heap[next].f >= last.f) break;
      heap[i] = heap[next]; i = next;
    }
    heap[i] = last;
    return first;
  }
  const point = k => [X[k % width], Y[Math.floor(k / width)]];
  return function route(edge) {
    const a = positions.get(edge.from), b = positions.get(edge.to);
    const start = ports(a), ends = ports(b);
    const allowed = new Set([0]);
    if (architecture) for (const key of [edge.from, edge.to]) {
      for (let k=key; k; k=positions.get(k)?.parent) {
        if (zonesByKey.has(k)) allowed.add(zonesByKey.get(k));
      }
    }
    const heap = [];
    while (touched.length) best[touched.pop()] = Infinity;
    let dest = -1, endAt, score = Infinity;
    function visit(cell, dir, dist, parent) {
      const state = cell * 2 + dir;
      if (closed[cell] || dist >= best[state]) return;
      const [x, y] = point(cell);
      const f = dist + Math.max(0, Math.abs(x - midX(b)) - b.w / 2) + Math.max(0, Math.abs(y - midY(b)) - b.h / 2);
      if (f >= score) return;
      best[state] = dist; prev[state] = parent; touched.push(state);
      push(heap, { f, state, dist });
    }
    start.forEach((p, i) => visit(p.cell, p.dir, p.cost, -i - 1));
    while (heap.length) {
      const { f, state, dist } = pop(heap);
      if (f >= score) break;
      if (dist > best[state]) continue;
      const cell = state >> 1, dir = state & 1, x = cell % width, y = Math.floor(cell / width);
      for (const end of ends) {
        if (cell !== end.cell) continue;
        const final = dist + end.cost + (end.dir === dir ? 0 : 22);
        if (final < score) { score = final; dest = state; endAt = [end.x, end.y]; }
      }
      for (const step of [1, -1, width, -width]) {
        const nd = Math.abs(step) === 1 ? 0 : 1, next = cell + step;
        if (next < 0 || next >= size || (!nd && ((x === 0 && step < 0) || (x === width - 1 && step > 0)))) continue;
        const len = nd ? Math.abs(Y[Math.floor(next / width)] - Y[y]) : Math.abs(X[next % width] - X[x]);
        const penalty = used[next * 2 + nd] * Math.min(40, len * 1.5) + used[next * 2 + 1 - nd] * 5;
        const through = zones && !allowed.has(zones[next]) ? len * 4 + 22 : 0;
        visit(next, nd, dist + len + (dir === nd ? 0 : 26) + penalty + through, state);
      }
    }
    if (dest < 0) {
      // This can only occur on a degenerate grid. Stay on column tracks.
      const left = a.x < b.x;
      const ax = a.x + (left ? a.w : 0), bx = b.x + (left ? 0 : b.w);
      const lane = ax + (left ? side : -side);
      return simplify([[ax, midY(a)], [lane, midY(a)], [lane, midY(b)], [bx, midY(b)]]);
    }
    const points = [endAt];
    while (dest >= 0) {
      used[dest]++;
      points.push(point(dest >> 1));
      dest = prev[dest];
    }
    const origin = start[-dest - 1];
    points.push([origin.x, origin.y]);
    if (architecture) { portsTaken.add(origin.x + ':' + origin.y); portsTaken.add(endAt.join(':')); }
    return simplify(points.reverse());
  };
}

export function diagram(view, ratio = 1.64) {
  if (!view.groups.length) return { boxes: [], paths: [], width: 650, height: 170, points: [] };
  const { rectangles: boxes, width, height } = pack(view, Math.min(2.6, Math.max(0.5, ratio)));
  const positions = new Map();
  for (const box of boxes) {
    box.points = place(box);
    for (const p of box.points) positions.set(p.n.key, p);
  }
  optimize(boxes, positions, view.edges);
  const route = router(boxes, positions, view.edges);
  const sorted = [...view.edges].sort((a, b) =>
    distance(positions.get(a.from), positions.get(a.to)) - distance(positions.get(b.from), positions.get(b.to)));
  const paths = sorted.map(edge => ({ edge, points: route(edge) }));
  return { boxes, paths, width, height, points: [...positions.values()] };
}

// Only the current selection is folded. Inventory, evidence, and CSV stay at resource level.
export function summarize(view, level, subscription) {
  if (level !== 'groups' && level !== 'services') return view;
  const byGroup = level === 'groups';
  const membership = new Map(), clusters = new Map(), original = new Map(), shown = [];
  const all = { key: 'sub', title: subscription, color: palette[0], nodes: [], links: [] };
  if (byGroup && view.groups.length) shown.push(all);
  for (const group of view.groups) {
    const members = new Map(), box = byGroup ? all : { ...group, nodes: [], links: [] };
    if (!byGroup) shown.push(box);
    if (byGroup) members.set(group.key, group.nodes);
    else {
      for (const n of group.nodes) {
        const key = n.type.toLowerCase() + '|' + n.service;
        if (!members.has(key)) members.set(key, []);
        members.get(key).push(n);
      }
    }
    for (const nodes of members.values()) {
      if (!byGroup && nodes.length === 1) {
        const [n] = nodes;
        box.nodes.push(n);
        membership.set(n.key, n.key);
        original.set(n.key, box);
        continue;
      }
      const key = 'c' + (clusters.size + 1);
      const services = new Set(nodes.map(n => n.service));
      const regions = new Set(nodes.map(n => n.location));
      const region = regions.size === 1 ? locations(nodes[0].location) : regions.size + ' régions';
      const n = {
        key, group: group.key, icon: byGroup ? '10007' : nodes[0].icon, members: nodes,
        name: byGroup ? group.title : nodes[0].service,
        service: nodes.length + (nodes.length > 1 ? ' éléments' : ' élément') + (byGroup ? ' · ' + services.size + (services.size > 1 ? ' services' : ' service') : ''),
        info: {}, summary: nodes.length ? region : 'Aucune ressource visible',
        location: nodes.length === 1 ? nodes[0].location : '', grouped: byGroup,
      };
      clusters.set(key, n);
      box.nodes.push(n);
      for (const entry of nodes) membership.set(entry.key, key);
      original.set(key, box);
    }
  }
  const buckets = new Map();
  for (const e of view.edges) {
    const from = membership.get(e.from), to = membership.get(e.to);
    if (from === to) continue;
    const k = [from, to, e.kind].join('|');
    if (!buckets.has(k)) buckets.set(k, { from, to, kind: e.kind, items: [] });
    buckets.get(k).items.push(e);
  }
  const edges = [], combined = new Map();
  for (const bucket of buckets.values()) {
    const { from, to, items, kind } = bucket;
    let edge = items[0];
    if (items.length !== 1 || from !== edge.from || to !== edge.to) {
      const key = 'a' + (combined.size + 1);
      edge = { key, from, to, kind, items, label: items.length === 1 ? edge.label : items.length + ' liens · ' + kinds[kind].name };
      combined.set(key, edge);
    }
    edges.push(edge);
    if (original.get(from) === original.get(to)) original.get(from).links.push(edge);
  }
  return { groups: shown, edges, mode: level, clusters, combined };
}
