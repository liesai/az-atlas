import { kinds, locations, families } from './layout.mjs';

import { esc, plural, when, estimate, compact, cornerPath } from './text.mjs';
import { architectureArt, architectureDrawio, architectureMermaid } from './architecture-art.mjs';

function nodeLabel(n) {
  return n.summary || n.info['Préfixe'] || n.info['Espace d’adressage'] || locations(n.location);
}

function nameText(name, max) {
  const label = (s, y, font) => `<text x="60" y="${y}" font-size="${font}" font-weight="650" fill="#142641">${esc(s)}</text>`;
  if (estimate(name, 14) <= max) return label(name, 26, 14);
  if (estimate(name, 12.8) <= max) return label(name, 26, 12.8);
  const chars = Array.from(name);
  let split = 1, best = Infinity;
  for (let i = 1; i < Math.min(chars.length, 45); i++) {
    const left = chars.slice(0, i).join(''), right = chars.slice(i).join('');
    const width = estimate(left, 12.8);
    if (width > max) break;
    const score = Math.max(width, estimate(right, 12.8)) + (/[-._/ ]$/.test(left) ? 0 : 32);
    if (score < best) { split = i; best = score; }
  }
  return label(chars.slice(0, split).join(''), 18, 12.8) + label(compact(chars.slice(split).join(''), max, 12.8), 33, 12.8);
}

function card({ n, x, y, w, h }) {
  const max = w - 73;
  const extra = estimate(n.name, 12.8) > max ? 5 : 0;
  return `<g class="node" data-node="${n.key}" transform="translate(${x} ${y})" tabindex="0" role="button" aria-label="${esc(n.name)} · ${esc(n.service)}">
    <title>${esc(n.name)} · ${esc(n.service)} · ${esc(n.members ? nodeLabel(n) : locations(n.location))}</title>
    <rect fill="#1f4170" opacity=".05" rx="10" y="2" width="${w}" height="${h}"/>
    <rect class="frame" fill="#fff" stroke="#d3deeb" stroke-width="1.1" rx="10" width="${w}" height="${h}"/>
    <use href="#az-${n.icon}" x="14" y="24"/>
    ${nameText(n.name, max)}
    <text x="60" y="${46 + extra}" font-size="12.7" fill="#445874">${esc(compact(n.service, max, 12.7))}</text>
    <text x="60" y="${64 + extra}" font-size="11.8" fill="#61768f">${esc(compact(nodeLabel(n), max, 11.8))}</text>
  </g>`;
}

function frame(box, i, mode) {
  const { b, x, y, w, h } = box;
  const [fg, bg, stroke] = b.color;
  const size = b.nodes.length, badge = Math.max(28, 15 + String(size).length * 9);
  return `<g class="box" data-box="${i}" transform="translate(${x} ${y})">
    <rect rx="15" width="${w}" height="${h}" fill="${bg}" stroke="${stroke}" stroke-width="1.3"/>
    <g class="group-title" role="button" tabindex="0" aria-label="${esc(b.title)}">
      <title>${esc(b.title)} · ${plural(size, 'élément')}</title>
      <rect width="${w}" height="44" fill="transparent"/>
      <g transform="translate(16 15)" fill="none" stroke="${fg}" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round">
        ${['group', 'services'].includes(mode) ? '<path d="M2 17V4a1.5 1.5 0 0 1 1.5-1.5h5l2.2 2.7H18A1.7 1.7 0 0 1 19.7 7v9A1.5 1.5 0 0 1 18 17.5H3.3z"/><path d="M2 8.5h17"/>' : mode === 'region' ? '<path d="M10 19S3 12 3 8a7 7 0 0 1 14 0c0 4-7 11-7 11z"/><circle cx="10" cy="8" r="2.5"/>' : '<path d="M1 6l9-4 9 4-9 4zM1 10l9 4 9-4M1 14l9 4 9-4"/>'}
      </g>
      <text x="45" y="30.5" font-weight="650" fill="${fg}" font-size="15">${esc(compact(b.title, w - badge - 75, 15))}</text>
      <rect x="${w - badge - 16}" y="14" width="${badge}" height="22" rx="7" fill="${fg}" fill-opacity=".1"/>
      <text x="${w - badge / 2 - 16}" y="29.3" text-anchor="middle" fill="${fg}" font-size="12.5" font-weight="650">${size}</text>
    </g>
    ${size ? '' : `<text x="17" y="62" fill="#61768f" font-size="13">Aucune ressource visible</text>`}
  </g>`;
}

