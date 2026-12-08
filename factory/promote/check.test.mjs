import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { verify } from './check.mjs';
const base = 'a'.repeat(40);
const head = 'b'.repeat(40);
const repo = { full_name: 'nawoto/nawo.to-lab' };
const fixture = () => ({
  expectedBase: base,
  expectedHead: head,
  main: base,
  pull: {
    number: 5,
    state: 'open',
    draft: false,
    mergeable: true,
    mergeable_state: 'clean',
    head: { repo, sha: head, ref: 'factory/pilot-about-home' },
    base: { repo, ref: 'main', sha: base },
  },
  files: [{ filename: 'src/pages/about.astro', status: 'modified' }],
  runs: [
    {
      id: 12,
      head_sha: head,
      path: '.github/workflows/lab-ci.yml',
      run_number: 2,
      event: 'pull_request',
      pull_requests: [{ number: 5 }],
      status: 'completed',
      conclusion: 'success',
    },
  ],
});
test('only exact success may promote', () =>
  assert.deepEqual(verify(fixture()), {
    head,
    base,
    workflow_run: 12,
  }));
test('stale main, changed policy, wrong PR, latest failure and branch block are rejected', () => {
  for (const change of [
    (x) => {
      x.main = head;
    },
    (x) => {
      x.files.push({ filename: '.github/workflows/lab-ci.yml', status: 'modified' });
    },
    (x) => {
      x.runs[0].pull_requests[0].number = 6;
    },
    (x) => {
      x.runs.push({ ...x.runs[0], run_number: 3, status: 'in_progress' });
    },
    (x) => {
      x.pull.mergeable_state = 'blocked';
    },
    (x) => {
      x.pull.head.repo = { full_name: 'another/repo' };
    },
  ]) {
    const f = fixture();
    change(f);
    assert.throws(() => verify(f));
  }
});
