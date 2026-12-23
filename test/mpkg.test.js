import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  MAX_PACKAGES,
  parsePackageList,
  parsePackageTag,
  scaffoldMultiPackage,
  validatePackageNames,
} from "../src/mpkg.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(ROOT, "..", "src", "index.js");

// --- parsePackageList ---

test("parsePackageList splits and trims", () => {
  assert.deepEqual(parsePackageList("calendar,encoding,mathx"), ["calendar", "encoding", "mathx"]);
  assert.deepEqual(parsePackageList(" a , b "), ["a", "b"]);
  assert.deepEqual(parsePackageList("one"), ["one"]);
});

test("parsePackageList rejects empty spec, empty segments, trailing comma", () => {
  assert.throws(() => parsePackageList(""), /Missing package list/);
  assert.throws(() => parsePackageList("   "), /Missing package list/);
  assert.throws(() => parsePackageList("a,,b"), /Empty package name at position 2/);
  assert.throws(() => parsePackageList("a,b,"), /Empty package name at position 3/);
  assert.throws(() => parsePackageList(",a"), /Empty package name at position 1/);
});

// --- validatePackageNames ---

test("validatePackageNames accepts a good list", () => {
  assert.equal(validatePackageNames(["calendar", "encoding", "mathx"]), null);
});

test("validatePackageNames rejects duplicates", () => {
  const err = validatePackageNames(["a", "b", "a"]);
  assert.match(err, /Duplicate package name 'a'/);
});

test("validatePackageNames rejects path traversal and illegal names", () => {
  for (const bad of ["../evil", "a/b", "a\\b", "..", ".", "9bad", "-bad", "bad name", "pkg.name"]) {
    const err = validatePackageNames([bad]);
    assert.notEqual(err, null, `expected rejection for '${bad}'`);
    assert.match(err, /Invalid package name/);
  }
});

test("validatePackageNames rejects oversized lists", () => {
  const tooMany = Array.from({ length: MAX_PACKAGES + 1 }, (_, i) => `p${i}`);
  assert.match(validatePackageNames(tooMany), /Too many packages/);
  const ok = Array.from({ length: MAX_PACKAGES }, (_, i) => `p${i}`);
  assert.equal(validatePackageNames(ok), null);
});

// --- parsePackageTag ---

test("parsePackageTag accepts <pkg>.v<semver>", () => {
  assert.deepEqual(parsePackageTag("calendar.v1.0.0"), { pkg: "calendar", version: "1.0.0" });
  assert.deepEqual(parsePackageTag("mathx.v0.1.0"), { pkg: "mathx", version: "0.1.0" });
  assert.deepEqual(parsePackageTag("my-pkg_2.v12.34.56"), { pkg: "my-pkg_2", version: "12.34.56" });
});

test("parsePackageTag rejects wrong formats", () => {
  for (const bad of [
    "v1.0.0", // mpi-style tag, not a package tag
    "calendar.v1.0", // incomplete semver
    "calendar.v1", // incomplete semver
    "calendar_1.0.0", // missing .v
    "calendar.v01.0.0", // leading zero
    ".v1.0.0", // missing package name
    "1pkg.v1.0.0", // must start with a letter
    "calendar.V1.0.0", // uppercase V
    "", "a.v1.0.0.extra",
  ]) {
    assert.equal(parsePackageTag(bad), null, `expected null for '${bad}'`);
  }
});

// --- scaffoldMultiPackage ---

test("scaffoldMultiPackage builds root manifest + one scaffold per package", () => {
  const files = scaffoldMultiPackage({
    names: ["calendar", "encoding", "mathx"],
    templateId: "mz",
    repoName: "my-repo",
  });

  // Root files
  assert.ok(files.has("package.yml"), "missing package.yml");
  assert.ok(files.has("README.md"), "missing root README.md");
  assert.ok(files.has(".gitignore"), "missing root .gitignore");
  assert.ok(
    files.has(".github/workflows/package-release.yml"),
    "missing generated package-release workflow",
  );
  const wf = files.get(".github/workflows/package-release.yml");
  assert.match(wf, /"\*\.v\*"/); // trigger on <pkg>.v* tags
  assert.match(wf, /packages\/\$\{\{ needs\.detect\.outputs\.pkg \}\}/);

  const yml = files.get("package.yml");
  assert.match(yml, /type: multi-package/);
  for (const n of ["calendar", "encoding", "mathx"]) {
    assert.match(yml, new RegExp(`- name: ${n}`));
    assert.match(yml, new RegExp(`path: packages/${n}`));
    assert.match(yml, new RegExp(`version: 0\\.1\\.0`));
  }
  // Root README documents packages
  const readme = files.get("README.md");
  assert.match(readme, /multi-package/);
  assert.match(readme, /packages\/calendar/);
  assert.match(readme, /calendar\.v0\.1\.0/);

  // Per-package scaffold (same engine as mpi init)
  for (const n of ["calendar", "encoding", "mathx"]) {
    for (const rel of [
      `packages/${n}/mozhi.toml`,
      `packages/${n}/src/main.mz`,
      `packages/${n}/tests/basic.test.mz`,
      `packages/${n}/examples/demo.mz`,
      `packages/${n}/README.md`,
      `packages/${n}/CHANGELOG.md`,
    ]) {
      assert.ok(files.has(rel), `missing ${rel}`);
    }
    const toml = files.get(`packages/${n}/mozhi.toml`);
    assert.match(toml, new RegExp(`name = "${n}"`));
    assert.match(toml, /version = "0\.1\.0"/);
    const main = files.get(`packages/${n}/src/main.mz`);
    assert.match(main, new RegExp(`import ${n}`));
  }
});

