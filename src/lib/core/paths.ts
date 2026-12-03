import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";

/** Folders that `wormhole` is usually installed in: Homebrew (Apple silicon, Intel) and pipx/uv. */
export function extraPath(): string[] {
  return ["/opt/homebrew/bin", "/usr/local/bin", join(homedir(), ".local/bin")];
}

/** Expands a leading `~` to the home folder. */
export function expandHome(path: string): string {
  return path === "~" || path.startsWith("~/") ? join(homedir(), path.slice(1)) : path;
}

/** The PATH that transfers run with, so `wormhole` and the Python it runs on are found. */
export function transferPath(envPath: string | undefined = process.env["PATH"]): string {
  return [...extraPath(), envPath ?? "/usr/bin:/bin"].join(delimiter);
}

function isExecutableFile(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * Finds the `wormhole` program: `configured` if given (it must be an absolute path, or start with
 * `~`), otherwise the first `wormhole` on `searchPath`. Returns undefined if there is none.
 */
export function findWormhole(configured: string | undefined, searchPath: string = transferPath()): string | undefined {
  const trimmed = configured?.trim();
  if (trimmed) {
    const path = expandHome(trimmed);
    return isAbsolute(path) && isExecutableFile(path) ? path : undefined;
  }
  for (const dir of searchPath.split(delimiter)) {
    // Only absolute folders: a relative PATH entry would depend on the working directory.
    if (!isAbsolute(dir)) continue;
    const candidate = join(dir, "wormhole");
    if (isExecutableFile(candidate)) return candidate;
  }
  return undefined;
}
