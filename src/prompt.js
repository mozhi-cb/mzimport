/**
 * Minimal dependency-free terminal prompts (select, text, confirm).
 * Works with Node.js and Bun.
 */

const isTTY = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

const CSI = "\x1b[";
const HIDE_CURSOR = `${CSI}?25l`;
const SHOW_CURSOR = `${CSI}?25h`;
const CLEAR_LINE = `${CSI}2K`;
const UP = (n = 1) => `${CSI}${n}A`;

function write(s) {
  process.stdout.write(s);
}

function color(s, code) {
  if (!process.stdout.isTTY || process.env.NO_COLOR) return s;
  return `\x1b[${code}m${s}\x1b[0m`;
}

const cyan = (s) => color(s, "36");
const green = (s) => color(s, "32");
const dim = (s) => color(s, "2");
const bold = (s) => color(s, "1");
const yellow = (s) => color(s, "33");

export function select({ message, choices, initial = 0 }) {
  if (!isTTY()) {
    // Non-interactive fallback: pick initial/default.
    const choice = choices[Math.max(0, Math.min(initial, choices.length - 1))];
    const value = typeof choice === "string" ? choice : choice.value;
    console.log(`${message} ${value} (non-interactive default)`);
    return Promise.resolve(value);
  }

  return new Promise((resolve, reject) => {
    let index = Math.max(0, Math.min(initial, choices.length - 1));
    let rendered = 0;

    const normalize = (c) =>
      typeof c === "string"
        ? { label: c, value: c, hint: "" }
        : { label: c.label ?? String(c.value), value: c.value, hint: c.hint ?? "" };

    const items = choices.map(normalize);

    const render = (first = false) => {
      if (!first && rendered > 0) {
        write(UP(rendered));
      }
      const lines = [];
      lines.push(`${green("?")} ${bold(message)} ${dim("(up/down, enter)")}`);
      for (let i = 0; i < items.length; i++) {
        const active = i === index;
        const pointer = active ? cyan("❯") : " ";
        const label = active ? cyan(items[i].label) : items[i].label;
        const hint = items[i].hint ? ` ${dim(items[i].hint)}` : "";
        lines.push(`${pointer} ${label}${hint}`);
      }
      for (const line of lines) {
        write(`${CLEAR_LINE}${line}\n`);
      }
      rendered = lines.length;
    };

    const cleanup = () => {
      process.stdin.setRawMode(false);
      process.stdin.removeListener("data", onData);
      process.stdin.pause();
      write(SHOW_CURSOR);
    };

    const finish = () => {
      // Re-render as a single answered line.
      if (rendered > 0) write(UP(rendered));
      write(`${CLEAR_LINE}${green("?")} ${bold(message)} ${cyan(items[index].label)}\n`);
      // Clear the option lines that were printed below.
      for (let i = 0; i < items.length; i++) {
        write(`${CLEAR_LINE}\n`);
      }
      // Move back up over the cleared lines.
      if (items.length > 0) write(UP(items.length));
      cleanup();
      resolve(items[index].value);
    };

    const onData = (buf) => {
      const key = buf.toString("utf8");
      if (key === "\x03") {
        cleanup();
        write("\n");
        reject(new Error("Cancelled."));
        return;
      }
      if (key === "\r" || key === "\n") {
        finish();
        return;
      }
      if (key === "\x1b[A" || key === "k") {
        index = (index - 1 + items.length) % items.length;
        render();
        return;
      }
      if (key === "\x1b[B" || key === "j") {
        index = (index + 1) % items.length;
        render();
        return;
      }
      // Home/End
      if (key === "\x1b[H") {
        index = 0;
        render();
        return;
      }
      if (key === "\x1b[F") {
        index = items.length - 1;
        render();
      }
    };

    write(HIDE_CURSOR);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("data", onData);
    render(true);
  });
}

