import { findEntry, tokenize, chapterView } from './lemma.js';

const STORE_KEY = 'jiyu-english-book-v1';
const STICKERS = ['🌙', '🦄', '🌈', '🍓', '🐱', '⭐', '🧁', '🎀', '🦋', '🌷', '🍭', '🐰', '🍉', '🐬', '🌻', '🍩'];
const SIZES = [19, 22, 26, 30];

const app = document.getElementById('app');
const pop = document.getElementById('pop');
const sheet = document.getElementById('sheet');
const party = document.getElementById('party');

const state = loadState();
let library = null;          // books/index.json
const bookCache = new Map(); // id → book
let current = null;          // { book, meta, ci }
let sheetText = '';

function loadState() {
  const base = { progress: {}, words: {}, stickers: [], size: 1, tipSeen: false };
  try { return Object.assign(base, JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); }
  catch { return base; }
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* 저장 공간이 없으면 넘어갑니다 */ }
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- 이 기기에만 저장하는 책 (IndexedDB) ---------- */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('jiyu-books', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('books', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbRun(mode, fn) {
  const db = await idb();
  return new Promise((res, rej) => {
    const q = fn(db.transaction('books', mode).objectStore('books'));
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
function checkBookFile(b) {
  const ok = b && typeof b.id === 'string' && /^[a-z0-9-]+$/.test(b.id) && typeof b.title === 'string'
    && Array.isArray(b.chapters) && b.chapters.length
    && b.chapters.every((c) => typeof c.title === 'string' && Array.isArray(c.paragraphs)
      && c.paragraphs.every((p) => Array.isArray(p) && p.every((x) => Array.isArray(x) && typeof x[0] === 'string')))
    && b.words && typeof b.words === 'object';
  if (!ok) throw new Error('책 파일 형식이 아니에요');
}
async function importBook(file) {
  const book = JSON.parse(await file.text());
  checkBookFile(book);
  await idbRun('readwrite', (st) => st.put(book));
  navigator.storage?.persist?.().catch(() => {});
  library = null;
  bookCache.delete(book.id);
  return book;
}
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
}

async function getLibrary() {
  if (!library) {
    const bundled = await (await fetch('books/index.json')).json();
    let mine = [];
    try { mine = await idbRun('readonly', (st) => st.getAll()); } catch { /* 저장소를 못 쓰는 브라우저 */ }
    mine.forEach((b) => bookCache.set(b.id, b));
    library = [
      ...mine.map((b) => ({ id: b.id, title: b.title, titleKo: b.titleKo, author: b.author, emoji: b.emoji, colors: b.colors, chapters: b.chapters.length, mine: true })),
      ...bundled.filter((b) => !mine.some((m) => m.id === b.id)),
    ];
  }
  return library;
}
async function getBook(id) {
  await getLibrary();
  if (!bookCache.has(id)) {
    const res = await fetch(`books/${encodeURIComponent(id)}.json`);
    if (!res.ok) throw new Error('책을 찾을 수 없어요');
    bookCache.set(id, await res.json());
  }
  return bookCache.get(id);
}
function prog(id) {
  return (state.progress[id] ||= { last: 0, done: [] });
}

/* ---------- 말하기 ---------- */
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = 0.85;
  speechSynthesis.speak(u);
}

/* ---------- 화면: 책장 ---------- */
const MASCOT = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <circle cx="60" cy="60" r="58" fill="#EEE8FF"/>
  <circle cx="92" cy="26" r="12" fill="#FFE08A"/><circle cx="97" cy="22" r="10" fill="#EEE8FF"/>
  <path d="M30 54 L36 26 L54 46 Z M90 54 L84 26 L66 46 Z" fill="#fff" stroke="#B9A7F5" stroke-width="3" stroke-linejoin="round"/>
  <ellipse cx="60" cy="70" rx="36" ry="31" fill="#fff" stroke="#B9A7F5" stroke-width="3"/>
  <circle cx="46" cy="66" r="5" fill="#4A3F6B"/><circle cx="74" cy="66" r="5" fill="#4A3F6B"/>
  <circle cx="38" cy="78" r="6" fill="#FFB8D9"/><circle cx="82" cy="78" r="6" fill="#FFB8D9"/>
  <path d="M55 76 Q60 82 65 76" stroke="#4A3F6B" stroke-width="3" fill="none" stroke-linecap="round"/>
</svg>`;

async function viewHome() {
  const books = await getLibrary();
  const wordCount = Object.keys(state.words).length;
  const st = state.stickers.length
    ? state.stickers.map((s) => `<span class="st">${s.s}</span>`).join('')
    : '<span class="empty">챕터를 다 읽으면 스티커를 받아요!</span>';
  app.innerHTML = `
    <header class="hero">${MASCOT}
      <div><h1>지유의 영어 책방</h1><p>오늘은 어떤 이야기를 읽어 볼까?</p></div>
    </header>
    <nav class="nav">
      <a class="pill on" href="#/">📚 책장</a>
      <a class="pill" href="#/words">⭐ 내 단어장 ${wordCount ? `(${wordCount})` : ''}</a>
      <label class="pill grow">📥 책 가져오기<input type="file" id="import-file" hidden></label>
    </nav>
    <div class="stickers"><b>내 스티커</b>${st}</div>
    <div class="shelf">
      ${books.map((b) => {
        const p = prog(b.id);
        const pct = Math.round((p.done.length / b.chapters) * 100);
        const [c1, c2] = b.colors || ['#C9B8FF', '#FFB8D9'];
        return `<div class="bookWrap"><a class="book" href="#/book/${esc(b.id)}/${Math.min(p.last, b.chapters - 1) + 1}">
          <div class="cover" style="background:linear-gradient(150deg, ${esc(c1)}, ${esc(c2)})">
            <div><div class="emoji">${esc(b.emoji || '📖')}</div><div class="t">${esc(b.title)}</div></div>
          </div>
          <div class="ko">${esc(b.titleKo || '')}</div>
          <div class="bar"><i style="width:${pct}%"></i></div>
          <small>${p.done.length} / ${b.chapters} 챕터 읽음</small>
        </a>${b.mine ? `<button class="del" data-act="book-del" data-id="${esc(b.id)}" data-title="${esc(b.title)}">이 탭에서 책 지우기</button>` : ''}</div>`;
      }).join('')}
    </div>`;
}

/* ---------- 화면: 읽기 ---------- */
async function viewBook(id, chNum) {
  const [books, book] = await Promise.all([getLibrary(), getBook(id)]);
  const meta = books.find((b) => b.id === id) || { id, title: book.title };
  const ci = Math.min(Math.max((parseInt(chNum, 10) || 1) - 1, 0), book.chapters.length - 1);
  const ch = book.chapters[ci];
  const view = chapterView(book, ch);
  current = { book, meta, ci, view };
  const p = prog(id);
  p.last = ci;
  save();

  const body = ch.paragraphs.map((para, pi) => `<p>${para.map(([en], si) =>
    `<span class="s" data-p="${pi}" data-s="${si}">${tokenize(en).map((t) => {
      if (!t.word) return esc(t.text);
      const e = findEntry(t.text, view, para[si][2]);
      const seen = e && state.words[e.lemma] ? ' seen' : '';
      return `<span class="w${seen}">${esc(t.text)}</span>`;
    }).join('')}</span>`).join(' ')}</p>`).join('');

  const isDone = p.done.includes(ci);
  const hasPrev = ci > 0, hasNext = ci < book.chapters.length - 1;
  app.innerHTML = `
    <div class="topbar">
      <a class="icon-btn" href="#/" aria-label="책장으로">🏠</a>
      <div class="where"><b>${esc(meta.title)}</b><span>챕터 ${ci + 1} / ${book.chapters.length}</span></div>
      <button class="icon-btn jua" data-act="smaller" aria-label="글자 작게">가</button>
      <button class="icon-btn jua" data-act="bigger" aria-label="글자 크게" style="font-size:26px">가</button>
      <a class="icon-btn" href="#/words" aria-label="내 단어장">⭐</a>
    </div>
    ${state.tipSeen ? '' : `<div class="tip"><span>💡</span><span><b>단어</b>를 콕 누르면 뜻이 나와요.<br><b>문장</b>을 길게 누르거나 쓱 드래그하면 해석이 나와요.</span><button class="pill" data-act="tip-ok">알겠어!</button></div>`}
    <article class="pageCard">
      <h2>${esc(ch.title)}</h2>
      <div class="chko">${esc(ch.titleKo || '')}</div>
      ${ch.summaryKo ? `<details class="summary" open><summary>📖 이 챕터는 이런 이야기예요</summary><p>${esc(ch.summaryKo)}</p></details>` : ''}
      <div class="reader" id="reader">${body}</div>
    </article>
    <div class="chapterNav">
      ${hasPrev ? `<a class="pill" href="#/book/${esc(id)}/${ci}">← 앞 챕터</a>` : '<span></span>'}
      <div class="mid"><button class="pill pink" data-act="done">${isDone ? '✅ 다 읽은 챕터예요' : '🎉 다 읽었어요!'}</button></div>
      ${hasNext ? `<a class="pill" href="#/book/${esc(id)}/${ci + 2}">다음 챕터 →</a>` : '<span></span>'}
    </div>`;
  applySize();
  window.scrollTo(0, 0);
}
function applySize() {
  document.documentElement.style.setProperty('--read-size', SIZES[state.size] + 'px');
}

/* ---------- 화면: 단어장 ---------- */
let wordFilter = 'all';
function viewWords() {
  const all = Object.entries(state.words).sort((a, b) => b[1].t - a[1].t);
  const list = wordFilter === 'star' ? all.filter(([, w]) => w.star) : all;
  app.innerHTML = `
    <div class="topbar">
      <a class="icon-btn" href="#/" aria-label="책장으로">🏠</a>
      <div class="where"><b>내 단어장</b><span>내가 찾아본 단어 ${all.length}개</span></div>
    </div>
    <div class="wtools">
      <button class="pill ${wordFilter === 'all' ? 'on' : ''}" data-act="filter" data-f="all">전체</button>
      <button class="pill ${wordFilter === 'star' ? 'on' : ''}" data-act="filter" data-f="star">⭐ 아직 어려운 단어</button>
    </div>
    ${list.length ? `<div class="wlist">${list.map(([k, w]) => `
      <div class="wcard" data-k="${esc(k)}">
        <div class="head">
          <span class="word">${esc(k)}</span>
          <button class="icon-btn" data-act="w-speak" aria-label="발음 듣기">🔊</button>
          <button class="icon-btn" data-act="w-star" aria-label="별표" style="${w.star ? 'background:var(--sun)' : ''}">${w.star ? '⭐' : '☆'}</button>
        </div>
        <div class="ko">${esc(w.ko)}</div>
        <p class="ex">${esc(w.ex || '')}</p>
        <div class="foot"><span>${w.n}번 찾아봤어요</span><button data-act="w-del">지우기</button></div>
      </div>`).join('')}</div>`
    : `<div class="none"><span class="big">🐱</span>${wordFilter === 'star' ? '별표한 단어가 아직 없어요.' : '아직 찾아본 단어가 없어요.<br>책을 읽다가 모르는 단어를 콕 눌러 보세요!'}</div>`}`;
}

/* ---------- 단어 말풍선 ---------- */
let popWordEl = null;
function closePop() {
  pop.hidden = true;
  popWordEl?.classList.remove('on');
  popWordEl = null;
}
function sentenceOf(el) {
  const s = el.closest('.s');
  if (!s || !current) return null;
  const para = current.book.chapters[current.ci].paragraphs[+s.dataset.p];
  const [en, ko, ov] = para[+s.dataset.s];
  return { el: s, en, ko, ov };
}
function openPop(wEl) {
  closePop();
  closeSheet();
  const sen = sentenceOf(wEl);
  if (!sen) return;
  const text = wEl.textContent;
  const entry = findEntry(text, current.view, sen.ov);
  popWordEl = wEl;
  wEl.classList.add('on');

  let star = false;
  if (entry) {
    const basic = (current.book.basic || []).includes(entry.lemma);
    if (!basic) {
      const rec = (state.words[entry.lemma] ||= { ko: entry.ko, n: 0, star: false });
      rec.n += 1; rec.t = Date.now(); rec.ex = sen.en; rec.book = current.meta.id;
      rec.ko = state.words[entry.lemma].ko || entry.ko;
      star = rec.star;
      save();
      document.querySelectorAll('#reader .w').forEach((w) => {
        if (!w.classList.contains('seen') && w.textContent.toLowerCase() === text.toLowerCase()) w.classList.add('seen');
      });
    }
    const showBase = entry.lemma !== text.toLowerCase();
    pop.innerHTML = `
      <div class="head"><span class="word">${esc(text)}</span>
        <button class="icon-btn" data-act="p-speak" aria-label="발음 듣기">🔊</button>
        <button class="icon-btn" data-act="p-close" aria-label="닫기">✕</button></div>
      ${showBase ? `<div class="base">원래 모양: <b>${esc(entry.lemma)}</b></div>` : ''}
      <div class="ko">${esc(entry.ko)}</div>
      <div class="row">
        ${basic ? '' : `<button class="pill star ${star ? 'on' : ''}" data-act="p-star" data-k="${esc(entry.lemma)}">${star ? '⭐ 어려운 단어' : '☆ 별표'}</button>`}
        <button class="pill" data-act="p-sentence">💬 문장 해석</button>
      </div>`;
  } else {
    pop.innerHTML = `
      <div class="head"><span class="word">${esc(text)}</span>
        <button class="icon-btn" data-act="p-speak" aria-label="발음 듣기">🔊</button>
        <button class="icon-btn" data-act="p-close" aria-label="닫기">✕</button></div>
      <div class="ko">뜻을 아직 준비하지 못했어요</div>
      <div class="row"><button class="pill" data-act="p-sentence">💬 문장 해석</button></div>`;
  }
  pop.dataset.word = text;
  pop.hidden = false;

  // 위치: 단어 바로 아래, 자리가 없으면 위
  const r = wEl.getBoundingClientRect();
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = r.left + r.width / 2 - pw / 2;
  left = Math.max(12, Math.min(left, window.innerWidth - pw - 12));
  let top = r.bottom + 10;
  if (top + ph > window.innerHeight - 12 && r.top - ph - 10 > 0) top = r.top - ph - 10;
  pop.style.left = left + window.scrollX + 'px';
  pop.style.top = top + window.scrollY + 'px';
}

/* ---------- 문장 해석 ---------- */
/* 고른 문장만 무료 번역 서비스(MyMemory)로 번역하고, 한 번 본 해석은 이 기기에 저장합니다. */
const TR_KEY = 'jiyu-translations-v1';
let trCache = {};
try { trCache = JSON.parse(localStorage.getItem(TR_KEY) || '{}'); } catch { /* 처음부터 다시 */ }
let sheetSeq = 0;
function trKey(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + '.' + text.length;
}
async function translate(en) {
  const k = trKey(en);
  if (trCache[k]) return trCache[k];
  const res = await fetch('https://api.mymemory.translated.net/get?langpair=en|ko&q=' + encodeURIComponent(en.slice(0, 480)));
  const j = await res.json();
  const t = j && j.responseData && j.responseData.translatedText;
  if (String(j.responseStatus) !== '200' || !t || /MYMEMORY WARNING/i.test(t)) throw new Error('번역 실패');
  trCache[k] = t;
  try { localStorage.setItem(TR_KEY, JSON.stringify(trCache)); } catch { /* 저장 공간 부족은 무시 */ }
  return t;
}

function closeSheet() {
  sheet.hidden = true;
  document.querySelectorAll('.s.hl').forEach((e) => e.classList.remove('hl'));
}
function openSheet(sentences) {
  if (!sentences.length) return;
  closePop();
  document.querySelectorAll('.s.hl').forEach((e) => e.classList.remove('hl'));
  sentences.forEach((s) => s.el.classList.add('hl'));
  sheetText = sentences.map((s) => s.en).join(' ');
  document.getElementById('sheet-en').textContent = sheetText;
  const koEl = document.getElementById('sheet-ko');
  const auto = document.getElementById('sheet-auto');
  const seq = ++sheetSeq;
  const needsAuto = sentences.some((s) => !s.ko);
  auto.hidden = !needsAuto;
  document.getElementById('sheet-papago').href = 'https://papago.naver.com/?sl=en&tl=ko&st=' + encodeURIComponent(sheetText);
  if (!needsAuto) {
    koEl.textContent = sentences.map((s) => s.ko).join(' ');
  } else {
    // 책 파일에 해석이 없으면, 고른 문장만 그때그때 자동 번역으로 가져옵니다.
    koEl.textContent = '해석을 가져오는 중이에요…';
    Promise.all(sentences.map((s) => s.ko || translate(s.en)))
      .then((list) => { if (seq === sheetSeq) koEl.textContent = list.join(' '); })
      .catch(() => { if (seq === sheetSeq) koEl.textContent = '지금은 해석을 가져오지 못했어요. 아래 버튼을 눌러 보세요.'; });
  }
  sheet.hidden = false;
  sheet.scrollTop = 0;
  // 해석 창이 읽던 문장을 가리면 살짝 올려 줍니다.
  const last = sentences[sentences.length - 1].el.getBoundingClientRect();
  const over = last.bottom + 16 - sheet.getBoundingClientRect().top;
  if (over > 0) window.scrollBy({ top: over, behavior: 'smooth' });
}
let selTimer = 0;
document.addEventListener('selectionchange', () => {
  clearTimeout(selTimer);
  selTimer = setTimeout(() => {
    const reader = document.getElementById('reader');
    const sel = document.getSelection();
    if (!reader || !sel || sel.isCollapsed || !sel.rangeCount) return;
    if (!sel.toString().trim()) return;
    const range = sel.getRangeAt(0);
    if (!reader.contains(range.commonAncestorContainer)) return;
    const hit = [...reader.querySelectorAll('.s')].filter((s) => {
      if (!range.intersectsNode(s)) return false;
      // 경계에 살짝 걸친 문장은 빼기: 선택과 실제로 겹치는 글자가 있어야 합니다.
      const r = document.createRange();
      r.selectNodeContents(s);
      if (range.compareBoundaryPoints(Range.START_TO_START, r) > 0) r.setStart(range.startContainer, range.startOffset);
      if (range.compareBoundaryPoints(Range.END_TO_END, r) < 0) r.setEnd(range.endContainer, range.endOffset);
      return r.toString().trim().length > 0;
    }).slice(0, 6);
    openSheet(hit.slice(0, 3).map((el) => sentenceOf(el)).filter(Boolean));
  }, 350);
});

/* ---------- 스티커 ---------- */
function celebrate() {
  closePop(); closeSheet();
  const { meta, book, ci } = current;
  const p = prog(meta.id);
  const first = !p.done.includes(ci);
  let s = state.stickers.find((x) => x.book === meta.id && x.ch === ci)?.s;
  if (first) {
    p.done.push(ci);
    s = STICKERS[state.stickers.length % STICKERS.length];
    state.stickers.push({ book: meta.id, ch: ci, s });
    save();
  }
  const hasNext = ci < book.chapters.length - 1;
  party.innerHTML = `<div class="box">
    <span class="big">${s || '🌟'}</span>
    <h2>${first ? '스티커를 받았어요!' : '또 읽었네요, 멋져요!'}</h2>
    <p>챕터 ${ci + 1}을 끝까지 읽었어요. 정말 잘했어요, 지유!</p>
    <div class="row">
      <a class="pill" href="#/" data-act="party-close">📚 책장으로</a>
      ${hasNext ? `<a class="pill pink" href="#/book/${esc(meta.id)}/${ci + 2}" data-act="party-close">다음 챕터 →</a>` : ''}
    </div></div>`;
  party.hidden = false;
}

/* ---------- 이벤트 ---------- */
document.addEventListener('click', (e) => {
  const t = e.target;
  const act = t.closest('[data-act]')?.dataset.act;

  if (act) {
    const card = t.closest('.wcard');
    switch (act) {
      case 'tip-ok': state.tipSeen = true; save(); t.closest('.tip').remove(); break;
      case 'smaller': state.size = Math.max(0, state.size - 1); save(); applySize(); closePop(); break;
      case 'bigger': state.size = Math.min(SIZES.length - 1, state.size + 1); save(); applySize(); closePop(); break;
      case 'done': celebrate(); break;
      case 'party-close': party.hidden = true; break;
      case 'p-speak': speak(pop.dataset.word); break;
      case 'p-close': closePop(); break;
      case 'p-star': {
        const rec = state.words[t.closest('[data-k]').dataset.k];
        if (rec) { rec.star = !rec.star; save(); const b = t.closest('.pill'); b.classList.toggle('on', rec.star); b.textContent = rec.star ? '⭐ 어려운 단어' : '☆ 별표'; }
        break;
      }
      case 'p-sentence': { const s = popWordEl && sentenceOf(popWordEl); if (s) openSheet([s]); break; }
      case 'filter': wordFilter = t.closest('[data-f]').dataset.f; viewWords(); break;
      case 'book-del': {
        const b = t.closest('[data-id]');
        if (confirm(`"${b.dataset.title}" 책을 이 탭에서 지울까요?\n(읽은 기록과 단어장은 남아요)`)) {
          idbRun('readwrite', (st) => st.delete(b.dataset.id)).then(() => { library = null; bookCache.delete(b.dataset.id); viewHome(); });
        }
        break;
      }
      case 'w-speak': speak(card.dataset.k); break;
      case 'w-star': state.words[card.dataset.k].star = !state.words[card.dataset.k].star; save(); viewWords(); break;
      case 'w-del': delete state.words[card.dataset.k]; save(); viewWords(); break;
    }
    return;
  }
  if (t === party) { party.hidden = true; return; }
  if (t.closest('#pop') || t.closest('#sheet')) return;

  const w = t.closest('#reader .w');
  const sel = document.getSelection();
  if (w && (!sel || sel.isCollapsed)) { openPop(w); return; }
  closePop();
  if (!sel || sel.isCollapsed) closeSheet();
});
document.getElementById('sheet-close').addEventListener('click', () => {
  document.getSelection()?.removeAllRanges();
  closeSheet();
});
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'import-file' || !e.target.files[0]) return;
  try {
    const book = await importBook(e.target.files[0]);
    await viewHome();
    toast(`"${book.title}" 책을 책장에 넣었어요!`);
  } catch (err) {
    console.error(err);
    toast('책 파일을 읽지 못했어요. 파일을 다시 확인해 주세요.');
  }
  e.target.value = '';
});
document.getElementById('sheet-speak').addEventListener('click', () => speak(sheetText));
window.addEventListener('resize', closePop);

/* ---------- 길 찾기 ---------- */
async function route() {
  closePop(); closeSheet(); party.hidden = true;
  current = null;
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  try {
    if (parts[0] === 'book' && parts[1]) await viewBook(parts[1], parts[2]);
    else if (parts[0] === 'words') { viewWords(); window.scrollTo(0, 0); }
    else { await viewHome(); window.scrollTo(0, 0); }
  } catch (err) {
    console.error(err);
    app.innerHTML = `<div class="none"><span class="big">🙀</span>책을 불러오지 못했어요.<br><a class="pill" href="#/">책장으로 돌아가기</a></div>`;
  }
}
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('service-worker.js').catch(() => {});
}
