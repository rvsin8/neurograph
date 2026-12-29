"""Derive a self-contained paired event viewer from the two frozen records."""
import gzip
import json
from pathlib import Path

D = Path(__file__).resolve().parent
SOURCE = 'https://github.com/rvsin8/neurograph/blob/7ded3fdeb5494f009a108fa26389d718db2c19ba/research/transfer/'
NAMES = dict(constrained='Joint restricted LTS', old_constrained='Earlier restricted LTS',
             lif='Joint LIF', wide='Joint wide LTS')


def render():
    raw = json.loads(gzip.decompress((D/'signals.json.gz').read_bytes()))
    result = json.loads((D/'result.json').read_text())
    test = result['test']
    matched = {p['donor']:p for p in result['repeats']}
    items = []
    for row in raw['manifest']:
        d = row['donor']
        if d not in matched:
            continue
        signals = [t for t in raw['signals'] if t['donor'] == d]
        trials = [t for t in result['rows'] if t['donor'] == d]
        a,b = signals
        x,y = trials
        if not a['current'] == b['current'] or x['events'] != y['events']:
            raise ValueError('pairs require identical commands and model events')
        item = dict(donor=d, rank=row['rank'], specimen=row['specimen'], file=row['file'],
                    current=round(row['sweeps'][0]['epochMean_pA'][2]),
                    sweeps=[a['sweep'],b['sweep']], events=[a['events'],b['events']],
                    model=x['events'], repeat=matched[d]['active'],
                    metrics=test['donors'][str(d)])
        items.append(item)
    table = ''
    for arm,title in NAMES.items():
        m = test['summary'][arm]
        cells = [title, str(m['predicted']), *[format(m[k]['mean'], '.3f') for k in
                ('active','shifted')], *[format(m[k]['mean'],'.2f') for k in ('mae','rmse')]]
        table += '<tr>'+''.join('<td>'+s+'</td>' for s in cells)+'</tr>'
    options = ''.join(f'<option value="{i}">Rank {r["rank"]} · {r["donor"]}</option>'
                      for i,r in enumerate(items))
    arms = ''.join(f'<option value="{k}">{v}</option>' for k,v in NAMES.items())
    q = test['summary']['constrained']
    e = q['excess']
    text = (D/'viewer.in.html').read_text()
    for key, v in dict(TABLE=table, PAIRS=json.dumps(items, separators=(',',':')), OPTIONS=options,
                       ARMS=arms, SOURCE=SOURCE, REAL=test['recorded'], PRED=q['predicted'],
                       SCORE=f"{q['active']['mean']:.3f}", REPEAT=f"{result['agreement']['active']['mean']:.3f}",
                       DELTA=f"{e['mean']:+.3f} [{e['ci'][0]:+.3f}, {e['ci'][1]:+.3f}]",
                       GATES=sum(test['gates'].values())).items():
        text = text.replace('@@'+key+'@@',str(v))
    if '@@' in text:
        raise ValueError('incomplete template')
    return text


if __name__ == '__main__':
    print(render(), end='')
