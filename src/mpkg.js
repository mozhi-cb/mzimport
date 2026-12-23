// Multi-package repository support for `mpi init --mpkg`.
//
// A multi-package repo is a source/release container: a root manifest
// (package.yml) plus one independent Mozhi package per directory under
// packages/<name>/. Each package is scaffolded by the SAME template engine
// used by `mpi init` (src/templates.js scaffold()) — no second scaffolder.
//
// Release model: one tag per package, `<pkg>.v<MAJOR>.<MINOR>.<PATCH>`
// (e.g. calendar.v1.0.0). The release workflow builds only the package
// selected by the tag.

import { scaffold, templateById, validatePackageName, moduleNameFrom } from "./templates.js";

// Safety cap: a multi-package scaffold creates (packages x files) entries in
// memory before any write. 64 packages is far beyond typical use.
export const MAX_PACKAGES = 64;

export const DEFAULT_TEMPLATE = "mz";
export const DEFAULT_REPO_DIR = "mpkg";
export const PACKAGE_VERSION_START = "0.1.0";

/**
 * Parse and split a comma-separated package list (e.g. "calendar,encoding,mathx").
 * Throws on empty segments / trailing commas. Returns trimmed names (dedup and
 * name-syntax checks happen in validatePackageNames).
 */
export function parsePackageList(spec) {
  if (typeof spec !== "string" || spec.trim() === "") {
    throw new Error("Missing package list after --mpkg. Example: --mpkg calendar,encoding,mathx");
  }
  const segments = spec.split(",");
  const names = [];
  for (let i = 0; i < segments.length; i++) {
    const raw = segments[i];
    const name = raw.trim();
    if (name === "") {
      throw new Error(
        `Empty package name at position ${i + 1} of --mpkg list ('${raw}'). Example: --mpkg calendar,encoding,mathx`,
      );
    }
    names.push(name);
  }
  return names;
}

/**
 * Validate the full package list BEFORE anything is written.
 * Reuses validatePackageName for syntax (which rejects '/', '\', '..', spaces,
 * leading digits and other illegal characters — so path traversal is impossible
 * by construction).
 * Returns an error string, or null when the list is valid.
 */
export function validatePackageNames(names) {
  if (!Array.isArray(names) || names.length === 0) {
    return "Package list is empty.";
  }
  if (names.length > MAX_PACKAGES) {
    return `Too many packages (${names.length}). Maximum is ${MAX_PACKAGES}.`;
  }
  const seen = new Set();
  for (const name of names) {
    const err = validatePackageName(name);
    if (err) {
      return `Invalid package name '${name}': ${err}`;
    }
    if (seen.has(name)) {
      return `Duplicate package name '${name}' in --mpkg list.`;
    }
    seen.add(name);
  }
  return null;
}

/**
 * Parse a package release tag `<pkg>.v<MAJOR>.<MINOR>.<PATCH>`.
 * Returns { pkg, version } or null when the tag does not match.
 */
export function parsePackageTag(tag) {
  const m = /^([A-Za-z][A-Za-z0-9_-]*)\.v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(
    String(tag || ""),
  );
  if (!m) return null;
  return { pkg: m[1], version: `${m[2]}.${m[3]}.${m[4]}` };
}

function rootPackageYml(names) {
  const lines = [
    "# Multi-package repository manifest.",
    "# Created by: mpi init --mpkg",
    "#",
    "# Each package under packages/ is independent: it has its own mozhi.toml,",
    "# its own version, and is released with its own tag (<pkg>.v<semver>).",
    "",
    "type: multi-package",
    "",
    "packages:",
  ];
  for (const name of names) {
    lines.push(`  - name: ${name}`);
    lines.push(`    path: packages/${name}`);
    lines.push(`    version: ${PACKAGE_VERSION_START}`);
  }
  lines.push("");
  return lines.join("\n");
}

