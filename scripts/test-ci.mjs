import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
// CI must exercise the generated 2D frontend rather than silently skip its tests.
const settings=fs.readFileSync(path.join(root,'.frontend/src/store/settingsSlice.ts'),'utf8');
if(!settings.includes("'2D' as const;")) throw Error('Run VIA_2D_ONLY=1 npm run build:frontend before test:ci.');
const files=fs.readdirSync(path.join(root,'tests')).filter(f=>f.endsWith('.test.cjs')).sort().map(f=>'tests/'+f);
const result=spawnSync(process.execPath,['--test','--test-reporter=tap',...files],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
process.stdout.write(result.stdout||'');process.stderr.write(result.stderr||'');
if(result.error)throw result.error;
if(result.status!==0)process.exit(result.status||1);
if(!/^# skipped 0\s*$/m.test(result.stdout))throw Error('CI requires all JavaScript tests to run; skipped tests are a failure.');
