import { readFileSync } from 'node:fs';

const source = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const date = (value) => (value == null ? null : Date.parse(value));
const count = (value, name) => {
  if (value != null && (!Number.isSafeInteger(value) || value < 0)) throw Error(name);
  return value ?? null;
};
const duration = (start, finish) => {
  const a = date(start);
  const b = date(finish);
  if (a === null || b === null) return null;
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) throw Error('invalid duration');
  return Math.floor((b - a) / 1_000);
};
const apiCostUsd = source.direct_api_cost_usd;
if (apiCostUsd != null && (!Number.isFinite(apiCostUsd) || apiCostUsd < 0)) {
  throw Error('invalid API cost');
}
const report = {
  mode: source.mode,
  issue: source.issue ?? null,
  request_to_test_seconds: duration(source.started_at, source.validated_at),
  request_to_release_seconds: duration(source.started_at, source.live_verified_at),
  human_interventions_after_intake: count(source.human_interventions_after_intake, 'interventions'),
  implementation_repairs: count(source.implementation_repairs, 'repairs'),
  direct_api_cost_usd: apiCostUsd ?? null,
  ai_input_tokens: count(source.ai_input_tokens, 'input tokens'),
  ai_output_tokens: count(source.ai_output_tokens, 'output tokens'),
  notes: source.notes ?? null,
};
console.log(JSON.stringify(report, null, 2));
