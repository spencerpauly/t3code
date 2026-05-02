#!/usr/bin/env node
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

if (!existsSync(".git")) {
  process.exit(0);
}

try {
  execSync("git config core.hooksPath scripts/hooks", { stdio: "ignore" });
  execSync("chmod +x scripts/hooks/pre-push", { stdio: "ignore" });
} catch {
  // best-effort: don't fail install if git config can't be set
}
