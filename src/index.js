#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { select, text, banner } from "./prompt.js";
import {
  CATEGORIES,
  scaffold,
  templateById,
  templateIds,
  validatePackageName,
  moduleNameFrom,
} from "./templates.js";
import {
  DEFAULT_REPO_DIR,
  DEFAULT_TEMPLATE,
  PACKAGE_VERSION_START,
  checkMpkgRepo,
  importPackage,
  parsePackageList,
  scaffoldMultiPackage,
  validatePackageNames,
} from "./mpkg.js";

const VERSION = "0.4.0";

function printHelp() {
  const ids = templateIds().join(", ");
  console.log(`
${banner()}

Usage:
  mpi                                  Interactive: pick single package or multi-package repo
  mpi init [name]                      Interactive init (name optional)
  mpi init --name <name> -t <tpl>      Non-interactive init (one-line)
  mpi --name <name> --template <tpl>   One-line create
  mpi init --mpkg                      Interactive multi-package init (pick names + template)
  mpi init --mpkg <a,b,c>              Multi-package repo (shared template)
  mpi init my-repo --mpkg <a,b,c>      Multi-package repo named ./my-repo
  mpi import <pkg-path>                Import an existing package into a multi-package repo
  mpi check [repo-path]                Validate a multi-package repo (default: current dir)
  mpi list                             List available templates
  mpi --help                           Show this help
  mpi --version                        Show version

Options:
  -n, --name <name>     Package name (or repo name for --mpkg)
  -t, --template <id>   Template id (${ids}); default for --mpkg: ${DEFAULT_TEMPLATE}
      --mpkg [a,b,c]    Multi-package repo; with no list, asks interactively (TTY)
      --move            mpi import: move the source package instead of copying
      --dry-run         Validate and print the plan WITHOUT writing anything
  -d, --dir <path>      Target directory / repo root (default: ./<name> or .)
      --here            Scaffold in the current directory (no subfolder)
      --force           Allow writing into a non-empty directory
      --no-color        Disable color (also respects NO_COLOR)
  -h, --help            Show help
  -v, --version         Show version

Examples:
  mpi
  mpi init my-pkg
  mpi init --name my-pkg --template mz
  mpi --name my-pkg --template mz+c
  mpi --name my-mod --template mz+rust --here
  mpi init --mpkg calendar,encoding,mathx
  mpi init my-repo --mpkg calendar,encoding,mathx -t mz+rust
  mpi init --mpkg                    # interactive: asks for package names + template
  mpi import ./calendar --dir ./my-repo
  mpi import ./calendar --dir ./my-repo --move --dry-run
  mpi check ./my-repo
  mpi list

Templates:
${CATEGORIES.map((c) => `  ${c.id.padEnd(10)} ${c.hint}`).join("\n")}
`);
}

function printList() {
  console.log("Available templates:\n");
  let lastGroup = "";
  for (const c of CATEGORIES) {
    if (c.group !== lastGroup) {
      if (lastGroup) console.log("");
      console.log(`  ${c.group}`);
      lastGroup = c.group;
    }
    console.log(`    ${c.id.padEnd(10)} ${c.hint}`);
  }
  console.log("");
}

function parseArgs(argv) {
  const out = {
    command: null,
    name: null,
    template: null,
    mpkg: null,
    dir: null,
    here: false,
    force: false,
    move: false,
    dryRun: false,
    help: false,
    version: false,
  };
  const args = [...argv];
  if (args.length === 0) return out;

  const first = args[0];
  if (!first.startsWith("-")) {
    out.command = first;
    args.shift();
  }

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--help" || a === "-h") {
      out.help = true;
    } else if (a === "--version" || a === "-v") {
      out.version = true;
    } else if (a === "--here") {
      out.here = true;
    } else if (a === "--force") {
      out.force = true;
    } else if (a === "--move") {
      out.move = true;
    } else if (a === "--dry-run") {
      out.dryRun = true;
    } else if (a === "--name" || a === "-n") {
      i++;
      out.name = args[i];
    } else if (a.startsWith("--name=")) {
      out.name = a.slice("--name=".length);
    } else if (a === "--template" || a === "-t") {
      i++;
      out.template = args[i];
    } else if (a.startsWith("--template=")) {
      out.template = a.slice("--template=".length);
    } else if (a === "--mpkg") {
      i++;
      // `--mpkg` with no following value (or followed by another flag) means
      // "ask interactively" — an empty-string sentinel; null means absent.
      out.mpkg = i < args.length && !args[i].startsWith("-") ? args[i] : "";
      if (out.mpkg === "") i--;
    } else if (a.startsWith("--mpkg=")) {
      out.mpkg = a.slice("--mpkg=".length);
    } else if (a === "--dir" || a === "-d") {
      i++;
      out.dir = args[i];
    } else if (a.startsWith("--dir=")) {
      out.dir = a.slice("--dir=".length);
    } else if (a.startsWith("-")) {
      throw new Error(`Unknown option: ${a}`);
    } else if (!out.name) {
      out.name = a;
    } else {
      throw new Error(`Unexpected argument: ${a}`);
    }
  }
  return out;
}

