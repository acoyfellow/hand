import { describe, expect, test } from 'bun:test';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildHelper, helperIsCurrent, refreshHelper } from '../src/helper.ts';

const setup = () => {
  const dir = mkdtempSync(join(tmpdir(), 'hand-helper-'));
  const source = join(dir, 'ax.swift');
  const target = join(dir, 'bin', 'ax');
  writeFileSync(source, 'version 1');
  let builds = 0;
  const build = (from: string, to: string) => {
    builds += 1;
    copyFileSync(from, to);
  };
  const broken = (_from: string, to: string) => {
    writeFileSync(to, 'half a helper');
    throw new Error('no compiler');
  };
  return { source, target, build, broken, builds: () => builds, files: () => readdirSync(join(dir, 'bin')).sort() };
};

describe('the macOS helper after an update', () => {
  test('is rebuilt once when its source changed, and left alone when it did not', () => {
    const { source, target, build, builds, files } = setup();
    buildHelper(target, source, build);
    expect(refreshHelper(target, source, build)).toEqual({ rebuilt: false });
    writeFileSync(source, 'version 2');
    expect(helperIsCurrent(target, source)).toBe(false);
    expect(refreshHelper(target, source, build)).toEqual({ rebuilt: true });
    expect(refreshHelper(target, source, build)).toEqual({ rebuilt: false });
    expect(readFileSync(target, 'utf8')).toBe('version 2');
    expect(builds()).toBe(2);
    expect(files()).toEqual(['ax', 'ax.source']);
  });

  test('is rebuilt when it was built before hand kept a record', () => {
    const { source, target, build } = setup();
    buildHelper(target, source, build);
    rmSync(`${target}.source`);
    expect(refreshHelper(target, source, build)).toEqual({ rebuilt: true });
  });

  test('stays as it was when the build fails, and is tried again next time', () => {
    const { source, target, build, broken, files } = setup();
    buildHelper(target, source, build);
    writeFileSync(source, 'version 2');
    expect(refreshHelper(target, source, broken)).toEqual({ rebuilt: false, error: 'no compiler' });
    expect(readFileSync(target, 'utf8')).toBe('version 1');
    expect(files()).toEqual(['ax', 'ax.source']);
    expect(refreshHelper(target, source, build)).toEqual({ rebuilt: true });
  });
});
