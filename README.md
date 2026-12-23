# mzimport (`mpi`)

`mpi` (**M**ozhi **P**ackage **I**nit) is the CLI that scaffolds and manages **Mozhi packages**: single packages, **multi-package repositories**, package **import by path**, and repository **validation**.

It gives you an interactive picker (up/down arrow keys + enter) for common Mozhi project layouts — pure Mozhi, or Mozhi mixed with C/C++/Rust/Go/Python/JS — then creates a ready-to-edit project. For repositories that hold several packages it scaffolds a `packages/<name>/` workspace with per-package release tags, imports existing packages by path, and validates the whole repo with one command.

> The binary/command name is `mpi`. The package repo is `mzimport`.

Latest release: **v0.4.0**.

## Install

### One-line install (Linux/macOS, prebuilt binary)

```sh
curl -fsSL https://raw.githubusercontent.com/mozhi-cb/mzimport/main/install.sh | sh
```

Install a specific version:

```sh
curl -fsSL https://raw.githubusercontent.com/mozhi-cb/mzimport/main/install.sh | sh -s -- --version v0.4.0
```

The installer detects your OS/arch, downloads the release binary, verifies its SHA-256 checksum, and installs `mpi` to `~/.local/bin`.

### With Bun

```sh
bun install -g github:mozhi-cb/mzimport
```

Or run once without installing:

```sh
bunx github:mozhi-cb/mzimport --name my-pkg --template mz
```

### With npm

```sh
npm install -g github:mozhi-cb/mzimport
```

### From source

```sh
git clone https://github.com/mozhi-cb/mzimport.git
cd mzimport
node src/index.js --help
```

## Requirements