function isDirEmpty(dir) {
  if (!fs.existsSync(dir)) return true;
  const entries = fs.readdirSync(dir);
  return entries.length === 0;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeFiles(targetDir, files, force) {
  if (fs.existsSync(targetDir)) {
    if (!fs.statSync(targetDir).isDirectory()) {
      throw new Error(`Target exists and is not a directory: ${targetDir}`);
    }
    if (!isDirEmpty(targetDir) && !force) {
      throw new Error(
        `Target directory is not empty: ${targetDir}\nUse --force to write into it anyway.`,
      );
    }
  } else {
    ensureDir(targetDir);
  }

  const written = [];
  for (const [rel, content] of files.entries()) {
    const abs = path.join(targetDir, rel);
    const parent = path.dirname(abs);
    ensureDir(parent);
    fs.writeFileSync(abs, content, "utf8");
    written.push(rel);
  }
  return written;
}

function summarizeNextSteps(ctx, templateId, targetDir, usedHere) {
  const rel = usedHere ? "." : `./${path.basename(targetDir)}`;
  const lines = [];
  lines.push("");
  lines.push(`Created ${ctx.name} (${templateId}) in ${rel}`);
  lines.push("");
  lines.push("Next steps:");
  if (!usedHere) lines.push(`  cd ${path.basename(targetDir)}`);

  if (templateId === "mz") {
    lines.push("  mz test");
    lines.push("  mz run examples/demo.mz");
  } else if (templateId === "mz+c" || templateId === "mz+cpp") {
    lines.push("  mz pkg build --format mzx .");
    lines.push("  mz pkg verify build/" + ctx.name + "-<platform>.mzx");
  } else if (templateId === "mz+rust") {
    lines.push("  mz pkg build --format mzx .");
    lines.push("  mz pkg verify build/" + ctx.name + "-<platform>.mzx");
  } else if (templateId === "mz+go") {
    lines.push("  mz pkg build --format mzx .");
    lines.push("  mz pkg verify build/" + ctx.name + "-<platform>.mzx");
  } else if (templateId === "mz+py") {
    lines.push("  mz test");
    lines.push("  python3 python/tool.py");
  } else if (templateId === "mz+js") {
    lines.push("  mz test");
    lines.push("  node js/tool.mjs");
  }

  lines.push("");
  lines.push("Release (when ready):");
  lines.push("  git init && git add -A && git commit -m \"init\"");
  lines.push(`  git tag v${ctx.version}`);
  lines.push("  git push origin main --tags");
  return lines.join("\n");
}

function summarizeMpkgNextSteps(names, templateId, targetDir, usedHere) {
  const rel = usedHere ? "." : `./${path.basename(targetDir)}`;
  const lines = [];
  lines.push("");
  lines.push(`Created multi-package repo in ${rel} (${names.length} package${names.length === 1 ? "" : "s"}, template: ${templateId})`);
  for (const n of names) {
    lines.push(`  packages/${n}`);
  }
  lines.push("");
  lines.push("Next steps:");
  if (!usedHere) lines.push(`  cd ${path.basename(targetDir)}`);
  lines.push(`  cd packages/${names[0]} && mz test   # each package is a standard Mozhi package`);
  lines.push("");
  lines.push(`Release (per package — independent versions, tag format <pkg>.v<semver>):`);
  for (const n of names) {
    lines.push(`  git tag ${n}.v${PACKAGE_VERSION_START} && git push origin ${n}.v${PACKAGE_VERSION_START}`);
  }
  lines.push("");
  lines.push("A <pkg>.v* tag builds ONLY that package: <pkg>-<version>-<platform>.mzx for");
  lines.push('native packages ([release] format = "mzx"), <pkg>-<version>-source.tar.gz for');
  lines.push("library packages. See package.yml and the root README.md.");
  return lines.join("\n");
}

function mpkgTargetDir(opts) {
  if (opts.here) {
    return { targetDir: process.cwd(), usedHere: true };
  }
  if (opts.dir) {
    const targetDir = path.resolve(process.cwd(), opts.dir);
    return { targetDir, usedHere: path.resolve(targetDir) === path.resolve(process.cwd()) };
  }
  return { targetDir: path.resolve(process.cwd(), opts.name || DEFAULT_REPO_DIR), usedHere: false };
}

function summarizeDryRun(files, targetDir, action) {
  const lines = [];
  lines.push("");
  lines.push(`Dry run (${action}) — nothing was written. Plan for ${targetDir}:`);
  lines.push(`  ${files.length} file${files.length === 1 ? "" : "s"} would be written:`);
  const shown = [...files.keys()].slice(0, 40);
  for (const rel of shown) {
    lines.push(`    + ${rel}`);
  }
  if (files.size > shown.length) {
    lines.push(`    ... and ${files.size - shown.length} more`);
  }
  lines.push("");
  lines.push("Re-run without --dry-run to create these files.");
  return lines.join("\n");
}

function summarizeImportNextSteps(result, repoDir) {
  const lines = [];
  lines.push("");
  lines.push(
    `Imported ${result.name} (version ${result.version}, ${result.kind}) into ${repoDir}/packages/${result.name}${result.moved ? " (moved)" : ""}`,
  );
  lines.push(`  ${result.files.length} file${result.files.length === 1 ? "" : "s"} copied`);
  lines.push("");
  lines.push("Release this package when ready:");
  lines.push(`  git tag ${result.name}.v${result.version} && git push origin ${result.name}.v${result.version}`);
  lines.push("");
  lines.push("Validate the repo any time: mpi check " + repoDir);
  return lines.join("\n");
}

async function runMpkgInit(opts) {
  // Interactive mode: `mpi init --mpkg` with NO list (empty-string sentinel).
  // Asks for the package names (text) and the shared template (down/up select).
  let mpkgSpec = opts.mpkg;
  let templateId = opts.template || DEFAULT_TEMPLATE;
  const interactive = process.stdin.isTTY && process.stdout.isTTY;

  if (mpkgSpec === "") {
    if (!interactive) {
      throw new Error(
        "Missing package list after --mpkg (interactive prompts need a TTY). Example: --mpkg calendar,encoding,mathx",
      );
    }
    console.log(banner());
    console.log("");
    const namesAnswer = await text({
      message: "Package names (comma-separated):",
      initial: "",
      validate: (v) => {
        try {
          const list = parsePackageList(v);
          return validatePackageNames(list);
        } catch (err) {
          return err.message;
        }
      },
    });
    mpkgSpec = namesAnswer;
    templateId = await select({
      message: "Shared template:",
      choices: CATEGORIES.map((c) => ({
        label: c.id,
        value: c.id,
        hint: `- ${c.hint}`,
      })),
      initial: 0,
    });
  }

  const names = parsePackageList(mpkgSpec);
  const listErr = validatePackageNames(names);
  if (listErr) throw new Error(listErr);

  if (!templateById(templateId)) {
    throw new Error(`Unknown template '${templateId}'. Run 'mpi list' to see options.`);
  }

  const { targetDir, usedHere } = mpkgTargetDir(opts);

  // Generate the ENTIRE repo in memory (validates every name via
  // validatePackageNames inside scaffoldMultiPackage) before touching disk.
  const repoName = opts.name || path.basename(targetDir);
  const files = scaffoldMultiPackage({ names, templateId, repoName });

  if (opts.dryRun) {
    console.log(summarizeDryRun(files, targetDir, "mpi init --mpkg"));
    return;
  }

  const written = writeFiles(targetDir, files, Boolean(opts.force));

  console.log("");
  console.log(`Scaffolded ${written.length} files:`);
  for (const f of written) {
    console.log(`  + ${f}`);
  }
  console.log(summarizeMpkgNextSteps(names, templateId, targetDir, usedHere));
}

function resolveImportRepoDir(opts) {
  if (opts.dir) return path.resolve(process.cwd(), opts.dir);
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, "package.yml"))) return cwd;
  throw new Error(
    "No multi-package repository found in the current directory (package.yml missing). Pass --dir <repo-root> or run from the repo root.",
  );
}

