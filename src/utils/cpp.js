// ─── C++ source helpers shared by the app and scripts/fetchProblems.js ──────

const KEYWORDS = new Set([
  "int","long","short","char","float","double","bool","void","unsigned","signed",
  "if","else","for","while","do","return","break","continue","switch","case","default",
  "struct","class","union","public","private","protected","new","delete","nullptr","NULL","true","false",
  "namespace","using","template","typename","const","constexpr","static","auto","register",
  "volatile","extern","inline","virtual","override","this","sizeof","typedef","enum","operator",
  "friend","goto","try","catch","throw",
]);

const STD_IDS = new Set([
  "std","cout","cin","cerr","endl","string","vector","map","set","multiset","multimap","pair","tuple",
  "queue","stack","deque","list","unordered_map","unordered_set","priority_queue","bitset","array",
  "greater","less","sort","stable_sort","reverse","find","min","max","swap","abs","sqrt","pow","ceil","floor",
  "main","printf","scanf","ios_base","ios","sync_with_stdio","tie","make_pair","push_back","emplace_back",
  "pop_back","push","pop","emplace","top","front","back","size","empty","clear","begin","end","insert",
  "erase","count","lower_bound","upper_bound","next_permutation","fill","accumulate","memset","memcpy",
]);

// Groups: comment, string/char, preprocessor, number, word, whitespace, operator.
const TOKEN_RE = new RegExp(
  [
    String.raw`(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S])))`,
    String.raw`("(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?)`,
    String.raw`(^[ \t]*#[ \t]*\w*)`,
    String.raw`(\d(?:[eE][+-]\d|[\w.]|'(?=\w))*)`,
    String.raw`([A-Za-z_]\w*)`,
    String.raw`(\s+)`,
    String.raw`([\s\S])`,
  ].join("|"),
  "gm"
);
const TYPES = ["cmt", "str", "pp", "num", "word", "ws", "op"];
const HEADER_RE = /[ \t]*<[^>\n]*>/y;

/** Splits source into { type, text } tokens; joining every text gives the source back. */
export function tokenize(code) {
  const tokens = [];
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(code))) {
    let type = TYPES[m.slice(1).findIndex((g) => g !== undefined)];
    const text = m[0];
    if (type === "word") type = KEYWORDS.has(text) ? "kw" : STD_IDS.has(text) ? "std" : "id";
    tokens.push({ type, text });
    if (type === "pp" && /include$/.test(text)) {
      HEADER_RE.lastIndex = TOKEN_RE.lastIndex;
      const header = HEADER_RE.exec(code);
      if (header) {
        tokens.push({ type: "str", text: header[0] });
        TOKEN_RE.lastIndex = HEADER_RE.lastIndex;
      }
    }
  }
  return tokens;
}

/**
 * Removes every comment, and any line that held nothing else. Debug exercises
 * go through this: models are told not to annotate the bugs, but sometimes
 * leave a telltale "// should be <=" anyway.
 */
export function stripComments(code) {
  const MARK = "\u0000";
  return tokenize(code)
    .map((t) => (t.type === "cmt" ? MARK : t.text))
    .join("")
    .split("\n")
    .filter((line) => !line.includes(MARK) || line.replaceAll(MARK, "").trim() !== "")
    .map((line) => (line.includes(MARK) ? line.replaceAll(MARK, " ").trimEnd() : line))
    .join("\n");
}

const unmatchedBrace = (text) => {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth < 0) return i;
  }
  return -1;
};

/**
 * Repairs two line-break mistakes models make in generated code:
 *  - "#include <x> using namespace std;" on one line, which GCC rejects;
 *  - "// comment }" where the comment swallows a closing brace. Only touched
 *    when the code really is missing one, so "// interval {a, b}" stays intact.
 */
export function repairLineBreaks(code) {
  const fixed = code.replace(/(#[ \t]*include[ \t]*(?:<[^>\n]+>|"[^"\n]+"))[ \t]*(?=[^\s/])/g, "$1\n");
  const tokens = tokenize(fixed);
  let missing = 0;
  for (const t of tokens) if (t.type === "op") missing += t.text === "{" ? 1 : t.text === "}" ? -1 : 0;
  if (missing <= 0) return fixed;
  return tokens
    .map((t) => {
      if (missing <= 0 || t.type !== "cmt" || !t.text.startsWith("//")) return t.text;
      const at = unmatchedBrace(t.text);
      if (at === -1) return t.text;
      missing--;
      return `${t.text.slice(0, at).trimEnd()}\n${t.text.slice(at)}`;
    })
    .join("");
}
