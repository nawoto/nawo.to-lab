import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const repo = 'nawoto/nawo.to-lab';
const sha = /^[0-9a-f]{40}$/;
export function verify({ pull, files, runs, main, expectedHead, expectedBase }) {
  if (!sha.test(expectedHead) || !sha.test(expectedBase))
    throw Error('Pinned head and base SHAs required');
  if (
    pull.state !== 'open' ||
    pull.draft ||
    !pull.mergeable ||
    pull.mergeable_state !== 'clean' ||
    pull.head.repo.full_name !== repo ||
    pull.base.repo.full_name !== repo ||
    pull.base.ref !== 'main' ||
    pull.head.ref !== 'factory/pilot-about-home' ||
    pull.head.sha !== expectedHead ||
    pull.base.sha !== expectedBase ||
    main !== expectedBase
  )
    throw Error('Candidate or main moved, or GitHub will not safely merge');
  if (
    files.length !== 1 ||
    files[0].filename !== 'src/pages/about.astro' ||
    files[0].status !== 'modified'
  ) {
    throw Error('Change outside the one-file pilot');
  }
  const checks = runs
    .filter(
      (run) =>
        run.head_sha === expectedHead &&
        run.event === 'pull_request' &&
        run.path === '.github/workflows/lab-ci.yml' &&
        run.pull_requests?.some((pr) => pr.number === pull.number)
    )
    .sort((a, b) => b.run_number - a.run_number || b.run_attempt - a.run_attempt);
  if (checks[0]?.status !== 'completed' || checks[0]?.conclusion !== 'success') {
    throw Error('Current trusted Lab CI run is not green');
  }
  return { head: expectedHead, base: expectedBase, workflow_run: checks[0].id };
}
function api(path, args = []) {
  return JSON.parse(
    execFileSync('gh', ['api', '--hostname', 'github.com', path, ...args], {
      encoding: 'utf8',
      timeout: 25_000,
      maxBuffer: 4_000_000,
    })
  );
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [pr, expectedHead, expectedBase, intent, ...rest] = process.argv.slice(2);
    if (
      !/^[1-9][0-9]{0,8}$/.test(pr ?? '') ||
      !sha.test(expectedHead) ||
      !sha.test(expectedBase) ||
      (intent && intent !== '--merge') ||
      rest.length
    ) {
      throw Error('Usage: node factory/promote/check.mjs PR REVIEWED_HEAD TESTED_BASE [--merge]');
    }
    const target = 'repos/' + repo;
    const pull = api(target + '/pulls/' + pr);
    if (pull.changed_files !== 1) throw Error('Change outside the one-file pilot');
    const files = api(target + '/pulls/' + pr + '/files');
    const runs = api(
      target + '/actions/workflows/lab-ci.yml/runs?event=pull_request&head_sha=' + expectedHead
    );
    const main = api(target + '/git/ref/heads/main').object.sha;
    const decision = verify({
      pull,
      files,
      runs: runs.workflow_runs,
      main,
      expectedHead,
      expectedBase,
    });
    if (intent === '--merge') {
      if (api(target + '/branches/main/protection/required_status_checks').strict !== true) {
        throw Error('Require an up-to-date main status check before automated merging');
      }
      if (api(target + '/git/ref/heads/main').object.sha !== expectedBase)
        throw Error('Main advanced');
      const result = api(target + '/pulls/' + pr + '/merge', [
        '--method',
        'PUT',
        '-f',
        'sha=' + expectedHead,
        '-f',
        'merge_method=squash',
      ]);
      if (!result.merged) throw Error('GitHub did not merge');
      decision.merged_sha = result.sha;
    }
    console.log(JSON.stringify(decision));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
