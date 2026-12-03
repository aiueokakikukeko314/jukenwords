import { MODES, makeQuestions, checkSpelling, checkMeaning, candidates, shortMeaning, jaOnlyMeaning, makeDeck, shuffle } from './quiz.js';

// ---- 保存（この端末のブラウザの中だけ） ----
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { alert('保存できませんでした（ブラウザの保存領域がいっぱいか、使えません）'); } };
let book = new Set(load('book', []));
let custom = load('custom', []);
let stats = load('stats', {});        // { 単語id: [正解数, 不正解数] }
let sessions = load('sessions', []);  // [{ t, mode, ok, total }]
const saveBook = () => save('book', [...book]);

// ---- 単語 ----
let builtIn = [];
let all = [], byId = new Map(), allMeanings = [];
function rebuild() {
  all = [...builtIn, ...custom].sort((a, b) => a.id - b.id);
  byId = new Map(all.map((w) => [w.id, w]));
  allMeanings = [...new Set(all.flatMap((w) => w.meanings))];
}

// ---- 発音 ----
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  const v = speechSynthesis.getVoices().find((x) => x.lang === 'en-US');
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

// ---- 小道具 ----
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = (sel) => document.querySelector(sel);
const app = document.getElementById('app');
const go = (h) => { location.hash = h; };
const speakBtn = (text) => `<button class="icon" data-speak="${esc(text)}" aria-label="発音">🔊</button>`;
const starBtn = (id) => `<button class="icon star" data-star="${id}" aria-label="単語帳">${book.has(id) ? '★' : '☆'}</button>`;
const header = (title, back = '#home') => `<header><a class="back" href="${back}" aria-label="戻る">←</a><h1>${title}</h1></header>`;
const pct = (ok, total) => (total > 0 ? Math.floor((ok * 100) / total) : 0);

app.addEventListener('click', (e) => {
  const s = e.target.closest('[data-speak]');
  if (s) { speak(s.dataset.speak); return; }
  const st = e.target.closest('[data-star]');
  if (st) {
    const id = +st.dataset.star;
    book.has(id) ? book.delete(id) : book.add(id);
    saveBook();
    st.textContent = book.has(id) ? '★' : '☆';
  }
});

function wordInfo(w) {
  const sec = (title, body) => (body ? `<h3>${title}</h3>${body}` : '');
  return `<div class="info">
    <p class="meaning">［${esc(w.pos)}］ ${esc(w.meanings.join('、'))}</p>
    ${sec('覚え方', w.tip ? `<p>${esc(w.tip)}</p>` : '')}
    ${sec('派生語', (w.derivatives || []).map((d) => `<p>${esc(d.word)} <span class="pos">［${esc(d.pos)}］</span> ${esc(d.ja)} ${speakBtn(d.word)}</p>`).join(''))}
    ${sec('熟語・決まった言い方', (w.phrases || []).map((p) => `<p><b>${esc(p.en)}</b>　${esc(p.ja)}</p>`).join(''))}
    ${sec('例文', (w.examples || []).map((x) => `<div class="ex"><div><p>${esc(x.en)}</p><p class="sub">${esc(x.ja)}</p></div>${speakBtn(x.en)}</div>`).join(''))}
    ${sec('似た意味', w.synonyms?.length ? `<p>${esc(w.synonyms.join(', '))}</p>` : '')}
    ${sec('反対の意味', w.antonyms?.length ? `<p>${esc(w.antonyms.join(', '))}</p>` : '')}
  </div>`;
}

// ---- 画面 ----
function home() {
  app.innerHTML = `<header><h1>シス単クイズ</h1></header>
    <p class="sub">全${all.length}語 ／ 単語帳 ${book.size}語</p>
    <a class="btn primary" href="#cardsetup">学習する（単語カード）</a>
    <a class="btn primary" href="#setup">テストする</a>
    <a class="btn" href="#list">単語一覧</a>
    <a class="btn" href="#list/book">単語帳（★）</a>
    <a class="btn" href="#history">学習履歴</a>`;
}

let setupState = load('setup', { from: 1, to: 100, count: 20, source: 'range', mode: 'CHOICE_EN_JA' });
let quiz = null;

