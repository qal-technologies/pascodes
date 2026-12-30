import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import path from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const root = process.cwd();

function loadTypeScript(relativePath, dependencies = {}) {
  const filename = path.join(root, relativePath);
  const source = readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const compiledModule = { exports: {} };
  const localRequire = (specifier) => {
    if (Object.hasOwn(dependencies, specifier)) return dependencies[specifier];
    throw new Error(`Unexpected dependency "${specifier}" in ${relativePath}`);
  };
  vm.runInNewContext(
    `(function(exports, require, module, __filename, __dirname) { ${output}\n})`,
    { console, Math, Object, RegExp },
    { filename: relativePath },
  )(compiledModule.exports, localRequire, compiledModule, filename, path.dirname(filename));
  return compiledModule.exports;
}

const siteConfig = loadTypeScript("lib/site-config.ts");
const estimator = loadTypeScript("lib/price-estimator.ts", {
  "./site-config": siteConfig,
});

test("base portfolio estimate uses configured base and per-page pricing", () => {
  const result = estimator.estimatePrice({
    projectType: "portfolio",
    pages: 4,
    description: "A simple portfolio website",
  });
  assert.equal(result.price, 300);
  assert.equal(result.priceBreakdown["4 Pages"], 200);
  assert.equal(result.priceBreakdown["Complexity & Type Overhead"], undefined);
});

test("e-commerce estimate applies its configured base and multiplier", () => {
  const result = estimator.estimatePrice({
    projectType: "e-commerce",
    pages: 4,
    description: "A basic online store",
  });
  assert.equal(result.price, 1950);
  assert.equal(result.priceBreakdown["e-commerce Base Logic"], 1000);
});

test("keyword pricing matches whole words rather than substrings", () => {
  const result = estimator.estimatePrice({
    projectType: "portfolio",
    pages: 4,
    description: "Add a cart and cartography illustration",
  });
  assert.equal(result.price, 380);
  assert.equal(result.priceBreakdown["Feature: cart"], 80);
  assert.equal(result.priceBreakdown["Feature: cartography"], undefined);
});

test("package scripts expose all required quality gates", () => {
  const packageJson = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(packageJson.scripts.lint, "eslint");
  assert.equal(packageJson.scripts.typecheck, "tsc --noEmit");
  assert.equal(packageJson.scripts.test, "node --test tests/*.test.mjs");
  assert.equal(packageJson.scripts.build, "next build");
});
