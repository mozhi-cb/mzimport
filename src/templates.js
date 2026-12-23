import { MZX_ABI_H, MZX_VALUE_HELPERS_C } from "./abi.js";

export const CATEGORIES = [
  {
    id: "mz",
    label: "mz",
    hint: "Pure Mozhi package (library)",
    group: "Mozhi",
  },
  {
    id: "mz+c",
    label: "mz+c",
    hint: "Mozhi + C (MZX native module)",
    group: "Native (MZX)",
  },
  {
    id: "mz+cpp",
    label: "mz+cpp",
    hint: "Mozhi + C++ (MZX native module)",
    group: "Native (MZX)",
  },
  {
    id: "mz+rust",
    label: "mz+rust",
    hint: "Mozhi + Rust (MZX native module)",
    group: "Native (MZX)",
  },
  {
    id: "mz+go",
    label: "mz+go",
    hint: "Mozhi + Go (MZX native module)",
    group: "Native (MZX)",
  },
  {
    id: "mz+py",
    label: "mz+py",
    hint: "Mozhi + Python (hybrid package)",
    group: "Hybrid",
  },
  {
    id: "mz+js",
    label: "mz+js",
    hint: "Mozhi + JavaScript (hybrid package)",
    group: "Hybrid",
  },
];

export function templateById(id) {
  return CATEGORIES.find((c) => c.id === id) ?? null;
}

export function moduleNameFrom(name) {
  // MZX module / C identifier: hyphens -> underscores, strip invalid chars.
  let m = name.replace(/-/g, "_").replace(/[^A-Za-z0-9_]/g, "_");
  if (!m) m = "module";
  if (/^[0-9]/.test(m)) m = "_" + m;
  return m;
}

export function validatePackageName(name) {
  if (!name) return "Name is required.";
  if (name.length > 128) return "Name must be 128 characters or fewer.";
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name)) {
    return "Use letters, numbers, '-' or '_' (must start with a letter).";
  }
  return null;
}

function tomlString(s) {
  return JSON.stringify(s);
}