function setup(cards = false) {
  const s = setupState;
  const maxNo = Math.max(...all.map((w) => w.id));
  const testPart = `<h3>問題数</h3><input id="count" type="number" inputmode="numeric" value="${s.count}">
    <h3>出題形式</h3>
    ${Object.entries(MODES).map(([k, m]) => `<label class="radio"><input type="radio" name="mode" value="${k}" ${s.mode === k ? 'checked' : ''}>${m.label}</label>`).join('')}`;
  const cardPart = `<h3>向き</h3>
    ${[['', '英語 → 日本語'], ['1', '日本語 → 英語']].map(([v, l]) => `<label class="radio"><input type="radio" name="dir" value="${v}" ${!!s.jaFirst === !!v ? 'checked' : ''}>${l}</label>`).join('')}
    <h3>順番</h3>
    ${[['', '番号順'], ['1', 'ランダム']].map(([v, l]) => `<label class="radio"><input type="radio" name="order" value="${v}" ${!!s.shuffle === !!v ? 'checked' : ''}>${l}</label>`).join('')}`;
  app.innerHTML = `${header(cards ? '単語カードの設定' : 'テストの設定')}
    <h3>${cards ? '覚える単語' : '出題元'}</h3>
    <div class="row">
      ${[['range', '範囲'], ['book', '単語帳'], ['weak', '苦手']].map(([v, l]) => `<label class="chip"><input type="radio" name="src" value="${v}" ${s.source === v ? 'checked' : ''}>${l}</label>`).join('')}
    </div>
    <div id="rangeBox">
      <h3>範囲（No.）</h3>
      <div class="row"><input id="from" type="number" inputmode="numeric" value="${s.from}"> 〜 <input id="to" type="number" inputmode="numeric" value="${s.to}"></div>
      <div class="row">${[1, 501, 1001, 1501].map((n) => `<button class="link" data-r="${n}">${n}〜</button>`).join('')}</div>
    </div>
    ${cards ? cardPart : testPart}
    <p class="sub" id="poolSize"></p>
    <button class="btn primary" id="start">スタート</button>`;
  const read = () => {
    s.source = $('input[name=src]:checked').value;
    if (cards) { s.shuffle = !!$('input[name=order]:checked').value; s.jaFirst = !!$('input[name=dir]:checked').value; }
    else {
      s.mode = $('input[name=mode]:checked').value;
      s.count = Math.max(1, +$('#count').value || 20);
    }
    s.from = +$('#from').value || 1;
    s.to = +$('#to').value || maxNo;
    save('setup', s);
    $('#rangeBox').style.display = s.source === 'range' ? '' : 'none';
    const pool = s.source === 'book' ? all.filter((w) => book.has(w.id))
      : s.source === 'weak' ? weakList().slice(0, 100).map((x) => x.w)
      : all.filter((w) => w.id >= s.from && w.id <= s.to);
    $('#poolSize').textContent = `対象 ${pool.length}語`;
    return pool;
  };
  app.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => {
    const n = +b.dataset.r; $('#from').value = n; $('#to').value = Math.min(n + 499, maxNo); read();
  });
  app.querySelectorAll('input').forEach((i) => i.oninput = read);
  read();
  $('#start').onclick = () => {
    const pool = read();
    if (!pool.length) { alert('出題できる単語がありません'); return; }
    if (cards) { deck = makeDeck(s.shuffle ? shuffle(pool) : pool); deck.jaFirst = s.jaFirst; go('#cards'); } else startQuiz(pool, s.mode, s.count);
  };
}

let deck = null;
function cardsScreen() {
  if (!deck) return go('#home');
  const w = deck.current;
  const progress = `<p class="sub">覚えた ${deck.known} / ${deck.total}　残り ${deck.remaining}</p>`;
  if (!w) {
    app.innerHTML = `${header('単語カード')}${progress}<p class="big">全部覚えました！</p>
      ${deck.stillIds.size ? `<button class="btn" id="addStill">「まだ」を押した${deck.stillIds.size}語を単語帳に入れる</button>` : ''}
      <a class="btn" href="#home">ホームへ</a>`;
    $('#addStill')?.addEventListener('click', (e) => { deck.stillIds.forEach((id) => book.add(id)); saveBook(); e.target.textContent = '単語帳に入れました'; e.target.disabled = true; });
    return;
  }
  app.innerHTML = `${header('単語カード')}${progress}
    <div class="card flash" id="card">${deck.jaFirst ? `
      <div class="row between"><span class="sub">No.${w.id}</span>${starBtn(w.id)}</div>
      <div id="front"><p class="sub">［${esc(w.pos)}］</p><p class="big ja">${esc(jaOnlyMeaning(w))}</p></div>
      <div id="back"><p class="link">タップして英語を見る</p></div>` : `
      <p class="sub">No.${w.id}</p>
      <div class="row"><span class="word big">${esc(w.word)}</span>${speakBtn(w.word)}${starBtn(w.id)}</div>
      <p class="sub" id="pos">［${esc(w.pos)}］</p>
      <div id="back"><p class="link">タップして意味を見る</p></div>`}
    </div>
    <div class="row pair"><button class="btn" id="later">まだ</button><button class="btn primary" id="know">覚えた</button></div>`;
  $('#card').addEventListener('click', (e) => {
    if (e.target.closest('button') || $('#card').classList.contains('open')) return;
    $('#card').classList.add('open');
    $('#pos')?.remove(); // 品詞は意味の行にも出るので重ねない
    if (deck.jaFirst) {
      $('#front').remove();
      $('#back').innerHTML = `<div class="row"><span class="word big">${esc(w.word)}</span>${speakBtn(w.word)}</div>${wordInfo(w)}`;
      speak(w.word);
    } else $('#back').innerHTML = wordInfo(w);
  });
  $('#later').onclick = () => { deck.later(); cardsScreen(); window.scrollTo(0, 0); };
  $('#know').onclick = () => { deck.know(); cardsScreen(); window.scrollTo(0, 0); };
  if (!deck.jaFirst) speak(w.word);
}

