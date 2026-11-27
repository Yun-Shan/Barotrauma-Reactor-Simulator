'use strict';

// Download only pinned public test fixtures. No npm packages or game binaries.
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const upstream = require('./upstream.json');
async function fetchFixtures() {
  const root = path.resolve(__dirname, '../.cache/blueprints');
  await Promise.all(upstream.files.map(async file => {
    const target = path.join(root, file.path);
    let data;
    try { data = await fs.readFile(target); } catch {}
    function valid(buffer) { return buffer && createHash('sha1').update(Buffer.from(`blob ${buffer.length}\0`)).update(buffer).digest('hex') === file.sha; }
    // Older exploratory caches may have normalized newlines. Download original bytes.
    if (!valid(data)) {
      const url = `https://raw.githubusercontent.com/Max112358/Barotrauma-Blueprints/${upstream.blueprintsCommit}/${file.path}`;
      const response = await fetch(url); if (!response.ok) throw new Error(`${response.status} ${url}`);
      data = Buffer.from(await response.arrayBuffer());
      if (!valid(data)) throw new Error('Upstream blob hash mismatch: ' + file.path);
      await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, data);
    }
  }));
  return root;
}
if (require.main === module) fetchFixtures().then(root => console.log('Verified pinned fixtures in ' + root)).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { fetchFixtures };
