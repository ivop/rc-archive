// Called by build_index.py. usage: node build_index.js pictures.rgb index.bin   (336x240 RGB pictures, one after another)
const fs = require('fs'), M = require('./match.js'), S = 336 * 240 * 3, fd = fs.openSync(process.argv[2]), n = fs.fstatSync(fd).size / S, out = Buffer.alloc(n * M.REC), b = Buffer.alloc(S);
for (let i = 0; i < n; i++) { fs.readSync(fd, b, 0, S, i * S); out.set(M.record(M.prepare(b, 336, 240, 3)), i * M.REC); }
fs.writeFileSync(process.argv[3], out); console.log(n + ' pictures, ' + out.length + ' bytes');
