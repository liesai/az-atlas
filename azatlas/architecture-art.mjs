import { roles } from './semantics.mjs';
import { kinds, locations } from './layout.mjs';
import { esc, compact, estimate, cornerPath } from './text.mjs';

function bounded(s, w, font = 12) {
  const label = String(s || '');
  if (estimate(label, font) <= w) return [label];
  const chars = Array.from(label);
  let index = 1, best = Infinity;
  for (let i = 1; i < Math.min(chars.length, 50); i++) {
    const left = chars.slice(0,i).join(''), width = estimate(left, font);
    if (width > w) break;
    const score = Math.max(width, estimate(chars.slice(i).join(''),font)) + (/[-_/ .]$/.test(left) ? 0 : 26);
    if (score < best) { best = score; index = i; }
  }
  return [chars.slice(0,index).join(''), compact(chars.slice(index).join(''), w, font)];
}

function tint(role) {
  if (role === 'fabric') return ['#f0fafb','#4ca5a4'];
  if (role === 'subnet') return ['#ffffff','#65aaa8'];
  if (role === 'database' || role === 'storage') return ['#f5f6fe','#919cd8'];
  if (role === 'host' || role === 'runtime') return ['#f3f8ff','#80aade'];
  return ['#f6f8fc','#9cb1c9'];
}

function detail(n) {
  return n.summary || n.info['Espace d’adressage'] || n.info['Préfixe'] || n.info['IP publique'] || n.info['IP privée'] || '';
}

function architectureNode(p) {
  const { n, role, x, y, w, h, header } = p;
  const fg = roles[role].color;
  const label = n.members ? n.name : n.service;
  const name = n.members ? n.service : n.name;
  const sub = detail(n);
  const title = [n.name,n.service,sub, n.members ? '' : locations(n.location)].filter(Boolean).join(' · ');
  function symbol(left, top, size) {
    return `<use href="#az-${n.icon}" transform="translate(${left} ${top}) scale(${size / 44})"/>`;
  }
  const textAt = (text, x, y, size, color, weight = 400, align = 'start') =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${align}">${esc(text)}</text>`;
  let inner;
  if (header || role === 'subnet' || role === 'fabric') {
    const [bg, stroke] = tint(role);
    const alone = !header;
    const line = alone ? 24 : sub ? 16 : 21;
    inner = `<rect class="frame" x="1" y="1" width="${w-2}" height="${h-2}" rx="9" fill="${alone ? bg : 'transparent'}" stroke="${alone ? stroke : 'none'}" ${alone && role === 'subnet' ? 'stroke-dasharray="6 4"' : ''}/>
      ${symbol(14, (h-29)/2, 29)}${textAt(compact(label, w-62,12.3),53,line,12.3,fg,650)}
      ${textAt(compact(name, w-62,13),53,line+17,13,'#182e4d',600)}
      ${sub ? textAt(compact(sub,w-62,11.9),53,line+34,11.9,'#365d72',500) : ''}`;
  } else {
    const lines = bounded(name, w-5, 12.4);
    const secondary = n.members && sub ? name + ' · ' + sub : name;
    const content = n.members ? bounded(secondary, w-6, 12.4)
      : (sub && lines.length === 1 ? [lines[0], compact(sub, w-6, 12.4)] : lines);
    const off = content.length > 1 ? -3 : 0;
    inner = `<rect class="frame" width="${w}" height="${h}" rx="10" fill="transparent" stroke="none"/>
      ${symbol((w-44)/2, 7 + off, 44)}
      ${textAt(compact(label, w-4,13.8), w/2,70 + off,13.8,'#122c4b',650,'middle')}
      ${content.map((s,i) => textAt(s,w/2,88 + off + i*14,12.4,'#4a607a',450,'middle')).join('')}
      ${n.members ? `<g transform="translate(${w/2+17} 4)"><rect width="30" height="18" rx="9" fill="${fg}"/>${textAt('×'+n.members.length,15,13,11,'#fff',650,'middle')}</g>` : ''}`;
  }
  return `<g class="node architect-node" data-node="${n.key}" data-role="${role}" transform="translate(${x} ${y})" role="button" tabindex="0" aria-label="${esc(title)}"><title>${esc(title)}</title>${inner}</g>`;
}

