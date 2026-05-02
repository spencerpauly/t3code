---
name: commit-intent
description: ALWAYS use when committing or pushing on this repo's my-patch branch (or any feature branch destined for it). Every commit must carry the full INTENT of its divergence from upstream — written as a self-contained spec inside the commit message body — at a level of abstraction that an AI could use to re-derive the patch on top of arbitrary future upstream code, even after upstream entirely rewrites the relevant files. Triggers on any commit, push, ship, or merge intent.
---

# Commit-Intent

This fork stores patch intent **directly in commit messages**. There is no separate spec file. Each commit body is a self-contained mini-spec; the latest commit for a given `Patch-Id` reflects that patch's current intent.

## Why

If upstream rewrites every file the fork touches, the diff is gone — but the intent of every divergence must be recoverable. An AI agent (or human) reading `git log my-patch ^main` cold must be able to reconstruct what the fork wants to be true and re-implement it on top of arbitrary upstream code. The commit message is the spec.

## When this skill runs

ALWAYS run this skill when committing or pushing while:

- Current branch is `my-patch`, OR
- Current branch is a feature branch that will be merged into `my-patch`

Do NOT run on `main` (clean upstream mirror).

A `pre-push` git hook (`scripts/hooks/pre-push`) blocks pushes if any non-merge commit in the push range is missing `Patch-Id:` or `Patch-Status:` trailers, or if `Patch-Status` has an invalid value. Bypass with `PATCH_SKIP=1 git push` only for genuine emergencies.

## Commit message structure

Every commit on these branches MUST have this shape:

```
<imperative subject, ≤ 72 chars>

## Problem

What user need or upstream-behavior gap does this commit address? Why does the fork diverge here? Describe the world without the patch — what's wrong, what's missing, what's broken from the user/operator/integrator perspective. Code-agnostic.

## Desired behavior

The behavior the patch wants to be true, described observably (UI, API, CLI, performance, log output, file format — whatever surfaces the user sees). Do NOT describe code structure here. Describe outcomes. This is the section an AI uses to re-implement on top of new code.

Reference upstream concepts by ROLE not by symbol name (e.g. "the diff-rendering surface", not "DiffPanel.tsx"). Symbols rename; roles persist.

## Acceptance criteria

- Concrete, testable bullets that determine whether the patch is correctly applied.
- Each bullet should be checkable against a running fork without reading the diff.
- Include negative cases (things that must NOT happen) when relevant.

## Implementation notes (advisory)

How this commit currently shapes the code. Marked advisory — future upstream rewrites may invalidate it; the agent is free to re-implement in a different shape that still satisfies Desired behavior + Acceptance criteria. Mention:

- Files currently touched (or wrappers added)
- Hook points / extension surfaces leveraged
- Why this shape was chosen
- Known fragility against upstream churn

Patch-Id: <stable-kebab-slug>
Patch-Status: active
Upstream-Risk: low | medium | high
```

## Required trailers

Trailers go at the bottom, separated from the body by a blank line, one per line, `Token: value` format.

| Trailer | Required? | Values |
|---|---|---|
| `Patch-Id` | YES | stable kebab-case slug, ≤ 40 chars; never rename across the patch's lifetime |
| `Patch-Status` | YES | `active`, `superseded`, or `dropped` |
| `Upstream-Risk` | recommended | `low`, `medium`, `high` |
| `Supersedes` | when applicable | `Patch-Id` of a previous patch this replaces (separate trailer per slug if multiple) |
| `Depends-On` | when applicable | `Patch-Id` of a patch this requires |

The hook only enforces `Patch-Id` and `Patch-Status` exist with valid values. The rest is convention.

## How patches evolve

Patches are not pinned to a single commit. They evolve via successive commits sharing the same `Patch-Id`:

