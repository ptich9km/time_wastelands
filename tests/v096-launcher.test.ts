// v0.96: Linux launcher syntax and shell fallback guards.

import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const LAUNCHER = path.join(ROOT, 'start-game.sh');

describe('start-game.sh launcher', () => {
  it('parses under bash, has LF endings and re-execs under sh', () => {
    const source = readFileSync(LAUNCHER, 'utf8');
    expect(source.includes('\r')).toBe(false);
    expect(source).toContain('exec bash "$0" "$@"');
    expect(source).not.toContain('( -t 0 &&');

    const bashSyntax = spawnSync('bash', ['-n', LAUNCHER], { encoding: 'utf8' });
    expect(bashSyntax.status, bashSyntax.stderr).toBe(0);

    const viaSh = spawnSync('sh', [LAUNCHER, '--help'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    expect(viaSh.status, viaSh.stderr).toBe(0);
    expect(viaSh.stdout).toContain('Использование: ./start-game.sh');
  });
});
