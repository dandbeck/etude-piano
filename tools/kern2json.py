"""Convert a Humdrum **kern piano score into the app's JSON song format.
Usage: python3 kern2json.py in.krn out.json --id ID --title T --level advanced [--measures 1-15] [--easy]
"""
import json, sys, argparse
from fractions import Fraction
from music21 import converter, note, chord, stream, key, meter, tempo

DUR = {'whole': 'w', 'half': 'h', 'quarter': 'q', 'eighth': '8', '16th': '16', '32nd': '32'}

def pkey(p):
    acc = {'#': '#', '##': '##', '-': 'b', '--': 'bb', '': ''}
    a = p.accidental.modifier if p.accidental else ''
    return f"{p.step.lower()}{acc.get(a, '')}/{p.octave}"

def ev_of(n, moff):
    d = n.duration
    if d.isGrace or d.type not in DUR:
        return None
    e = {'t': float(Fraction(moff).limit_denominator(48)), 'd': DUR[d.type]}
    if d.dots: e['dots'] = d.dots
    if d.tuplets:
        t = d.tuplets[0]
        e['tup'] = [t.numberNotesActual, t.numberNotesNormal]
    e['ql'] = float(d.quarterLength)
    if n.isRest:
        e['rest'] = True
        if n.style.hideObjectOnPrint: return None
        return e
    ps = n.pitches
    notes = []
    for i, p in enumerate(ps):
        nn = {'m': p.midi, 'k': pkey(p)}
        tie = (n.notes[i].tie if isinstance(n, chord.Chord) else n.tie)
        if tie is not None and tie.type in ('stop', 'continue'):
            nn['tie'] = 1  # continuation: not re-struck
        notes.append(nn)
    e['n'] = notes
    return e

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('out')
    ap.add_argument('--id'); ap.add_argument('--title'); ap.add_argument('--composer', default='')
    ap.add_argument('--level', default='advanced'); ap.add_argument('--measures', default=None)
    ap.add_argument('--easy', action='store_true'); ap.add_argument('--bpm', type=float, default=None)
    ap.add_argument('--source', default='')
    ap.add_argument('--transpose', default=None, help="music21 interval, e.g. 'm2' (C# minor -> D minor)")
    a = ap.parse_args()
    s = converter.parse(a.src)
    if a.transpose:
        s = s.transpose(a.transpose)
    parts = list(s.parts)
    staves = {'R': parts[0], 'L': parts[1]}
    m0, m1 = (-10**6, 10**6)
    if a.measures:
        m0, m1 = map(int, a.measures.split('-'))
    ks = s.recurse().getElementsByClass(key.KeySignature).first()
    ts = s.recurse().getElementsByClass(meter.TimeSignature).first()
    mm = s.recurse().getElementsByClass(tempo.MetronomeMark).first()
    # key signature for VexFlow
    sharps = ks.sharps if ks else 0
    vfkeys = {0:'C',1:'G',2:'D',3:'A',4:'E',5:'B',6:'F#',7:'C#',-1:'F',-2:'Bb',-3:'Eb',-4:'Ab',-5:'Db',-6:'Gb',-7:'Cb'}
    bpm = a.bpm or (mm.getQuarterBPM() if mm else 80)
    measures = []
    # measures by position (numbers can repeat once repeats are unfolded)
    mlists = {h: dict(enumerate(p.getElementsByClass('Measure'))) for h, p in staves.items()}
    nums = [i for i, m in mlists['R'].items() if m0 <= m.number <= m1]
    start = 0.0
    for num in nums:
        meas = {'num': mlists['R'][num].number, 'start': start}
        mlen = None
        for h in ('R', 'L'):
            m = mlists[h].get(num)
            mlen = mlen or float(m.duration.quarterLength or m.barDuration.quarterLength)
            vs = list(m.voices) or [m]
            voices = []
            for v in vs:
                evs = []
                for n in v.notesAndRests:
                    e = ev_of(n, n.offset if v is not m else n.offset)
                    if e: evs.append(e)
                if evs and not all(e.get('rest') for e in evs):
                    voices.append(evs)
            # hand assignment per voice: triplet voices sharing bass staff with a bass voice are played by RH
            vh = []
            for evs in voices:
                hand = h
                if h == 'L' and len(voices) > 1 and any('tup' in e for e in evs if not e.get('rest')):
                    hand = 'R'
                vh.append(hand)
            if a.easy:
                voices, vh = simplify(voices, vh, h)
            meas[h] = [{'hand': hh, 'ev': evs} for evs, hh in zip(voices, vh)] or \
                [{'hand': h, 'ev': [{'t': 0, 'd': 'w', 'ql': mlen, 'rest': True}]}]
        meas['len'] = mlen
        measures.append(meas)
        start += mlen
    song = {
        'id': a.id, 'title': a.title, 'composer': a.composer, 'level': a.level,
        'bpm': bpm, 'time': [ts.numerator, ts.denominator] if ts else [4, 4],
        'key': vfkeys.get(sharps, 'C'), 'source': a.source, 'measures': measures,
    }
    json.dump(song, open(a.out, 'w'), separators=(',', ':'))
    n = sum(len(e.get('n', [])) for m in measures for h in 'RL' for v in m[h] for e in v['ev'])
    print(a.out, len(measures), 'measures', n, 'notes')

def fill_rests(evs, total):
    return evs

def raise_into_staff(n):
    # easy versions: keep the bass note's name but move it up by octaves until it sits on or
    # just under the bass staff (F2 or higher), so it is easy to read and to reach
    n = dict(n)
    while n['m'] < 41:
        name, octv = n['k'].split('/')
        n['m'] += 12; n['k'] = f"{name}/{int(octv) + 1}"
    return n

def simplify(voices, vh, staff):
    if staff == 'L':
        # keep only LH voices; reduce chords/octaves to the lowest note
        out = []
        for evs, h in zip(voices, vh):
            if h != 'L': continue
            for e in evs:
                if e.get('n'): e['n'] = [raise_into_staff(min(e['n'], key=lambda x: x['m']))]
            out.append(evs)
        return out, ['L'] * len(out)
    # treble: if a melody (non-triplet) voice exists, keep only it; else keep triplets
    mel = [evs for evs in voices if not any('tup' in e for e in evs if not e.get('rest'))]
    if mel and len(voices) > 1:
        return mel[:1], ['R']
    return voices, vh

main()