- **Refining a patch** (better implementation, broader criteria, scope tweak) → new commit with the same `Patch-Id`, `Patch-Status: active`. The new commit body is the *current* spec — restate it fully, do not write deltas. Future readers should not have to walk history to reconstruct intent.
- **Superseding a patch** (replacing its intent with a new approach) → new commit with a NEW `Patch-Id`, `Patch-Status: active`, plus `Supersedes: <old-slug>`. Then a follow-up empty/no-op commit (or include in the same commit) that touches no code with `Patch-Id: <old-slug>`, `Patch-Status: superseded`, and a one-line body explaining why.
- **Dropping a patch** (the divergence is no longer wanted) → revert the code change in a commit with `Patch-Id: <slug>`, `Patch-Status: dropped`, body explaining why.
- **Re-confirming a patch** during a `git log` review without code change → not required. Currentness is implicit in "is the latest `Patch-Id` commit's intent still satisfied by the working tree."

## Resolving "current state" of the fork

Use `bun scripts/list-patches.mjs` (or `node scripts/list-patches.mjs`) to scan `main..my-patch` and print the active patch index — one row per `Patch-Id`, showing the latest status, subject, and commit SHA. This is the equivalent of an old PATCH.md, but generated from git on demand.

## Slug rules

- Lowercase kebab-case, ≤ 40 chars.
- Hint at *intent*, not at file name. Good: `diffpanel-keep-context`. Bad: `modify-diffpanel-tsx`.
- Stable for the patch's life — never rename. If the underlying intent changes meaningfully, that's a new patch with a new slug + `Supersedes:`.

## Worked example

Subject:

```
Keep diff context expanded for short diffs
```

Body:

```
## Problem

Reviewers in this fork's workflow primarily look at small-to-medium diffs (typically <200 changed lines) and lose flow when surrounding context lines are auto-collapsed. Upstream's default heuristic optimizes for very large diffs and collapses aggressively even on short ones, forcing extra clicks per review.

## Desired behavior

Whenever the fork renders a code diff in the review surface, all context lines must be visible by default for diffs under 200 changed lines. Diffs at or above 200 changed lines may collapse normally per upstream behavior. The threshold should be cheap to change later (single constant or config value).

## Acceptance criteria

- A diff with 50 changed lines renders with zero collapsed context regions on first paint.
- A diff with 199 changed lines renders with zero collapsed context regions on first paint.
- A diff with 500 changed lines renders with upstream's default collapse behavior.
- No additional click is required to see context on diffs below the threshold.
- Threshold value is defined exactly once in the codebase and easy to grep for.

## Implementation notes (advisory)

Currently implemented by patching the collapse heuristic in apps/web/src/components/DiffPanel.tsx directly. A wrapper component would be lower-risk; switch to that on next opportunity. The 200-line threshold is hard-coded — promote to a constant module if the patch grows.

Fragile against any upstream refactor that reshapes the collapse logic, replaces DiffPanel, or moves to virtualized rendering.

Patch-Id: diffpanel-keep-context
Patch-Status: active
Upstream-Risk: medium
```

## Hard rules

- **Never** commit on `my-patch` (or branches destined for it) without `Patch-Id` + `Patch-Status` trailers. The hook will reject the push.
- **Never** rename a `Patch-Id` slug. A renamed slug = a new patch with `Supersedes:`.
- **Never** describe code structure in `Desired behavior` — it must survive arbitrary upstream rewrites.
- **Never** treat `Implementation notes` as authoritative. They're a snapshot.
- **Never** write deltas in commit bodies ("changed X to Y"). Restate the full current spec each time the patch evolves. The diff handles deltas.
- **Never** use vague intent (`improvements`, `tweaks`, `cleanup`). If the intent can't be stated concretely, the patch shouldn't exist.
- **No emojis** anywhere in commit messages.

## Workflow

1. Inspect changes:
   ```bash
   git diff --staged
   git diff
   ```

2. Decide: new patch, evolution of existing patch, supersession, or drop. Choose the slug.

3. Write the commit subject (≤ 72 chars, imperative).

4. Write the body in the structure above (Problem → Desired behavior → Acceptance criteria → Implementation notes).

5. Append the trailers (`Patch-Id`, `Patch-Status`, optionally `Upstream-Risk` / `Supersedes` / `Depends-On`).

6. Use a HEREDOC to commit so multi-line content is preserved:
   ```bash
   git commit -m "$(cat <<'EOF'
   <subject>

   <body>

   Patch-Id: ...
   Patch-Status: active
   EOF
   )"
   ```

7. Push normally. The hook will validate.
