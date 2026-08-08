import type { ReactNode } from "react";

/**
 * Minimal, dependency-free inline renderer for assistant answers.
 * Supports **bold**, `inline code`, and multi-line paragraphs with
 * simple "- " lists. Real HTML is never injected — output is escaped.
 */

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const SUP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
  "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  n: "ⁿ", i: "ⁱ", "+": "⁺", "-": "⁻",
};

const SUB: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄",
  "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  i: "ᵢ", j: "ⱼ", n: "ₙ",
};

function toSup(s: string): string {
  return s.split("").map((c) => SUP[c] ?? c).join("");
}

function toSub(s: string): string {
  return s.split("").map((c) => SUB[c] ?? c).join("");
}

/**
 * Safety net for assistant answers that contain LaTeX math (e.g. from older
 * Gemini responses): converts common constructs to readable Unicode/ASCII so
 * no raw "$$", "\frac", "\sum_{}" garbage is ever shown to the user.
 */
function toReadableMath(input: string): string {
  let s = input;
  const isMathish = (body: string) => /\\|[_^]/.test(body);
  const fix = (_m: string, body: string) => (isMathish(body) ? formatMath(body) : _m);

  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_m, body) => formatMath(body));
  s = s.replace(/\$([^$\n]+?)\$/g, fix);
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_m, body) => formatMath(body));
  s = s.replace(/\\\(([^()\n]+?)\\\)/g, fix);
  return s;
}

function formatMath(m: string): string {
  let s = m;
  s = s.replace(/\\text\{([^{}]*)\}/g, "$1");
  s = s.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)");
  s = s.replace(/\\sqrt\{([^{}]*)\}/g, "√($1)");
  s = s.replace(/\\times/g, "×").replace(/\\cdot/g, "·").replace(/\\div/g, "÷");
  s = s.replace(/\\le[q]?/g, "≤").replace(/\\ge[q]?/g, "≥").replace(/\\ne[q]?/g, "≠");
  s = s.replace(/\\approx/g, "≈").replace(/\\pm/g, "±").replace(/\\infty/g, "∞");
  s = s.replace(/\\sum/g, "Σ").replace(/\\prod/g, "∏").replace(/\\int/g, "∫");
  s = s.replace(/\\alpha/g, "α").replace(/\\beta/g, "β").replace(/\\gamma/g, "γ")
    .replace(/\\delta/g, "δ").replace(/\\epsilon/g, "ε").replace(/\\theta/g, "θ")
    .replace(/\\lambda/g, "λ").replace(/\\mu/g, "μ").replace(/\\pi/g, "π")
    .replace(/\\sigma/g, "σ").replace(/\\tau/g, "τ").replace(/\\phi/g, "φ")
    .replace(/\\omega/g, "ω").replace(/\\Delta/g, "Δ").replace(/\\Omega/g, "Ω");
  s = s.replace(/\\left|\\right|\\Big|\\big/g, "");
  s = s.replace(/\^\{([^{}]*)\}/g, (_m, c: string) => toSup(c));
  s = s.replace(/\^([0-9a-zA-Z+-])/g, (_m, c: string) => toSup(c));
  s = s.replace(/_\{([^{}]*)\}/g, (_m, c: string) => toSub(c));
  s = s.replace(/_([0-9a-zA-Z])/g, (_m, c: string) => toSub(c));
  s = s.replace(/\\([a-zA-Z]+)/g, ""); // leftover unknown \commands
  s = s.replace(/[{}]/g, "");
  return s.trim();
}

interface Token {
  type: "text" | "bold" | "code";
  value: string;
}

function tokenizeInline(line: string): Token[] {
  const tokens: Token[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > last) tokens.push({ type: "text", value: line.slice(last, match.index) });
    const raw = match[0];
    if (raw.startsWith("**")) tokens.push({ type: "bold", value: raw.slice(2, -2) });
    else tokens.push({ type: "code", value: raw.slice(1, -1) });
    last = match.index + raw.length;
  }
  if (last < line.length) tokens.push({ type: "text", value: line.slice(last) });
  return tokens;
}

function renderTokens(tokens: Token[], keyBase: string): ReactNode {
  return tokens.map((t, i) => {
    const key = `${keyBase}-${i}`;
    if (t.type === "bold") return <strong key={key}>{t.value}</strong>;
    if (t.type === "code") return <code key={key}>{t.value}</code>;
    return <span key={key}>{t.value}</span>;
  });
}

export function renderInlineMarkdown(text: string): ReactNode[] {
  const safe = escapeHtml(toReadableMath(text));
  const blocks = safe.split(/\n{2,}/);
  const out: ReactNode[] = [];
  let key = 0;

  for (const block of blocks) {
    const lines = block.split("\n");
    const isList = lines.every((l) => l.trim().startsWith("- ") || l.trim() === "");
    const hasBullets = lines.some((l) => l.trim().startsWith("- "));

    if (isList && hasBullets) {
      const items = lines
        .filter((l) => l.trim())
        .map((l) => l.trim().replace(/^-\s+/, ""))
        .map((l, i) => (
          <li key={i}>{renderTokens(tokenizeInline(l), `li-${key}-${i}`)}</li>
        ));
      out.push(<ul key={key++}>{items}</ul>);
      continue;
    }

    lines.forEach((line) => {
      if (line.trim() === "") return;
      out.push(<p key={key++}>{renderTokens(tokenizeInline(line), `p-${key}`)}</p>);
    });
  }

  return out;
}