function architectureFrame(f) {
  const {n,role,x,y,w,h,header} = f;
  const [bg,stroke] = tint(role);
  return `<g class="boundary" data-container="${n.key}" transform="translate(${x} ${y})">
    <rect class="boundary-line" width="${w}" height="${h}" rx="12" stroke="${stroke}" stroke-width="1.45" fill="${bg}" ${role === 'subnet' ? 'stroke-dasharray="6 4"' : ''}/>
    <path d="M12 ${header+3}h${w-24}" fill="none" stroke="${stroke}" stroke-opacity=".36"/>
  </g>`;
}

function architectureWire(path, g) {
  const { edge, title, label } = path;
  const k = kinds[edge.kind], d = cornerPath(path.points);
  const from = g.index.get(edge.from), to = g.index.get(edge.to);
  const full = esc(`${from.name} → ${to.name} · ${title}`);
  return `<g class="edge architect-edge" data-edge="${edge.key}" tabindex="0" role="button" aria-label="${full}"><title>${full}</title>
    <path d="${d}" fill="none" stroke="#ffffff" opacity=".94" stroke-width="5" stroke-linejoin="round"/>
    <path d="${d}" fill="none" stroke="transparent" stroke-width="11"/>
    <path class="wire" d="${d}" fill="none" stroke="${k.color}" stroke-width="1.85" ${k.dash ? `stroke-dasharray="${k.dash}"` : ''} marker-end="url(#end-${edge.kind})"/>
    ${label ? `<g transform="translate(${label.x} ${label.y})"><rect width="${label.w}" height="${label.h}" rx="5" fill="#fff" stroke="${k.color}" stroke-opacity=".27"/>
    <text text-anchor="middle" x="${label.w/2}" y="13.5" font-size="11.5" font-weight="550" fill="${k.color}">${esc(path.caption || title)}</text></g>` : ''}
    </g>`;
}

export function architectureArt(d) {
  const bands = d.ribbons.map(b =>
    `<g transform="translate(${b.x} ${b.y})"><rect width="${b.w}" height="${b.h}" rx="12" fill="#f3f6fa" stroke="#d8e2ed"/>
      <text x="17" y="22" font-size="12" fill="#526883" font-weight="650">${esc(b.name)}</text></g>`).join('');
  return `<g font-family="Inter, Segoe UI, Arial, sans-serif">
    ${bands}
    ${d.frames.map(architectureFrame).join('')}
    ${d.paths.map(path => architectureWire(path,d.semantic)).join('')}
    ${d.points.map(architectureNode).join('')}
    ${d.points.length ? '' : '<text font-size="15" fill="#50637e" x="20" y="72">Aucune ressource visible dans cette sélection.</text>'}
    </g>`;
}

function diagramLabel(n) {
  const address = detail(n);
  return `<b>${esc(n.members ? n.name : n.service)}</b><br/>${esc(n.members ? n.service : n.name)}${address ? '<br/>' + esc(address) : ''}`;
}

