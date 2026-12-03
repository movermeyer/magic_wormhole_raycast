/** Text longer than this is unlikely to be a code, so it isn't searched for one. */
const MAX_TEXT_LENGTH = 200;

/** A wormhole code such as `7-crossover-clockwork`: a number, then one or more words. */
function isCodeShaped(token: string): boolean {
  // Checked in steps rather than with one nested pattern, so matching stays linear.
  return /^\d+-[a-z-]+$/i.test(token) && !token.endsWith("-") && !token.includes("--");
}

/**
 * Pulls a wormhole code out of text such as `7-crossover-clockwork` or
 * `wormhole receive 7-crossover-clockwork`.
 */
export function extractCode(text: string): string | undefined {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > MAX_TEXT_LENGTH) return undefined;
  const tokens = trimmed.split(/[\s"'`,;:()[\]<>]+/);
  return tokens.find(isCodeShaped)?.toLowerCase();
}

/**
 * Whether `wormhole receive` will take this as a code: a number, a dash, then the rest, with no
 * spaces. Also rules out anything wormhole could read as an option.
 */
export function isValidCode(code: string): boolean {
  return /^\d+-\S+$/.test(code);
}
