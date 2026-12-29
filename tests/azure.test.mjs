import test from 'node:test';
import assert from 'node:assert/strict';
import { collect, graphPages, AzureError } from '../azatlas/azure.mjs';
import { demo } from '../examples/demo.mjs';

const { subscription, groups, resources } = demo();
const id = subscription.id;
const page = rows => ({ count: rows.length, data: rows, total_records: rows.length });
const arg = (args, name) => args[args.indexOf(name) + 1];

test('Pagination CLI, REST et repli --skip au-delà de 1 000 lignes', async () => {
  const data = Array.from({ length: 2013 }, (_, i) => ({ id: resources[0].id + '-' + i }));
  for (const key of ['skip_token', '$skipToken', 'skipToken', null]) {
    let offset = 0;
    const result = await graphPages('Resources | order by id asc', id, 1000, args => {
      assert.equal(arg(args, '--subscription'), id);
      assert.equal(arg(args, '--subscriptions'), id);
      assert.equal(arg(args, '--first'), '1000');
      if (offset > 0) assert.equal(arg(args, key ? '--skip-token' : '--skip'), key ? 'next' + offset : String(offset));
      const part = data.slice(offset, offset + 1000);
      offset += part.length;
      return { data: part, totalRecords: data.length, [key]: offset === data.length ? null : 'next' + offset };
    });
    assert.equal(result.pages, 3);
    assert.deepEqual(result.rows, data);
  }
});

test('Une pagination incohérente ne donne jamais une fausse capture complète', async () => {
  const call = replies => graphPages('Resources', id, 1, () => replies.shift());
  await assert.rejects(call([{}]), /inattendu/);
  await assert.rejects(call([{data: [], total_records: 3}]), /tronqués/);
  await assert.rejects(call([{ data:[{}] }]), /abonnement/);
  await assert.rejects(call([{ data:[resources[0]], total_records:2, skip_token:'t' },{ data:[resources[0]], total_records:2 }]), /Doublon/);
  await assert.rejects(call([{ data:[resources[0]], skip_token:'t' },{ data:[resources[1]], skip_token:'t' }]), /répété/);
  await assert.rejects(call([{ data:[resources[0]], total_records:2 },{ data:[resources[1]], total_records:4 }]), /changé/);
  await assert.rejects(call([{ data:[resources[0]], resultTruncated:'true', total_records:1 }]), /tronqués/);
  assert.deepEqual(await call([page([])]), { rows:[], pages:1 });
});

test('Sélection nominative, groupes, périmètre et comparaison ARM en lecture seule', async () => {
  const invoked = [];
  const selected = resources.filter(r => r.resourceGroup === groups[0].name);
  const call = args => {
    invoked.push(args);
    switch (args.slice(0,2).join(' ')) {
      case 'account show':
        assert.equal(arg(args, '--subscription'), 'nom exemple');
        return { ...subscription, state: 'Enabled', tenantId:'tenant' };
      case 'graph query': {
        const q = arg(args,'-q');
        assert.equal(arg(args, '--subscriptions'), id);
        assert.match(q, /order by id asc$/);
        if (q.startsWith('ResourceContainers')) return page(groups);
        assert.match(q, /resourceGroup in~ \("rg-reseau"\)/);
        return page(selected);
      }
      case 'resource list': return [...resources.map(r => r.id.toUpperCase()), selected[0].id + '-arm'];
      case 'group list': return groups.map(r => r.id);
      default: throw new Error('commande non autorisée');
    }
  };
  const result = await collect({ subscription:'nom exemple', groups:['RG-RESEAU'], check:true }, call);
  assert.equal(invoked.length, 5);
  assert.equal(result.groups.length, 1);
  assert.equal(result.resources.length, selected.length);
  assert.deepEqual(result.coverage.check.resources, { arm: selected.length + 1, onlyArm:1, onlyGraph:0 });
  assert.deepEqual(result.coverage.check.groups, { arm:1, onlyArm:0, onlyGraph:0 });
  assert.ok(!Object.hasOwn(result.subscription, 'tenantId'));
  await assert.rejects(collect({ subscription:'nom exemple', groups:['groupe-inconnu|take 1'] }, call), /introuvable/);
});

test('Rejet d’un compte de locataire ou d’un abonnement inactif', async () => {
  for (const acct of [{...subscription, tenantId:id}, {...subscription, state:'Disabled'}, {id:'bad'}]) {
    await assert.rejects(collect({}, () => acct), AzureError);
  }
});

test('Diagnostics optionnels, formats CLI et échecs partiels comptés', async () => {
  const data = structuredClone(resources.slice(0, 4));
  const result = await collect({ diagnostics:true }, args => {
    if (args[0] === 'account') return subscription;
    if (args[0] === 'graph') return page(arg(args,'-q').startsWith('ResourceContainers') ? groups : data);
    assert.deepEqual(args.slice(0,3), ['monitor','diagnostic-settings','list']);
    assert.equal(arg(args,'--subscription'), id);
    const i = data.findIndex(r => r.id === arg(args,'--resource'));
    if (i === 0) return [{workspaceId:resources[3].id}];
    if (i === 1) return {value:[{properties:{storageAccountId:resources[7].id}}]};
    throw new AzureError('test', i === 2 ? 'unsupported' : 'rights');
  });
  assert.deepEqual(result.coverage.diagnostics, {requested:4,read:2,settings:2,unsupported:1,failed:1});
  assert.equal(result.resources[0].diagnostics[0].workspaceId, resources[3].id);
  assert.equal(result.resources[1].diagnostics[0].storageAccountId, resources[7].id);
});
