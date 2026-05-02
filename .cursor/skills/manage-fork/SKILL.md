---
name: manage-fork
description: ALWAYS use when doing any work in this repo. This is a long-lived fork of pingdotgg/t3code, and every coding decision must account for that — branch hygiene, code structure, and merge-friction minimization apply to all work, not just upstream syncs. Specifically use when writing or modifying code, proposing implementations, starting features, reviewing changes, refactoring, branching, committing, pushing, syncing upstream, merging, rebasing, or anytime the agent touches this repo's working tree.
---

# Managing the t3code Fork

This repo is a long-lived fork. The branch layout is intentional and must be preserved.

## Branch model

- `main` — **mirror of `upstream/main` only.** Never commit to it directly. Never push local work to it.
- `my-patch` — **the user's long-lived patch branch.** All custom work lives here. This is the deployable / working branch. It diverges from `main` indefinitely.
- Feature branches — short-lived, branched off `my-patch`, PR'd back into `my-patch`.

Remotes:

- `origin` → `https://github.com/spencerpauly/t3code.git` (the user's fork)
- `upstream` → `https://github.com/pingdotgg/t3code.git` (the source repo)

## Sync upstream into the fork

Run when the user says "sync upstream", "pull in upstream", "update from main", etc.

1. Confirm clean working tree (`git status`). If dirty, stop and ask the user.
2. Fast-forward `main` to `upstream/main`:
   ```bash
   git fetch upstream
   git checkout main
   git merge --ff-only upstream/main
   git push origin main
   ```
   If the fast-forward fails, STOP — `main` has been polluted with local commits and needs investigation. Do not force-push.
3. Show a summary of the upstream changes that will be integrated:
   ```bash
   git log --oneline my-patch..main
   ```

## Bring upstream into `my-patch`

The user can choose **merge** (default) or **rebase**. Default to merge unless they ask for rebase.

### Merge (default — safe, no force-push)

```bash
git checkout my-patch
git merge main
```

- **Build the active patch index FIRST** before resolving any conflict:
  ```bash
  node scripts/list-patches.mjs
  ```
  This walks `main..my-patch` and lists every active patch with its slug + latest commit SHA. For each conflict you'll need to read the relevant commit body (`git show <sha>`) — that's the spec.
- For each conflict: identify which `Patch-Id` the conflicted code corresponds to (use `git blame` on the conflicted region if unsure → trace back to a commit with a `Patch-Id` trailer). Resolve to satisfy that commit's `Desired behavior` and `Acceptance criteria`. The diff is advisory; the spec body is authoritative.
- If upstream's rewrite makes the original implementation shape impossible, **re-implement from the spec** rather than mechanically reapplying the old diff. Then add a follow-up commit with the same `Patch-Id`, `Patch-Status: active`, and an updated `Implementation notes` section.
- If a patch's spec is no longer reachable on the new upstream code at all, surface this to the user — don't silently drop it. Together, decide whether to re-scope, supersede (new `Patch-Id` + `Supersedes:`), or drop (commit with `Patch-Status: dropped`).
- After resolution, run `bun fmt`, `bun lint`, `bun typecheck`. All must pass before completing the merge.
- Verify each active patch's acceptance criteria are still satisfied on the merged result.
- The merge commit message: `merge upstream into my-patch (<short upstream summary>)`. Merge commits do NOT need `Patch-Id` trailers (the hook skips them).
- Do NOT auto-push. Let the user verify, then push via the normal push flow.

### Rebase (only when explicitly requested)

```bash
git checkout my-patch
git rebase main
```

- Rebase rewrites history → requires `git push --force-with-lease origin my-patch`.
- Same conflict-resolution principle as merge: **build the patch index, resolve to spec (the commit body), not to diff.** Re-implement from intent when the original shape no longer fits.
- During interactive rebase, you may need to re-author commit bodies if intent has clarified — that's fine; keep the same `Patch-Id` and restate the full current spec.
- After resolution, run `bun fmt`, `bun lint`, `bun typecheck`, and verify acceptance criteria for each active patch.
- Confirm with the user before force-pushing.

## Hard rules

- **Never commit to `main`.** If the user is on `main` and asks to commit, switch to `my-patch` (or a feature branch off it) first and confirm.
- **Never force-push to `main`.**
- **Never delete `my-patch`.** It is the source of truth for local divergence.
- **Commit messages are the source of truth for fork intent**, not the diff. Each commit on `my-patch` carries `Patch-Id` + spec body (see the `commit-intent` skill). During conflict resolution, treat the commit body's `Desired behavior` + `Acceptance criteria` as authoritative; the prior code shape is advisory only. Use `node scripts/list-patches.mjs` to enumerate active patches.
- The default branch on the GitHub fork (`origin`) should be `my-patch` so PRs target it automatically. If the user asks to change the default branch, do it via `gh repo edit --default-branch <name>`.

## Starting new work

When the user begins a feature on this repo:

1. Ensure they're on `my-patch` (or a fresh branch off it). Never start work from `main`.
2. If `my-patch` is more than a few weeks behind `main`, suggest syncing upstream first.

## Coding strategy: minimize merge friction

This is the most important section. **How code is structured here determines whether upstream syncs take 5 minutes or 5 hours.** Always optimize for "small, isolated, stable surface area against upstream files." Apply these rules when writing new code or when reviewing changes the user proposes.

### Prefer ADD over MODIFY

In order of preference:

1. **New file, new feature** — zero merge risk. Always the first choice.
2. **New file that imports/extends an upstream file** — wrapper component, subclass, decorator, higher-order function. Touches upstream surface only at import sites.
3. **Tiny, additive edit to an upstream file** — one new prop, one new branch, one new export.
4. **Rewriting an upstream function** — last resort. High merge risk on every upstream sync.

If the agent finds itself writing inside an upstream-owned file, **stop and ask: can this be extracted into a sibling file or wrapper?** Usually yes.

### Concrete patterns

- **Wrapper components.** Don't fork `<DiffPanel>`. Add `<DiffPanelPatched>` in a new file that wraps or composes `<DiffPanel>`, then change a single import site (or a single registry entry) to use it. The single-line redirect is the only upstream-touching diff.
- **Override modules.** When upstream exports a function you want to change, re-export from a local module: `export { fn as upstreamFn } from "upstream/path"; export const fn = (...) => { /* patched */ };` and switch the few call sites.
- **Adapters at the boundary.** Apply customizations as close to the I/O boundary as possible (server entrypoint, app shell, route registry) — those touch fewer upstream-owned files than deep edits.
- **Config / feature flags.** Prefer adding a flag in a config file the agent owns rather than inline-conditionalizing inside upstream code.
- **Sentinel comments.** When an upstream-file edit is unavoidable, wrap it with `// PATCH: <one-line reason>` / `// END PATCH` so future rebases find every local edit via grep.
- **Group local code.** When introducing multiple new files for a single patch, place them under a clearly-named directory (e.g. `apps/web/src/patches/<feature>/`) so the patch surface is one folder, not scattered.

### Things to avoid

- **Reformatting upstream files.** Don't run formatters across upstream-owned files unless changing a line the patch already owns. Whitespace churn = phantom conflicts.
- **Renaming upstream symbols.** A rename touches every call site upstream sees → pathological merge conflicts. Add an alias instead.
- **Reordering imports / functions.** Same reason. Append, don't reshuffle.
- **Drive-by cleanups in upstream files.** Tempting, but every "while I'm here" change adds to merge cost forever. Open a PR upstream instead, or leave it alone.
- **Mixing patches with refactors.** One change, one purpose, one PATCH.md entry. Don't bundle a refactor of an upstream file with a feature addition.

### When proposing a change to the user

If the user asks for a feature that, as written, would heavily modify an upstream file, **propose the wrapper/adapter alternative first** and explain the merge cost of the direct edit. Let them choose, but make the trade-off visible.

### Cross-reference with patches

Every active patch (each unique `Patch-Id` on `my-patch`) should have a corresponding **shape** in the codebase that matches one of the patterns above. The `Upstream-Risk` trailer is a direct function of structural choice: new wrapper file → `low`; inline edit to an actively-changing upstream file → `high`. If a patch is `high`, either restructure it or accept that you'll re-implement it from spec on most upstream syncs.

## Reference

- Fork intent is stored in commit messages on `my-patch`. The `commit-intent` skill defines the message format and required trailers.
- `node scripts/list-patches.mjs` builds the active-patch index from `git log main..my-patch`. Pass `--all` to include superseded/dropped, `--json` for machine-readable output.
- `scripts/hooks/pre-push` enforces that every non-merge commit being pushed from `my-patch` (or `feat/*` / `fix/*` / `patch/*`) has valid `Patch-Id` + `Patch-Status` trailers.
- Upstream docs / reference repos are listed in `AGENTS.md`.
