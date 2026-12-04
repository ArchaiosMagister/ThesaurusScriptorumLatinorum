import { sha256 } from './ratified-data.js';

const sessionFields = ['community', 'year', 'session', 'series', 'model'];
const tagsKey = text => JSON.stringify([...(text.tagIds ?? [])].sort());

function matches(text, expected, option) {
  return text?.bankProvenance === 'selectividad' && text.selectividad?.option === option &&
    sessionFields.every(key => text.selectividad[key] === expected[key]);
}

// The caller supplies options from the authenticated release, alongside its
// seed. A restored or edited row never authorizes a pair on its own.
export async function prepareCommonOptions(seed, options) {
  const official = new Map(seed.map(row => [row.id, row]));
  const ids = new Set();
  const pairs = [];
  for (const option of options) {
    const { canonicalId, aliasId, latinSha256 } = option;
    const a = official.get(canonicalId);
    const b = official.get(aliasId);
    if (!matches(a, option, 'A') || !matches(b, option, 'B') || canonicalId === aliasId ||
        ids.has(canonicalId) || ids.has(aliasId) || typeof a.latin !== 'string' || a.latin !== b.latin ||
        tagsKey(a) !== tagsKey(b) || await sha256(a.latin) !== latinSha256)
      throw Error('Pareja de opciones comunes incompatible con el banco: ' + canonicalId);
    ids.add(canonicalId);
    ids.add(aliasId);
    pairs.push({ option, a, b });
  }
  return (texts, groups) => {
    const live = new Map(texts.map(row => [row.id, row]));
    const canonical = new Set();
    const hiddenIds = new Set(groups.hiddenIds);
    const membersById = new Map(groups.membersById);
    for (const { option, a, b } of pairs) {
      const left = live.get(a.id);
      const right = live.get(b.id);
      if (!matches(left, option, 'A') || !matches(right, option, 'B') || left.latin !== a.latin || right.latin !== b.latin ||
          tagsKey(left) !== tagsKey(a) || tagsKey(right) !== tagsKey(b) || hiddenIds.has(a.id) || hiddenIds.has(b.id)) continue;
      const members = [...new Set([left, right, ...(membersById.get(a.id) ?? []), ...(membersById.get(b.id) ?? [])])];
      for (const text of members) membersById.set(text.id, members);
      canonical.add(a.id);
      hiddenIds.add(b.id);
    }
    const active = groups.active.filter(text => !hiddenIds.has(text.id)).map(text => canonical.has(text.id) ?
      { ...text, selectividad: { ...text.selectividad, option: 'Común A/B' } } : text);
    return { ...groups, active, hiddenIds, membersById };
  };
}
