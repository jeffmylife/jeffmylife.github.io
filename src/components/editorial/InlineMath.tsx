import katex from "katex";

const INLINE_MATH_RE = /\$([^$\n]+?)\$/g;

export function InlineMath({ text }: { text: string }) {
  const parts: Array<{ type: "text" | "math"; value: string }> = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_MATH_RE)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      parts.push({ type: "text", value: text.slice(lastIndex, start) });
    }
    parts.push({ type: "math", value: match[1] });
    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push({ type: "text", value: text.slice(lastIndex) });
  }

  if (parts.length === 0) {
    return <>{text}</>;
  }

  return (
    <>
      {parts.map((part, idx) =>
        part.type === "text" ? (
          <span key={idx}>{part.value}</span>
        ) : (
          <span
            key={idx}
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(part.value, {
                displayMode: false,
                output: "htmlAndMathml",
                strict: "warn",
                throwOnError: false,
                trust: false,
              }),
            }}
          />
        ),
      )}
    </>
  );
}

export function stripMathDelimiters(text: string): string {
  return text.replace(INLINE_MATH_RE, "$1");
}