function startQuiz(pool, mode, count) {
  quiz = { mode, questions: makeQuestions(pool, all, count, mode), i: 0, results: [], t: Date.now() };
  go('#quiz'); render();
}

function quizScreen() {
  if (!quiz) return go('#home');
  const q = quiz.questions[quiz.i];
  const w = q.word;
  const m = MODES[quiz.mode];
  const prompt = m.enToJa ? `<p class="big">${esc(w.word)} ${speakBtn(w.word)}</p><p class="sub">［${esc(w.pos)}］</p>`
    : `<p class="big ja">${esc(jaOnlyMeaning(w))}</p><p class="sub">［${esc(w.pos)}］</p>`;
  let body;
  if (!m.typed) {
    body = `<div id="choices">${q.choices.map((c, i) => `<button class="choice" data-i="${i}">${i + 1}. ${esc(c)}</button>`).join('')}</div>`;
  } else if (m.enToJa) {
    body = `<input id="ans" placeholder="日本語の意味を入力（候補から選ぶ）" autocomplete="off"><div id="cands"></div>
      <button class="link" id="skip">わからない</button>`;
  } else {
    body = `<form id="spell"><input id="ans" placeholder="英単語のつづり" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
      <div class="row"><button class="btn primary small">答える</button><button type="button" class="link" id="skip">わからない</button></div></form>`;
  }
  app.innerHTML = `${header(`${quiz.i + 1} / ${quiz.questions.length}　No.${w.id}`, '#home')}
    ${prompt}${body}<div id="after"></div>`;

  const answer = (ok, picked) => {
    if (quiz.results.length > quiz.i) return;
    quiz.results.push(ok);
    const st = stats[w.id] || [0, 0]; st[ok ? 0 : 1]++; stats[w.id] = st;
    app.querySelectorAll('#choices button, #ans, #cands button, #skip, #spell button').forEach((b) => b.disabled = true);
    if (!m.typed) {
      const btns = app.querySelectorAll('.choice');
      btns[q.answerIndex].classList.add('good');
      if (!ok && picked >= 0) btns[picked].classList.add('bad');
    }
    const last = quiz.i + 1 >= quiz.questions.length;
    $('#after').innerHTML = `<p class="${ok ? 'okText' : 'ngText'}">${ok ? '正解！' : `不正解…　正解：${esc(m.enToJa ? w.meanings.join('、') : w.word)}`}</p>
      <div class="card"><div class="row between"><span class="word">${esc(w.word)} ${speakBtn(w.word)}</span>${starBtn(w.id)}</div>${wordInfo(w)}</div>
      <button class="btn primary" id="next">${last ? '結果を見る' : '次へ'}</button>`;
    if (!m.enToJa) speak(w.word);
    $('#next').onclick = () => {
      if (last) { finishQuiz(); go('#result'); } else { quiz.i++; render(); }
    };
    $('#next').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  if (!m.typed) {
    app.querySelectorAll('.choice').forEach((b) => b.onclick = () => answer(+b.dataset.i === q.answerIndex, +b.dataset.i));
  } else if (m.enToJa) {
    const show = () => {
      $('#cands').innerHTML = candidates(allMeanings, $('#ans').value).map((c) => `<button class="cand">${esc(c)}</button>`).join('');
      app.querySelectorAll('.cand').forEach((b) => b.onclick = () => answer(checkMeaning(w, b.textContent), -1));
    };
    $('#ans').addEventListener('input', show);
    $('#ans').addEventListener('compositionupdate', () => setTimeout(show));
  } else {
    $('#spell').onsubmit = (e) => { e.preventDefault(); answer(checkSpelling(w, $('#ans').value), -1); };
  }
  $('#skip').onclick = () => answer(false, -1);
  if (m.enToJa) speak(w.word);
  $('#ans')?.focus();
}

function finishQuiz() {
  if (quiz.saved) return;
  quiz.saved = true;
  sessions.push({ t: quiz.t, mode: quiz.mode, ok: quiz.results.filter(Boolean).length, total: quiz.results.length });
  save('stats', stats); save('sessions', sessions);
}

function result() {
  if (!quiz) return go('#home');
  const ok = quiz.results.filter(Boolean).length, total = quiz.results.length;
  const wrong = quiz.questions.filter((_, i) => quiz.results[i] === false).map((q) => q.word);
  app.innerHTML = `${header('結果')}
    <p class="big">${ok} / ${total} 問正解（${pct(ok, total)}%）</p>
    ${wrong.length ? `<button class="btn" id="addWrong">間違えた${wrong.length}語を単語帳に入れる</button>` : ''}
    <button class="btn" id="retry">間違えた単語だけもう一度</button>
    <a class="btn primary" href="#setup">設定に戻る</a>
    ${wrong.map((w) => `<a class="item" href="#word/${w.id}"><span class="no">No.${w.id}</span><span><b>${esc(w.word)}</b><br><span class="sub">${esc(shortMeaning(w))}</span></span></a>`).join('')}`;
  $('#addWrong')?.addEventListener('click', (e) => { wrong.forEach((w) => book.add(w.id)); saveBook(); e.target.textContent = '単語帳に入れました'; e.target.disabled = true; });
  $('#retry').onclick = () => (wrong.length ? startQuiz(wrong, quiz.mode, wrong.length) : alert('全問正解です！'));
}

let listQuery = '';
function list(onlyBook) {
  app.innerHTML = `${header(onlyBook ? '単語帳（★）' : '単語一覧')}
    <input id="q" placeholder="検索（英語・日本語・番号）" value="${esc(listQuery)}" autocomplete="off" autocapitalize="off">
    <div class="row between"><span class="sub" id="n"></span><a class="link" href="#add">＋単語を追加</a></div>
    ${onlyBook ? '<div class="row"><button class="btn small" id="test">この単語でテスト</button><button class="link" id="clear">全部外す</button></div>' : ''}
    <div id="items"></div>`;
  let shown = [];
  const draw = () => {
    listQuery = $('#q').value.trim().toLowerCase();
    const q = listQuery;
    shown = all.filter((w) => (!onlyBook || book.has(w.id)) &&
      (!q || String(w.id) === q || w.word.toLowerCase().includes(q) || w.meanings.some((m) => m.includes(q))));
    $('#n').textContent = `${shown.length}語`;
    // shortcut: 最初の300件だけ描く。全件を一気に描くと古いiPadで重いため
    $('#items').innerHTML = shown.slice(0, 300).map((w) => `<div class="item"><a href="#word/${w.id}"><span class="no">No.${w.id}</span><span><b>${esc(w.word)}</b><br><span class="sub">${esc(shortMeaning(w))}</span></span></a>${starBtn(w.id)}</div>`).join('')
      + (shown.length > 300 ? '<p class="sub">（多いので300語まで表示。検索で絞ってください）</p>' : '');
  };
  $('#q').oninput = draw;
  draw();
  // 出題形式と問題数は「学習の設定」で最後に選んだものを使う
  $('#test')?.addEventListener('click', () => (shown.length ? startQuiz(shown, setupState.mode, setupState.count) : alert('単語がありません')));
  $('#clear')?.addEventListener('click', () => { if (confirm('単語帳を空にしますか？')) { shown.forEach((w) => book.delete(w.id)); saveBook(); draw(); } });
}

function detail(id) {
  const w = byId.get(id);
  if (!w) return go('#list');
  app.innerHTML = `${header('単語の詳細', 'javascript:history.back()')}
    <div class="row"><span class="sub">No.${w.id}</span><span class="word big">${esc(w.word)}</span>${speakBtn(w.word)}${starBtn(w.id)}</div>
    ${wordInfo(w)}
    ${w.id > 10000 ? '<button class="link danger" id="del">この単語を削除</button>' : ''}`;
  $('#del')?.addEventListener('click', () => {
    if (!confirm('この単語を削除しますか？')) return;
    custom = custom.filter((x) => x.id !== id); save('custom', custom); book.delete(id); saveBook(); rebuild(); go('#list');
  });
}

function addScreen() {
  app.innerHTML = `${header('単語を追加', '#list')}
    <input id="w" placeholder="英単語" autocapitalize="off">
    <input id="p" placeholder="品詞（例：動・名・形）">
    <input id="m" placeholder="意味（「、」で区切る）">
    <input id="ee" placeholder="例文（英語・なくてもOK）" autocapitalize="off">
    <input id="ej" placeholder="例文の訳（なくてもOK）">
    <button class="btn primary" id="ok">追加する</button>`;
  $('#ok').onclick = () => {
    const word = $('#w').value.trim();
    const meanings = $('#m').value.split(/[、,]/).map((s) => s.trim()).filter(Boolean);
    if (!word || !meanings.length) { alert('英単語と意味を入れてください'); return; }
    const id = Math.max(10000, ...all.map((x) => x.id)) + 1;
    const ex = $('#ee').value.trim();
    custom.push({ id, word, pos: $('#p').value.trim() || '－', meanings, derivatives: [], phrases: [],
      examples: ex ? [{ en: ex, ja: $('#ej').value.trim() }] : [], synonyms: [], antonyms: [] });
    save('custom', custom); rebuild(); go(`#word/${id}`);
  };
}

function weakList() {
  return Object.entries(stats).filter(([, s]) => s[1] > 0)
    .map(([id, s]) => ({ w: byId.get(+id), ok: s[0], ng: s[1] })).filter((x) => x.w)
    .sort((a, b) => b.ng - a.ng || a.ok - b.ok);
}

function history() {
  const ok = sessions.reduce((a, s) => a + s.ok, 0), total = sessions.reduce((a, s) => a + s.total, 0);
  const weak = weakList().slice(0, 30);
  const fmt = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  app.innerHTML = `${header('学習履歴')}
    ${total ? `<p class="big">これまで ${total}問 ／ 正答率 ${pct(ok, total)}%</p>` : '<p>まだ記録がありません</p>'}
    ${sessions.length ? `<h3>最近の正答率</h3><div class="bars">${sessions.slice(-20).map((s) => `<div class="bar" style="height:${Math.max(4, pct(s.ok, s.total))}%" title="${pct(s.ok, s.total)}%"></div>`).join('')}</div>` : ''}
    ${weak.length ? `<h3>苦手な単語（間違いが多い順）</h3><button class="btn small" id="addWeak">上位30語を単語帳に入れる</button>
      ${weak.map((x) => `<a class="item" href="#word/${x.w.id}"><span class="no">✕${x.ng} ○${x.ok}</span><span><b>${esc(x.w.word)}</b><br><span class="sub">${esc(shortMeaning(x.w))}</span></span></a>`).join('')}` : ''}
    ${sessions.length ? `<h3>回ごとの記録</h3>${sessions.slice().reverse().map((s) => `<p>${fmt(s.t)}　${MODES[s.mode]?.label ?? s.mode}　${s.ok}/${s.total}（${pct(s.ok, s.total)}%）</p>`).join('')}` : ''}`;
  $('#addWeak')?.addEventListener('click', (e) => { weak.forEach((x) => book.add(x.w.id)); saveBook(); e.target.textContent = '単語帳に入れました'; e.target.disabled = true; });
}

// ---- 画面の切りかえ ----
function render() {
  speechSynthesis?.cancel?.();
  const h = location.hash || '#home';
  window.scrollTo(0, 0);
  if (h === '#setup') setup();
  else if (h === '#cardsetup') setup(true);
  else if (h === '#cards') cardsScreen();
  else if (h === '#quiz') quizScreen();
  else if (h === '#result') result();
  else if (h === '#list') list(false);
  else if (h === '#list/book') list(true);
  else if (h.startsWith('#word/')) detail(+h.slice(6));
  else if (h === '#add') addScreen();
  else if (h === '#history') history();
  else home();
}
window.addEventListener('hashchange', render);

(async () => {
  try {
    builtIn = await (await fetch('words.json')).json();
  } catch {
    app.innerHTML = '<p>単語データを読み込めませんでした。一度ネットにつないで開き直してください。</p>';
    return;
  }
  rebuild();
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
})();