function commonGitignore() {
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

function commonChangelog(name, version) {
  return `# Changelog

## ${version} - ${new Date().toISOString().slice(0, 10)}

- Initial scaffold for \`${name}\`.
`;
}

function readmeMz(ctx) {
  return `# ${ctx.name}

${ctx.description}

## Install

\`\`\`bash
mz i github:<owner>/${ctx.name}
\`\`\`

## Usage

\`\`\`text
import ${ctx.moduleName}

echo(${ctx.moduleName}.hello())
\`\`\`

## Develop

\`\`\`bash
mz test
mz run examples/demo.mz
\`\`\`

## Layout

\`\`\`text
${ctx.name}/
├── mozhi.toml
├── src/
│   └── main.mz
├── tests/
│   └── basic.test.mz
└── examples/
    └── demo.mz
\`\`\`

## Release

1. Update version in \`mozhi.toml\` and \`CHANGELOG.md\`.
2. Tag the release: \`git tag v${ctx.version} && git push origin v${ctx.version}\`.
3. Consumers install with \`mz i github:<owner>/${ctx.name}@v${ctx.version}\`.
`;
}

function templateMz(ctx) {
  const files = new Map();
  files.set(
    "mozhi.toml",
    `[package]
name = ${tomlString(ctx.name)}
version = ${tomlString(ctx.version)}
description = ${tomlString(ctx.description)}
main = "src/main.mz"
type = "library"

[dependencies]
`,
  );
  files.set(
    "src/main.mz",
    `# ${ctx.name} — public functions are importable by consumers.
#
# Install: mz i github:<owner>/${ctx.name}
# Use:
#   import ${ctx.moduleName}
#   echo(${ctx.moduleName}.hello())

pub fn hello() {
    return "hello from ${ctx.name}"
}

pub fn add(a, b) {
    return a + b
}

fn internal_helper() {
    # private: not exported (importing it is PKG011)
    return "private"
}
`,
  );
  files.set(
    "tests/basic.test.mz",
    `# Run with: mz test
import ${ctx.moduleName}

assert_eq(${ctx.moduleName}.hello(), "hello from ${ctx.name}", "hello() works")
assert_eq(${ctx.moduleName}.add(2, 3), 5, "add() works")
`,
  );
  files.set(
    "examples/demo.mz",
    `# Run: mz run examples/demo.mz (after installing the package)
import ${ctx.moduleName}

echo(${ctx.moduleName}.hello())
echo(${ctx.moduleName}.add(10, 20))
`,
  );
  files.set("README.md", readmeMz(ctx));
  files.set(".gitignore", commonGitignore());
  files.set("CHANGELOG.md", commonChangelog(ctx.name, ctx.version));
  return files;
}

function readmeMzx(ctx, langLabel, buildNotes) {
  return `# ${ctx.name}

${ctx.description}

A Mozhi MZX native module (${langLabel}). It builds to a verified \`.mzx\`
container that users install without a compiler or source checkout.

## Build

\`\`\`bash
mz pkg build --format mzx .
\`\`\`

${buildNotes}

## Verify

\`\`\`bash
mz pkg verify build/${ctx.name}-<platform>.mzx
mz pkg inspect build/${ctx.name}-<platform>.mzx
\`\`\`

## Install (from a release)

\`\`\`bash
mz i github:<owner>/${ctx.name}
\`\`\`

## Use from Mozhi

\`\`\`text
import ${ctx.moduleName}

echo(${ctx.moduleName}.add(20, 22))
\`\`\`

## Layout

\`\`\`text
${ctx.name}/
├── mozhi.toml
├── module/                # native module source
├── sdk/include/mzx_abi.h  # MZX ABI header (vendored)
└── tests/
\`\`\`

## Release

1. Update version in \`mozhi.toml\` and \`CHANGELOG.md\`.
2. Build and verify: \`mz pkg build --format mzx . && mz pkg verify build/${ctx.name}-<platform>.mzx\`.
3. Tag the release (\`v${ctx.version}\`) and publish with the release workflow.
4. Consumers install with \`mz i github:<owner>/${ctx.name}@v${ctx.version}\`.
`;
}

function mzxManifest(ctx, buildBlock) {
  return `[package]
name = ${tomlString(ctx.name)}
version = ${tomlString(ctx.version)}
description = ${tomlString(ctx.description)}
type = "library"

${buildBlock}
[mzx]
module = ${tomlString(ctx.moduleName)}          # import-facing name (no hyphens)
abi = "1"

[mzx.exports]
add = 2

[release]
enabled = true           # required once [mzx.exports] is declared
format = "mzx"
artifact = ${tomlString(ctx.name + ".mzx")}
install = "binary-only"
exclude_source = true

# Per-platform artifacts (3.15.1+): 'mz install' picks the entry for this machine.
# Update the filenames to match your release workflow outputs.
[release.platforms]
linux-x86_64 = ${tomlString(ctx.name + "-linux-x86_64.mzx")}
linux-aarch64 = ${tomlString(ctx.name + "-linux-aarch64.mzx")}
`;
}

function templateMzC(ctx) {
  const files = new Map();
  const buildBlock = `[build]
language = "c"
sources = ["module/*.c"]
include = ["sdk/include"]
`;
  files.set("mozhi.toml", mzxManifest(ctx, buildBlock));
  files.set("sdk/include/mzx_abi.h", MZX_ABI_H);
  files.set("module/mzx_value_helpers.c", MZX_VALUE_HELPERS_C);
  files.set(
    `module/${ctx.moduleName}.c`,
    `#include "mzx_abi.h"

/*
 * ${ctx.name} — MZX native module (C).
 *
 * Exports:
 *   add(a, b) -> int
 *
 * The [package] name is "${ctx.name}" (container identity).
 * The [mzx] module name is "${ctx.moduleName}" (import name in Mozhi).
 */

static mz_value* fn_add(const mz_value* args, size_t argc) {
    (void)argc;
    if (!args || args->type != MZ_VALUE_ARRAY || args->as.a.count < 2) {
        return mz_value_error_new("add: expected 2 integer arguments");
    }
    mz_value* a = args->as.a.items[0];
    mz_value* b = args->as.a.items[1];
    if (!a || a->type != MZ_VALUE_INT || !b || b->type != MZ_VALUE_INT) {
        return mz_value_error_new("add: both arguments must be integers");
    }
    return mz_value_int_new(a->as.i + b->as.i);
}

static const mz_export k_exports[] = {
    {"add", 2, fn_add},
};

const mz_module_desc* mz_module_init(void) {
    static const mz_module_desc desc = {
        ${tomlString(ctx.name)}, /* container identity = [package] name */
        ${tomlString(ctx.version)},
        MZX_ABI_VERSION,
        1,
        k_exports
    };
    return &desc;
}
`,
  );
  files.set(
    "tests/smoke.sh",
    `#!/usr/bin/env bash
set -euo pipefail

# Smoke test: build the container, verify it, and confirm the export is listed.
# Requires: mz on PATH.
cd "$(dirname "$0")/.."

mz pkg build --format mzx .
ART="$(ls build/*.mzx | head -n1)"
mz pkg verify "$ART"
mz pkg inspect "$ART" | grep -q "add"
echo "ok: ${ctx.name} built and verified"
`,
  );
  files.set(
    "README.md",
    readmeMzx(
      ctx,
      "C",
      "The `[build]` section drives the system C compiler over `module/*.c` with headers from `sdk/include/` (no shell, execvp only). `mz pkg build --format mzx .` compiles and wraps in one step.",
    ),
  );
  files.set(".gitignore", commonGitignore());
  files.set("CHANGELOG.md", commonChangelog(ctx.name, ctx.version));
  return files;
}

function templateMzCpp(ctx) {
  const files = new Map();
  const buildBlock = `[build]
language = "cpp"
sources = ["module/*.cpp"]
include = ["sdk/include"]
`;
  files.set("mozhi.toml", mzxManifest(ctx, buildBlock));
  files.set("sdk/include/mzx_abi.h", MZX_ABI_H);
  // The value helpers are plain C that also compile as C++; ship them as .cpp
  // so the C++ toolchain picks them up with the *.cpp glob.
  files.set("module/mzx_value_helpers.cpp", MZX_VALUE_HELPERS_C);
  files.set(
    `module/${ctx.moduleName}.cpp`,
    `#include "mzx_abi.h"

/*
 * ${ctx.name} — MZX native module (C++).
 *
 * Exports:
 *   add(a, b) -> int
 */

static mz_value* fn_add(const mz_value* args, size_t /*argc*/) {
    if (!args || args->type != MZ_VALUE_ARRAY || args->as.a.count < 2) {
        return mz_value_error_new("add: expected 2 integer arguments");
    }
    mz_value* a = args->as.a.items[0];
    mz_value* b = args->as.a.items[1];
    if (!a || a->type != MZ_VALUE_INT || !b || b->type != MZ_VALUE_INT) {
        return mz_value_error_new("add: both arguments must be integers");
    }
    return mz_value_int_new(a->as.i + b->as.i);
}

static const mz_export k_exports[] = {
    {"add", 2, fn_add},
};

extern "C" const mz_module_desc* mz_module_init(void) {
    static const mz_module_desc desc = {
        ${tomlString(ctx.name)}, /* container identity = [package] name */
        ${tomlString(ctx.version)},
        MZX_ABI_VERSION,
        1,
        k_exports
    };
    return &desc;
}
`,
  );
  files.set(
    "tests/smoke.sh",
    `#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mz pkg build --format mzx .
ART="$(ls build/*.mzx | head -n1)"
mz pkg verify "$ART"
mz pkg inspect "$ART" | grep -q "add"
echo "ok: ${ctx.name} built and verified"
`,
  );
  files.set(
    "README.md",
    readmeMzx(
      ctx,
      "C++",
      "The `[build]` section runs `c++ -std=c++17` over the listed sources. The value helpers are compiled as C (`module/mzx_value_helpers.c`) alongside the C++ module source.",
    ),
  );
  files.set(".gitignore", commonGitignore());
  files.set("CHANGELOG.md", commonChangelog(ctx.name, ctx.version));
  return files;
}

function templateMzRust(ctx) {
  const files = new Map();
  // For rust, the toolchain runs `cargo build --release` and picks the cdylib
  // from target/release/. We provide a build_command-free [build] language=rust
  // manifest per the docs, plus a Cargo.toml + src/lib.rs.
  const buildBlock = `[build]
language = "rust"
`;
  files.set("mozhi.toml", mzxManifest(ctx, buildBlock));
  files.set("sdk/include/mzx_abi.h", MZX_ABI_H);
  files.set(
    "Cargo.toml",
    `[package]
name = ${tomlString(ctx.moduleName)}
version = ${tomlString(ctx.version)}
edition = "2021"
description = ${tomlString(ctx.description)}
license = "Apache-2.0"

[lib]
name = ${tomlString(ctx.moduleName)}
crate-type = ["cdylib"]

[dependencies]
# No dependencies required for a minimal MZX module.
`,
  );
  files.set(
    "src/lib.rs",
    `//! ${ctx.name} — MZX native module (Rust).
//!
//! Exports:
//!   add(a, b) -> int

use std::ffi::{c_char, c_int, c_void, CStr, CString};
use std::ptr;
use std::slice;

#[repr(C)]
#[derive(Copy, Clone)]
pub enum MzType {
    Null = 0,
    Int = 1,
    Float = 2,
    String = 3,
    Bool = 4,
    Array = 5,
    Map = 6,
    Error = 7,
    Callback = 8,
}

#[repr(C)]
pub union MzValueAs {
    pub i: i64,
    pub f: f64,
    pub b: c_int,
    pub s: MzString,
    pub a: MzArray,
    pub m: MzMap,
    pub e: MzError,
}

#[repr(C)]
#[derive(Copy, Clone)]
pub struct MzString {
    pub ptr: *const c_char,
    pub len: usize,
}

#[repr(C)]
#[derive(Copy, Clone)]
pub struct MzArray {
    pub items: *mut *mut MzValue,
    pub count: usize,
}

#[repr(C)]
#[derive(Copy, Clone)]
pub struct MzMap {
    pub keys: *mut *const c_char,
    pub values: *mut *mut MzValue,
    pub count: usize,
}

#[repr(C)]
#[derive(Copy, Clone)]
pub struct MzError {
    pub message: *const c_char,
}

#[repr(C)]
pub struct MzValue {
    pub r#type: MzType,
    pub r#as: MzValueAs,
}

pub type MzFn = unsafe extern "C" fn(*const MzValue, usize) -> *mut MzValue;

#[repr(C)]
pub struct MzExport {
    pub name: *const c_char,
    pub arity: c_int,
    pub func: MzFn,
}

#[repr(C)]
pub struct MzModuleDesc {
    pub name: *const c_char,
    pub version: *const c_char,
    pub abi: c_int,
    pub export_count: usize,
    pub exports: *const MzExport,
}

// MZ_EXPORTS / MZ_DESC below are 'static and never mutated after init, so
// the raw pointers they contain are safe to share across threads. Without
// these impls the statics fail to compile (E0277: *const not Sync).
unsafe impl Sync for MzExport {}
unsafe impl Sync for MzModuleDesc {}

unsafe fn new_value(t: MzType) -> *mut MzValue {
    let v = Box::new(MzValue {
        r#type: t,
        r#as: MzValueAs { i: 0 },
    });
    Box::into_raw(v)
}

unsafe fn new_int(n: i64) -> *mut MzValue {
    let v = new_value(MzType::Int);
    (*v).r#as.i = n;
    v
}

unsafe fn new_error(msg: &str) -> *mut MzValue {
    let v = new_value(MzType::Error);
    let c = CString::new(msg).unwrap_or_else(|_| CString::new("error").unwrap());
    (*v).r#as.e.message = c.into_raw();
    v
}

unsafe extern "C" fn fn_add(args: *const MzValue, _argc: usize) -> *mut MzValue {
    if args.is_null() {
        return new_error("add: expected 2 integer arguments");
    }
    let root = &*args;
    if !matches!(root.r#type, MzType::Array) || root.r#as.a.count < 2 {
        return new_error("add: expected 2 integer arguments");
    }
    let items = slice::from_raw_parts(root.r#as.a.items, root.r#as.a.count);
    if items[0].is_null() || items[1].is_null() {
        return new_error("add: expected 2 integer arguments");
    }
    let a = &*items[0];
    let b = &*items[1];
    if !matches!(a.r#type, MzType::Int) || !matches!(b.r#type, MzType::Int) {
        return new_error("add: both arguments must be integers");
    }
    new_int(a.r#as.i + b.r#as.i)
}

static NAME: &[u8] = b"${ctx.name}\\0";
static VERSION: &[u8] = b"${ctx.version}\\0";
static EXPORT_ADD: &[u8] = b"add\\0";

static EXPORTS: [MzExport; 1] = [MzExport {
    name: EXPORT_ADD.as_ptr() as *const c_char,
    arity: 2,
    func: fn_add,
}];

static DESC: MzModuleDesc = MzModuleDesc {
    name: NAME.as_ptr() as *const c_char,
    version: VERSION.as_ptr() as *const c_char,
    abi: 1, // MZX_ABI_VERSION
    export_count: 1,
    exports: EXPORTS.as_ptr(),
};

#[no_mangle]
pub unsafe extern "C" fn mz_module_init() -> *const MzModuleDesc {
    &DESC as *const MzModuleDesc
}

#[no_mangle]
pub unsafe extern "C" fn mz_value_free(v: *mut MzValue) {
    if v.is_null() {
        return;
    }
    let val = Box::from_raw(v);
    match val.r#type {
        MzType::String => {
            if !val.r#as.s.ptr.is_null() {
                let len = val.r#as.s.len;
                let s = Vec::from_raw_parts(val.r#as.s.ptr as *mut u8, len + 1, len + 1);
                drop(s);
            }
        }
        MzType::Error => {
            if !val.r#as.e.message.is_null() {
                drop(CString::from_raw(val.r#as.e.message as *mut c_char));
            }
        }
        MzType::Array => {
            if !val.r#as.a.items.is_null() {
                let items = Vec::from_raw_parts(
                    val.r#as.a.items,
                    val.r#as.a.count,
                    val.r#as.a.count,
                );
                for item in items {
                    if !item.is_null() {
                        mz_value_free(item);
                    }
                }
            }
        }
        MzType::Map => {
            if !val.r#as.m.keys.is_null() {
                let keys = Vec::from_raw_parts(
                    val.r#as.m.keys as *mut *mut c_char,
                    val.r#as.m.count,
                    val.r#as.m.count,
                );
                for k in keys {
                    if !k.is_null() {
                        drop(CString::from_raw(k));
                    }
                }
            }
            if !val.r#as.m.values.is_null() {
                let vals = Vec::from_raw_parts(
                    val.r#as.m.values,
                    val.r#as.m.count,
                    val.r#as.m.count,
                );
                for item in vals {
                    if !item.is_null() {
                        mz_value_free(item);
                    }
                }
            }
        }
        _ => {}
    }
}
`,
  );
  files.set(
    "tests/smoke.sh",
    `#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Requires: cargo + mz
mz pkg build --format mzx .
ART="$(ls build/*.mzx | head -n1)"
mz pkg verify "$ART"
mz pkg inspect "$ART" | grep -q "add"
echo "ok: ${ctx.name} built and verified"
`,
  );
  files.set(
    "README.md",
    `# ${ctx.name}

${ctx.description}

A Mozhi MZX native module (Rust). It builds to a verified \`.mzx\` container
that users install without a compiler or source checkout.

## Build

\`\`\`bash
mz pkg build --format mzx .
\`\`\`

The \`[build]\` section uses \`language = "rust"\` (\`cargo build --release\`; the cdylib is picked from \`target/release/\`). Requires a Rust toolchain.

## Verify

\`\`\`bash
mz pkg verify build/${ctx.name}-<platform>.mzx
mz pkg inspect build/${ctx.name}-<platform>.mzx
\`\`\`

## Use from Mozhi

\`\`\`text
import ${ctx.moduleName}

echo(${ctx.moduleName}.add(20, 22))
\`\`\`

## Layout

\`\`\`text
${ctx.name}/
├── mozhi.toml
├── Cargo.toml
├── src/
│   └── lib.rs             # Rust module source (cdylib)
├── sdk/include/mzx_abi.h  # MZX ABI header (vendored, reference)
└── tests/
\`\`\`

## Release

1. Update version in \`mozhi.toml\` and \`CHANGELOG.md\`.
2. Build and verify: \`mz pkg build --format mzx . && mz pkg verify build/${ctx.name}-<platform>.mzx\`.
3. Tag the release (\`v${ctx.version}\`) and publish with the release workflow.
4. Consumers install with \`mz i github:<owner>/${ctx.name}@v${ctx.version}\`.
`,
  );
  files.set(".gitignore", commonGitignore() + "\n# Rust\n/target/\nCargo.lock\n");
  files.set("CHANGELOG.md", commonChangelog(ctx.name, ctx.version));
  return files;
}

function templateMzGo(ctx) {
  const files = new Map();
  // Explicit build_command so the layout is unambiguous. Runs in package root.
  const buildBlock = `[build]
build_command = ["go", "build", "-buildmode=c-shared", "-o", "build/${ctx.name}.so", "./module"]
`;
  files.set("mozhi.toml", mzxManifest(ctx, buildBlock));
  // Put the ABI header and helpers next to the Go source so cgo compiles them.
  files.set("module/mzx_abi.h", MZX_ABI_H);
  files.set("module/mzx_value_helpers.c", MZX_VALUE_HELPERS_C);
  files.set(
    "go.mod",
    `module example.com/<owner>/${ctx.name}

go 1.21
`,
  );
  files.set(
    `module/${ctx.moduleName}.go`,
    `package main

/*
#cgo CFLAGS: -I.
#include "mzx_abi.h"

// --- C helpers for accessing the mz_value union from Go ---
// (cgo cannot access C union fields directly, so we use accessors.)

static inline int mz_is_array(const mz_value* v) {
    return v && v->type == MZ_VALUE_ARRAY;
}
static inline size_t mz_array_count(const mz_value* v) {
    return v ? v->as.a.count : 0;
}
static inline mz_value* mz_array_get(const mz_value* v, size_t i) {
    if (!v || v->type != MZ_VALUE_ARRAY || i >= v->as.a.count) return NULL;
    return v->as.a.items[i];
}
static inline int mz_is_int(const mz_value* v) {
    return v && v->type == MZ_VALUE_INT;
}
static inline long long mz_int_val(const mz_value* v) { return v->as.i; }

// Forward declaration of the Go-exported function.
extern mz_value* go_add(const mz_value* args, size_t argc);

static mz_value* trampoline_add(const mz_value* args, size_t argc) {
    return go_add(args, argc);
}

static const mz_export k_exports[] = {
    {"add", 2, trampoline_add},
};

static const mz_module_desc k_desc = {
    "${ctx.name}",
    "${ctx.version}",
    MZX_ABI_VERSION,
    1,
    k_exports
};

static inline const mz_module_desc* desc_ptr(void) { return &k_desc; }
*/
import "C"

import "unsafe"

//export go_add
func go_add(args *C.mz_value, argc C.size_t) *C.mz_value {
\tif C.mz_is_array(args) == 0 || C.mz_array_count(args) < 2 {
\t\treturn errMsg("add: expected 2 integer arguments")
\t}
\ta := C.mz_array_get(args, 0)
\tb := C.mz_array_get(args, 1)
\tif C.mz_is_int(a) == 0 || C.mz_is_int(b) == 0 {
\t\treturn errMsg("add: both arguments must be integers")
\t}
\tsum := int64(C.mz_int_val(a)) + int64(C.mz_int_val(b))
\treturn C.mz_value_int_new(C.longlong(sum))
}

func errMsg(msg string) *C.mz_value {
\tc := C.CString(msg)
\tv := C.mz_value_error_new(c)
\tC.free(unsafe.Pointer(c))
\treturn v
}

//export mz_module_init
func mz_module_init() *C.mz_module_desc {
\treturn C.desc_ptr()
}

func main() {}
`,
  );
  files.set(
    "tests/smoke.sh",
    `#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Requires: go toolchain (CGO enabled) + mz
mz pkg build --format mzx .
ART="$(ls build/*.mzx | head -n1)"
mz pkg verify "$ART"
mz pkg inspect "$ART" | grep -q "add"
echo "ok: ${ctx.name} built and verified"
`,
  );
  files.set(
    "README.md",
    `# ${ctx.name}

${ctx.description}

A Mozhi MZX native module (Go/cgo). It builds to a verified \`.mzx\` container
that users install without a compiler or source checkout.

## Build

\`\`\`bash
mz pkg build --format mzx .
\`\`\`

The \`[build]\` section uses an explicit \`build_command\` (\`go build -buildmode=c-shared -o build/${ctx.name}.so ./module\`). Requires a Go toolchain with CGO enabled. The C value helpers (\`module/mzx_value_helpers.c\`) provide \`mz_value_*\` constructors and \`mz_value_free\`; the Go code uses small C accessors for union fields.

## Verify

\`\`\`bash
mz pkg verify build/${ctx.name}-<platform>.mzx
mz pkg inspect build/${ctx.name}-<platform>.mzx
\`\`\`

## Use from Mozhi

\`\`\`text
import ${ctx.moduleName}

echo(${ctx.moduleName}.add(20, 22))
\`\`\`

## Layout

\`\`\`text
${ctx.name}/
├── mozhi.toml
├── go.mod
├── module/
│   ├── ${ctx.moduleName}.go    # Go (cgo) module source
│   ├── mzx_abi.h               # MZX ABI header (vendored)
│   └── mzx_value_helpers.c     # value constructors / mz_value_free
└── tests/
\`\`\`

## Release

1. Update version in \`mozhi.toml\` and \`CHANGELOG.md\`.
2. Build and verify: \`mz pkg build --format mzx . && mz pkg verify build/${ctx.name}-<platform>.mzx\`.
3. Tag the release (\`v${ctx.version}\`) and publish with the release workflow.
4. Consumers install with \`mz i github:<owner>/${ctx.name}@v${ctx.version}\`.
`,
  );
  files.set(".gitignore", commonGitignore() + "\n# Go\n/build/\n*.h\n");
  files.set("CHANGELOG.md", commonChangelog(ctx.name, ctx.version));
  return files;
}

function templateMzPy(ctx) {
  const files = new Map();
  files.set(
    "mozhi.toml",
    `[package]
name = ${tomlString(ctx.name)}
version = ${tomlString(ctx.version)}
description = ${tomlString(ctx.description)}
main = "src/main.mz"
type = "library"

[dependencies]
`,
  );
  files.set(
    "src/main.mz",
    `# ${ctx.name} — Mozhi package with Python tooling.
#
# Mozhi source lives in src/. Python helpers/scripts live in python/.
# The Python side is for tooling (codegen, data prep, tests) — it is not
# executed by 'mz install'.

pub fn hello() {
    return "hello from ${ctx.name}"
}

pub fn add(a, b) {
    return a + b
}
`,
  );
  files.set(
    "python/tool.py",
    `"""
Helper tooling for ${ctx.name}.

Use this for code generation, data preparation, or local checks that
support the Mozhi package. This script is not run by 'mz install'.

Run:
    python3 python/tool.py
"""


def main() -> None:
    print("${ctx.name}: python tooling ready")


if __name__ == "__main__":
    main()
`,
  );
  files.set(
    "tests/basic.test.mz",
    `# Run with: mz test
import ${ctx.moduleName}

assert_eq(${ctx.moduleName}.hello(), "hello from ${ctx.name}", "hello() works")
assert_eq(${ctx.moduleName}.add(2, 3), 5, "add() works")
`,
  );
  files.set(
    "examples/demo.mz",
    `import ${ctx.moduleName}

echo(${ctx.moduleName}.hello())
echo(${ctx.moduleName}.add(10, 20))
`,
  );
  files.set(
    "README.md",
    `# ${ctx.name}

${ctx.description}

A Mozhi package with a Python tooling companion.

## Layout

\`\`\`text
${ctx.name}/
├── mozhi.toml
├── src/
│   └── main.mz        # Mozhi source
├── python/
│   └── tool.py        # Python helper tooling
├── tests/
│   └── basic.test.mz
└── examples/
    └── demo.mz
\`\`\`

## Develop

\`\`\`bash
mz test
mz run examples/demo.mz
python3 python/tool.py
\`\`\`

## Install (as a Mozhi package)

\`\`\`bash
mz i github:<owner>/${ctx.name}
\`\`\`
`,
  );
  files.set(".gitignore", commonGitignore());
  files.set("CHANGELOG.md", commonChangelog(ctx.name, ctx.version));
  return files;
}

function templateMzJs(ctx) {
  const files = new Map();
  files.set(
    "mozhi.toml",
    `[package]
name = ${tomlString(ctx.name)}
version = ${tomlString(ctx.version)}
description = ${tomlString(ctx.description)}
main = "src/main.mz"
type = "library"

[dependencies]
`,
  );
  files.set(
    "src/main.mz",
    `# ${ctx.name} — Mozhi package with JavaScript tooling.
#
# Mozhi source lives in src/. JS helpers/scripts live in js/.
# The JS side is for tooling (codegen, scripts, docs) — it is not
# executed by 'mz install'.

pub fn hello() {
    return "hello from ${ctx.name}"
}

pub fn add(a, b) {
    return a + b
}
`,
  );
  files.set(
    "js/tool.mjs",
    `/**
 * Helper tooling for ${ctx.name}.
 *
 * Use this for code generation, local scripts, or checks that support the
 * Mozhi package. This script is not run by 'mz install'.
 *
 * Run:
 *   node js/tool.mjs
 */

function main() {
  console.log("${ctx.name}: js tooling ready");
}

main();
`,
  );
  files.set(
    "package.json",
    JSON.stringify(
      {
        name: `${ctx.name}-tools`,
        private: true,
        type: "module",
        description: `JS tooling for the ${ctx.name} Mozhi package`,
        scripts: {
          tool: "node js/tool.mjs",
        },
      },
      null,
      2,
    ) + "\n",
  );
  files.set(
    "tests/basic.test.mz",
    `# Run with: mz test
import ${ctx.moduleName}

assert_eq(${ctx.moduleName}.hello(), "hello from ${ctx.name}", "hello() works")
assert_eq(${ctx.moduleName}.add(2, 3), 5, "add() works")
`,
  );
  files.set(
    "examples/demo.mz",
    `import ${ctx.moduleName}

echo(${ctx.moduleName}.hello())
echo(${ctx.moduleName}.add(10, 20))
`,
  );
  files.set(
    "README.md",
    `# ${ctx.name}

${ctx.description}

A Mozhi package with a JavaScript tooling companion.

## Layout

\`\`\`text
${ctx.name}/
├── mozhi.toml
├── src/
│   └── main.mz        # Mozhi source
├── js/
│   └── tool.mjs       # JS helper tooling
├── package.json       # JS tooling metadata (private)
├── tests/
│   └── basic.test.mz
└── examples/
    └── demo.mz
\`\`\`

## Develop

\`\`\`bash
mz test
mz run examples/demo.mz
node js/tool.mjs
\`\`\`

## Install (as a Mozhi package)

\`\`\`bash
mz i github:<owner>/${ctx.name}
\`\`\`
`,
  );
  files.set(".gitignore", commonGitignore());
  files.set("CHANGELOG.md", commonChangelog(ctx.name, ctx.version));
  return files;
}

export function scaffold(templateId, ctx) {
  switch (templateId) {
    case "mz":
      return templateMz(ctx);
    case "mz+c":
      return templateMzC(ctx);
    case "mz+cpp":
      return templateMzCpp(ctx);
    case "mz+rust":
      return templateMzRust(ctx);
    case "mz+go":
      return templateMzGo(ctx);
    case "mz+py":
      return templateMzPy(ctx);
    case "mz+js":
      return templateMzJs(ctx);
    default:
      throw new Error(`Unknown template: ${templateId}`);
  }
}

export function templateIds() {
  return CATEGORIES.map((c) => c.id);
}
