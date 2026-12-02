import { describe, expect, it } from "vitest";
import { extractTexEnvironments, findClozeProblem, hasValidCloze, makeCloze, splitSourceText, suggestCardsFromPassages, tokenizeMath, toAnkiMath, parseAnkiDraft, serializeAnkiTsv, splitPassages, suggestCards, type Flashcard } from "./anki";

const basic: Flashcard = { id: "math-1", kind: "basic", front: "State Cauchy–Schwarz.", back: String.raw`\(\lvert\langle u,v\rangle\rvert^2 \leq \langle u,u\rangle\langle v,v\rangle\)`, tags: ["linear-algebra"], source: "" };
const draft = () => ({ format: "anki-draft", version: 1, source: "Lecture notes", passages: ["Lecture notes"], cards: [{ ...basic, tags: [...basic.tags] }], deck: "Mathematics::Linear algebra" });
const lecture = String.raw`\documentclass{article}
\newtheorem{theorem}{Theorem}
% \begin{document} and \begin{theorem} are comments.
\begin{document}
\section{Inner product spaces}
Let \(V\) be a real inner product space.
\begin{definition}[Norm]
For \(v\in V\), define $\|v\|=\sqrt{\langle v,v\rangle}$.

This is nonnegative.
\end{definition}
\begin{theorem}[Cauchy--Schwarz]
For all \(u,v\in V\),
\begin{align}
|\langle u,v\rangle|^2 &\leq \langle u,u\rangle\langle v,v\rangle.
\end{align}
\end{theorem}
\end{document}`;

