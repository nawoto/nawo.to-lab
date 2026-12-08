# Optional hosted Codex author

Disabled by default. This is the optional hosted authoring pilot, not a release workflow.
It supports one kind of change: adding or relabeling one static home link inside the About article.
The model chooses its label; trusted code fixes the path, markup, and destination.
It cannot push, open a pull request, merge, or deploy.

## Enable only after explicit approval

1. Approve a dedicated OpenAI API project's billing and usage limits. ChatGPT Plus
   is not API billing. Approve adding only the dedicated API key, not a primary
   personal key. Consider rate limits separately from budget alert thresholds.
2. In the lab only, configure environment `factory-codex` to allow `main` only.
   Add its environment secret `FACTORY_OPENAI_API_KEY` and set the lab repository
   variable `FACTORY_CODEX_ENABLED=true`. Do not copy any production secret.
3. Create lab label `factory-run`. The repository owner files the Issue and adds
   this label. Only owner-authored requests labeled by that owner trigger model
   calls. Disable by clearing the variable or deleting the lab key.

## Result and boundaries

The specification is generated before the author runs. The author sees only the
public brief, not the frozen criteria; a separate review run sees both the full
request and the criteria. If rejected, the author sees the review reason and can
try once, then a separate review reevaluates. There are at most five model calls,
one repair, and a 30-minute elapsed cutoff for emitting evidence. A failed scope,
deadline, missing approval/credential, or final review emits no proposal.

The successful run's `factory-author-<issue>-<run>` artifact contains
`proposal.patch` and `evidence.json`. The same immutable base SHA is checked out
with read-only GitHub permissions and no retained checkout credentials in every
job. Consume the artifact only from this trusted workflow/run, verify the base
SHA and the patch hash, then run the independent acceptance and the release
quality gates separately. Evidence marks `release_status: not_released`.
The artifact is not proof that acceptance, browser tests, or deployment passed.
Authored requirements and artifacts must not contain secrets.

API costs, human interventions, and publication timestamps are not observable in
this authoring-only workflow. Measure them at intake/release with the deployment
record and the dedicated API project's usage records; unknown values are null.
