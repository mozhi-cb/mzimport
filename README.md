# mzimport (`mpi`)

`mpi` (**M**ozhi **P**ackage **I**nit) is a small CLI that scaffolds **Mozhi package** templates.

It gives you an interactive picker (up/down + enter) for common Mozhi project layouts — pure Mozhi, or Mozhi mixed with C/C++/Rust/Go/Python/JS — then creates a ready-to-edit project (or initializes the current folder).

> The binary/command name is `mpi`. The package repo is `mzimport`.

## Install

### One-line install (Linux/macOS, prebuilt binary)

```sh
curl -fsSL https://raw.githubusercontent.com/mozhi-cb/mzimport/main/install.sh | sh
```

Install a specific version:

```sh
curl -fsSL https://raw.githubusercontent.com/mozhi-cb/mzimport/main/install.sh | sh -s -- --version v0.2.0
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

## Usage

```sh
mpi                                      # interactive
mpi init my-pkg                          # interactive (name prefilled)
mpi init --name my-pkg --template mz     # one-line create
mpi --name my-pkg --template mz+c        # one-line create
mpi --name my-mod --template mz+rust --here
mpi init --mpkg calendar,encoding,mathx  # multi-package repo (template: mz)
mpi init my-repo --mpkg a,b -t mz+rust   # named repo, shared template
mpi list                                 # list templates
mpi --help
```

### Options

| Option | Meaning |
| --- | --- |
| `-n, --name <name>` | Package name (repo name when `--mpkg` is used) |
| `-t, --template <id>` | Template id (see below); default for `--mpkg`: `mz` |
| `--mpkg <a,b,c>` | Scaffold a multi-package repo with these packages (comma-separated) |
| `-d, --dir <path>` | Target directory (default: `./<name>`) |
| `--here` | Scaffold in the current directory |
| `--force` | Allow writing into a non-empty directory |
| `-h, --help` | Show help |
| `-v, --version` | Show version |

## Templates

| Template | Description |
| --- | --- |
| `mz` | Pure Mozhi package (library) |
| `mz+c` | Mozhi + C (MZX native module) |
| `mz+cpp` | Mozhi + C++ (MZX native module) |
| `mz+rust` | Mozhi + Rust (MZX native module) |
| `mz+go` | Mozhi + Go (MZX native module, cgo) |
| `mz+py` | Mozhi + Python (hybrid package with Python tooling) |
| `mz+js` | Mozhi + JavaScript (hybrid package with JS tooling) |

### Interactive flow

```text
$ mpi
mpi - Mozhi package template initializer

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

## What gets generated

### `mz` (pure Mozhi)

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

### `mz+c` / `mz+cpp` / `mz+rust` / `mz+go` (MZX native module)

A build-ready MZX module project (manifest + native source + vendored `mzx_abi.h` + smoke test). Build with:

```sh
mz pkg build --format mzx .
mz pkg verify build/<name>-<platform>.mzx
```

See the [Mozhi MZX build guide](https://crossberry-in.github.io/mozhi-doc/docs/mzx-build/) for the full module ABI and release workflow.

### `mz+py` / `mz+js` (hybrid)

A Mozhi package with a companion `python/` or `js/` tooling folder alongside the normal `src/` Mozhi source.

## Multi-package repositories

`--mpkg` scaffolds a repository containing several **independent** Mozhi
packages, reusing the same template engine and per-package layout as
`mpi init`:

```sh
mpi init --mpkg calendar,encoding,mathx
mpi init my-repo --mpkg calendar,encoding,mathx --template mz+rust
```

This creates:

```text
<repo>/
├── package.yml                        # type: multi-package + package list
├── README.md
├── .github/workflows/package-release.yml
└── packages/
    ├── calendar/                      # full package: mozhi.toml, src/, tests/,
    │                                  # examples/, README.md, CHANGELOG.md
    ├── encoding/
    └── mathx/
```

Rules and behavior:

- Names are validated **before anything is written**: empty segments (`a,,b`),
  trailing commas, duplicate names, path traversal (`../x`, `a/b`) and illegal
  characters are all rejected, and a failed run leaves the filesystem
  untouched.
- The shared `--template` is applied to every package (`mz` by default).
- Each package gets its own `mozhi.toml` with an independent version
  (starting at `0.1.0`). The root `package.yml` is a source and release
  container only — it does not link or resolve packages at runtime.
- Target directory: `./mpkg` by default; override with a repo name
  (`mpi init my-repo --mpkg ...`), `-d <path>`, or `--here`.

### Per-package releases

Every package is released independently with a tag of the form
`<pkg>.v<semver>` (e.g. `calendar.v1.0.0`). The generated
`.github/workflows/package-release.yml` builds **only** the package named in
the tag:

| Package type | Artifacts |
| --- | --- |
| Native (`[release] format = "mzx"`) | `<pkg>-<version>-linux-x86_64.mzx`, `<pkg>-<version>-linux-aarch64.mzx` |
| Library (pure `mz`) | `<pkg>-<version>-source.tar.gz` |

Either way a `SHA256SUMS` file is attached to the GitHub release. For native
packages the workflow builds the `mz` CLI from source
(`crossberry-in/mozhi`) and runs `mz pkg build --format mzx .` plus
`mz pkg verify` inside the tagged package.

## Release (maintainers)

Pushing a `v*` tag builds standalone `mpi` binaries (linux/darwin, x64/arm64, windows x64) and publishes a GitHub Release with SHA-256 checksums:

```sh
# bump version in package.json and src/index.js, then:
git tag v0.2.0
git push origin v0.2.0
```

The release workflow (`.github/workflows/release.yml`) compiles the CLI with `bun build --compile` and uploads the assets. The `install.sh` script downloads the matching asset for the user's platform. It only fires on `v*` tags (or manual dispatch) — `<pkg>.v*` tags belong to generated multi-package repositories, whose own `package-release.yml` workflow handles them.

## Requirements

- **Using the prebuilt binary:** no runtime needed.
- **Running from source / via npm / via bun:** Node.js >= 18 (or Bun).
- **Building generated MZX templates:** `mz` (Mozhi CLI) plus the language toolchain for the chosen template (C/C++/Rust/Go).

## License

Apache-2.0. See [LICENSE](LICENSE).
