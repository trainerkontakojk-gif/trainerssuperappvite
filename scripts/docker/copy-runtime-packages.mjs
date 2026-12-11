// Copies only the named packages and everything they depend on out of a
// `pnpm deploy --legacy` node_modules folder, keeping pnpm's layout and
// relative symlinks, so the result resolves exactly like the original.
//
// Used by Dockerfile.web: the static web server needs serve-handler only,
// while the web app's full production tree (React, Supabase, the API's
// workspace packages and their dependencies) is about 330 MB and would be
// downloaded by the Coolify VPS for nothing.
//
// Usage: node copy-runtime-packages.mjs <from/node_modules> <to/node_modules> <package>...
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  symlinkSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";

const [from, to, ...roots] = process.argv.slice(2);
if (!from || !to || roots.length === 0) {
  console.error(
    "Usage: node copy-runtime-packages.mjs <from/node_modules> <to/node_modules> <package>...",
  );
  process.exit(64);
}

const store = path.join(realpathSync(from), ".pnpm");
const entries = new Set();

function storeEntryOf(packagePath) {
  const relative = path.relative(store, realpathSync(packagePath));
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`${packagePath} is not inside ${store}`);
  }
  return relative.split(path.sep)[0];
}

function packageNamesIn(nodeModules) {
  return readdirSync(nodeModules).flatMap((name) => {
    if (name.startsWith(".")) return [];
    if (!name.startsWith("@")) return [name];
    return readdirSync(path.join(nodeModules, name)).map((child) =>
      path.join(name, child),
    );
  });
}

function collect(packagePath) {
  const entry = storeEntryOf(packagePath);
  if (entries.has(entry)) return;
  entries.add(entry);
  // pnpm puts a package's own dependencies next to it, as symlinks in
  // .pnpm/<entry>/node_modules.
  const siblings = path.join(store, entry, "node_modules");
  for (const name of packageNamesIn(siblings)) {
    collect(path.join(siblings, name));
  }
}

for (const name of roots) collect(path.join(from, name));

for (const entry of [...entries].sort()) {
  cpSync(path.join(store, entry), path.join(to, ".pnpm", entry), {
    recursive: true,
    verbatimSymlinks: true,
  });
}
for (const name of roots) {
  const link = path.join(to, name);
  mkdirSync(path.dirname(link), { recursive: true });
  symlinkSync(readlinkSync(path.join(from, name)), link);
}

console.log(
  `Copied ${roots.join(", ")} with ${entries.size} package folders to ${to}`,
);
