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

const VERSION = "0.2.0";

function printHelp() {
  const ids = templateIds().join(", ");
  console.log(`
${banner()}

Usage:
  mpi                                  Interactive template picker
  mpi init [name]                      Interactive init (name optional)
  mpi init --name <name> -t <tpl>      Non-interactive init (one-line)
  mpi --name <name> --template <tpl>   One-line create
  mpi list                             List available templates
  mpi --help                           Show this help
  mpi --version                        Show version

Options:
  -n, --name <name>     Package name
  -t, --template <id>   Template id (${ids})
  -d, --dir <path>      Target directory (default: ./<name>)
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
    dir: null,
    here: false,
    force: false,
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
    lines.push("  mz pkg verify build/" + ctx.name + ".mzx");
  } else if (templateId === "mz+rust") {
    lines.push("  mz pkg build --format mzx .");
    lines.push("  mz pkg verify build/" + ctx.name + ".mzx");
  } else if (templateId === "mz+go") {
    lines.push("  mz pkg build --format mzx .");
    lines.push("  mz pkg verify build/" + ctx.name + ".mzx");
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
    await runInit(opts);
    return;
  }

  if (!opts.command) {
    // No command: default to interactive init.
    await runInit(opts);
    return;
  }

  // Unknown command - maybe they passed a name directly like `mzimport my-pkg`
  // Treat as init with that name.
  if (!opts.command.startsWith("-")) {
    opts.name = opts.name || opts.command;
    opts.command = "init";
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
