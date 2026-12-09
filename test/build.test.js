import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { SHELL_ASSETS } from "../radio-core.js";

const buildScript = fileURLToPath(new URL("../scripts/build.mjs", import.meta.url));
const assets = [...SHELL_ASSETS.map((asset) => asset.slice(2)), "sw.js", ".nojekyll"];

function fixture(t, { missing } = {}) {
  const root = mkdtempSync(join(tmpdir(), "ganesh-build-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "_site"));
  writeFileSync(join(root, "_site", "index.html"), "Previous working build\n");
  for (const asset of assets) {
    if (asset !== missing) writeFileSync(join(root, asset), `Synthetic ${asset}\n`);
  }
  return root;
}

function runBuild(root) {
  return spawnSync(process.execPath, [buildScript], { cwd: root, encoding: "utf8" });
}

test("a missing runtime input leaves the previous build untouched", (t) => {
  const root = fixture(t, { missing: ".nojekyll" });

  const result = runBuild(root);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Build input missing: \.nojekyll/);
  assert.equal(readFileSync(join(root, "_site", "index.html"), "utf8"), "Previous working build\n");
  assert.equal(existsSync(join(root, "_site", "styles.css")), false);
});

test("a complete set of inputs replaces the previous generated site", (t) => {
  const root = fixture(t);

  const result = runBuild(root);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(root, "_site", "index.html"), "utf8"), "Synthetic index.html\n");
  assert.equal(existsSync(join(root, "_site", ".nojekyll")), true);
});
