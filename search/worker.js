importScripts('match.js');
let ix, files;
const ready = Promise.all([fetch('index.bin'), fetch('index.json')]).then(async ([a, b]) => {
  if (!a.ok || !b.ok) throw new Error('index missing');
  files = await b.json(); ix = Match.load(new Uint8Array(await a.arrayBuffer())); postMessage({ready: ix.n});
}).catch(() => { postMessage({error: 'The picture index could not be loaded. Reload the page to try again.'}); throw 0; });
onmessage = async e => {
  try { await ready; } catch (x) { return; }
  const {id, data, w, h} = e.data, r = Match.search(ix, Match.prepare(data, w, h, 4), 60), groups = [];
  for (const x of r) { const g = groups.find(g => Match.same(ix, g[0].i, x.i) > .85); g ? g.push(x) : groups.push([x]); }
  postMessage({id, groups: groups.slice(0, 12).map(g => g.map(x => ({file: files[x.i], score: x.score})))});
};