describe("Anki helpers", () => {
  it("extracts candidate cards without losing the source", () => {
    const cards = suggestCards("\\begin{definition}A group has an identity.\\end{definition}");
    expect(cards).toHaveLength(1);
    expect(cards[0]?.source).toContain("\\begin{definition}");
  });

  it("exports tabs and newlines as safe HTML fields", () => {
    const output = serializeAnkiTsv([{ id: "1", kind: "basic", front: "A\tB", back: "line 1\nline 2", tags: ["math"], source: "" }], "Math", "basic");
    expect(output).toContain("#separator:Tab");
    expect(output).toContain("A&#9;B\tline 1<br>line 2\tmath");
  });

  it("makes a cloze only when the selected text exists", () => {
    expect(makeCloze("A group has an identity", "identity")).toBe("A group has an {{c1::identity}}");
    expect(makeCloze("text", "missing")).toBe("text");
  });

  it("extracts supported TeX environments as source text", () => {
    expect(extractTexEnvironments("\\begin{theorem}T\\end{theorem}")).toEqual(["\\begin{theorem}T\\end{theorem}"]);
  });

  it("splits TeX sections while preserving their source", () => {
    expect(extractTexEnvironments("\\begin{document}\\section{Groups}Text\\subsection*{Identity}A\\end{document}")).toEqual([
      "\\section{Groups}Text",
      "\\subsection*{Identity}A",
    ]);
  });

  it("preserves paragraphs and nested math inside realistic TeX environments", () => {
    const passages = extractTexEnvironments(lecture);
    expect(passages).toHaveLength(3);
    expect(passages[0]).toContain("\\section{Inner product spaces}");
    expect(passages[1]).toContain("\n\nThis is nonnegative.");
    expect(passages[2]).toContain("\\begin{align}");
    const cards = suggestCards(lecture);
    expect(cards).toHaveLength(3);
    expect(cards[1]?.tags).toEqual(["definition"]);
    expect(cards[2]?.back).toContain("\\begin{align}");
    expect(cards[2]?.back).not.toContain("\\begin{theorem}");
    expect(cards[2]?.source).toContain("\\begin{theorem}");
    expect(cards[0]?.source).not.toContain("\\documentclass");
  });

  it("separates adjacent starred teaching blocks without executing input or losing commands", () => {
    const unsafe = String.raw`\input{private.tex}\write18{do-not-run}`;
    const source = String.raw`\begin{theorem*}A\end{theorem*}\begin{remark}${unsafe}\end{remark}`;
    const cards = suggestCards(source);
    expect(cards).toHaveLength(2);
    expect(cards[0]?.back).toBe("A");
    expect(cards[1]?.back).toBe(unsafe);
  });

  it("ignores commented boundaries and preserves escaped percent signs", () => {
    const source = String.raw`\begin{definition}Discount \(5\%\).
% \begin{theorem}fake\end{theorem}
\end{definition}\begin{lemma}Real.\end{lemma}`;
    expect(extractTexEnvironments(source)).toHaveLength(2);
    expect(extractTexEnvironments(source)[0]).toContain(String.raw`5\%`);
  });

  it("normalizes line endings and gives stable, distinct candidate IDs", () => {
    expect(splitPassages("First\r\n\r\nSecond\r\rThird")).toEqual(["First", "Second", "Third"]);
    const cards = suggestCards("Identity.\n\nIdentity.");
    expect(new Set(cards.map((card) => card.id)).size).toBe(2);
    expect(suggestCards("Identity.\n\nIdentity.")).toEqual(cards);
  });

  it.each([0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1])("rejects invalid cloze ordinal %s", (ordinal) => {
    expect(makeCloze("A norm is nonnegative.", "nonnegative", ordinal)).toBe("A norm is nonnegative.");
  });

  it("makes math clozes and avoids blank, nested, or overlapping deletions", () => {
    const text = String.raw`For \(x\), \(\frac{x}{2}\) is half of \(x\).`;
    expect(makeCloze(text, String.raw`\frac{x}{2}`, 2)).toContain(String.raw`{{c2::\frac{x}{2}}}`);
    expect(makeCloze("a b", " ")).toBe("a b");
    const existing = "{{c1::identity}} and identity";
    expect(makeCloze(existing, "identity")).toBe(existing);
    expect(makeCloze(existing, "}} and")).toBe(existing);
  });

  it.each(["{{c0::zero}}", "{{c01::zero}}", "{{c1::}}", "{{c1::   }}", "{{c1:: ::hint}}", "{{c1::unclosed"])("rejects invalid cloze text %s", (text) => {
    expect(hasValidCloze(text)).toBe(false);
  });

  it("validates multiline clozes, hints, and math", () => {
    expect(hasValidCloze("A {{c2::vector space::structure}}.")).toBe(true);
    expect(hasValidCloze("{{c3::first\nsecond}}")).toBe(true);
    expect(hasValidCloze(String.raw`{{c1::\(\frac{a}{b}\)}}`)).toBe(true);
  });

  it("keeps Basic/Cloze exports separate with safe HTML and CSV quoting", () => {
    const cloze: Flashcard = { ...basic, id: "cloze", kind: "cloze", front: "{{c1::positive definite}}", back: "Extra hint" };
    const cards: Flashcard[] = [{ ...basic, front: '# "Norm"\t<svg onload="alert(1)">', back: "first\rsecond\r\nthird & fourth", tags: ["math\talgebra", "analysis,exam"] }, cloze];
    const output = serializeAnkiTsv(cards, "Math::Inner products\n#html:false\t", "basic");
    expect(output).toContain("#notetype:Basic");
    expect(output).toContain("#deck:Math::Inner products #html:false");
    expect(output).toContain('"# ""Norm""&#9;&lt;svg onload=""alert(1)""&gt;"');
    expect(output).toContain("first<br>second<br>third &amp; fourth\tmath algebra analysis exam");
    expect(output).not.toContain("{{c1::");
    const clozeOutput = serializeAnkiTsv(cards, "", "cloze");
    expect(clozeOutput).toContain("#notetype:Cloze");
    expect(clozeOutput).toContain("#columns:Text\tBack Extra\tTags");
    expect(clozeOutput).toContain("{{c1::positive definite}}\tExtra hint");
    expect(clozeOutput).not.toContain("<svg");
  });

  it("round-trips editable drafts and strips unknown fields without mutating input", () => {
    const input = { ...draft(), unexpected: true };
    const parsed = parseAnkiDraft(JSON.parse(JSON.stringify(input)));
    expect(parsed).toEqual(draft());
    parsed.cards[0]?.tags.push("exam");
    expect(input.cards[0]?.tags).toEqual(["linear-algebra"]);
    expect(parsed.cards[0]?.back).toBe(basic.back);
  });

  it.each([null, [], "draft", 7, { ...draft(), version: 2 }, { ...draft(), deck: {} },
    { ...draft(), passages: [false] }, { ...draft(), cards: [null] }, { ...draft(), cards: [{ ...basic, tags: [3] }] },
    { ...draft(), cards: [{ ...basic, kind: "unknown" }] }, { ...draft(), cards: [{ ...basic, id: "" }] },
    { ...draft(), cards: [basic, basic] }, { ...draft(), cards: [{ ...basic, front: "x".repeat(100_001) }] },
  ])("rejects malformed drafts atomically (%#)", (input) => {
    expect(() => parseAnkiDraft(input)).toThrow("Unsupported or malformed Anki draft.");
  });

  it("rejects excessive draft collections without silently truncating them", () => {
    expect(() => parseAnkiDraft({ ...draft(), passages: Array(5001).fill("x") })).toThrow();
    expect(() => parseAnkiDraft({ ...draft(), cards: Array(2001).fill(basic) })).toThrow();
    expect(() => parseAnkiDraft({ ...draft(), deck: "x".repeat(101) })).toThrow();
  });

  it("chunks oversized passages (PDF pages without blank lines) instead of failing", () => {
    const page = "Sentence about norms. ".repeat(10_000);
    const passages = splitPassages(page);
    expect(passages.length).toBeGreaterThan(1);
    expect(passages.every((part) => part.length <= 100_000)).toBe(true);
    expect(passages.join(" ").replace(/\s+/g, " ")).toBe(page.trim().replace(/\s+/g, " "));
  });

  it("splits TeX only when asked or detected", () => {
    expect(splitSourceText("a\n\nb")).toEqual(["a", "b"]);
    expect(splitSourceText("plain text, no commands", true)).toEqual(["plain text, no commands"]);
  });

  it("builds cards per selected passage so blank lines inside environments survive", () => {
    const passage = "\\begin{definition}One.\n\nTwo.\\end{definition}";
    const cards = suggestCardsFromPassages([passage], ["exam"]);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.back).toBe("One.\n\nTwo.");
    expect(cards[0]?.tags).toEqual(["definition", "exam"]);
  });

  it("rejects cloze text where any deletion is malformed, not only when all are", () => {
    expect(hasValidCloze("{{c1::ok}} and {{c2::")).toBe(false);
    expect(hasValidCloze("{{c1::ok}} and {{c0::bad}}")).toBe(false);
    expect(findClozeProblem("no deletion")).toBe("missing");
    expect(findClozeProblem("{{c1::a}} {{c2::b}}")).toBe("none");
    expect(findClozeProblem("{{c1::a {{c2::b}} c}}")).toBe("malformed");
  });

  it("recognizes math consistently and ignores prices", () => {
    expect(tokenizeMath("costs $5 and $6 today").every((token) => token.type === "text")).toBe(true);
    expect(tokenizeMath("let $x^2$ and \\(y\\) and $$z$$").filter((token) => token.type === "math").map((token) => token.tex)).toEqual(["x^2", "y", "z"]);
    expect(tokenizeMath("escaped \\$x\\$ stays")[0]?.type).toBe("text");
  });

  it("exports dollar math with delimiters Anki understands", () => {
    expect(toAnkiMath("a $x<y$ b $$\\int f$$ c \\(z\\) $5")).toBe("a \\(x<y\\) b \\[\\int f\\] c \\(z\\) $5");
    const output = serializeAnkiTsv([{ ...basic, front: "Let $x<y$", back: "ok" }], "D", "basic");
    expect(output).toContain("Let \\(x&lt;y\\)\tok");
  });
});