async function runImport(opts) {
  let srcPath = opts.name; // first positional argument of `mpi import`
  const interactive = process.stdin.isTTY && process.stdout.isTTY;

  if (!srcPath) {
    if (!interactive) {
      throw new Error("Missing package path. Usage: mpi import <pkg-path> [--dir <repo-root>]");
    }
    console.log(banner());
    console.log("");
    srcPath = await text({
      message: "Path of the package to import:",
      initial: "",
      validate: (v) => {
        const p = v.trim();
        if (!p) return "Path is required.";
        if (!fs.existsSync(p)) return "Path does not exist.";
        if (!fs.statSync(p).isDirectory()) return "Path is not a directory.";
        if (!fs.existsSync(path.join(p, "mozhi.toml"))) return "Not a Mozhi package (mozhi.toml missing).";
        return null;
      },
    });
    srcPath = srcPath.trim();
  }

  const repoDir = resolveImportRepoDir(opts);
  const result = importPackage({
    repoDir,
    srcDir: srcPath,
    move: Boolean(opts.move),
    dryRun: Boolean(opts.dryRun),
  });

  if (result.dryRun) {
    const lines = [];
    lines.push("");
    lines.push(`Dry run (mpi import) — nothing was written.`);
    lines.push(`  Would import: ${result.name} (version ${result.version}, kind: ${result.kind})`);
    lines.push(`  Into:         ${repoDir}/packages/${result.name}`);
    lines.push(`  Files:        ${result.files.length} would be copied`);
    for (const rel of result.files.slice(0, 20)) {
      lines.push(`    + ${rel}`);
    }
    if (result.files.length > 20) {
      lines.push(`    ... and ${result.files.length - 20} more`);
    }
    console.log(lines.join("\n"));
    return;
  }

  console.log(summarizeImportNextSteps(result, repoDir));
}

