// Packs the join page into the worker, and the host script into the app.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL(`../link/${f}`, import.meta.url), 'utf8');
mkdirSync(new URL('../link/dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('../link/dist/worker.js', import.meta.url), read('worker.js').replace('"__PAGE__"', () => JSON.stringify(read('guest.html'))));
writeFileSync(new URL('../src/hostScript.ts', import.meta.url), `// Made from link/host.js by scripts/build-link.mjs\nexport const HOST_SCRIPT = ${JSON.stringify(read('host.js'))};\n`);
