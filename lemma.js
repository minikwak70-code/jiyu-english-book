// 단어 → 책 단어장 항목 찾기. 앱과 검사 스크립트가 함께 씁니다.
export const WORD_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]+(?:['’][A-Za-zÀ-ÖØ-öø-ÿ]+)*/g;

export function tokenize(text) {
  // [{ word: true|false, text }] 로 나눕니다.
  const out = [];
  let last = 0;
  for (const m of text.matchAll(WORD_RE)) {
    if (m.index > last) out.push({ word: false, text: text.slice(last, m.index) });
    out.push({ word: true, text: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ word: false, text: text.slice(last) });
  return out;
}

function candidates(w) {
  const c = [w];
  const add = (x) => { if (x && x.length > 1 && !c.includes(x)) c.push(x); };
  const undouble = (x) => (/([a-z])\1$/.test(x) ? x.slice(0, -1) : null);
  if (w.endsWith("'s")) add(w.slice(0, -2));
  if (w.endsWith("s'")) add(w.slice(0, -1)), add(w.slice(0, -2));
  if (w.endsWith('ies')) add(w.slice(0, -3) + 'y');
  if (w.endsWith('s')) add(w.slice(0, -1));
  if (w.endsWith('es')) add(w.slice(0, -2));
  if (w.endsWith('ied')) add(w.slice(0, -3) + 'y');
  if (w.endsWith('ed')) { const b = w.slice(0, -2); add(b + 'e'); add(b); add(undouble(b)); }
  if (w.endsWith('ing')) { const b = w.slice(0, -3); add(b + 'e'); add(b); add(undouble(b)); }
  if (w.endsWith('ier')) add(w.slice(0, -3) + 'y');
  if (w.endsWith('iest')) add(w.slice(0, -4) + 'y');
  if (w.endsWith('er')) { const b = w.slice(0, -2); add(b + 'e'); add(b); add(undouble(b)); }
  if (w.endsWith('est')) { const b = w.slice(0, -3); add(b + 'e'); add(b); add(undouble(b)); }
  if (w.endsWith('ily')) add(w.slice(0, -3) + 'y');
  if (w.endsWith('ly')) add(w.slice(0, -2));
  return c;
}

// 반환: { lemma, ko } 또는 null
export function findEntry(token, book, overrides) {
  const w = token.toLowerCase().replace(/’/g, "'");
  if (overrides && overrides[w]) {
    const base = findEntry(token, book, null);
    return { lemma: base ? base.lemma : w, ko: overrides[w] };
  }
  const words = book.words || {};
  const forms = book.forms || {};
  if (words[w]) return { lemma: w, ko: words[w] };
  if (forms[w] && words[forms[w]]) return { lemma: forms[w], ko: words[forms[w]] };
  for (const c of candidates(w)) {
    if (words[c]) return { lemma: c, ko: words[c] };
    if (forms[c] && words[forms[c]]) return { lemma: forms[c], ko: words[forms[c]] };
  }
  return null;
}

// 챕터에만 있는 뜻(chapter.words)을 책 단어장 위에 덮어 쓴 조회용 단어장
export function chapterView(book, ch) {
  return {
    words: ch && ch.words ? { ...book.words, ...ch.words } : book.words || {},
    forms: ch && ch.forms ? { ...book.forms, ...ch.forms } : book.forms || {},
  };
}
