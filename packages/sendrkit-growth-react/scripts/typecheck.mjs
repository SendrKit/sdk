import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dashNm = resolve(root, '../../node_modules');
const tscBin = existsSync(resolve(root, 'node_modules/typescript/bin/tsc'))
  ? resolve(root, 'node_modules/typescript/bin/tsc')
  : resolve(dashNm, 'typescript/bin/tsc');

execFileSync(process.execPath, [tscBin, '-p', resolve(root, 'tsconfig.json')], {
  cwd: root,
  stdio: 'inherit',
});