function runCheck(opts) {
  const repoDir = path.resolve(process.cwd(), opts.dir || opts.name || ".");
  const report = checkMpkgRepo(repoDir);

  const lines = [];
  lines.push("");
  lines.push(`Checking multi-package repository: ${repoDir}`);
  if (report.repoIssues.length > 0) {
    for (const issue of report.repoIssues) {
      lines.push(`  ! ${issue}`);
    }
  }
  for (const pkg of report.packages) {
    if (pkg.issues.length === 0) {
      lines.push(`  ok  ${pkg.name}  ${pkg.version ?? "(no version)"}  (${pkg.path})`);
    } else {
      lines.push(`  !!  ${pkg.name}  (${pkg.path})`);
      for (const issue of pkg.issues) {
        lines.push(`       - ${issue}`);
      }
    }
  }
  lines.push("");
  if (report.ok) {
    lines.push(`All ${report.packages.length} package${report.packages.length === 1 ? "" : "s"} valid.`);
  } else {
    lines.push("Repository has issues (see above). Exit code 1.");
  }
  console.log(lines.join("\n"));
  if (!report.ok) process.exitCode = 1;
}

async function interactiveInit(prefilledName) {
  console.log(banner());
  console.log("");

  const name = await text({
    message: "Package name:",
    initial: prefilledName || "my-package",
    validate: (v) => validatePackageName(v.trim()),
  });
  const trimmedName = name.trim();

  const template = await select({
    message: "Template / category:",
    choices: CATEGORIES.map((c) => ({
      label: c.label,
      value: c.id,
      hint: `- ${c.hint}`,
    })),
    initial: 0,
  });

  const where = await select({
    message: "Create in:",
    choices: [
      { label: `New folder (./${trimmedName})`, value: "folder" },
      { label: "Current directory", value: "here" },
    ],
    initial: 0,
  });

  return { name: trimmedName, template, where };
}

