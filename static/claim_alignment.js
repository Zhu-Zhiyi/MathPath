/* One-to-one matching is optional. A partial or many-to-one review needs single lookup. */
(function (root, make) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = make(require('./claim_ranker.js'));
  else root.MathPathAlign = make(root.MathPathRank);
})(globalThis, function (R) {
  'use strict';
  // The released model has 8 decimal places and features have 3.
  // Integer units avoid near-ties from subtracting floating point dual prices.
  const scale = 1e11;
  function maximize(scores) {
    const n = scores?.length;
    if (!Array.isArray(scores) || !n || n > 60 || Array.from(scores).some(row =>
      !Array.isArray(row) || row.length !== n || Array.from(row).some(v => !Number.isFinite(v) || Math.abs(v) > 100)))
      throw new Error('需要 1 到 60 行的方形分数表，每个分数须在正负 100 之间。');
    const points = scores.map(row => row.map(value => Math.round(scale * value)));
    // Shortest augmenting paths for the linear assignment problem.
    // Row i and column j are 1-based here. Column 0 is the temporary root.
    const u = Array(n+1).fill(0), v = u.slice(), owner = u.slice(), previous = u.slice();
    for (let start=1; start<=n; start++) {
      owner[0] = start;
      const marked = new Uint8Array(n+1), slack = Array(n+1).fill(Infinity);
      let column = 0;
      do {
        marked[column] = 1;
        const row = owner[column];
        let cost = Infinity, next = 0;
        for (let j=1; j<=n; j++) if (!marked[j]) {
          const reduced = -points[row-1][j-1] - u[row] - v[j];
          if (reduced < slack[j]) {
            slack[j] = reduced;
            previous[j] = column;
          }
          if (slack[j] < cost) { cost = slack[j]; next = j; }
        }
        for (let j=0; j<=n; j++) {
          if (marked[j]) { u[owner[j]] += cost; v[j] -= cost; }
          else slack[j] -= cost;
        }
        column = next;
      } while (owner[column]);
      do {
        const parent = previous[column];
        owner[column] = owner[parent];
        column = parent;
      } while (column);
    }
    const assignment = Array(n);
    for (let j=1; j<=n; j++) assignment[owner[j]-1] = j-1;
    // Any other matching decomposes into row cycles. The cheapest cycle through
    // i is the exact score loss if its chosen pair were forbidden. Zero means a tie.
    const loss = points.map((row,i) => assignment.map(col => row[assignment[i]] - row[col]));
    const distance = loss.map(row => row.slice());
    for (let k=0; k<n; k++) for (let i=0; i<n; i++) for (let j=0; j<n; j++) {
      const alt = distance[i][k] + distance[k][j];
      if (alt < distance[i][j]) distance[i][j] = alt;
    }
    const penalties = loss.map((row,i) => n===1 ? null :
      Math.min(...row.map((cost,j) => j===i ? Infinity : cost + distance[j][i])) / scale);
    const total = assignment.reduce((sum,col,i) => sum + points[i][col],0) / scale;
    return {assignment,total,penalties};
  }

  // Keep reliable explicit links as hard constraints. Never silently discard
  // a missing or repeated reference to force a complete bijection.
  function plan(statements, reviews, ids = []) {
    const n = statements.length;
    if (n < 2 || n > 60 || n !== reviews.length)
      throw new Error('整轮配对需要同样多的论断和意见，各 2 至 60 条。缺少意见时请逐条查找。');
    const reasons = reviews.map(t => t.reason);
    for (const [list,name,limit] of [[statements,'论断',6000],[reasons,'意见',4000]]) {
      if (list.some(s => typeof s !== 'string' || !s.trim() || s.length > limit) ||
          list.join('\n').length > 64000)
        throw new Error(name+'里有空行或内容过长，请分轮处理。');
    }
    if (ids.length && ids.length !== n) throw new Error('论断与编号数量不同，请重新导入。');
    const clean = id => typeof id === 'string' ? id.trim() : '';
    const keys = ids.map(clean), taken = new Set();
    if (new Set(keys.filter(Boolean)).size !== keys.filter(Boolean).length)
      throw new Error('论断编号重复，请核对两份文件或逐条查找。');
    const links = reviews.map(t => {
      const key = clean(t.claim);
      if (!key) return -1;
      const col = keys.indexOf(key);
      if (col<0) throw new Error('意见中的编号没有对应论断。请确认材料来自同一轮，或逐条查找。');
      if (taken.has(col)) throw new Error('有多条意见引用同一句，请保留这种关系并逐条查找。');
      taken.add(col);
      return col;
    });
    const free = statements.map((_,i) => i).filter(i => !taken.has(i));
    for (const [list,name] of [[free.map(j=>statements[j]),'论断'],
      [reasons.filter((_,i)=>links[i]<0),'意见']]) {
      if (new Set(list.map(s => R.tidy(s).replace(/\s/gu,''))).size !== list.length)
        throw new Error(name+'有重复，无法可靠区分。请逐条查找。');
    }
    return {links,free};
  }

  // Yield while building the score matrix. A manual correction can then reuse it.
  function *prepare(statements, reviews, ids, model) {
    const {links,free} = plan(statements,reviews,ids);
    const candidates = new Map();
    for (const [i,link] of links.entries()) if (link<0) {
      candidates.set(i,R.features(reviews[i].reason,statements).filter(t=>free.includes(t.index))
        .map(t=>({index:t.index,words:t.words,score:R.score(t.x,model),tfidf:t.x[1],signal:R.hasSignal(t.x)})));
      yield candidates.size;
    }
    return {links,candidates};
  }
  function solve({links,candidates},pins=new Map()) {
    const result = links.map(col => col<0 ? null : {direct:true, index:col});
    const missing = [], fixed = new Set();
    for(const [i,j] of pins) {
      if(!candidates.get(i)?.some(f=>f.index===j) || fixed.has(j))
        throw new Error('不能更改文件中的编号，也不能把一句话固定给两条意见。');
      fixed.add(j);
      result[i]={pinned:true,direct:false,index:j};
    }
    for (const [i,options] of candidates) if (!pins.has(i)) {
      const features = options.filter(t=>!fixed.has(t.index));
      const scores = features.map(t=>t.score);
      const order = scores.map((_,j) => j).sort((a,b) => scores[b] - scores[a]);
      missing.push({i,features,scores,order});
    }
    if (missing.length) {
      const match = maximize(missing.map(row => row.scores));
      // Apply the same remaining columns and pin constraints to both cost matrices.
      // An alternative is a review cue only. It never replaces the learned assignment.
      const other = maximize(missing.map(row => row.features.map(f => f.tfidf)));
      missing.forEach(({i,features,order,scores},row) => {
        const chosen = match.assignment[row], best = order[0], original = features[best];
        const {index,words,signal} = features[chosen];
        result[i] = {direct:false,index,words,signal,hasSignal:features.some(t=>t.signal),
          independent:original.index, rank:order.indexOf(chosen)+1, tie:match.penalties[row]===0,
          forced:missing.length===1, penalty:match.penalties[row],
          lexical:features[other.assignment[row]].index, lexicalTie:other.penalties[row]===0,
          lexicalWords:features[other.assignment[row]].words,
          loss:scores[best]-scores[chosen]};
      });
    }
    return result;
  }

  function *rows(statements,reviews,ids,model) {
    return solve(yield* prepare(statements,reviews,ids,model));
  }

  function align(statements,reviews,ids,model) {
    const iterator = rows(statements,reviews,ids,model);
    let step;
    do { step = iterator.next(); } while (!step.done);
    return step.value;
  }
  // A single definition for the inspector, its export, and the held-out evaluation.
  function flags(t) {
    if(t.direct || t.pinned) return {existing:null, different:false, additional:false, issue:null};
    const existing = t.forced ? 'last_remaining' : t.tie ? 'tie' :
      !t.signal ? 'weak_overlap' : t.index!==t.independent ? 'changed' : null;
    const different = Number.isInteger(t.lexical) && t.index!==t.lexical;
    return {existing, different, additional:different && !existing,
      issue:existing || (different ? 'method_disagreement' : null)};
  }
  return {maximize,plan,prepare,solve,rows,align,flags};
});
