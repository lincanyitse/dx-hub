import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const packageDir = path.dirname(fileURLToPath(import.meta.url));
const spec = path.resolve(packageDir, "../../../../contracts/openapi.yaml");
const output = path.resolve(packageDir, "src/schema.d.ts");
const cli = path.join(
  path.dirname(require.resolve("openapi-typescript/package.json")),
  "bin/cli.js",
);

const result = spawnSync(
  process.execPath,
  [cli, spec, "--output", output, "--alphabetize"],
  { stdio: "inherit" },
);

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const banner = "/* 自动生成，勿手改。来源：contracts/openapi.yaml */\n";
const generated = readFileSync(output, "utf8").replace(/^\/\* 自动生成[\s\S]*?\*\/\n+/, "");
writeFileSync(output, banner + generated);