export function art(d, icons, mode) {
  const size = d.architecture ? 44 : 34;
  const defs = [...new Set(d.points.map(p => p.n.icon))].map(icon =>
    `<image id="az-${icon}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet" href="data:image/svg+xml;base64,${icons[icon]}"/>`).join('');
  const markers = Object.entries(kinds).map(([key, k]) =>
    `<marker id="end-${key}" markerWidth="9" markerHeight="9" refX="8.8" refY="4.5" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L9 4.5L0 9L2.2 4.5Z" fill="${k.color}"/></marker>`).join('');
  if (d.architecture) return `<defs>${defs}${markers}</defs>${architectureArt(d)}`;
  const index = new Map(d.points.map(p => [p.n.key, p.n.name]));
  const edges = d.paths.map(({ edge, points }) => {
    const k = kinds[edge.kind], path = cornerPath(points);
    const label = esc(`${index.get(edge.from)} → ${index.get(edge.to)} · ${edge.label}`);
    return `<g class="edge" data-edge="${edge.key}" tabindex="0" role="button" aria-label="${label}">
      <title>${label}</title>
      <path d="${path}" fill="none" stroke="transparent" stroke-width="12"/>
      <path class="wire" d="${path}" fill="none" stroke="${k.color}" stroke-width="2" ${k.dash ? `stroke-dasharray="${k.dash}"` : ''} marker-end="url(#end-${edge.kind})"/>
    </g>`;
  });
  return `<defs>${defs}${markers}</defs><g font-family="Inter, Segoe UI, Arial, sans-serif">
    ${d.boxes.map((box, i) => frame(box, i, mode)).join('')}
    ${edges.join('')}
    ${d.points.map(card).join('')}
  </g>`;
}