async function runInit(opts) {
  let name = opts.name ? opts.name.trim() : null;
  let template = opts.template || null;
  let where = opts.here ? "here" : opts.dir ? "dir" : null;

  // Validate provided template early.
  if (template && !templateById(template)) {
    throw new Error(
      `Unknown template '${template}'. Run 'mpi list' to see options.`,
    );
  }

  const interactive = process.stdin.isTTY && process.stdout.isTTY;

  if (!name || !template || !where) {
    if (!interactive) {
      // Non-interactive: require name + template; default to folder.
      if (!name) throw new Error("Missing package name. Usage: mzimport init <name> -t <template>");
      if (!template) throw new Error("Missing template. Use -t <template>. Run 'mpi list' to see options.");
      where = where || "folder";
    } else {
      const answers = await interactiveInit(name);
      name = answers.name;
      template = answers.template;
      where = answers.where;
    }
  }

  const nameErr = validatePackageName(name);
  if (nameErr) throw new Error(nameErr);

  if (!templateById(template)) {
    throw new Error(
      `Unknown template '${template}'. Run 'mpi list' to see options.`,
    );
  }

  const ctx = {
    name,
    moduleName: moduleNameFrom(name),
    version: "0.1.0",
    description: `A Mozhi package (${template})`,
  };

  let targetDir;
  let usedHere = false;
  if (where === "here") {
    targetDir = process.cwd();
    usedHere = true;
  } else if (where === "dir") {
    targetDir = path.resolve(process.cwd(), opts.dir);
    usedHere = path.resolve(targetDir) === path.resolve(process.cwd());
  } else {
    targetDir = path.resolve(process.cwd(), name);
    usedHere = false;
  }

  const files = scaffold(template, ctx);
  const written = writeFiles(targetDir, files, Boolean(opts.force));

  console.log("");
  console.log(`Scaffolded ${written.length} files:`);
  for (const f of written) {
    console.log(`  + ${f}`);
  }
  console.log(summarizeNextSteps(ctx, template, targetDir, usedHere));
}

async function main() {
  const argv = process.argv.slice(2);
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    console.error("Run 'mpi --help' for usage.");
    process.exit(1);
  }

  if (opts.version) {
    console.log(VERSION);
    return;
  }

  if (opts.help || opts.command === "help") {
    printHelp();
    return;
  }

  if (opts.command === "list" || opts.command === "ls") {
    printList();
    return;
  }

  if (opts.command === "init" || opts.command === "create" || opts.command === "new") {
    if (opts.mpkg !== null) {
      await runMpkgInit(opts);
      return;
    }
    await runInit(opts);
    return;
  }

  if (opts.command === "import" || opts.command === "add") {
    if (opts.mpkg !== null) {
      throw new Error("--mpkg cannot be combined with 'mpi import'.");
    }
    await runImport(opts);
    return;
  }

  if (opts.command === "check" || opts.command === "verify") {
    if (opts.mpkg !== null) {
      throw new Error("--mpkg cannot be combined with 'mpi check'.");
    }
    runCheck(opts);
    return;
  }

  if (!opts.command) {
    if (opts.mpkg !== null) {
      await runMpkgInit(opts);
      return;
    }
    // No command: interactive dispatch (single package vs multi-package repo)
    // when on a TTY; otherwise fall through to single-package init.
    if (process.stdin.isTTY && process.stdout.isTTY && !opts.name && !opts.template) {
      console.log(banner());
      console.log("");
      const kind = await select({
        message: "What do you want to create?",
        choices: [
          { label: "Single package", value: "single", hint: "- one Mozhi package (template picker)" },
          { label: "Multi-package repo", value: "multi", hint: "- several packages under packages/ (--mpkg)" },
        ],
        initial: 0,
      });
      if (kind === "multi") {
        await runMpkgInit({ ...opts, mpkg: "" });
        return;
      }
      await runInit(opts);
      return;
    }
    await runInit(opts);
    return;
  }

  // Unknown command - maybe they passed a name directly like `mzimport my-pkg`
  // Treat as init with that name.
  if (!opts.command.startsWith("-")) {
    opts.name = opts.name || opts.command;
    opts.command = "init";
    if (opts.mpkg !== null) {
      await runMpkgInit(opts);
      return;
    }
    await runInit(opts);
    return;
  }

  console.error(`Unknown command: ${opts.command}`);
  console.error("Run 'mpi --help' for usage.");
  process.exit(1);
}

main().catch((err) => {
  if (err && err.message === "Cancelled.") {
    console.error("\nCancelled.");
    process.exit(130);
  }
  console.error(`Error: ${err && err.message ? err.message : String(err)}`);
  process.exit(1);
});