export function architectureDrawio(model, d, icons) {
  const cells = ['<mxCell id="0"/><mxCell id="1" parent="0"/>'];
  const frames = new Map(d.frames.map(f => [f.n.key, f]));
  const byKey = new Map(d.points.map(p => [p.n.key,p]));
  for (const [i,b] of d.ribbons.entries()) {
    cells.push(`<mxCell id="band${i}" parent="1" vertex="1" value="${esc(b.name)}" style="rounded=1;arcSize=8;align=left;verticalAlign=top;spacing=9;fillColor=#f3f6fa;strokeColor=#d8e2ed;fontColor=#526883;fontStyle=1;connectable=0;"><mxGeometry x="${b.x+32}" y="${b.y+32}" width="${b.w}" height="${b.h}" as="geometry"/></mxCell>`);
  }
  for (const p of d.points) {
    const { n, role, parent, header } = p;
    const box = frames.get(n.key) || p;
    const owner = frames.get(parent) || {x:-32,y:-32};
    const [bg,stroke] = tint(role);
    const boundary = header || role === 'subnet' || role === 'fabric';
    const common = 'shape=label;rounded=1;arcSize=8;whiteSpace=wrap;html=1;collapsible=0;fontColor=#182e4d;fontSize=12;imageVerticalAlign=top;verticalAlign=top;';
    const style = boundary ? `container=1;fillColor=${bg};strokeColor=${stroke};dashed=${+(role === 'subnet')};spacing=8;spacingLeft=42;imageAlign=left;imageWidth=28;imageHeight=28;align=left;`
      : 'fillColor=none;strokeColor=none;align=center;imageAlign=center;imageWidth=42;imageHeight=42;spacing=4;spacingTop=48;';
    cells.push(`<mxCell id="${n.key}" parent="${parent || '1'}" vertex="1" value="${esc(diagramLabel(n))}" style="${common}${style}image=data:image/svg+xml,${icons[n.icon]};">
      <mxGeometry x="${p.x-owner.x}" y="${p.y-owner.y}" width="${box.w}" height="${box.h}" as="geometry"/></mxCell>`);
  }
  const port = (coords, k, side) => {
    const box = frames.get(k) || byKey.get(k);
    return `${side}X=${(coords[0]-box.x)/box.w};${side}Y=${(coords[1]-box.y)/box.h};${side}Perimeter=0;`;
  };
  for (const { edge, points, title, caption, label } of d.paths) {
    const k = kinds[edge.kind];
    const coords = points.slice(1,-1).map(([x,y]) => `<mxPoint x="${x+32}" y="${y+32}"/>`).join('');
    let length = 0, distance = 0;
    if (label) for (let j=1; j<points.length; j++) {
      const [x,y] = points[j-1], [X,Y] = points[j], cx = label.x+label.w/2, cy = label.y+label.h/2;
      if (cx >= Math.min(x,X)-1 && cx <= Math.max(x,X)+1 && cy >= Math.min(y,Y)-1 && cy <= Math.max(y,Y)+1) {
        distance = length + Math.abs(x-cx) + Math.abs(y-cy);
      }
      length += Math.abs(X-x)+Math.abs(Y-y);
    }
    const ratio = length ? Math.max(-1,Math.min(1,2*distance/length-1)) : 0;
    const style = port(points[0],edge.from,'exit') + port(points.at(-1),edge.to,'entry');
    cells.push(`<object id="${edge.key}" label="${label ? esc(caption || title) : ''}" tooltip="${esc(title)}" relation="${esc(edge.label)}"><mxCell parent="1" edge="1" source="${edge.from}" target="${edge.to}" style="rounded=1;endArrow=block;endFill=1;strokeWidth=1.8;strokeColor=${k.color};dashed=${k.dash?1:0};fontSize=11;fontColor=${k.color};labelBackgroundColor=#ffffff;${style}"><mxGeometry relative="1" x="${ratio}" as="geometry">${coords ? `<Array as="points">${coords}</Array>` : ''}</mxGeometry></mxCell></object>`);
  }
  return `<mxfile host="Atlas"><diagram id="architecture" name="${esc(model.subscription.name)}"><mxGraphModel grid="1" page="0" pageWidth="${d.width+64}" pageHeight="${d.height+64}"><root>${cells.join('\n')}</root></mxGraphModel></diagram></mxfile>`;
}

export function architectureMermaid(view) {
  const encode = s => s.replace(/[^\p{Letter}\p{Number} ._/-]/gu, c => '#' + c.codePointAt(0) + ';');
  const lines = ['flowchart LR'];
  const graph = view.semantic;
  function visit(n, pad) {
    const children = graph.children.get(n.key);
    const suffix = detail(n) ? '<br/>' + encode(detail(n)) : '';
    const label = encode(n.name) + '<br/>' + encode(n.service) + suffix;
    if (!children.length) {
      lines.push(`${pad}${n.key}["${label}"]`);
      return;
    }
    lines.push(`${pad}subgraph ${n.key}["${label}"]`);
    for (const c of children) visit(c, pad + '  ');
    lines.push(pad + 'end');
  }
  for (const n of graph.roots) visit(n,'  ');
  for (const edge of view.edges) lines.push(`  ${edge.from} ${kinds[edge.kind].dash? '-.->':'-->'}|"${encode(graph.titles.get(edge.key))}"| ${edge.to}`);
  return lines.join('\n') + '\n';
}