export function svgFile(model, d, icons, mode = 'group') {
  const listing = Object.entries(kinds).filter(([key]) => d.paths.some(p => p.edge.kind === key));
  const width = Math.max(860, d.width + 80), height = d.height + 206;
  const sub = model.subscription.name;
  const members = d.points.flatMap(p => p.n.members || [p.n]);
  const count = members.filter(n => !n.embedded).length, subs = members.length - count;
  const embeddedLinks = d.architecture && d.semantic.inside.size ? [plural(d.semantic.inside.size, 'imbrication')] : [];
  const ctx = [plural(count, 'ressource'), ...(subs ? [plural(subs, 'sous-réseau intégré', 'sous-réseaux intégrés')] : []), ...embeddedLinks, mode === 'groups' ? plural(d.paths.length, 'lien intergroupe') : plural(d.paths.length, d.architecture ? 'flèche' : 'lien')].join('   ·   ');
  let left = 40;
  const legend = listing.map(([, k]) => {
    const x = left; left += 60 + estimate(k.name, 13);
    return `<g transform="translate(${x} ${height - 54})"><path d="M0 0h26" fill="none" stroke="${k.color}" stroke-width="2" ${k.dash ? `stroke-dasharray="${k.dash}"` : ''}/><text x="34" y="4" fill="#3d5370" font-size="13">${k.name}</text></g>`;
  }).join('');
  const title = 'Architecture Azure · ' + sub;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Inter, Segoe UI, Arial, sans-serif">
    <title>${esc(title)}</title><rect width="100%" height="100%" fill="#fff"/>
    <text x="40" y="47" font-size="25" font-weight="700" fill="#172c4a">${esc(compact(title, width - 80, 25))}</text>
    <text x="40" y="76" font-size="14" fill="#45607e">${esc(ctx)}</text>
    <g transform="translate(${(width - d.width) / 2} 110)">${art(d, icons, mode)}</g>
    ${legend}
    <text x="40" y="${height - 23}" font-size="12" fill="#56708e">${esc(model.coverage.source)} · ${esc(when(model))} · Relations de configuration, sans mesure du trafic.</text>
  </svg>`;
}

export function drawioFile(model, d, icons) {
  if (d.architecture) return architectureDrawio(model, d, icons);
  const cells = ['<mxCell id="0"/><mxCell id="1" parent="0"/>'];
  const origin = 32;
  for (const [i, b] of d.boxes.entries()) {
    const [fg, bg, stroke] = b.b.color;
    cells.push(`<mxCell id="box-${i}" parent="1" vertex="1" value="${esc(b.b.title)}" style="rounded=1;arcSize=6;container=1;collapsible=0;fillColor=${bg};strokeColor=${stroke};fontStyle=1;fontColor=${fg};fontSize=14;align=left;verticalAlign=top;spacingLeft=13;spacingTop=12;">
      <mxGeometry x="${b.x + origin}" y="${b.y + origin}" width="${b.w}" height="${b.h}" as="geometry"/></mxCell>`);
    for (const p of b.points) {
      const { n } = p;
      const label = esc(`<b>${esc(n.name)}</b><br>${esc(n.service)}<br>${esc(nodeLabel(n))}`);
      cells.push(`<mxCell id="${n.key}" parent="box-${i}" vertex="1" value="${label}" style="shape=label;rounded=1;arcSize=18;whiteSpace=wrap;html=1;imageWidth=32;imageHeight=32;imageAlign=left;imageVerticalAlign=middle;spacingLeft=51;spacingRight=6;spacing=6;fillColor=#ffffff;strokeColor=#cbd8ea;fontColor=#1e3450;align=left;fontSize=12;image=data:image/svg+xml,${icons[n.icon]};">
        <mxGeometry x="${p.x - b.x}" y="${p.y - b.y}" width="${p.w}" height="${p.h}" as="geometry"/></mxCell>`);
    }
  }
  const rects = new Map(d.points.map(p => [p.n.key, p]));
  function port(pos, key, prefix) {
    const p = rects.get(key);
    return `${prefix}X=${(pos[0] - p.x) / p.w};${prefix}Y=${(pos[1] - p.y) / p.h};`;
  }
  for (const { edge, points } of d.paths) {
    const k = kinds[edge.kind];
    const waypoints = points.slice(1, -1).map(([x, y]) => `<mxPoint x="${x + origin}" y="${y + origin}"/>`).join('');
    const ports = port(points[0], edge.from, 'exit') + port(points.at(-1), edge.to, 'entry');
    cells.push(`<object id="${edge.key}" label="" tooltip="${esc(edge.label)}" relation="${esc(edge.label)}"><mxCell parent="1" source="${edge.from}" target="${edge.to}" edge="1" style="rounded=1;endArrow=block;endFill=1;strokeWidth=2;strokeColor=${k.color};dashed=${k.dash ? 1 : 0};${ports}"><mxGeometry relative="1" as="geometry">${waypoints ? `<Array as="points">${waypoints}</Array>` : ''}</mxGeometry></mxCell></object>`);
  }
  return `<mxfile host="Atlas" version="1.0"><diagram id="atlas" name="${esc(model.subscription.name)}"><mxGraphModel grid="1" page="0" pageWidth="${d.width + 64}" pageHeight="${d.height + 64}"><root>${cells.join('\n')}</root></mxGraphModel></diagram></mxfile>`;
}

function csv(rows) {
  const escapeCell = value => {
    const s = String(value ?? '').replace(/[\r\n]+/g, ' ');
    return '"' + (/^\s*[=+\-@]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
  };
  return '\uFEFF' + rows.map(row => row.map(escapeCell).join(',')).join('\r\n') + '\r\n';
}

export function inventoryCSV(model, nodes = model.nodes) {
  const groups = new Map(model.groups.map(g => [g.key, g.name]));
  return csv([['Groupe', 'Nom', 'Service', 'Rôle architectural', 'Catégorie', 'Type ARM', 'Région', 'Origine', 'SKU', 'État', 'Préfixes', 'Accès réseau public', 'Identifiant ARM'],
    ...nodes.map(n => [groups.get(n.group), n.name, n.service, n.architecture?.label, families[n.family], n.type, n.location,
      n.embedded ? 'Sous-réseau intégré' : 'Ressource', n.info.SKU, n.info['État'], n.info['Préfixe'] || n.info['Espace d’adressage'], n.info['Accès réseau public'], n.id])]);
}

export function linksCSV(model, links = model.links, unresolved = model.unresolved) {
  const lookup = new Map(model.nodes.map(n => [n.key, n])), groups = new Map(model.groups.map(g => [g.key, g.name]));
  const endpoint = key => {
    const n = lookup.get(key);
    return [n.name, groups.get(n.group), n.id];
  };
  return csv([['Source', 'Groupe source', 'ID source', 'Relation', 'Cible', 'Groupe cible', 'ID cible', 'Origine', 'Résolution'],
    ...links.map(e => [...endpoint(e.from), e.label, ...endpoint(e.to), e.evidence.map(v => lookup.get(v.node).name + ' / ' + v.path + (v.via ? ' → ' + v.via : '')).join(' | '), 'Inventoriée']),
    ...unresolved.map(r => [...endpoint(r.from), 'Référence', '', '', r.id, r.evidence.join(' | '), r.reason])]);
}

export function mermaidFile(view) {
  if (view.semantic) return architectureMermaid(view);
  const label = s => s.replace(/[^\p{Letter}\p{Number} ._/-]/gu, c => '#' + c.codePointAt(0) + ';');
  const lines = ['flowchart LR'];
  view.groups.forEach((b, i) => {
    if (!b.nodes.length) return;
    lines.push(`  subgraph group${i}["${label(b.title)}"]`);
    for (const n of b.nodes) lines.push(`    ${n.key}["${label(n.name)}<br/>${label(n.service)}"]`);
    lines.push('  end');
  });
  for (const e of view.edges) {
    lines.push(`  ${e.from} ${kinds[e.kind].dash ? '-.->' : '-->'}|"${label(e.label)}"| ${e.to}`);
  }
  return lines.join('\n') + '\n';
}
