// クイズのロジック（Android版 Quiz.kt と同じ動き）。ブラウザと node テストの両方で使う
export const MODES = {
  CHOICE_EN_JA: { label: '4択 英→日', typed: false, enToJa: true },
  CHOICE_JA_EN: { label: '4択 日→英', typed: false, enToJa: false },
  TYPE_EN_JA: { label: '入力 英→日（候補から選ぶ）', typed: true, enToJa: true },
  TYPE_JA_EN: { label: '入力 日→英（つづり）', typed: true, enToJa: false },
};

export const shortMeaning = (w) => w.meanings.slice(0, 2).join('、');

// 日本語から英語を当てる問題用：（allow A to do）のような英語入りのかっこを消す
export const jaOnlyMeaning = (w) => w.meanings.map((m) => m.replace(/（[^（）]*[A-Za-z][^（）]*）/g, '').trim()).filter(Boolean).join('、');

export function shuffle(a, rnd = Math.random) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function makeQuestions(pool, all, count, modeKey, rnd = Math.random) {
  const mode = MODES[modeKey];
  return shuffle(pool, rnd).slice(0, count).map((w) =>
    mode.typed ? { word: w, choices: [], answerIndex: -1 } : choiceQuestion(w, all, mode.enToJa, rnd));
}

function choiceQuestion(w, all, enToJa, rnd) {
  const label = (x) => (enToJa ? shortMeaning(x) : x.word);
  const mine = new Set(w.meanings);
  const right = label(w);
  // 同じ訳を持つ単語や、表示が同じになる単語は不正解の選択肢にしない
  const wrong = [];
  for (const x of shuffle(all, rnd)) {
    if (wrong.length === 3) break;
    if (x.id === w.id || x.word.toLowerCase() === w.word.toLowerCase()) continue;
    if (x.meanings.some((m) => mine.has(m))) continue;
    const l = label(x);
    if (l !== right && !wrong.includes(l)) wrong.push(l);
  }
  const choices = shuffle([...wrong, right], rnd);
  return { word: w, choices, answerIndex: choices.indexOf(right) };
}

export const checkSpelling = (w, input) => input.trim().toLowerCase() === w.word.trim().toLowerCase();
export const checkMeaning = (w, picked) => w.meanings.includes(picked);

// 単語カード：「覚えた」で外れ、「まだ」は列の最後に回してもう一度出す（Android版 Cards.kt と同じ）
export function makeDeck(words) {
  const queue = words.slice();
  return {
    total: words.length,
    stillIds: new Set(),
    get current() { return queue[0] ?? null; },
    get remaining() { return queue.length; },
    get known() { return this.total - queue.length; },
    know() { queue.shift(); },
    later() { const w = queue.shift(); if (w) { this.stillIds.add(w.id); queue.push(w); } },
  };
}

const normalize =(s) => s.replace(/[～~（）()「」、,・\s]/g, '');

export function candidates(allMeanings, input, limit = 30) {
  const q = normalize(input);
  if (!q) return [];
  return allMeanings
    .map((m) => [m, normalize(m).indexOf(q)])
    .filter(([, i]) => i >= 0)
    .sort((a, b) => a[1] - b[1])
    .slice(0, limit)
    .map(([m]) => m);
}
