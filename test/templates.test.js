import test from "node:test";
import assert from "node:assert/strict";

import {
  CATEGORIES,
  scaffold,
  templateById,
  templateIds,
  validatePackageName,
  moduleNameFrom,
} from "../src/templates.js";

test("templateIds includes all expected categories", () => {
  const ids = templateIds();
  for (const expected of ["mz", "mz+c", "mz+cpp", "mz+rust", "mz+go", "mz+py", "mz+js"]) {
    assert.ok(ids.includes(expected), `missing ${expected}`);
  }
});

test("templateById returns null for unknown", () => {
  assert.equal(templateById("nope"), null);
});

test("validatePackageName", () => {
  assert.equal(validatePackageName("my-pkg"), null);
  assert.equal(validatePackageName("my_pkg2"), null);
  assert.equal(validatePackageName("a"), null);
  assert.notEqual(validatePackageName(""), null);
  assert.notEqual(validatePackageName("9bad"), null);
  assert.notEqual(validatePackageName("-bad"), null);
  assert.notEqual(validatePackageName("bad name"), null);
});

test("moduleNameFrom", () => {
  assert.equal(moduleNameFrom("my-mod"), "my_mod");
  assert.equal(moduleNameFrom("math"), "math");
});

test("mz scaffold produces expected files", () => {
  const files = scaffold("mz", {
    name: "demo",
    moduleName: "demo",
    version: "0.1.0",
    description: "demo pkg",
  });
  for (const p of ["mozhi.toml", "src/main.mz", "tests/basic.test.mz", "README.md", ".gitignore"]) {
    assert.ok(files.has(p), `missing ${p}`);
  }
  assert.match(files.get("mozhi.toml"), /name = "demo"/);
  assert.match(files.get("src/main.mz"), /pub fn hello/);
});

test("mz+c scaffold produces MZX layout", () => {
  const files = scaffold("mz+c", {
    name: "my-mod",
    moduleName: "my_mod",
    version: "0.1.0",
    description: "demo",
  });
  for (const p of [
    "mozhi.toml",
    "sdk/include/mzx_abi.h",
    "module/mzx_value_helpers.c",
    "module/my_mod.c",
    "tests/smoke.sh",
  ]) {
    assert.ok(files.has(p), `missing ${p}`);
  }
  const toml = files.get("mozhi.toml");
  assert.match(toml, /\[build\]/);
  assert.match(toml, /language = "c"/);
  assert.match(toml, /\[mzx\]/);
  assert.match(toml, /module = "my_mod"/);
  assert.match(toml, /\[release\]/);
  const c = files.get("module/my_mod.c");
  assert.match(c, /"my-mod"/); // container identity = package name
  assert.match(c, /mz_module_init/);
});

test("mz+cpp scaffold uses .cpp helpers", () => {
  const files = scaffold("mz+cpp", {
    name: "my-mod",
    moduleName: "my_mod",
    version: "0.1.0",
    description: "demo",
  });
  assert.ok(files.has("module/mzx_value_helpers.cpp"));
  assert.ok(files.has("module/my_mod.cpp"));
  assert.match(files.get("mozhi.toml"), /language = "cpp"/);
});

test("mz+rust scaffold has Cargo.toml and lib.rs", () => {
  const files = scaffold("mz+rust", {
    name: "my-mod",
    moduleName: "my_mod",
    version: "0.1.0",
    description: "demo",
  });
  assert.ok(files.has("Cargo.toml"));
  assert.ok(files.has("src/lib.rs"));
  assert.match(files.get("mozhi.toml"), /language = "rust"/);
});

test("mz+go scaffold has go.mod and cgo source", () => {
  const files = scaffold("mz+go", {
    name: "my-mod",
    moduleName: "my_mod",
    version: "0.1.0",
    description: "demo",
  });
  assert.ok(files.has("go.mod"));
  assert.ok(files.has("module/my_mod.go"));
  assert.ok(files.has("module/mzx_value_helpers.c"));
  assert.match(files.get("mozhi.toml"), /build_command/);
});

test("mz+py and mz+js scaffolds produce hybrid layout", () => {
  const py = scaffold("mz+py", {
    name: "my-pkg",
    moduleName: "my_pkg",
    version: "0.1.0",
    description: "demo",
  });
  assert.ok(py.has("python/tool.py"));
  assert.ok(py.has("src/main.mz"));

  const js = scaffold("mz+js", {
    name: "my-pkg",
    moduleName: "my_pkg",
    version: "0.1.0",
    description: "demo",
  });
  assert.ok(js.has("js/tool.mjs"));
  assert.ok(js.has("package.json"));
  assert.ok(js.has("src/main.mz"));
});
