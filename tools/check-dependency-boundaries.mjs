import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const ALLOWED = {
  "packages/contracts": [],
  "packages/domain": ["@gradcheck/contracts"],
  "packages/mongo": ["@gradcheck/contracts"],
  "packages/mineru-client": ["@gradcheck/contracts"],
  "apps/web": ["@gradcheck/contracts", "@gradcheck/domain"],
  "apps/api": ["@gradcheck/contracts", "@gradcheck/domain", "@gradcheck/mongo"],
  "apps/worker": [
    "@gradcheck/contracts",
    "@gradcheck/domain",
    "@gradcheck/mongo",
    "@gradcheck/mineru-client",
  ],
};

const errors = [];
function check(condition, message) {
  console.log(`${condition ? "PASS" : "FAIL"} ${message}`);
  if (!condition) errors.push(message);
}

const manifests = [];
for (const group of ["apps", "packages"]) {
  for (const entry of readdirSync(join(ROOT, group), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = `${group}/${entry.name}/package.json`;
    const pkg = JSON.parse(readFileSync(join(ROOT, path), "utf8"));
    const deps = Object.keys({
      ...pkg.dependencies,
      ...pkg.devDependencies,
      ...pkg.peerDependencies,
      ...pkg.optionalDependencies,
    }).filter((name) => name.startsWith("@gradcheck/"));
    manifests.push({ path, dir: `${group}/${entry.name}`, deps });
  }
}

check(manifests.length === 7, `expected 7 workspace manifests, found ${manifests.length}`);
for (const manifest of manifests) check(manifest.dir in ALLOWED, `known workspace manifest: ${manifest.path}`);

const byPath = new Map(manifests.map((m) => [m.path, m.deps]));
const webDeps = byPath.get("apps/web/package.json") ?? [];
check(
  !webDeps.some((d) => d === "@gradcheck/mongo" || d === "@gradcheck/mineru-client"),
  "apps/web does not depend on packages/mongo or packages/mineru-client",
);
const apiDeps = byPath.get("apps/api/package.json") ?? [];
check(
  !apiDeps.includes("@gradcheck/mineru-client"),
  "apps/api does not depend on packages/mineru-client",
);
const packageDeps = manifests.filter((m) => m.path.startsWith("packages/"));
check(
  packageDeps.every((m) => m.deps.every((d) => !["@gradcheck/web", "@gradcheck/api", "@gradcheck/worker"].includes(d))),
  "packages/* do not depend on apps/*",
);
for (const manifest of manifests) {
  const allowed = ALLOWED[manifest.dir] ?? [];
  check(
    manifest.deps.every((d) => allowed.includes(d)),
    `dependency direction: ${manifest.path} -> [${manifest.deps.join(", ")}]`,
  );
}

if (errors.length > 0) {
  console.error(`dependency boundary check failed: ${errors.length} violation(s)`);
  process.exit(1);
}
console.log(`dependency boundary check passed: ${manifests.length} manifests`);
