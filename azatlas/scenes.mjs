import { router } from './layout.mjs';
import { roles } from './semantics.mjs';

// Coordinates are independent of resource names, subscription IDs and group names.
const leafWidth = 174, leafHeight = 102;
const boxArea = a => a.w * a.h;
const sumSize = (items, prop, gap) => items.reduce((s, item) => s + item[prop], 0) + gap * Math.max(0, items.length - 1);
const maxSize = (items, prop) => items.reduce((max, item) => Math.max(max, item[prop]), 0);

// Try shelves of different widths, without stretching short items to fill a row.
function shelves(items, ratio, dx, dy, limit = Infinity) {
  if (items.length === 1) return { w: items[0].w, h: items[0].h, at: [{ item: items[0], x: 0, y: 0 }] };
  let best;
  const cols = Math.min(items.length, limit, Math.ceil(Math.sqrt(items.length * ratio) * 2.2) + 2);
  for (let c = 1; c <= cols; c++) {
    const rows = [];
    for (let i = 0; i < items.length; i += c) {
      const row = items.slice(i, i + c);
      rows.push({ items: row, w: sumSize(row, 'w', dx), h: maxSize(row, 'h') });
    }
    const w = maxSize(rows, 'w'), h = sumSize(rows, 'h', dy);
    const score = Math.max(w / ratio, h) + 0.10 * Math.min(w / ratio, h);
    if (best && score >= best.score) continue;
    const at = [];
    let y = 0;
    for (const row of rows) {
      let x = Math.round((w - row.w) / 2);
      for (const item of row.items) {
        at.push({ item, x, y: y + Math.round((row.h - item.h) / 2) });
        x += item.w + dx;
      }
      y += row.h + dy;
    }
    best = { w, h, score, at };
  }
  return best || { w: 0, h: 0, at: [] };
}

function shape(n, graph, connected) {
  const role = graph.role.get(n.key);
  const children = graph.children.get(n.key);
  if (!children.length) {
    if (role === 'subnet') return { n, role, w: 208, h: 83, at: [] };
    return { n, role, w: leafWidth, h: leafHeight, at: [] };
  }
  const parts = children.map(child => shape(child, graph, connected));
  const compact = connected && parts.length < 4;
  const area = shelves(parts, compact ? .82 : 2.1, 32, 30, compact ? 1 : Infinity);
  const w = Math.max(role === 'fabric' ? 282 : 228, area.w + 38);
  const header = role === 'fabric' || role === 'subnet' ? 61 : 55;
  return {
    n, role, w, h: header + 22 + area.h + 18, header,
    at: area.at.map(a => ({ item: a.item, x: a.x + Math.round((w - area.w) / 2), y: a.y + header + 22 })),
  };
}

// Connected roots form independent diagrams. Shared monitoring or identity services
// are shown once along the edge of the diagram, without merging unrelated workloads.
function rootGraph(view) {
  const g = view.semantic;
  const peers = new Map(g.roots.map(n => [n.key, new Set()]));
  const priority = new Map(g.roots.map(n => [n.key, roles[g.role.get(n.key)].order]));
  // A network boundary which contains a gateway also carries the ingress role.
  for (const [key,role] of g.role) {
    const root = g.rootOf.get(key);
    if (role === 'ingress') priority.set(root, Math.min(priority.get(root), roles.ingress.order));
  }
  const pairs = [];
  for (const e of view.edges) {
    const a = g.rootOf.get(e.from), b = g.rootOf.get(e.to);
    if (a === b || !a || !b) continue;
    if (e.label === 'Source d’événements') priority.set(a, Math.min(priority.get(a), roles.transport.order - .5));
    if (e.label === 'Destination d’événements') priority.set(b, Math.max(priority.get(b), roles.transport.order + .5));
    peers.get(a).add(b);
    peers.get(b).add(a);
    pairs.push([a, b]);
  }
  const shapes = new Map(g.roots.map(n => [n.key, shape(n, g, !!peers.get(n.key).size)]));
  const supporting = new Set();
  for (const n of g.roots) {
    const role = g.role.get(n.key);
    if (roles[role].support && peers.get(n.key).size && !g.children.get(n.key).length) supporting.add(n.key);
  }
  if (supporting.size < 2 || g.roots.length - supporting.size < 2) supporting.clear();
  const seen = new Set(supporting), linked = [], singles = [];
  for (const n of g.roots) {
    if (seen.has(n.key)) continue;
    const component = [n.key];
    seen.add(n.key);
    for (let i = 0; i < component.length; i++) {
      for (const target of peers.get(component[i])) {
        if (!seen.has(target)) { component.push(target); seen.add(target); }
      }
    }
    if (component.length > 1) linked.push(component);
    else singles.push(shapes.get(n.key));
  }
  return { shapes, peers, pairs, priority, supporting, linked, singles };
}

