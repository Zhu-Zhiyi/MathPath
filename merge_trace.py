"""Local cross-references for a numbered argument. These do not certify proof steps."""
from __future__ import annotations

import re
from unicodedata import normalize

# A number must introduce a whole line. Do not interpret decimals, equations,
# arbitrary numbered sublists, or discontinuous references as a proof outline.
_STEP = re.compile(
    r'^\s*(?:[-*]\s+)?(?:\*\*)?(?:'
    r'第\s*([1-9]\d?)\s*步(?:\s*[：:、.。)]|\s+|(?=\*\*))|'
    r'[(（]([1-9]\d?)[)）]|([1-9]\d?)[、]|([1-9]\d?)[.](?=\s))'
    r'(?:\*\*)?\s*(.*)$'
)
_REF = re.compile(r'\[\s*(?:第\s*)?([1-9]\d?)\s*(?:步)?\s*[:：]\s*([^\[\]\n]*)\]', re.I)
_HEADER = re.compile(r'首错\s*[=:]\s*(?:\d{1,2}|[?])\s*[。.!！]?$')


def steps(text):
    for line in text.splitlines():
        match = _STEP.match(line)
        if match:
            yield int(next(n for n in match.groups()[:4] if n)), match[5].strip()


def outline(text):
    rows = list(steps(text))
    if (2 <= len(rows) <= 12 and all(s for _, s in rows)
            and [n for n, _ in rows] == list(range(1, len(rows)+1))):
        return rows
    return []


def split(text):
    return [s.strip() for s in re.split(r'\r\n?|\n', re.sub(r'([。！？]+[”’」』]?)', r'\1\n', text)) if s.strip()]


def source_lines(roles):
    return {prefix+str(i): s for role, prefix in [('attempt', 'P'), ('explore', 'X')]
            for i, s in enumerate(split(roles[role]['argument']), 1)}


def index_drafts(payload):
    """Copy the inputs. Preserve the exact role outputs saved for the reader."""
    result = dict(payload)
    for key, prefix in [('attempt', 'P'), ('explore', 'X')]:
        leg = payload[key]
        rows = (f'{prefix}{n} {s}' for n, s in enumerate(split(leg['argument']), 1))
        result[key] = {**leg, 'argument': '\n'.join(rows)}
    return result


def instruction(size):
    return (
        f'原题有 {size} 个编号步骤。须在 argument 中逐步核对原稿，按原序每步单独一行，'
        '行首写“第1步：”等。每步写出可复算的关键等式、假设或反例，不能只写“成立”。'
        '首次错误要明确指出，后续依赖它的步骤标待核对，不得以修正稿替换原命题。'
        '若给出总判断，另起一行。两路 argument 注有本次专用的 P、X 句号编号。'
        '仅在 decision 中先为每步列一个来源标记，如 [1:P2,X3] [2:P4] [3:-]，随后说明取舍。'
        '每步至多列四句实际支撑本步判断的原句。不要引用仅报告首错编号的行。'
        '没有合适来源或两路均遗漏时写减号，在正文说明缺口或独立重算的依据。'
    )


def build(problem, argument, roles):
    """Resolve only well-formed, in-bounds links. References are local array indices."""
    expected = outline(problem)
    if not expected:
        return None
    pool = source_lines(roles)
    written = list(steps(argument))
    tags = [(int(m[1]), m[2]) for m in _REF.finditer(normalize('NFKC', roles['decision']))]
    warnings = []
    if any(n > len(expected) for n, _ in tags + written):
        warnings.append('合稿含原稿范围外的步号。')
    result = []
    for number, _ in expected:
        lines = [s for n, s in written if number == n]
        entries = [s.strip().upper() for n, s in tags if number == n]
        notes, refs = [], []
        if len(lines) != 1 or not lines[0]:
            notes.append('未找到唯一的分步正文')
        if len(entries) != 1:
            notes.append('未找到唯一的来源标记')
        elif entries[0] in ('-', '—', '无'):
            notes.append('未引用初稿，需核对独立推导')
        else:
            keys = [s.strip() for s in re.split(r'[,、;]', entries[0])]
            if len(keys) > 4 or len(set(keys)) != len(keys) or any(
                key not in pool or _HEADER.fullmatch(normalize('NFKC', pool[key])) for key in keys
            ):
                notes.append('来源编号无效、重复或仅为步号')
            elif not notes:
                refs = keys
        result.append({'step': number, 'refs': refs, 'notes': notes})
    return {'version': 1, 'items': result, 'warnings': warnings}


def format_markdown(row):
    trace = row.get('trace')
    if not trace:
        return []
    pool = source_lines(row['roles'])
    out = ['### 分步依据（仅检查编号，原句是否支持判断需另行核对）', *trace['warnings']]
    for item in trace['items']:
        out.append('第{}步 {}'.format(item['step'], '、'.join(item['notes'])))
        out.extend(f'- {ref}　{pool[ref]}' for ref in item['refs'])
    return out
