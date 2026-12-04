"""Unfold a Humdrum **kern file's section expansion list (*>[A,A,B,...]) and renumber its bars.
Usage: python3 kernexpand.py in.krn out.krn [--list norep]"""
import sys, re
src, out = sys.argv[1], sys.argv[2]
which = sys.argv[4] if len(sys.argv) > 4 and sys.argv[3] == '--list' else ''
lines = open(src).read().split('\n')
order, header, sections, cur, footer = None, [], {}, None, []
for ln in lines:
    first = ln.split('\t')[0]
    m = re.match(r'^\*>(\w*)\[(.*)\]$', first)
    if m:
        if m.group(1) == which: order = m.group(2).split(',')
        continue
    m = re.match(r'^\*>(\w+)$', first)
    if m: cur = m.group(1); sections[cur] = []; continue
    if first.startswith('*-') or (cur is None and first.startswith('!!') and header and any(sections)):
        footer.append(ln); cur = '__end'; continue
    if cur is None: header.append(ln)
    elif cur == '__end': footer.append(ln)
    else: sections[cur].append(ln)
body = [ln for s in order for ln in sections[s]]
n = None
res = []
for ln in body:
    if ln.startswith('=') and re.match(r'^=\d', ln):
        if n is None: n = int(re.match(r'^=(\d+)', ln).group(1))
        else: n += 1
        ln = '\t'.join(re.sub(r'^=\d+', f'={n}', c) for c in ln.split('\t'))
    res.append(ln)
open(out, 'w').write('\n'.join(header + res + footer))
print(out, 'sections', len(order), 'bars', n)
