#!/usr/bin/env node
// Builds the current "patch index" for my-patch by walking
// `main..my-patch` (or HEAD if not on main), reading Patch-Id and
// Patch-Status trailers from each non-merge commit, and printing one
// row per Patch-Id with its latest status.
//
// Usage:
//   node scripts/list-patches.mjs            # active only (default)
//   node scripts/list-patches.mjs --all      # include superseded + dropped
//   node scripts/list-patches.mjs --json     # machine-readable

import { execSync } from "node:child_process";

const args = new Set(process.argv.slice(2));
const wantAll = args.has("--all");
const wantJson = args.has("--json");

function sh(cmd) {
  return execSync(cmd, { encoding: "utf8" }).trim();
}

let base;
try {
  base = sh("git rev-parse --verify --quiet refs/heads/main");
  base = "main";
} catch {
  base = sh("git rev-parse --verify --quiet origin/main") ? "origin/main" : "";
}

const head = sh("git rev-parse --abbrev-ref HEAD");
const range = base ? `${base}..HEAD` : "HEAD";

const shas = sh(`git rev-list --no-merges --reverse ${range}`).split("\n").filter(Boolean);

const byId = new Map();

for (const sha of shas) {
  const msg = sh(`git log -1 --format=%B ${sha}`);
  const subject = sh(`git log -1 --format=%s ${sha}`);
  const date = sh(`git log -1 --format=%cs ${sha}`);

  const trailers = sh(`git log -1 --format=%B ${sha} | git interpret-trailers --parse`)
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const idx = line.indexOf(":");
      if (idx < 0) return null;
      return [line.slice(0, idx).trim().toLowerCase(), line.slice(idx + 1).trim()];
    })
    .filter(Boolean);

  const get = (key) => {
    const found = trailers.find(([k]) => k === key);
    return found ? found[1] : null;
  };

  const patchId = get("patch-id");
  if (!patchId) continue;

  const patchStatus = get("patch-status") || "active";
  const upstreamRisk = get("upstream-risk") || "";
  const supersedes = trailers.filter(([k]) => k === "supersedes").map(([, v]) => v);
  const dependsOn = trailers.filter(([k]) => k === "depends-on").map(([, v]) => v);

  byId.set(patchId, {
    patchId,
    status: patchStatus,
    upstreamRisk,
    supersedes,
    dependsOn,
    sha: sha.slice(0, 12),
    subject,
    date,
  });
}

const rows = [...byId.values()].filter((r) => wantAll || r.status === "active");

if (wantJson) {
  console.log(JSON.stringify({ branch: head, base, count: rows.length, patches: rows }, null, 2));
  process.exit(0);
}

if (rows.length === 0) {
  console.log(`No patches found on ${head} (range: ${range}).`);
  process.exit(0);
}

console.log(`Patch index for ${head} (range: ${range})`);
console.log("=".repeat(72));

for (const r of rows) {
  const risk = r.upstreamRisk ? ` [risk: ${r.upstreamRisk}]` : "";
  console.log("");
  console.log(`${r.patchId}  (${r.status}${risk})`);
  console.log(`  ${r.sha}  ${r.date}  ${r.subject}`);
  if (r.supersedes.length) console.log(`  supersedes: ${r.supersedes.join(", ")}`);
  if (r.dependsOn.length) console.log(`  depends-on: ${r.dependsOn.join(", ")}`);
}

console.log("");
console.log(`${rows.length} patch(es) shown. Run with --all to include superseded/dropped.`);
