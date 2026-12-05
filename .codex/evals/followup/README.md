# Follow-up with production dispatch

This study holds the production routing and delivery tools fixed. The two treatment trees share the root instruction and 25 skill descriptors. The larger tree appends the two candidate sentences recorded in `protocol.json`. The study reuses the primary study’s Chinese commuter-cup brief, eight automated probes, four blinded judge decisions and baseline grading gate. The in-task checker comes from the production snapshot. The original probe awards no points for a missing artifact at the requested path.

The hashes in `preregistered.json` were recorded before the six worker trials. The worker sees only its customer brief, the root and its broker history. Asking for `dispatch` executes the shipping router. Asking for `contract` executes the selected skill handle and normalizes the checkout-specific script directory to `scripts`. Reading a skill body is a separate, logged action. Both conditions use these same operations. Judges receive separate customer briefs, artifact contents and content-only diffs. They receive no trial identifiers, worker transcripts or probe scores.

## Offline replay

Run from a repository clone containing baseline commit `c03102e3d51d51e680badf28be76e509220fc95c`. The bundle adds the two treatment commits relative to this public base. The verifier reconstructs the checkout and each worker observation, compares probe vectors and blinded judge input hashes, and recomputes the study medians. Published judge decisions themselves are recorded model outputs.

```sh
labdir=$(mktemp -d)
PYTHONDONTWRITEBYTECODE=1 python3 .codex/evals/followup/experiment.py verify "$labdir"
```

To run a new live study in a scratch clone, use the same path and a fresh lab directory with stages `prepare`, `workers`, then `judge`. The last stage writes a new set of evidence into that scratch clone. Live trials require an authenticated Codex CLI with access to the two registered models, plus Git, Node and Python 3.
