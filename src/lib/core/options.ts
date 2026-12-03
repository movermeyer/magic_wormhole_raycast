/**
 * Extra command-line options for wormhole, as typed in the extension's preferences. They're split
 * into arguments the way a shell would split them, but no shell ever sees them: nothing is
 * expanded or run, and each piece goes to wormhole as one argument.
 */

export class OptionsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OptionsError";
  }
}

/**
 * Splits text into arguments like a shell: whitespace separates them; '…' keeps everything as
 * typed; "…" keeps everything except that \" and \\ are a quote and a backslash; elsewhere a
 * backslash keeps the next character as typed.
 */
export function splitOptions(text: string): string[] {
  const args: string[] = [];
  let current = "";
  let inArgument = false;
  let quote: "'" | '"' | undefined;
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i] ?? "";
    if (quote === "'") {
      if (c === "'") quote = undefined;
      else current += c;
    } else if (quote === '"') {
      if (c === '"') quote = undefined;
      else if (c === "\\" && (chars[i + 1] === '"' || chars[i + 1] === "\\")) current += chars[++i] ?? "";
      else current += c;
    } else if (/\s/.test(c)) {
      if (inArgument) args.push(current);
      current = "";
      inArgument = false;
    } else {
      inArgument = true;
      if (c === "'" || c === '"') quote = c;
      else if (c === "\\") {
        if (i + 1 >= chars.length) throw new OptionsError("ends with a backslash");
        current += chars[++i] ?? "";
      } else current += c;
    }
  }
  if (quote) throw new OptionsError(`has a ${quote === "'" ? "single" : "double"} quote that isn't closed`);
  if (inArgument) args.push(current);
  return args;
}

export type OptionsPlace = "wormhole" | "send" | "receive";

/** Options that would stop the extension from working, and why. */
const NOT_ALLOWED: Record<OptionsPlace, [names: string[], reason: string][]> = {
  wormhole: [],
  send: [
    [["--verify", "-v"], "it waits for you to confirm in a terminal"],
    [["--text"], "the extension sends files and folders, not text"],
  ],
  receive: [
    [["--verify", "-v"], "it waits for you to confirm in a terminal"],
    [["--output-file", "-o"], "the extension chooses where received items go (see Download Folder)"],
  ],
};

function matches(arg: string, name: string): boolean {
  if (arg === name) return true;
  // --name=value, or -xVALUE for a short option.
  return name.startsWith("--") ? arg.startsWith(`${name}=`) : arg.startsWith(name) && !arg.startsWith("--");
}

/**
 * Splits the options typed for one place in the wormhole command and checks them. `label` names
 * the preference in error messages.
 */
export function parseOptions(text: string, place: OptionsPlace, label: string): string[] {
  let args: string[];
  try {
    args = splitOptions(text);
  } catch (error) {
    throw new OptionsError(`${label} ${error instanceof Error ? error.message : String(error)}`);
  }
  for (const arg of args) {
    for (const [names, reason] of NOT_ALLOWED[place]) {
      const name = names.find((n) => matches(arg, n));
      if (name) throw new OptionsError(`${label} can't include ${name}: ${reason}`);
    }
  }
  return args;
}