test("scaffoldMultiPackage supports a shared native template", () => {
  const files = scaffoldMultiPackage({
    names: ["mathx", "codec"],
    templateId: "mz+rust",
    repoName: "native-repo",
  });
  for (const n of ["mathx", "codec"]) {
    assert.ok(files.has(`packages/${n}/Cargo.toml`), `missing Cargo.toml for ${n}`);
    assert.ok(files.has(`packages/${n}/src/lib.rs`), `missing lib.rs for ${n}`);
    assert.match(files.get(`packages/${n}/mozhi.toml`), /\[release\]/);
    assert.match(files.get(`packages/${n}/mozhi.toml`), /format = "mzx"/);
  }
});

test("scaffoldMultiPackage validates before generating", () => {
  assert.throws(() => scaffoldMultiPackage({ names: ["a", "a"], templateId: "mz", repoName: "x" }), /Duplicate/);
  assert.throws(() => scaffoldMultiPackage({ names: ["../x"], templateId: "mz", repoName: "x" }), /Invalid package name/);
  assert.throws(() => scaffoldMultiPackage({ names: ["ok"], templateId: "nope", repoName: "x" }), /Unknown template/);
});

// --- CLI end-to-end (validate-before-write, on-disk layout) ---

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "mpi-mpkg-"));
}

test("mpi init --mpkg creates the on-disk multi-package repo", () => {
  const dir = tmpdir();
  execFileSync(process.execPath, [CLI, "init", "my-repo", "--mpkg", "calendar,encoding,mathx"], {
    cwd: dir,
    encoding: "utf8",
  });
  const repo = path.join(dir, "my-repo");
  assert.ok(fs.existsSync(path.join(repo, "package.yml")));
  const yml = fs.readFileSync(path.join(repo, "package.yml"), "utf8");
  assert.match(yml, /type: multi-package/);
  assert.match(yml, /- name: calendar/);
  for (const n of ["calendar", "encoding", "mathx"]) {
    for (const rel of [
      path.join(repo, "packages", n, "mozhi.toml"),
      path.join(repo, "packages", n, "src", "main.mz"),
      path.join(repo, "packages", n, "tests", "basic.test.mz"),
      path.join(repo, "packages", n, "examples", "demo.mz"),
    ]) {
      assert.ok(fs.existsSync(rel), `missing ${rel}`);
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test("mpi init --mpkg defaults to template mz and ./mpkg target", () => {
  const dir = tmpdir();
  execFileSync(process.execPath, [CLI, "init", "--mpkg", "alpha,beta"], {
    cwd: dir,
    encoding: "utf8",
  });
  const repo = path.join(dir, "mpkg");
  assert.ok(fs.existsSync(path.join(repo, "packages", "alpha", "mozhi.toml")));
  const toml = fs.readFileSync(path.join(repo, "packages", "alpha", "mozhi.toml"), "utf8");
  assert.match(toml, /name = "alpha"/);
  assert.doesNotMatch(toml, /\[release\]/, "pure mz template has no [release] mzx section");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("mpi init --mpkg --template mz+rust scaffolds native packages", () => {
  const dir = tmpdir();
  execFileSync(
    process.execPath,
    [CLI, "init", "--mpkg", "alpha,beta", "--template", "mz+rust"],
    { cwd: dir, encoding: "utf8" },
  );
  assert.ok(fs.existsSync(path.join(dir, "mpkg", "packages", "alpha", "Cargo.toml")));
  assert.ok(fs.existsSync(path.join(dir, "mpkg", "packages", "beta", "src", "lib.rs")));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("invalid --mpkg list fails without writing anything", () => {
  const dir = tmpdir();
  const r = spawnSync(process.execPath, [CLI, "init", "my-repo", "--mpkg", "a,a"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Duplicate package name 'a'/);
  assert.equal(fs.existsSync(path.join(dir, "my-repo")), false, "nothing must be written on validation failure");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("path traversal package name fails without writing anything", () => {
  const dir = tmpdir();
  const r = spawnSync(process.execPath, [CLI, "init", "my-repo", "--mpkg", "a,../evil"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Invalid package name/);
  assert.equal(fs.existsSync(path.join(dir, "my-repo")), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("unknown shared template fails without writing anything", () => {
  const dir = tmpdir();
  const r = spawnSync(process.execPath, [CLI, "init", "--mpkg", "a,b", "--template", "nope"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Unknown template 'nope'/);
  assert.equal(fs.existsSync(path.join(dir, "mpkg")), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("mpi --version reports 0.3.0", () => {
  const out = execFileSync(process.execPath, [CLI, "--version"], { encoding: "utf8" });
  assert.equal(out.trim(), "0.3.0");
});
