const SOURCE_EXT = /\.(tsx?|jsx?|mjs|cjs|py|go)$/i;

export type CodeGraph = {
  imports: string[];
  symbols: string[];
};

function unique(values: string[], cap = 40) {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= cap) break;
  }
  return out;
}

/** Resolve a relative specifier against the file that imported it. */
export function resolveRelativeSpecifier(fromFile: string, spec: string) {
  if (!spec.startsWith(".")) return null;
  const dir = fromFile.split("/").slice(0, -1);
  const parts = [...dir, ...spec.split("/")];
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      stack.pop();
      continue;
    }
    stack.push(part);
  }
  const resolved = stack.join("/");
  return resolved || null;
}

function languageOf(filename: string) {
  if (/\.(tsx?|jsx?|mjs|cjs)$/i.test(filename)) return "js";
  if (/\.py$/i.test(filename)) return "py";
  if (/\.go$/i.test(filename)) return "go";
  return "generic";
}

function jsImports(source: string) {
  const specs: string[] = [];
  const fromImport = /(?:import|export)\s+(?:type\s+)?(?:[^'"\n]*?\s+from\s+)?["']([^"']+)["']/g;
  const requireImport = /require\(\s*["']([^"']+)["']\s*\)/g;
  const dynamicImport = /import\(\s*["']([^"']+)["']\s*\)/g;
  for (const pattern of [fromImport, requireImport, dynamicImport]) {
    for (const match of source.matchAll(pattern)) {
      if (match[1]) specs.push(match[1]);
    }
  }
  return specs;
}

function jsSymbols(source: string) {
  const names: string[] = [];
  const patterns = [
    /export\s+default\s+(?:async\s+)?function\s+(\w+)/g,
    /export\s+default\s+class\s+(\w+)/g,
    /export\s+(?:async\s+)?function\s+(\w+)/g,
    /export\s+class\s+(\w+)/g,
    /export\s+(?:const|let|var|type|interface|enum)\s+(\w+)/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      if (match[1]) names.push(match[1]);
    }
  }
  return names;
}

function pythonImports(source: string) {
  const specs: string[] = [];
  for (const match of source.matchAll(/^\s*from\s+(\.+[\w.]*)\s+import\s+/gm)) {
    if (match[1]) specs.push(match[1]);
  }
  for (const match of source.matchAll(/^\s*import\s+(\.+[\w.]*)/gm)) {
    if (match[1]) specs.push(match[1]);
  }
  return specs;
}

function pythonSymbols(source: string) {
  const names: string[] = [];
  for (const match of source.matchAll(/^(?:async\s+)?def\s+(\w+)/gm)) {
    if (match[1] && !match[1].startsWith("_")) names.push(match[1]);
  }
  for (const match of source.matchAll(/^class\s+(\w+)/gm)) {
    if (match[1] && !match[1].startsWith("_")) names.push(match[1]);
  }
  return names;
}

function goSymbols(source: string) {
  const names: string[] = [];
  for (const match of source.matchAll(/^func\s+(?:\([^)\n]*\)\s+)?([A-Z]\w*)/gm)) {
    if (match[1]) names.push(match[1]);
  }
  for (const match of source.matchAll(/^type\s+([A-Z]\w*)\s+(?:struct|interface)/gm)) {
    if (match[1]) names.push(match[1]);
  }
  return names;
}

function genericSymbols(source: string) {
  return [
    ...jsSymbols(source),
    ...pythonSymbols(source),
  ];
}

function resolvePythonRelative(fromFile: string, spec: string) {
  const dots = spec.match(/^\.+/)?.[0].length ?? 0;
  if (!dots) return null;
  const rest = spec.slice(dots).replace(/\./g, "/");
  const dir = fromFile.split("/").slice(0, -1);
  const up = dots - 1;
  const base = dir.slice(0, Math.max(0, dir.length - up));
  const parts = rest ? [...base, rest] : base;
  const resolved = parts.filter(Boolean).join("/");
  return resolved || null;
}

export function extractCodeGraph(filename: string, source: string): CodeGraph {
  const lang = languageOf(filename);
  const rawImports =
    lang === "js"
      ? jsImports(source)
      : lang === "py"
        ? pythonImports(source)
        : lang === "generic"
          ? jsImports(source)
          : [];

  const resolved = rawImports.map((spec) => {
    if (lang === "py") return resolvePythonRelative(filename, spec);
    return resolveRelativeSpecifier(filename, spec);
  });

  const symbols =
    lang === "js"
      ? jsSymbols(source)
      : lang === "py"
        ? pythonSymbols(source)
        : lang === "go"
          ? goSymbols(source)
          : genericSymbols(source);

  return {
    imports: unique(resolved.filter((item): item is string => Boolean(item))),
    symbols: unique(symbols),
  };
}

export function isGraphSource(filename: string) {
  return SOURCE_EXT.test(filename);
}
