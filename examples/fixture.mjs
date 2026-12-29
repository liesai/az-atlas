// Only Azure-style data goes in. There are no roles, edges or layout hints here.
export function fixture(number, title, groupNames, location = 'canadacentral') {
  const id = '00000000-0000-4000-8000-' + String(number).padStart(12, '0');
  const subscription = { name: title, id, cloud: 'AzureCloud' };
  const resources = [];
  const groups = groupNames.map(name =>
    ({ name, id: '/subscriptions/' + id + '/resourceGroups/' + name, location }));
  function resource(group, type, name, properties, extra = {}) {
    const [ns, ...types] = type.split('/');
    const parts = name.split('/');
    const uri = groups[group].id + '/providers/Microsoft.' + ns + types.map((t, i) => '/' + t + '/' + parts[i]).join('');
    resources.push({ id: uri, type: 'Microsoft.' + type, name: parts.at(-1), resourceGroup: groups[group].name,
      properties: { provisioningState: 'Succeeded', ...properties }, location, ...extra });
    return uri;
  }
  const data = { subscription, groups, resources, coverage: { source: 'Démonstration', demo: true } };
  return { data, resource };
}