// Use roles only to order a relationship which actually exists. No edges are
// synthesized between adjacent layers. A stable orientation handles cycles.
function layoutComponent(keys, data, ratio) {
  const { shapes, peers, pairs } = data;
  const score = k => data.priority.get(k);
  const order = new Map(keys.map((k, i) => [k, i]));
  const directed = new Map(keys.map(k => [k, new Set()]));
  for (const [a,b] of pairs) {
    if (!order.has(a) || !order.has(b)) continue;
    if (score(a) < score(b) || (score(a) === score(b) && order.get(a) < order.get(b))) directed.get(a).add(b);
    else directed.get(b).add(a);
  }
  const ranks = new Map(keys.map(k => [k, 0]));
  const sorted = [...keys].sort((a,b) => score(a) - score(b) || order.get(a) - order.get(b));
  for (const key of sorted) for (const next of directed.get(key)) {
    ranks.set(next, Math.max(ranks.get(next), ranks.get(key) + 1));
  }
  const max = [...ranks.values()].reduce((max, r) => Math.max(max, r), 0);
  // Each rank can itself need a grid. Limit the number of grids laid side
  // by side, otherwise a long chain becomes a barely visible horizontal line.
  const columns = Math.max(2, Math.min(max + 1, Math.max(3, Math.ceil(2.3 * ratio))));
  const bins = Array.from({length: columns}, () => []);
  for (const k of keys) bins[Math.floor(ranks.get(k) * columns / (max + 1))].push(k);
  // Reduce crossings by sorting each layer around the barycenter of its neighbors.
  const pos = new Map();
  for (let pass = 0; pass < 5; pass++) {
    for (const bin of pass % 2 ? [...bins].reverse() : bins) {
      const center = k => {
        const known = [...peers.get(k)].filter(n => pos.has(n));
        return known.reduce((s,n) => s + pos.get(n), 0) / (known.length || 1);
      };
      if (bin.length < 200) bin.sort((a,b) => center(a) - center(b));
      bin.forEach((key,i) => pos.set(key, (i + .5) / bin.length));
    }
  }
  const perColumn = Math.max(.33, ratio / columns);
  const stacks = bins.filter(b => b.length).map(bin =>
    shelves(bin.map(k => shapes.get(k)), bin.length > 5 ? perColumn : .58, 72, 56, bin.length > 4 ? Infinity : 1));
  const h = maxSize(stacks, 'h'), w = sumSize(stacks, 'w', 152);
  const at = [];
  let x = 0;
  for (const col of stacks) {
    for (const element of col.at) at.push({ item: element.item, x: element.x + x, y: element.y + Math.round((h - col.h) / 2) });
    x += col.w + 152;
  }
  return { h, w, at };
}

function distribute(items, minWidth, ratio, dx) {
  const enough = Math.max(1, Math.floor((minWidth + dx) / (leafWidth + dx)));
  if (items.length <= enough) {
    const gap = Math.min(118, Math.max(dx, Math.floor((minWidth - items.length * leafWidth) / Math.max(1, items.length - 1))));
    return { w: sumSize(items, 'w', gap), h: maxSize(items,'h'), at: items.map((item, i) => ({ item, x: i * (gap + leafWidth), y: 0 })) };
  }
  return shelves(items, Math.max(ratio * 1.8, 3), dx, 42);
}

