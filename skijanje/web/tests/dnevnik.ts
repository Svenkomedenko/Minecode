import { execSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

const DIR = new URL('../../docs/testovi/', import.meta.url).pathname;

/** Svako izvođenje testa upisuje u dnevnik iz kojeg `tools/testovi.py` slaže TESTS.md, da nijedan redak ne nastane ručno. */
export default class Dnevnik implements Reporter {
  private readonly commit = execSync('git rev-parse --short HEAD').toString().trim();
  private readonly dirty = execSync('git status --porcelain -- ../web ../shared').toString().trim() !== '';

  constructor() { mkdirSync(DIR, { recursive: true }); }

  onTestEnd(test: TestCase, result: TestResult): void {
    const note = (type: string): string => test.annotations.filter((a) => a.type === type).map((a) => a.description ?? '').join('; ');
    appendFileSync(`${DIR}preglednik.jsonl`, `${JSON.stringify({
      id: test.title.split(' ')[0],
      naziv: test.title.replace(/^\S+\s/, ''),
      vrijeme: result.startTime.toISOString().slice(0, 19).replace('T', ' '),
      verzija: this.commit + (this.dirty ? '+' : ''),
      gdje: `Chromium, SwiftShader (${test.parent.project()?.name ?? ''})`,
      prolaz: result.status === 'passed',
      trajanje: Math.round(result.duration / 1000),
      mjerenje: note('mjerenje'),
      snimka: note('snimka'),
      greska: (result.error?.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 3).join(' ').slice(0, 300),
    })}\n`);
  }
}
