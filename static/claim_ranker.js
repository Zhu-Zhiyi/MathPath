/* One implementation for local files, the research view, and the offline evaluator. */
(function (root, make) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.MathPathRank = make();
})(globalThis, function () {
  'use strict';
  const names = ['char', 'bigram', 'trigram', 'bm25', 'queryCoverage', 'statementCoverage',
    'shared4', 'numbers', 'variables', 'mathSigns', 'tokens', 'rarePairs'];
  const tidy = s => String(s).normalize('NFKC').toLowerCase()
    .replace(/[‐‑‒–—−]/gu, '-').replace(/\s+/gu, ' ').trim();
  // Character features do not use punctuation as word boundaries in Chinese.
  const letters = s => Array.from(tidy(s).replace(/[^\p{L}\p{N}]/gu, ''));
  const grams = (chars, n) => Array.from({length: Math.max(0, chars.length - n + 1)},
    (_, i) => chars.slice(i, i + n).join(''));
  function counts(items) {
    const h = new Map();
    for (const t of items) h.set(t, (h.get(t) || 0) + 1);
    return h;
  }
  function prepare(text) {
    const s = tidy(text), a = letters(s);
    const uni = a, bi = grams(a, 2), tri = grams(a, 3);
    const numbers = s.match(/[0-9]+(?:\.[0-9]+)?/g) || [];
    const variables = s.match(/[a-z]+[\d_]*|[\p{Script=Greek}]/gu) || [];
    const signs = s.match(/[=<>≠≤≥∑∏∆∈⊆∪∩∀∃→⇒×±∞∫^+*/-]/gu) || [];
    const tokens = s.match(/[a-z]+\d*|\d+|[\p{Script=Han}\p{Script=Greek}]/gu) || [];
    return {uni, bi, tri, four: grams(a, 4), numbers, variables, signs, tokens,
      bm: uni.concat(bi)};
  }
  function freq(documents, name) {
    const df = new Map();
    for (const d of documents) for (const t of new Set(d[name])) df.set(t, (df.get(t) || 0) + 1);
    return df;
  }
  function weighted(tokens, df, n) {
    let sum = 0;
    const m = counts(tokens);
    for (const [t, tf] of m) {
      const a = (1 + Math.log(tf)) * (1 + Math.log((n + 1) / (1 + (df.get(t) || 0))));
      m.set(t, a); sum += a * a;
    }
    return {m, norm: Math.sqrt(sum)};
  }
  function cosine(a, b) {
    if (!a.norm || !b.norm) return 0;
    let v = 0;
    for (const [t, w] of a.m) v += w * (b.m.get(t) || 0);
    return v / (a.norm * b.norm);
  }
  function overlap(a, b, type = 'dice') {
    const x = new Set(a), y = new Set(b);
    let common = 0;
    for (const t of x) if (y.has(t)) common++;
    if (!common) return 0;
    return type === 'coverage' ? common / x.size : 2 * common / (x.size + y.size);
  }
  function bm25(query, doc, df, n, average) {
    const f = counts(doc), factor = 1.2 * (0.25 + 0.75 * doc.length / (average || 1));
    let total = 0;
    for (const term of new Set(query)) {
      const c = f.get(term);
      if (c) total += Math.log((n + 1) / (df.get(term) + 0.5)) * 2.2 * c / (c + factor);
    }
    return total;
  }
  function sharedWords(q, d) {
    const words = new Set();
    for (const k of ['four', 'tri', 'bi', 'numbers', 'variables']) {
      const pool = new Set(d[k]);
      for (const s of q[k]) {
        if (pool.has(s) && !Array.from(words).some(x => x.includes(s))) words.add(s);
        if (words.size >= 6) return Array.from(words);
      }
    }
    return Array.from(words);
  }
  // Only used to make the tie break independent from claim order and labels.
  function orderKey(text) {
    let h = 2166136261;
    for (const c of tidy(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return h >>> 0;
  }
  function features(query, statements) {
    if (typeof query !== 'string' || !Array.isArray(statements) ||
        statements.some(s => typeof s !== 'string')) throw new TypeError('需要文字输入');
    const q = prepare(query), n = statements.length;
    const docs = statements.map(prepare), keys = ['uni', 'bi', 'tri', 'bm'];
    const dfs = keys.map(k => freq(docs, k));
    const qvec = keys.slice(0, 3).map((key, j) => weighted(q[key], dfs[j], n));
    const avgLen = docs.reduce((a, d) => a + d.bm.length, 0) / (n || 1);
    const bm = docs.map(d => bm25(q.bm, d.bm, dfs[3], n, avgLen));
    const max = Math.max(0, ...bm) || 1;
    const rare = q.bi.filter(t => (dfs[1].get(t) || 0) === 1);
    return docs.map((d, index) => {
      const similarities = qvec.map((v, j) => cosine(v, weighted(d[keys[j]], dfs[j], n)));
      const x = [...similarities, bm[index] / max, overlap(q.bi, d.bi, 'coverage'),
        overlap(d.bi, q.bi, 'coverage'), overlap(q.four, d.four),
        overlap(q.numbers, d.numbers), overlap(q.variables, d.variables), overlap(q.signs, d.signs),
        overlap(q.tokens, d.tokens), overlap(rare, d.bi, 'coverage')];
      return {index, key: orderKey(statements[index]), words: sharedWords(q, d),
        x: x.map(v => Math.round(1000 * v) / 1000)};
    }).sort((a,b) => a.key - b.key || (statements[a.index] < statements[b.index] ? -1 :
      statements[a.index] > statements[b.index] ? 1 : 0));
  }
  function score(x, model) {
    return x.reduce((s, v, j) => s + v * model.weights[j], 0);
  }
  const hasSignal = x => x[1] > 0 || x[7] > 0 || x[8] > 0;
  function rank(query, statements, model) {
    if (model.weights.length !== names.length) throw new Error('模型与特征版本不一致');
    const items = features(query, statements).map(f => ({...f, score: score(f.x, model)}))
      .sort((a, b) => b.score - a.score);
    const gap = items.length > 1 ? items[0].score - items[1].score : 0;
    const signal = items.some(t => hasSignal(t.x));
    const highlight = items.length > 1 && hasSignal(items[0].x) && gap > model.margin;
    return {items, gap, signal, highlight};
  }
  return {names, tidy, features, rank, score, hasSignal};
});
