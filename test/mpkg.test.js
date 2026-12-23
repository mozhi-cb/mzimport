import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  IMPORT_EXCLUDE_DIRS,
  MAX_PACKAGES,
  checkMpkgRepo,
  importPackage,
  parsePackageList,
  parsePackageTag,
  readRootManifest,
  readTomlIdentity,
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

test("mpi --version reports 0.4.0", () => {
  const out = execFileSync(process.execPath, [CLI, "--version"], { encoding: "utf8" });
  assert.equal(out.trim(), "0.4.0");
});

// --- readRootManifest / readTomlIdentity ---

test("readRootManifest parses a generated package.yml", () => {
  const dir = tmpdir();
  const files = scaffoldMultiPackage({ names: ["alpha", "beta"], templateId: "mz", repoName: "r" });
  fs.writeFileSync(path.join(dir, "package.yml"), files.get("package.yml"), "utf8");
  const manifest = readRootManifest(dir);
  assert.equal(manifest.type, "multi-package");
  assert.deepEqual(
    manifest.packages.map((p) => ({ name: p.name, path: p.path, version: p.version })),
    [
      { name: "alpha", path: "packages/alpha", version: "0.1.0" },
      { name: "beta", path: "packages/beta", version: "0.1.0" },
    ],
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test("readRootManifest rejects missing file and non-multi-package manifests", () => {
  const dir = tmpdir();
  assert.throws(() => readRootManifest(dir), /Not a multi-package repository/);
  fs.writeFileSync(path.join(dir, "package.yml"), "type: single\n");
  assert.throws(() => readRootManifest(dir), /does not declare 'type: multi-package'/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("readTomlIdentity reads name/version and detects mzx kind", () => {
  const dir = tmpdir();
  const files = scaffoldMultiPackage({ names: ["nat"], templateId: "mz+rust", repoName: "r" });
  const tomlPath = path.join(dir, "mozhi.toml");
  fs.writeFileSync(tomlPath, files.get("packages/nat/mozhi.toml"), "utf8");
  const identity = readTomlIdentity(tomlPath);
  assert.equal(identity.name, "nat");
  assert.equal(identity.version, "0.1.0");
  assert.equal(identity.kind, "mzx");
  const libFiles = scaffoldMultiPackage({ names: ["libx"], templateId: "mz", repoName: "r" });
  fs.writeFileSync(tomlPath, libFiles.get("packages/libx/mozhi.toml"), "utf8");
  assert.equal(readTomlIdentity(tomlPath).kind, "source");
  fs.rmSync(dir, { recursive: true, force: true });
});

// --- importPackage ---

function makeRepo(dir, names = ["a", "b"], templateId = "mz") {
  const repo = path.join(dir, "repo");
  const files = scaffoldMultiPackage({ names, templateId, repoName: "repo" });
  for (const [rel, content] of files.entries()) {
    const abs = path.join(repo, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
  }
  return repo;
}

function makeSource(dir, name, version = "1.2.3") {
  const src = path.join(dir, name);
  fs.mkdirSync(src, { recursive: true });
  fs.writeFileSync(
    path.join(src, "mozhi.toml"),
    `[package]\nname = "${name}"\nversion = "${version}"\ndescription = "imported"\nmain = "src/main.mz"\ntype = "library"\n\n[dependencies]\n`,
    "utf8",
  );
  fs.mkdirSync(path.join(src, "src"), { recursive: true });
  fs.writeFileSync(path.join(src, "src", "main.mz"), `echo("hello from ${name}")\n`, "utf8");
  fs.mkdirSync(path.join(src, "build"), { recursive: true });
  fs.writeFileSync(path.join(src, "build", "junk.o"), "binary junk", "utf8");
  fs.mkdirSync(path.join(src, ".git"), { recursive: true });
  fs.writeFileSync(path.join(src, ".git", "HEAD"), "ref: refs/heads/main\n", "utf8");
  return src;
}

test("importPackage copies files, excludes junk dirs and updates the manifest", () => {
  const dir = tmpdir();
  const repo = makeRepo(dir, ["a", "b"]);
  const src = makeSource(dir, "calendar");
  const result = importPackage({ repoDir: repo, srcDir: src });
  assert.equal(result.name, "calendar");
  assert.equal(result.version, "1.2.3");
  assert.equal(result.kind, "source");
  assert.ok(fs.existsSync(path.join(repo, "packages", "calendar", "mozhi.toml")));
  assert.ok(fs.existsSync(path.join(repo, "packages", "calendar", "src", "main.mz")));
  assert.ok(!fs.existsSync(path.join(repo, "packages", "calendar", "build")), "build/ must be excluded");
  assert.ok(!fs.existsSync(path.join(repo, "packages", "calendar", ".git")), ".git/ must be excluded");
  const manifest = readRootManifest(repo);
  const calendar = manifest.packages.find((p) => p.name === "calendar");
  assert.ok(calendar, "manifest must list the imported package");
  assert.equal(calendar.version, "1.2.3");
  assert.equal(calendar.path, "packages/calendar");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("importPackage rejects duplicates, missing toml, and in-repo sources without writing", () => {
  const dir = tmpdir();
  const repo = makeRepo(dir, ["a", "b"]);

  // Set up all rejection scenarios first...
  // Duplicate name (registered in the manifest).
  const dup = makeSource(dir, "a");
  // Duplicate directory collision (dir exists but not registered).
  const collision = makeSource(dir, "b2");
  fs.mkdirSync(path.join(repo, "packages", "b2"), { recursive: true });
  // Not a package (no mozhi.toml).
  const notPkg = path.join(dir, "notpkg");
  fs.mkdirSync(notPkg);
  // Source inside the repository itself.
  const inside = path.join(repo, "stray");
  fs.mkdirSync(inside);
  fs.writeFileSync(path.join(inside, "mozhi.toml"), '[package]\nname = "stray"\nversion = "0.1.0"\n');

  // ...then snapshot, so only a buggy import (not this setup) can fail the compare.
  const before = fs.readdirSync(repo, { recursive: true }).sort().join("\n");

  assert.throws(() => importPackage({ repoDir: repo, srcDir: dup }), /already registered/);
  assert.throws(() => importPackage({ repoDir: repo, srcDir: collision }), /Directory already exists/);
  assert.throws(() => importPackage({ repoDir: repo, srcDir: notPkg }), /mozhi\.toml/);
  assert.throws(() => importPackage({ repoDir: repo, srcDir: inside }), /already inside the repository/);

  const after = fs.readdirSync(repo, { recursive: true }).sort().join("\n");
  assert.equal(after, before, "failed imports must leave the repository untouched");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("importPackage --move removes the source after a verified copy", () => {
  const dir = tmpdir();
  const repo = makeRepo(dir, ["a"]);
  const src = makeSource(dir, "moved");
  const result = importPackage({ repoDir: repo, srcDir: src, move: true });
  assert.equal(result.moved, true);
  assert.ok(fs.existsSync(path.join(repo, "packages", "moved", "mozhi.toml")));
  assert.equal(fs.existsSync(src), false, "source directory must be gone after --move");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("importPackage dry run validates and writes nothing", () => {
  const dir = tmpdir();
  const repo = makeRepo(dir, ["a"]);
  const src = makeSource(dir, "dry");
  const before = fs.readFileSync(path.join(repo, "package.yml"), "utf8");
  const result = importPackage({ repoDir: repo, srcDir: src, dryRun: true });
  assert.equal(result.dryRun, true);
  assert.equal(result.name, "dry");
  assert.ok(result.files.includes("mozhi.toml"));
  assert.ok(!fs.existsSync(path.join(repo, "packages", "dry")), "dry run must not create the package dir");
  assert.equal(fs.readFileSync(path.join(repo, "package.yml"), "utf8"), before, "manifest unchanged");
  assert.equal(fs.existsSync(src), true, "source untouched");
  fs.rmSync(dir, { recursive: true, force: true });
});

// --- checkMpkgRepo ---

test("checkMpkgRepo validates a freshly scaffolded repo", () => {
  const dir = tmpdir();
  const repo = makeRepo(dir, ["a", "b"]);
  const report = checkMpkgRepo(repo);
  assert.equal(report.ok, true);
  assert.equal(report.packages.length, 2);
  for (const p of report.packages) assert.deepEqual(p.issues, []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("checkMpkgRepo detects broken packages", () => {
  const dir = tmpdir();
  const repo = makeRepo(dir, ["a", "b"]);
  // 1. missing mozhi.toml
  fs.rmSync(path.join(repo, "packages", "a", "mozhi.toml"));
  let report = checkMpkgRepo(repo);
  assert.equal(report.ok, false);
  const a = report.packages.find((p) => p.name === "a");
  assert.ok(a.issues.some((i) => /mozhi\.toml missing/.test(i)));

  // 2. manifest name mismatch
  fs.writeFileSync(
    path.join(repo, "packages", "a", "mozhi.toml"),
    '[package]\nname = "not-a"\nversion = "0.1.0"\ntype = "library"\n',
    "utf8",
  );
  report = checkMpkgRepo(repo);
  assert.equal(report.ok, false);
  assert.ok(
    report.packages
      .find((p) => p.name === "a")
      .issues.some((i) => /mozhi\.toml name 'not-a' != manifest name 'a'/.test(i)),
  );

  // 3. bad version + duplicate name in manifest
  fs.writeFileSync(
    path.join(repo, "package.yml"),
    "type: multi-package\n\npackages:\n  - name: a\n    path: packages/a\n    version: 1.0\n  - name: a\n    path: packages/a\n    version: 0.1.0\n  - name: b\n    path: packages/b\n    version: 0.1.0\n",
    "utf8",
  );
  report = checkMpkgRepo(repo);
  assert.equal(report.ok, false);
  assert.ok(report.packages.filter((p) => p.name === "a").length === 2);
  assert.ok(report.packages[0].issues.some((i) => /not MAJOR.MINOR.PATCH/.test(i)));
  assert.ok(report.packages[1].issues.some((i) => /duplicate name/.test(i)));
  fs.rmSync(dir, { recursive: true, force: true });
});

// --- CLI: import / check / dry-run / interactive fallback ---

test("mpi import end-to-end (CLI)", () => {
  const dir = tmpdir();
  const repo = makeRepo(dir, ["a"]);
  const src = makeSource(dir, "cliimp");
  execFileSync(process.execPath, [CLI, "import", src, "--dir", repo], { cwd: dir, encoding: "utf8" });
  assert.ok(fs.existsSync(path.join(repo, "packages", "cliimp", "mozhi.toml")));
  const check = spawnSync(process.execPath, [CLI, "check", repo], { cwd: dir, encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr + check.stdout);
  assert.match(check.stdout, /All 2 packages valid/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("mpi import without a path fails cleanly when not on a TTY", () => {
  const dir = tmpdir();
  const repo = makeRepo(dir, ["a"]);
  const r = spawnSync(process.execPath, [CLI, "import", "--dir", repo], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Missing package path/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("mpi import --dry-run writes nothing (CLI)", () => {
  const dir = tmpdir();
  const repo = makeRepo(dir, ["a"]);
  const src = makeSource(dir, "drycli");
  const before = fs.readFileSync(path.join(repo, "package.yml"), "utf8");
  const r = execFileSync(process.execPath, [CLI, "import", src, "--dir", repo, "--dry-run"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.match(r, /Dry run \(mpi import\)/);
  assert.match(r, /Would import: drycli/);
  assert.equal(fs.readFileSync(path.join(repo, "package.yml"), "utf8"), before);
  assert.ok(!fs.existsSync(path.join(repo, "packages", "drycli")));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("mpi check reports exit code 1 for a broken repo (CLI)", () => {
  const dir = tmpdir();
  const repo = makeRepo(dir, ["a"]);
  fs.rmSync(path.join(repo, "packages", "a", "mozhi.toml"));
  const r = spawnSync(process.execPath, [CLI, "check", repo], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /mozhi\.toml missing/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("mpi init --mpkg without a list fails cleanly when not on a TTY", () => {
  const dir = tmpdir();
  const r = spawnSync(process.execPath, [CLI, "init", "--mpkg"], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Missing package list/);
  assert.equal(fs.existsSync(path.join(dir, "mpkg")), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("mpi init --mpkg --dry-run prints the plan and writes nothing", () => {
  const dir = tmpdir();
  const r = execFileSync(process.execPath, [CLI, "init", "--mpkg", "x,y", "--dry-run"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.match(r, /Dry run \(mpi init --mpkg\)/);
  assert.match(r, /package\.yml/);
  assert.match(r, /packages\/x\/mozhi\.toml/);
  assert.equal(fs.existsSync(path.join(dir, "mpkg")), false, "dry run must not create the repo");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("IMPORT_EXCLUDE_DIRS covers build artifacts and VCS metadata", () => {
  for (const d of ["build", "dist", "target", "node_modules", "__pycache__", ".git"]) {
    assert.ok(IMPORT_EXCLUDE_DIRS.has(d), `missing exclude for ${d}`);
  }
});