function rootReadme(names, templateId, repoName) {
  const rows = names.map((n) => `| ${n} | packages/${n} | ${PACKAGE_VERSION_START} |`);
  return `# ${repoName}

Multi-package Mozhi repository scaffolded by \`mpi init --mpkg\` (template: ${templateId}).

Each directory under \`packages/\` is a complete, independent Mozhi package with
its own \`mozhi.toml\`, its own version, and its own release tag. This root
manifest is a source and release container only — it does not link or resolve
packages at runtime.

## Layout

\`\`\`text
${repoName}/
├── package.yml        # this manifest (type: multi-package)
├── README.md
└── packages/
${names.map((n) => `    ├── ${n}/           # mozhi.toml, src/, tests/, examples/`).join("\n")}
\`\`\`

## Packages

| Package | Path | Version |
| --- | --- | --- |
${rows.join("\n")}

## Develop

Each package is a standard Mozhi package:

\`\`\`bash
cd packages/${names[0]}
mz test
\`\`\`

## Release (per package)

1. Update the version in \`packages/<name>/mozhi.toml\` and its \`CHANGELOG.md\`.
2. Tag exactly that package: \`git tag <pkg>.v<semver>\` (e.g. \`git tag ${names[0]}.v${PACKAGE_VERSION_START}\`).
3. Push the tag. The generated release workflow (\`.github/workflows/package-release.yml\`) builds ONLY that package:
   native (\`[release] format = "mzx"\`) packages produce
   \`<pkg>-<version>-<platform>.mzx\` artifacts; library packages produce
   \`<pkg>-<version>-source.tar.gz\`. SHA-256 checksums are attached either way.
`;
}

function rootGitignore() {
  return `# Build artifacts
build/
dist/
target/
*.o
*.so
*.dylib
*.dll

# OS/editor
.DS_Store
Thumbs.db
*.swp
*.swo
.idea/
.vscode/

# Node (if using JS tooling)
node_modules/

# Python (if using Python tooling)
__pycache__/
*.pyc
.venv/
`;
}

// Release workflow generated into every multi-package repository.
// NOTE: GitHub expressions (\\${{ ... }}) are escaped for the JS template literal.
function packageReleaseWorkflow() {
  return `name: package-release

# Per-package releases for this multi-package repository (scaffolded by
# 'mpi init --mpkg'). Tag the package you want to release with
# <pkg>.v<semver> (e.g. calendar.v1.0.0) and push the tag. This workflow
# builds ONLY the selected package:
#   - native packages  ([release] format = "mzx") -> <pkg>-<version>-<platform>.mzx
#   - library packages (no mzx [release] section) -> <pkg>-<version>-source.tar.gz
# SHA-256 checksums are attached in both cases.

on:
  push:
    tags:
      - "*.v*"

permissions:
  contents: write

jobs:
  detect:
    name: detect package
    runs-on: ubuntu-latest
    outputs:
      pkg: \${{ steps.tag.outputs.pkg }}
      version: \${{ steps.tag.outputs.version }}
      tag: \${{ steps.tag.outputs.tag }}
      kind: \${{ steps.detect.outputs.kind }}
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Parse package release tag
        id: tag
        run: |
          TAG="\${GITHUB_REF_NAME}"
          if ! printf '%s' "$TAG" | grep -qE '^[A-Za-z][A-Za-z0-9_-]*\\.v(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\$'; then
            echo "::error::Tag '$TAG' does not match <pkg>.v<MAJOR>.<MINOR>.<PATCH> (e.g. calendar.v1.0.0)"
            exit 1
          fi
          PKG="\${TAG%%.v*}"
          VER="\${TAG#*.v}"
          echo "pkg=$PKG" >> "$GITHUB_OUTPUT"
          echo "version=$VER" >> "$GITHUB_OUTPUT"
          echo "tag=$TAG" >> "$GITHUB_OUTPUT"

      - name: Verify package exists and detect release kind
        id: detect
        run: |
          PKG="\${{ steps.tag.outputs.pkg }}"
          if [ ! -f "packages/\$PKG/mozhi.toml" ]; then
            echo "::error::packages/\$PKG/mozhi.toml not found - the tag does not match a package in this repository"
            exit 1
          fi
          if grep -q 'format = "mzx"' "packages/\$PKG/mozhi.toml"; then
            echo "kind=mzx" >> "$GITHUB_OUTPUT"
          else
            echo "kind=source" >> "$GITHUB_OUTPUT"
          fi

  build-mzx:
    name: build mzx (\${{ matrix.platform }})
    needs: detect
    if: needs.detect.outputs.kind == 'mzx'
    runs-on: \${{ matrix.os }}
    strategy:
      fail-fast: false
      matrix:
        include:
          - platform: linux-x86_64
            os: ubuntu-latest
          - platform: linux-aarch64
            os: ubuntu-24.04-arm
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Set up Rust toolchain
        uses: dtolnay/rust-toolchain@stable

      - name: Build the Mozhi CLI (mz) from source
        run: |
          git clone --depth 1 https://github.com/crossberry-in/mozhi.git "$RUNNER_TEMP/mozhi-src"
          cargo build --release -p mozhi --bin mz --manifest-path "$RUNNER_TEMP/mozhi-src/Cargo.toml"
          mkdir -p "$HOME/.local/bin"
          cp "$RUNNER_TEMP/mozhi-src/target/release/mz" "$HOME/.local/bin/mz"
          echo "$HOME/.local/bin" >> "$GITHUB_PATH"

      - name: Build and verify the package
        run: |
          cd "packages/\${{ needs.detect.outputs.pkg }}"
          mz pkg build --format mzx .
          mz pkg verify "build/\${{ needs.detect.outputs.pkg }}-\${{ matrix.platform }}.mzx"

      - name: Stage artifact
        run: |
          mkdir -p dist
          cp "packages/\${{ needs.detect.outputs.pkg }}/build/\${{ needs.detect.outputs.pkg }}-\${{ matrix.platform }}.mzx" \\
             "dist/\${{ needs.detect.outputs.pkg }}-\${{ needs.detect.outputs.version }}-\${{ matrix.platform }}.mzx"

      - name: Upload artifact
        uses: actions/upload-artifact@v4
        with:
          name: \${{ needs.detect.outputs.pkg }}-\${{ needs.detect.outputs.version }}-\${{ matrix.platform }}
          path: dist/*.mzx
          if-no-files-found: error

  build-source:
    name: build source archive
    needs: detect
    if: needs.detect.outputs.kind == 'source'
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Create source archive
        run: |
          mkdir -p dist
          tar czf "dist/\${{ needs.detect.outputs.pkg }}-\${{ needs.detect.outputs.version }}-source.tar.gz" -C packages "\${{ needs.detect.outputs.pkg }}"

      - name: Upload artifact
        uses: actions/upload-artifact@v4
        with:
          name: \${{ needs.detect.outputs.pkg }}-\${{ needs.detect.outputs.version }}-source
          path: dist/*.tar.gz
          if-no-files-found: error

  release:
    name: publish package release
    needs: [detect, build-mzx, build-source]
    if: >-
      always() &&
      (needs.build-mzx.result == 'success' || needs.build-mzx.result == 'skipped') &&
      (needs.build-source.result == 'success' || needs.build-source.result == 'skipped') &&
      !(needs.build-mzx.result == 'skipped' && needs.build-source.result == 'skipped')
    runs-on: ubuntu-latest
    steps:
      - name: Download artifacts
        uses: actions/download-artifact@v4
        with:
          path: dist

      - name: Collect artifacts
        run: |
          mkdir -p release
          find dist -type f -mindepth 2 -maxdepth 2 -exec cp {} release/ \\;
          ls -lh release/

      - name: Generate checksums
        run: |
          cd release
          sha256sum * > SHA256SUMS
          cat SHA256SUMS

      - name: Create GitHub release
        env:
          GH_TOKEN: \${{ github.token }}
        run: |
          TAG="\${{ needs.detect.outputs.tag }}"
          if gh release view "$TAG" >/dev/null 2>&1; then
            gh release upload "$TAG" release/* --clobber
          else
            gh release create "$TAG" release/* --title "$TAG" --generate-notes
          fi
`;
}