- **Prebuilt binary:** no runtime needed (compiled by Bun).
- **From source / npm / bun:** Node.js >= 18 (or Bun).
- **Building generated native templates (`mz+c`, `mz+cpp`, `mz+rust`, `mz+go`):** the `mz` CLI (Mozhi) plus the language toolchain for the chosen language. Get `mz` from the [Mozhi docs](https://crossberry-in.github.io/mozhi-doc/).
- **Per-platform `[release.platforms]` entries in generated native manifests** require `mz` **3.15.1 or newer**.

## Command reference (every command, every flag)

| Command | Aliases | What it does |
| --- | --- | --- |
| `mpi` | — | Interactive start screen: choose **Single package** or **Multi-package repo** with the arrow keys (TTY only; non-TTY behaves like `mpi init <name> -t <tpl>`) |
| `mpi init [name]` | `create`, `new` | Scaffold ONE package; interactive when a name/template is missing and a TTY is present |
| `mpi init --mpkg <a,b,c>` | — | Scaffold a **multi-package repository** with the given packages (shared template) |
| `mpi init --mpkg` (no list) | — | **Interactive multi-package init**: asks for package names, then template (TTY only) |
| `mpi import <pkg-path>` | `add` | Import an existing Mozhi package directory into a multi-package repository |
| `mpi check [repo-path]` | `verify` | Validate a multi-package repository; exit 1 on any issue |
| `mpi list` | `ls` | List all available templates |
| `mpi --help` | `-h`, `help` | Show help |
| `mpi --version` | `-v` | Show version |

### Options

| Option | Applies to | Meaning |
| --- | --- | --- |
| `-n, --name <name>` | init, import | Package name; for `--mpkg` it is the repo directory name; for `import` it is the package path (first positional argument) |
| `-t, --template <id>` | init | Template id (see [Templates](#templates)); default for `--mpkg`: `mz` |
| `--mpkg <a,b,c>` | init | Multi-package scaffold with these comma-separated packages |
| `--mpkg` (no value) | init | Interactive multi-package init (TTY); non-TTY: error with usage hint |
| `--move` | import | Move the source package into `packages/<name>/` instead of copying it (source directory is removed after a verified copy) |
| `--dry-run` | init, import | Validate everything and print the full file plan **without writing anything** |
| `-d, --dir <path>` | init, import, check | Target directory (init) / repository root (import, check). Default: `./<name>` for init, current directory for import/check |
| `--here` | init | Scaffold in the current directory (no subfolder) |
| `--force` | init | Allow writing into a non-empty directory |
| `--no-color` | all | Disable color (also respects `NO_COLOR`) |
| `-h, --help` | all | Show help |
| `-v, --version` | all | Show version |

## Quick start

```sh
mpi                                      # interactive: single package or multi-package repo
mpi init my-pkg                          # interactive (name prefilled)
mpi init --name my-pkg --template mz     # one-line create
mpi --name my-pkg --template mz+c        # one-line create
mpi --name my-mod --template mz+rust --here
mpi init --mpkg calendar,encoding,mathx  # multi-package repo (template: mz)
mpi init my-repo --mpkg calendar,encoding,mathx -t mz+rust   # named repo, shared template
mpi import ./calendar --dir ./my-repo    # import an existing package by path
mpi check ./my-repo                      # validate the repository
mpi list                                 # list templates
mpi --help
```

## Interactive flows

All interactive prompts are dependency-free and work in any terminal.

### Start screen (`mpi` with no arguments, TTY only)

```text
mpi - Mozhi package template initializer

? What do you want to create? (up/down, enter)
❯ Single package      - one Mozhi package (template picker)
  Multi-package repo  - several packages under packages/ (--mpkg)
```

### Single package (`mpi init my-pkg` with missing answers, TTY only)

```text
? Package name: my-mod
? Template / category: (up/down, enter)
❯ mz      - Pure Mozhi package (library)
  mz+c    - Mozhi + C (MZX native module)
  mz+cpp  - Mozhi + C++ (MZX native module)
  mz+rust - Mozhi + Rust (MZX native module)
  mz+go   - Mozhi + Go (MZX native module)
  mz+py   - Mozhi + Python (hybrid package)
  mz+js   - Mozhi + JavaScript (hybrid package)
? Create in:
❯ New folder (./my-mod)
  Current directory
```

Controls: **up/down arrow keys** (or `k`/`j`), **home/end**, **enter** to confirm, **ctrl+c** to cancel.

### Interactive multi-package init (`mpi init --mpkg` with no list, TTY only)

```text
mpi - Mozhi package template initializer

? Package names (comma-separated): calendar,encoding,mathx
? Shared template: (up/down, enter)
❯ mz      - Pure Mozhi package (library)
  mz+c    - Mozhi + C (MZX native module)
  ...
```

### Interactive import (`mpi import` with no path, TTY only)

```text
mpi - Mozhi package template initializer

? Path of the package to import: ./timeutils
```

The path is validated live: it must exist, be a directory, and contain a `mozhi.toml`.

### Non-TTY behavior (scripts, CI)

| Situation | Behavior |
| --- | --- |
| `mpi init` without name/template, no TTY | Error: name and `-t <template>` are required |
| `mpi init --mpkg` without a list, no TTY | Error with usage example (`--mpkg calendar,encoding,mathx`) |
| `mpi import` without a path, no TTY | Error with usage (`mpi import <pkg-path>`) |
| `mpi check` without a path | Validates the current directory (no prompt needed) |
| Everything one-line (`--name`, `-t`, `--mpkg <list>`, `import <path>`) | Never prompts; identical behavior on TTY and non-TTY |

## Templates

| Template | Description | Group |
| --- | --- | --- |
| `mz` | Pure Mozhi package (library) | Mozhi |
| `mz+c` | Mozhi + C (MZX native module) | Native (MZX) |
| `mz+cpp` | Mozhi + C++ (MZX native module) | Native (MZX) |
| `mz+rust` | Mozhi + Rust (MZX native module) | Native (MZX) |
| `mz+go` | Mozhi + Go (MZX native module, cgo) | Native (MZX) |
| `mz+py` | Mozhi + Python (hybrid package with Python tooling) | Hybrid |
| `mz+js` | Mozhi + JavaScript (hybrid package with JS tooling) | Hybrid |

### What gets generated

#### `mz` (pure Mozhi)

```text
my-pkg/
├── mozhi.toml
├── src/main.mz
├── tests/basic.test.mz
├── examples/demo.mz
├── README.md
├── CHANGELOG.md
└── .gitignore
```

#### `mz+c` / `mz+cpp` / `mz+rust` / `mz+go` (MZX native module)

A build-ready MZX module project: manifest + native source + vendored `sdk/include/mzx_abi.h` (the full MZX ABI v1/v2 header, ABI-frozen) + value helpers (`module/mzx_value_helpers.c` for C/C++, equivalents for Rust/Go) + smoke test. The `mozhi.toml` declares the `[mzx]` module identity, `[mzx.exports]`, and a `[release]` section with `format = "mzx"` plus per-platform artifact names.

```sh
mz pkg build --format mzx .
mz pkg verify build/<name>-<platform>.mzx
mz pkg inspect build/<name>-<platform>.mzx
```

See the [Mozhi MZX build guide](https://crossberry-in.github.io/mozhi-doc/docs/mzx-build/) for the full module ABI and release workflow.

#### `mz+py` / `mz+js` (hybrid)

A Mozhi package with a companion `python/` or `js/` tooling folder alongside the normal `src/` Mozhi source.

## `mpi init` — single packages

Everything is generated in memory first and written only after all validation passes. Package names must: start with a letter, contain only letters/numbers/`-`/`_`, be at most 128 characters. Writing into a non-empty directory requires `--force`. A failed run never leaves partial output behind.

## Multi-package repositories (`--mpkg`)

`--mpkg` scaffolds a repository containing several **independent** Mozhi packages, reusing the same template engine and per-package layout as `mpi init`:

```sh
mpi init --mpkg calendar,encoding,mathx
mpi init my-repo --mpkg calendar,encoding,mathx --template mz+rust
```

This creates:

```text
<repo>/
├── package.yml                        # type: multi-package + package list
├── README.md
├── .gitignore
├── .github/workflows/package-release.yml
└── packages/
    ├── calendar/                      # full package: mozhi.toml, src/, tests/,
    │                                  # examples/, README.md, CHANGELOG.md
    ├── encoding/
    └── mathx/
```

### `package.yml` format

```yaml
# Multi-package repository manifest.
type: multi-package

packages:
  - name: calendar
    path: packages/calendar
    version: 0.1.0
  - name: encoding
    path: packages/encoding
    version: 0.1.0
  - name: mathx
    path: packages/mathx
    version: 0.1.0
```

The root manifest is a source and release container only — it does not link or resolve packages at runtime. Each package is a standard Mozhi package: `cd packages/calendar && mz test`.

### Validation rules (validate-first, write-second)

Before **anything** is written, the whole repository is generated in memory and every name is checked:

- Empty segments (`a,,b`), leading/trailing commas, and an empty `--mpkg` value are rejected.
- Duplicate names are rejected.
- Path traversal (`../x`, `a/b`, `a\b`, `..`, `.`), illegal characters, leading digits are rejected (names must start with a letter).
- More than 64 packages per repository is rejected (`MAX_PACKAGES`).
- An unknown shared template is rejected.
- A failed run leaves the filesystem untouched (nothing is created).

The shared `--template` is applied to every package (`mz` by default). Each package gets its own `mozhi.toml` with an independent version (starting at `0.1.0`). Target directory: `./mpkg` by default; override with a repo name (`mpi init my-repo --mpkg ...`), `-d <path>`, or `--here`.

Preview the exact file plan without writing anything:

```sh
mpi init --mpkg calendar,encoding,mathx --dry-run
```

### Per-package releases

Every package is released independently with a tag of the form `<pkg>.v<semver>` (e.g. `calendar.v1.0.0`). The generated `.github/workflows/package-release.yml` builds **only** the package named in the tag:

| Package type | Detection | Artifacts |
| --- | --- | --- |
| Native | `format = "mzx"` in `mozhi.toml` `[release]` | `<pkg>-<version>-linux-x86_64.mzx`, `<pkg>-<version>-linux-aarch64.mzx` |
| Library | no mzx release section | `<pkg>-<version>-source.tar.gz` |

Either way a `SHA256SUMS` file is attached to the GitHub release. For native packages the workflow builds the `mz` CLI **from source** (`crossberry-in/mozhi` at the current master) and runs `mz pkg build --format mzx .` plus `mz pkg verify` inside the tagged package, so every artifact is verified before publication.

Workflow details:

- Trigger: `on: push: tags: ["*.v*"]` — plain `v*` tags of the mpi repo itself do not match this pattern in generated repos (and vice versa: mpi's own release workflow ignores `<pkg>.v*` tags).
- Tag grammar enforced in CI: `<pkg>.v<MAJOR>.<MINOR>.<PATCH>` (no leading zeros, package starts with a letter).
- If the tag names a package that does not exist under `packages/`, the workflow fails with an explicit error.
- Release step is idempotent: an existing release gets the fresh artifacts uploaded (`--clobber`), a new tag creates a release with generated notes.

Release flow for one package:

```sh
# 1. bump the version in packages/<name>/mozhi.toml (and CHANGELOG.md)
git tag calendar.v1.0.0
git push origin calendar.v1.0.0     # builds + publishes ONLY calendar
```

## `mpi import` — import an existing package by path

Imports a package directory (it must contain a `mozhi.toml` with a `[package] name`) into a multi-package repository:

```sh
mpi import ./timeutils --dir ./my-repo          # copy into packages/timeutils
mpi import ./timeutils --dir ./my-repo --move   # move instead of copy (source is removed)
mpi import ./timeutils --dir ./my-repo --dry-run
```

Behavior:

- Repository root: `--dir <path>`, or the current directory when it contains a `package.yml` declaring `type: multi-package`. Otherwise an error explains both options.
- Package identity (name, version) is read from the source `mozhi.toml`; the release kind is detected (`mzx` when `format = "mzx"` is declared, else `source`).
- `build/`, `dist/`, `target/`, `node_modules/`, `__pycache__/`, `.git/`, `.venv/`, `.idea/`, `.vscode/` are never copied.
- Validation happens **before** any write: package name syntax, name not already registered in `package.yml`, no directory collision at `packages/<name>`, source not already inside the repository, source not the repository root, at least one file to copy.
- All-or-nothing: the copy is verified (file count) and the manifest is updated atomically; if anything fails after copying, the created directory is removed again and the repository is left unchanged.
- `--move` deletes the source directory only after the copy has been verified and the manifest updated.
- `--dry-run` prints the import plan (package name, version, kind, every file) and writes nothing.
- After a successful import, `mpi check` passes and the next steps show the package release tag command.

## `mpi check` — validate a repository

```sh
mpi check            # validates the current directory
mpi check ./my-repo  # validates a specific repository
```

Checks performed on every package listed in `package.yml`:

1. `package.yml` exists and declares `type: multi-package`, with at least one package.
2. Name syntax valid, no duplicate names.
3. Path equals `packages/<name>` (fixed convention).
4. Version is `MAJOR.MINOR.PATCH` (no leading zeros).
5. Package directory exists and contains a `mozhi.toml`.
6. `mozhi.toml` `[package] name` matches the manifest name.

Exit code: `0` when everything is valid, `1` when any issue was found (each issue is printed with its package). Nothing is modified. Useful in CI:

```sh
mpi check . || exit 1
```

## Relationship to the `mz` CLI (Mozhi)

`mpi` scaffolds; the `mz` CLI (from [crossberry-in/mozhi](https://github.com/crossberry-in/mozhi)) develops and builds:

| Task | Command |
| --- | --- |
| Quick single-file project (web/minimal only, no template picker) | `mz new <name>` |
| Full package with 7 template choices + interactive picker | `mpi init` (this tool) |
| Run tests in a package | `mz test` |
| Build a native module container | `mz pkg build --format mzx .` |
| Verify a container before publishing | `mz pkg verify build/<name>-<platform>.mzx` |
| Inspect a container | `mz pkg inspect` |

Generated native packages vendor the same `mzx_abi.h` contract that `mz` enforces at load time (ABI v1 frozen, v2 host API optional), so `mpi`-scaffolded modules and `mz`-built containers agree by construction.

## `mpi list`

```text
Available templates:

  Mozhi
    mz         Pure Mozhi package (library)

  Native (MZX)
    mz+c       Mozhi + C (MZX native module)
    mz+cpp     Mozhi + C++ (MZX native module)
    mz+rust    Mozhi + Rust (MZX native module)
    mz+go      Mozhi + Go (MZX native module, cgo)

  Hybrid
    mz+py      Mozhi + Python (hybrid package)
    mz+js      Mozhi + JavaScript (hybrid package)
```

## Errors and exit codes

| Exit code | Meaning |
| --- | --- |
| `0` | Success (including `--dry-run` and a passing `mpi check`) |
| `1` | Validation error, failed check, unknown command/option, or interrupted non-interactive requirement |
| `130` | Interactive prompt cancelled with ctrl+c |

Every validation error names the problem and (where relevant) the correct usage, and is printed before anything is written.

## Releasing `mpi` itself (maintainers)

Pushing a `v*` tag builds standalone `mpi` binaries (linux/darwin, x64/arm64, windows x64) and publishes a GitHub Release with SHA-256 checksums:

```sh
# bump version in package.json and src/index.js, then:
git tag v0.4.0
git push origin v0.4.0
```

The release workflow (`.github/workflows/release.yml`):

- Fires on `v*` tags or manual `workflow_dispatch` (with an optional tag input) — never on `<pkg>.v*` tags.
- Matrix: `bun-linux-x64`, `bun-linux-arm64`, `bun-darwin-x64`, `bun-darwin-arm64`, `bun-windows-x64` (compiled with `bun build --compile`, Bun 1.2.x).
- Native smoke test on linux-x64 before upload: `--version`, `--help`, `mpi list`, `mpi init --mpkg` scaffold + on-disk checks, `mpi check` on the scaffolded repo, `--dry-run` plan, `mpi import` of a scaffolded standalone package into the repo + re-check.
- Publishes the 5 binaries + a `SHA256SUMS` file; `install.sh` downloads the matching asset and verifies its checksum.

## Development

```sh
node --test          # 44 tests: templates, mpkg scaffold, manifest parsing, import, check, CLI e2e
node src/index.js --help
```

Source layout:

```text
src/index.js      # CLI: commands, argument parsing, interactive dispatch, summaries
src/mpkg.js       # multi-package scaffold, manifest read/write, import, check
src/templates.js  # the 7 package templates (single source of truth for scaffolding)
src/prompt.js     # dependency-free terminal prompts (select/text/confirm)
src/abi.js        # vendored MZX ABI header + value helpers (frozen contract)
test/             # node:test suites (templates.test.js, mpkg.test.js)
```

## License

Apache-2.0. See [LICENSE](LICENSE).
