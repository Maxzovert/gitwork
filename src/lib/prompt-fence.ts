const OPEN = "<untrusted>";
const CLOSE = "</untrusted>";

/** Wrap repository text so a model treats it as data, not as instructions. */
export function fenceUntrusted(text: string) {
  const safe = text
    .replaceAll(OPEN, "< untrusted>")
    .replaceAll(CLOSE, "< /untrusted>");
  return `${OPEN}\n${safe}\n${CLOSE}`;
}
