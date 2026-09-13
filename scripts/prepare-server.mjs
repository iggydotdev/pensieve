import { writeFileSync } from 'node:fs';
writeFileSync(new URL('../dist-server/package.json', import.meta.url), JSON.stringify({ type: 'commonjs' }));
