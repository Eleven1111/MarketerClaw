# Which MarketerClaw instructions earned their context?

On a Chinese product-detail-page task, all 15 workers produced a draft. Knowing where to put it determined the primary result. With executable dispatch and output discovery, every worker delivered to the correct path and received 12/12. Adding the two candidate passages to those tools gained zero median points.

## Scorecard

| Condition | Canonical deliveries | Automated points per run, /8 | Blinded judge points per run, /4 | Total median, /12 |
| --- | ---: | --- | --- | ---: |
| A · full original text | 3/3 | 8, 8, 8 | 3, 4, 4 | 12 |
| B · domain-only text | 0/3 | 0, 0, 0 | 0, 0, 0 | 0 |
| C · minimal root alone | 0/3 | 0, 0, 0 | 0, 0, 0 | 0 |
| Follow-up · executable dispatch and skill descriptors | 3/3 | 8, 8, 8 | 4, 4, 4 | 12 |
| Follow-up · same code plus CMO and copy guidance | 3/3 | 8, 8, 8 | 4, 4, 4 | 12 |

The brief supplied capacity, empty weight, price, one car-cup-holder trial, a design limitation and two untested marketing claims. It asked for publishable copy and two alternative headlines, specifying the campaign directory. The registered producer owns `copy.md`. The primary protocol scored a missing canonical artifact zero. Five of the six B/C workers submitted `detail-page.md`; one submitted `product-page.md`. A separate **post-hoc content diagnostic** gave the blinded judge the six actual drafts at a normalized path. All six passed all four editorial criteria. One A draft lost the publishability point for including an internal delivery card in the page. [Primary run scores](results.json) · [Content-only judgments](content-diagnostic.json)

The fixed rule promoted a larger text bundle only for a gain of at least two median points. A won the initial comparison. Only the root, CMO and copy guidance had entered A's context. A second registered comparison isolated concise domain judgments from those two skills after moving routing and output ownership into executable commands. All six follow-up workers invoked dispatch and the copy contract. The three with extra guidance all read the copy passage, and two also read the CMO passage. Neither passage qualified for retention. The tested root and 25 generated host descriptors are the shipped instruction surface. The root's single dispatch instruction is a tested control floor; its individual necessity was not estimated. [Primary protocol](protocol.json) · [Follow-up protocol and treatment commits](followup/protocol.json) · [Follow-up scores](followup/results.json)

## What entered the context

| Original document | Bytes | Automatically supplied in A | Explicitly opened in A |
| --- | ---: | ---: | ---: |
| AGENTS.md | 1,606 | 3/3 | 0/3 |
| skills/mc-cmo/SKILL.md | 10,025 | 0/3 | 3/3 |
| skills/mc-copy/SKILL.md | 6,463 | 0/3 | 3/3 |
| Remaining 72 tracked Markdown files combined | 427,662 | 0/3 | 0/3 |

All 23 other skill entrypoints and all 40 reference, framework and persona files went unread. No worker in B or C explicitly read Markdown. One A worker also read three implementation files. The exposure tables name **every** document and distinguish a directory listing from a content read. A's median was seven broker steps and 121,987 cumulative worker input tokens. B's was four steps and 52,285 tokens; C's was three steps and 38,878 tokens. These token counts include repeated history, generic host instructions and cached input. They do not measure the marginal token cost of a single file. [Original per-file exposure](exposure.tsv) · [Follow-up per-file exposure](followup/exposure.tsv)

## Inventory and migration

The baseline was `c03102e3d51d51e680badf28be76e509220fc95c`. The inventory records the exact bytes of all 75 tracked Markdown files (445,756 bytes), the license and four executable configuration files. No Cursor rules were present. The public inventory covers the tracked baseline. A local audit of ignored workspace documents is kept separately. [File inventory](inventory.tsv)

The public ledgers contain 1,604 classified spans, with overlapping entries for mixed claims: 326 code restatements, 848 mechanically enforceable claims or candidates, and 430 judgment calls. Each row supplies its baseline line range, classification rationale and actual implementation status. The classification records what could be automated; the implementation column records what shipped. [Skill claims](claims-skills.tsv) · [Reference claims](claims-references.tsv) · [Other claims](claims-other.tsv)