export function text({ message, initial = "", validate }) {
  if (!isTTY()) {
    const value = initial;
    if (validate) {
      const err = validate(value);
      if (err) return Promise.reject(new Error(err));
    }
    console.log(`${message} ${value} (non-interactive default)`);
    return Promise.resolve(value);
  }

  return new Promise((resolve, reject) => {
    let value = String(initial);
    let caret = value.length; // index in code units, fine for ASCII names
    let error = "";

    const render = () => {
      write(`\r${CLEAR_LINE}`);
      const errMsg = error ? ` ${color(error, "31")}` : "";
      write(`${green("?")} ${bold(message)} ${value}${errMsg}`);
      // Place cursor: move back to caret position from end.
      const tail = value.length - caret;
      if (tail > 0) write(`${CSI}${tail}D`);
    };

    const cleanup = () => {
      process.stdin.setRawMode(false);
      process.stdin.removeListener("data", onData);
      process.stdin.pause();
    };

    const submit = () => {
      if (validate) {
        const err = validate(value);
        if (err) {
          error = `(${err})`;
          render();
          return;
        }
      }
      cleanup();
      write(`\r${CLEAR_LINE}${green("?")} ${bold(message)} ${cyan(value)}\n`);
      resolve(value);
    };

    const onData = (buf) => {
      const key = buf.toString("utf8");
      if (key === "\x03") {
        cleanup();
        write("\n");
        reject(new Error("Cancelled."));
        return;
      }
      if (key === "\r" || key === "\n") {
        submit();
        return;
      }
      // Backspace
      if (key === "\x7f" || key === "\b") {
        if (caret > 0) {
          value = value.slice(0, caret - 1) + value.slice(caret);
          caret--;
          error = "";
          render();
        }
        return;
      }
      // Delete
      if (key === "\x1b[3~") {
        if (caret < value.length) {
          value = value.slice(0, caret) + value.slice(caret + 1);
          error = "";
          render();
        }
        return;
      }
      // Left/Right
      if (key === "\x1b[D") {
        if (caret > 0) {
          caret--;
          render();
        }
        return;
      }
      if (key === "\x1b[C") {
        if (caret < value.length) {
          caret++;
          render();
        }
        return;
      }
      // Home/End
      if (key === "\x1b[H" || key === "\x01") {
        caret = 0;
        render();
        return;
      }
      if (key === "\x1b[F" || key === "\x05") {
        caret = value.length;
        render();
        return;
      }
      // Ignore other escape sequences.
      if (key.startsWith("\x1b")) return;
      // Printable characters.
      if (key >= " " && key !== "\x7f") {
        value = value.slice(0, caret) + key + value.slice(caret);
        caret += key.length;
        error = "";
        render();
      }
    };

    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("data", onData);
    render();
  });
}

export function confirm({ message, initial = true }) {
  if (!isTTY()) {
    console.log(`${message} ${initial ? "yes" : "no"} (non-interactive default)`);
    return Promise.resolve(initial);
  }
  const hint = initial ? "Y/n" : "y/N";
  return new Promise((resolve, reject) => {
    let value = initial;

    const render = () => {
      write(`\r${CLEAR_LINE}${green("?")} ${bold(message)} ${dim(`(${hint})`)} ${value ? "yes" : "no"}`);
    };

    const cleanup = () => {
      process.stdin.setRawMode(false);
      process.stdin.removeListener("data", onData);
      process.stdin.pause();
    };

    const finish = (result) => {
      cleanup();
      write(`\r${CLEAR_LINE}${green("?")} ${bold(message)} ${cyan(result ? "yes" : "no")}\n`);
      resolve(result);
    };

    const onData = (buf) => {
      const key = buf.toString("utf8");
      if (key === "\x03") {
        cleanup();
        write("\n");
        reject(new Error("Cancelled."));
        return;
      }
      if (key === "\r" || key === "\n") {
        finish(value);
        return;
      }
      if (key === "y" || key === "Y") {
        value = true;
        render();
        return;
      }
      if (key === "n" || key === "N") {
        value = false;
        render();
        return;
      }
      if (key === "\x1b[D" || key === "\x1b[A") {
        value = true;
        render();
        return;
      }
      if (key === "\x1b[C" || key === "\x1b[B") {
        value = false;
        render();
      }
    };

    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("data", onData);
    render();
  });
}

export function banner() {
  const line = cyan("mzimport");
  return `${line} ${dim("- Mozhi package template initializer")}`;
}
