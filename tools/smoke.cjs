// Optional browser regression suite. See README, needs playwright-core only for development.
const assert = require('node:assert/strict');
const { resolve, join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { mkdtemp, readFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { chromium } = require('playwright-core');

(async () => {
  const out = await mkdtemp(join(tmpdir(), 'atlas-ui-'));
  const file = pathToFileURL(resolve(process.argv[2] || 'rapports/demo/index.html')).href;
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
  try {
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-CA', acceptDownloads: true });
    const page = await ctx.newPage();
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { if (/^https?:/i.test(r.url())) errors.push('external request'); });
    await ctx.setOffline(true);
    await page.goto(file);
    const snapshot = JSON.parse(await page.locator('#atlas-data').textContent());
    const m = snapshot.model || Object.values(snapshot.gallery)[0];
    const visible = css => page.locator(css).isVisible();
    const count = css => page.locator(css).count();
    const snap = name => page.screenshot({ path: join(out, name + '.png') });
    const checkWidth = async () => assert.deepEqual(await page.evaluate(() =>
      ['body','header','#toolbar','#work'].filter(css => {
        const el = document.querySelector(css);
        return !el.hidden && el.scrollWidth > el.clientWidth + 1;
      })), []);
    console.log('Captures locales de test', out);
    if (snapshot.gallery) {
      const keys = Object.keys(snapshot.gallery);
      for (const [key, example] of Object.entries(snapshot.gallery)) {
        if (key !== keys[0]) await page.click('#examples a[href="#'+key+'"]');
        await page.locator('#examples [aria-current][href="#'+key+'"]').waitFor({ state:'attached' });
        assert.equal(await page.textContent('#sub'),example.subscription.name);
        assert.equal(await count('.node'),example.nodes.length);
        await snap('exemple-'+key);
        await checkWidth();
        for (const format of ['json','svg']) {
          await page.click('#export');
          const [download]=await Promise.all([page.waitForEvent('download'),page.click('[data-out="'+format+'"]')]);
          const buffer=await readFile(await download.path(),'utf8');
          if (format === 'json') assert.deepEqual(JSON.parse(buffer),example);
          else assert.equal((buffer.match(/data-node="/g)||[]).length, example.nodes.length);
        }
      }
      await page.setViewportSize({width:360,height:720});
      await page.selectOption('#examples select',keys[0]);
      await page.locator('#examples [aria-current][href="#'+keys[0]+'"]').waitFor({state:'attached'});
      await checkWidth();
      await page.setViewportSize({width:1440,height:900});
    }
    await snap('main');
    if (m.nodes.length) {
      if (m.nodes.length <= 200) assert.equal(await page.inputValue('#mode'),'architecture');
      else await page.selectOption('#mode','architecture');
      if (await count('[data-node^=c]')) {
        await page.locator('[data-node^=c]').first().click();
        assert.ok(await visible('[data-unfold]'));
        await page.click('[data-unfold]');
        assert.equal(await page.inputValue('#mode'),'architecture');
        assert.equal(await count('.node'), m.nodes.length);
      }
      await page.uncheck('#compact');
      const nested = m.links.filter(e => e.architecture.representation === 'containment');
      const containers = new Set(m.nodes.flatMap(n => n.architecture.container || []));
      assert.equal(await count('.node'), m.nodes.length);
      assert.equal(await count('.boundary'), containers.size);
      assert.equal(await count('.edge'), m.links.length - nested.length);
      await checkWidth();
      const clipped = await page.evaluate(() => [...document.querySelectorAll('.architect-node > text')].filter(t => {
        const b = t.getBBox(), frame = t.parentNode.querySelector('.frame').getBBox();
        return b.x < -1 || b.x+b.width > frame.width+1 || b.y+b.height > frame.height+1;
      }).map(t => t.textContent));
      assert.deepEqual(clipped, [], 'libellés hors du cadre');
      const labels = await count('.architect-edge text');
      await page.uncheck('#captions');
      assert.equal(await count('.architect-edge text'), 0);
      await page.check('#captions');
      assert.equal(await count('.architect-edge text'), labels);
      await page.click('#explain');
      await snap('analysis');
      assert.equal(await count('[data-role-filter]'), new Set(m.nodes.map(n => n.architecture.role)).size);
      const role = m.nodes[0].architecture.role;
      await page.click('[data-role-filter="' + role + '"]');
      assert.equal(await count('.node'),m.nodes.filter(n => n.architecture.role === role).length);
      await page.click('#reset');
      if (m.links.length) {
        await page.click('#explain');
        const anchor = await page.locator('#modal [data-connected]').first().getAttribute('data-connected');
        const keys = new Set([anchor]);
        for (const k of keys) for (const e of m.links) {
          if (e.from === k) keys.add(e.to);
          if (e.to === k) keys.add(e.from);
        }
        await page.locator('#modal [data-connected]').first().click();
        assert.equal(await count('.node'), keys.size);
        await page.click('#leave-focus');
        const direct = m.links.find(e => e.kind === 'dns') || m.links[0];
        await page.click('#explain');
        await page.click('#modal [data-find-path]');
        await page.selectOption('#path-start',direct.from);
        await page.selectOption('#path-end',direct.to);
        if (await visible('#path-dns')) await page.check('#path-dns');
        if (await visible('#path-support')) await page.check('#path-support');
        assert.equal(await count('.path-link'), 1);
        await page.click('#isolate-path');
        assert.equal(await count('.node'),2);
        await page.click('[data-tab=links]');
        assert.equal(await count('tbody [data-see-edge]'),1);
        await page.click('[data-tab=map]');
        await page.click('#leave-focus');
        assert.equal(await count('.node'), m.nodes.length);
      }
      const child = m.nodes.find(n => n.architecture.container) || m.nodes[0];
      await page.locator('[data-node="'+child.key+'"]').click();
      assert.ok(await visible('.interpretation'));
      if (child.architecture.container) {
        await page.click('.interpretation [data-see-edge]');
        assert.ok(await page.locator('.proof').first().isVisible());
      }
      await page.click('#close');
      await page.selectOption('#mode', 'group');
    }
    assert.equal(await count('.node'), m.nodes.length);
    assert.equal(await count('.edge'), m.links.length);
    await checkWidth();
    const overflow = await page.evaluate(() => [...document.querySelectorAll('.node text')].filter(t => {
      const b = t.getBBox();
      return b.x + b.width > 242 || b.y + b.height > 81;
    }).length);
    assert.equal(overflow, 0, 'labels overflow');
    if (!m.nodes.length) { assert.deepEqual(errors, []); return; }
    const query = m.nodes.find(n => n.service.includes('SQL'))?.name || m.nodes[0].name;
    await page.fill('#search', query);
    assert.ok(await count('.node') >= 1);
    await page.fill('#search', 'no-match-exception-13919');
    assert.ok(await visible('#empty'));
    await page.click('#clear');
    assert.equal(await count('.node'), m.nodes.length);
    const edge = m.links[0], key = edge?.from || m.nodes[0].key;
    await page.locator('[data-node="' + key + '"]').click();
    assert.ok(await visible('#details'));
    await checkWidth();
    await snap('details');
    if (edge) {
      await page.locator('#detail-body [data-see-edge="' + edge.key + '"]').first().click();
      assert.ok(await page.locator('.proof').first().isVisible());
      await page.locator('[data-focus]').first().click();
      assert.equal(await count('.node'), 1 + new Set(m.links.flatMap(e => e.from === key ? [e.to] : e.to === key ? [e.from] : [])).size);
      await snap('neighbors');
      await checkWidth();
      await page.click('#leave-focus');
      await page.click('[data-layer="' + edge.kind + '"]');
      assert.equal(await count('.edge'), m.links.filter(e => e.kind !== edge.kind).length);
      await page.click('[data-layer="' + edge.kind + '"]');
    } else await page.click('#close');
    await page.locator('.group-title').first().click();
    await page.click('[data-isolate]');
    assert.equal(await count('.box'), 1);
    await page.click('#reset');
    if (await visible('#empty-toggle')) {
      await page.click('#empty-toggle');
      assert.equal(await count('.box'), m.groups.length);
      await snap('all');
      await page.click('#empty-toggle');
    }
    if (await visible('#subnets')) {
      await page.uncheck('#subnets');
      assert.equal(await count('.node'), m.nodes.filter(n => !n.embedded).length);
      await page.check('#subnets');
    }
    await page.selectOption('#mode','groups');
    const used = new Set(m.nodes.map(n => n.group));
    assert.equal(await count('.node'), used.size);
    await snap('group-links');
    if (await count('[data-edge^=a]')) {
      await page.locator('[data-edge^=a]').first().press('Enter');
      assert.ok(await page.locator('#detail-body [data-see-edge]').first().isVisible());
      await page.locator('#detail-body [data-see-edge]').first().click();
      assert.ok(await page.locator('.proof').first().isVisible());
      await page.click('#close');
    }
    await page.locator('[data-node^=c]').first().click();
    await page.click('[data-unfold]');
    assert.equal(await count('.box'), 1);
    await page.click('#reset');
    await page.selectOption('#mode','services');
    await snap('services');
    if (await count('[data-node^=c]')) {
      await page.locator('[data-node^=c]').first().click();
      await page.click('[data-unfold]');
      assert.equal(await count('.box'), 1);
      await page.click('#reset');
    }
    await page.selectOption('#mode','region');
    assert.equal(await count('.box'), new Set(m.nodes.map(n => n.location)).size);
    await snap('regions');
    await page.selectOption('#mode','family');
    assert.equal(await count('.box'), new Set(m.nodes.map(n => n.family)).size);
    await page.selectOption('#mode','group');
    await page.click('#network');
    const nx = m.nodes.filter(n => n.family === 'network');
    assert.ok(await count('.node') >= nx.length);
    await page.click('#network');
    for (const [name, value] of [['family', m.nodes[0].family], ['region', m.nodes[0].location], ['service', m.nodes[0].service]]) {
      if (!value) continue;
      await page.selectOption('#' + name, value);
      assert.equal(await count('.node'), m.nodes.filter(n => n[name === 'region' ? 'location' : name] === value).length);
      await page.click('#reset');
    }
    const allGroups = m.groups.filter(g => m.nodes.some(n => n.group === g.key));
    if (allGroups.length >= 2) {
      await page.click('[data-group="' + allGroups[0].key + '"]');
      await page.click('[data-group="' + allGroups[1].key + '"]', { modifiers: ['Control'] });
      assert.equal(await count('.box'), 2);
      await page.check('#neighbors');
      assert.ok(await count('.box') >= 2);
      await page.click('#reset');
    }
    const before = await page.textContent('#scale');
    await page.click('#plus'); assert.notEqual(await page.textContent('#scale'), before);
    await page.click('#fit'); assert.equal(await page.textContent('#scale'), before);
    await page.click('[data-tab=inventory]');
    assert.equal(await count('tbody tr'), m.nodes.length);
    await page.click('[data-sort=group]');
    await snap('inventory');
    await page.click('[data-tab=links]');
    assert.equal(await count('tbody tr'), m.links.length + m.unresolved.length);
    await snap('links');
    await page.click('[data-tab=map]');
    await page.click('#coverage'); assert.ok(await visible('#modal')); await snap('coverage'); await page.click('#dismiss');
    await page.click('#help'); await page.keyboard.press('Escape'); assert.ok(!await visible('#modal'));
    await page.selectOption('#mode','architecture');
    for (const type of ['svg','drawio','png','mmd','json','inventory','links']) {
      if (type === 'links' && !m.links.length && !m.unresolved.length) continue;
      await page.click('#export');
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-out="' + type + '"]')]);
      const dest = join(out, download.suggestedFilename());
      await download.saveAs(dest);
      const data = await readFile(dest);
      assert.ok(data.length > 12, 'empty ' + type);
      if (type === 'json') assert.deepEqual(JSON.parse(data.toString()), m);
      if (type === 'png') assert.equal(data.subarray(1,4).toString(),'PNG');
      if (['drawio','svg'].includes(type)) assert.equal(await page.evaluate(str =>
        new DOMParser().parseFromString(str,'application/xml').querySelectorAll('parsererror').length, data.toString()), 0);
    }
    for (const [w,h] of [[1366,768],[1080,720],[820,810],[390,844],[360,720]]) {
      await page.setViewportSize({ width:w, height:h });
      await page.reload();
      await snap('screen-' + w);
      await checkWidth();
      if (w <= 940) {
        await page.click('#mobile-filters');
        assert.ok(await visible('#filters'));
        await page.click('#close-filters');
      }
      await page.locator('.node').first().click();
      assert.ok(await visible('#details'));
      await snap('detail-' + w);
      await checkWidth();
      await page.click('#close');
    }
    assert.deepEqual(errors, []);
    console.log('OK — vue, sélection, filtres, inventaire, relations, mobile, exports, hors ligne');
  } finally { await br.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