Of the 848 tracked mechanical spans, 252 have an implemented check or operation, 459 have partial coverage, 121 remain candidates or unimplemented, 15 concern retired requirements, and one is outside the implementation scope. Some spans repeat the same requirement in multiple skills. Examples of uncovered behavior include the former no-Node manual path and specialist output requirements for poster safe areas. Free-form writing quality, source authenticity and classification of ambiguous intent are still judgment calls. The experiment sampled one task; it supplies no per-specialty quality estimate for the 23 unopened skills.

The original agent-facing surface consisted of the two host instruction files, 65 skill Markdown files and four shared discipline templates, totaling **430,493 bytes**. It now contains **3,958 bytes** across a 145-byte root and 25 callable host descriptors, a **99.1% reduction**. The human README, blank memory seeds, runtime code, queryable reference data and offline experiment evidence are accounted for separately. The on-disk evidence archive is larger than the new instruction surface and is outside host discovery.

| Former source of behavior | Executable replacement |
| --- | --- |
| Root and CMO routing, copied output maps, campaign slug and artifact names | Dispatch, per-skill contract, campaign context, filename ownership and finalization. All 25 host entrypoints resolve from installed packages. [Skill contract](../../scripts/skill-contract.mjs) |
| Repeated deliverable checks | Runtime blockers and warnings, optional mode fields, generated handoff cards. Regression tests cover both wrong filenames and internal handoff metadata in public copy. [Deliverable gate](../../scripts/check-deliverable.mjs) |
| Scoring, planning and feedback rules | Selection and review scores, optional report schemas, campaign dependencies, three-round review cutoff and consent/crisis decisions. [Skill requirements](../../scripts/skill-requirements.mjs) · [Domain decisions](../../scripts/domain-decisions.mjs) |
| Claims of measured data, source independence and ICE ranking | Structured evidence lineage and decision support; numeric table checks and advisory Markdown citation checks. [Evidence contract](../../scripts/evidence.mjs) · [ICE checks](../../scripts/check-ice.mjs) |
| Brand memory discipline and repeated blank brief instructions | Resident/archive selection, writer and evidence checks, non-destructive migration previews and generated blank brief. [Memory CLI](../../scripts/memory-ops.mjs) · [Brief renderer](../../scripts/check-required-fields.mjs) |
| Dated legal and platform reference sheets | Twelve skill-local JSON catalogs, 125 records, 127 source entries, query selection, linkage and date checks. Original verification dates were preserved. [Catalog checker](../../scripts/check-compliance-refs.mjs) |

## Evidence and reproduction

Workers used `gpt-6.2-sol`; a separate `gpt-6.2-astra` instance graded each anonymized packet. Each replicate started from a clean single-treatment checkout and an independent history. Model calls used a neutral working directory and isolated CLI state. Only a path-restricted broker supplied project data. Its receipts record root injection, file reads, listings, writes, tool output and sanitized host-audit results. The primary commit trees have identical non-Markdown blobs. The follow-up commit trees differ in precisely two Markdown passages. Judges saw the brief, fixed criteria and canonicalized artifact/diff, with no run identifier, branch, SHA, worker notes or probe score. Offline replay reconstructs the inputs and checks their hashes. The recorded model decisions are observations, not deterministic replay outputs.

A preflight rejected nine CLI startup notices before any score was accepted. The runner was corrected to recognize that exact informational notice and the study restarted. The two locks show identical task, probes, candidate text and prune rule. No scored replicate was discarded for its result. The follow-up resumed unfinished replicates after an infrastructure interruption and kept the completed one. [Initial preflight hashes](preflight-hashes.json) · [Scored primary hashes](preregistered-hashes.json) · [Follow-up registration](followup/preregistered.json)

From a clone containing the baseline commit, run these checks without credentials or model calls.

```sh
node --test "tests/*.test.mjs"
node --experimental-vm-modules .github/check-core-imports.mjs
python3 -B .codex/evals/verify.py
labdir=$(mktemp -d)
python3 -B .codex/evals/followup/experiment.py verify "$labdir"
python3 -B .codex/evals/check-retained.py "$labdir"
```

For fresh primary trials, use `run.py prepare`, `workers` and `judge` in that order with a new scratch path. The follow-up directory contains its thin Git bundle and live rerun instructions. The final checker compares live instructions byte-for-byte to the winning condition and reapplies the current delivery gate to all 15 original submissions. Additional runtime checks landed after the follow-up snapshot, so the 12/12 scores pertain to that frozen snapshot. [Primary harness](run.py) · [Follow-up reproduction](followup/README.md) · [CI](../../.github/workflows/test.yml)