export function architectureDiagram(view, ratio = 1.65, labels = true) {
  const graph = view.semantic;
  const data = rootGraph(view), points = [], frames = [], at = [], ribbons = [];
  const { supporting, linked, singles, peers, shapes } = data;
  const fit = Math.min(2.3, Math.max(.65, ratio));
  const hasBand = supporting.size > 0;
  const groups = linked.map(keys => layoutComponent(keys, data, fit));
  // When everything is independent, pack the largest named boundaries first.
  // A component with no connections does not acquire a fictional entry point.
  const detached = [];
  const hasDiagram = linked.length || singles.some(s => s.at.length);
  for (const item of singles) {
    if (hasDiagram && !peers.get(item.n.key).size && !item.at.length) detached.push(item);
    else groups.push({ w: item.w, h: item.h, at: [{ item, x:0, y:0 }] });
  }
  groups.sort((a,b) => {
    if (!linked.length) {
      const rank = unit => roles[unit.at[0].item.role].order;
      return rank(a) - rank(b) || b.h - a.h;
    }
    return b.h - a.h || boxArea(b) - boxArea(a);
  });
  const body = shelves(groups, fit * (detached.length ? 1.55 : hasBand ? 1.28 : 1), 66, 56);
  for (const { item, x, y } of body.at) for (const el of item.at) at.push({ item: el.item, x: x + el.x, y: y + el.y });
  let w = body.w, h = body.h;
  function appendBand(items, name, gap) {
    if (!items.length) return;
    const band = distribute(items, w-38, fit, 52);
    const width = Math.max(w, band.w + 38), delta = Math.round((width - w) / 2);
    at.forEach(p => { p.x += delta; });
    ribbons.forEach(p => { p.x += delta; });
    const top = h + gap;
    for (const el of band.at) at.push({ item: el.item, x: el.x + Math.round((width - band.w) / 2), y: top + 35 + el.y });
    ribbons.push({ x:0, y:top, w:width, h:band.h + 51, name });
    w = width; h = top + band.h + 51;
  }
  const byRole = (a,b) => roles[a.role].order - roles[b.role].order;
  const coreX = new Map(at.map(item => [item.item.n.key, item.x + item.item.w / 2]));
  function barycenter(n) {
    const neighbors = [...peers.get(n.n.key)].filter(k => coreX.has(k));
    if (!neighbors.length) {
      const other = [...peers.get(n.n.key)].flatMap(k => [...peers.get(k)]).filter(k => coreX.has(k));
      return other.reduce((s,k) => s + coreX.get(k),0) / (other.length || 1);
    }
    return neighbors.reduce((s,k) => s + coreX.get(k), 0) / neighbors.length;
  }
  appendBand([...supporting].map(k => shapes.get(k)).sort((a,b) => barycenter(a) - barycenter(b) || byRole(a,b)), 'Services associés', 78);
  appendBand(detached.sort(byRole), 'Sans relation visible dans cette vue', 42);
  function placeItem(item, x, y, parent = null, depth = 0) {
    const { n, role, w, h, header } = item;
    if (header) frames.push({ n, role, x, y, w, h, header, parent, depth });
    points.push({ n, role, x, y, w, h: header || h, parent, depth, header: !!header });
    for (const child of item.at) placeItem(child.item, x + child.x, y + child.y, n.key, depth + 1);
  }
  for (const el of at) placeItem(el.item, el.x, el.y);
  const positions = new Map(points.map(p => [p.n.key, p]));
  const route = router([], positions, view.edges, { frames, ribbons });
  const distance = e => {
    const a = positions.get(e.from), b = positions.get(e.to);
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  };
  const paths = [...view.edges].sort((a,b) => distance(a)-distance(b)).map(edge =>
    ({ edge, points: route(edge), title: graph.titles.get(edge.key) }));
  const d = { architecture: true, points, frames, ribbons, boxes: [], paths, width: w || 660, height: h || 170, semantic: graph };
  if (labels && paths.length < 250) positionLabels(d);
  return d;
}

function positionLabels(d) {
  const blocked = [...d.points.flatMap(p => p.header || p.role === 'subnet' || p.role === 'fabric' ? [p] :
    [{x:p.x+60,y:p.y,w:p.w-120,h:51},{x:p.x,y:p.y+52,w:p.w,h:p.h-52}]), ...d.ribbons.map(b => ({ x:b.x, y:b.y, w:Math.min(b.w,270), h:30 }))];
  const segments = [];
  for (const entry of d.paths) {
    for (let i = 1; i < entry.points.length; i++) {
      const [x,y] = entry.points[i-1], [X,Y] = entry.points[i];
      segments.push({ entry, x:Math.min(x,X), y:Math.min(y,Y), w:Math.abs(x-X), h:Math.abs(y-Y) });
    }
  }
  const overlaps = (a,b) => a.x < b.x+b.w+3 && a.x+a.w+3 > b.x && a.y < b.y+b.h+3 && a.y+a.h+3 > b.y;
  for (const seg of segments.sort((a,b) => b.w+b.h-a.w-a.h)) {
    const { entry } = seg;
    if (entry.label || seg.w + seg.h < 34) continue;
    const short = new Map([['Intégration sortante', 'Sortie VNet'], ['Sous-réseau des nœuds', 'Nœuds AKS'], ['Règle d’accès VNet', 'Règle VNet']]);
    entry.caption = short.get(entry.title) || entry.title;
    const w = 13 + Math.ceil(entry.caption.length * 6.4), h = 19;
    if (seg.w && seg.w < w + 6) continue;
    for (const f of [.5, .4, .6, .3, .7, .2, .8, .12, .88]) {
      const rect = { x:Math.round(seg.x + seg.w*f - w/2), y:Math.round(seg.y + seg.h*f - h/2), w, h };
      if (rect.x < 0 || rect.y < 0 || rect.x+w > d.width || rect.y+h > d.height) continue;
      if (blocked.some(p => overlaps(p,rect))) continue;
      if (segments.some(other => other !== seg && overlaps(rect,other))) continue;
      entry.label = rect;
      blocked.push(rect);
      break;
    }
  }
}