/**
 * Scaffold a full multi-package repo as a single Map<relPath, content>.
 *
 * Everything is generated in memory; the caller writes it with the shared
 * writeFiles() helper only after ALL validation has passed (validate-first,
 * write-second). Every package is produced by the existing template engine
 * (scaffold(templateId, ctx)) — same files as a standalone `mpi init`.
 *
 * ctx.version is per package (independent versions start at 0.1.0).
 */
export function scaffoldMultiPackage({ names, templateId, repoName, version = PACKAGE_VERSION_START }) {
  if (!templateById(templateId)) {
    throw new Error(`Unknown template '${templateId}'. Run 'mpi list' to see options.`);
  }
  const nameErr = validatePackageNames(names);
  if (nameErr) throw new Error(nameErr);

  const files = new Map();
  files.set("package.yml", rootPackageYml(names));
  files.set("README.md", rootReadme(names, templateId, repoName));
  files.set(".gitignore", rootGitignore());
  files.set(".github/workflows/package-release.yml", packageReleaseWorkflow());
  files.set(
    ".github/workflows/package-release.yml",
    packageReleaseWorkflow(),
  );

  for (const name of names) {
    const ctx = {
      name,
      moduleName: moduleNameFrom(name),
      version,
      description: `A Mozhi package (${templateId})`,
    };
    const pkgFiles = scaffold(templateId, ctx);
    for (const [rel, content] of pkgFiles.entries()) {
      files.set(`packages/${name}/${rel}`, content);
    }
  }
  return files;
}
