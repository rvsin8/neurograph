"""Generate two source-linked SVGs and an offline report from the frozen records."""
from pathlib import Path
import gzip
import json
from scalar import predict

D = Path(__file__).resolve().parent
URL = "https://github.com/rvsin8/neurograph/blob/c563738566ab2168ae2902012dfe60230910174d/research/fidelity/"
ROOT = D.parents[1]
names = {"constrained":"Joint LTS", "old_constrained":"Earlier LTS", "lif":"Joint LIF",
         "wide":"Joint wide", "old_lif":"Earlier LIF", "old_wide":"Earlier wide","nominal":"Nominal LTS"}
result = json.loads((D/"result.json").read_text())
signals = json.loads(gzip.decompress((D/"signals.json.gz").read_bytes()))
models = json.loads((D/"models.json").read_text())
primary = result["steps"]["summary"]


def start(height, label):
    return [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 {height}" role="img" aria-label="{label}">',
            f'<title>{label}</title><desc>Source {URL}signals.json.gz and {URL}result.json</desc>',
            '<rect width="100%" height="100%" fill="#f5f7f6"/><g font-family="Arial,sans-serif" font-size="16" fill="#19333f">']


def save(svg, name):
    svg.append('</g></svg>')
    text = "\n".join(svg)
    (D/name).write_text(text+"\n")
    return text


def counts():
    rows = sorted((r for r in result["rows"] if r["pA"]==150),key=lambda r:(r["actual"],r["donor"]))
    svg = start(262, "Recorded counts by donor for the same 150 pA step, sorted by count. Joint LTS always emits 10.")
    for count in (0,20,40,60):
        y = 209 - count*2.65
        svg.append(f'<path d="M54 {y}H742" stroke="#c2ced0"/><text x="42" y="{y+5}" text-anchor="end">{count}</text>')
    for i,r in enumerate(rows):
        x, h = 61+i*43,r["actual"]*2.65
        svg.append(f'<g><title>Mouse {r["donor"]} · sweep {r["key"]} · {r["actual"]} events</title>'
                   f'<rect x="{x}" y="{209-h}" width="26" height="{h}" fill="#17675f"/>'
                   f'<text x="{x+13}" y="{201-h-(10 if 4 <= h/2.65 <= 6 else 0)}" text-anchor="middle">{r["actual"]}</text></g>')
    common, = {r["arms"]["constrained"]["count"] for r in rows}
    svg.append(f'<path d="M54 {209-common*2.65}H742" stroke="#c04b25" stroke-width="3" stroke-dasharray="7 4"/>')
    svg.append('<text x="15" y="23" font-weight="bold">Recorded spikes in one second</text>'
               f'<text x="742" y="23" text-anchor="end" fill="#a53914">Dashed line · model predicts {common}</text>'
               '<text x="395" y="242" text-anchor="middle">16 mice, ordered by recorded count</text>')
    return save(svg,"counts.svg")


def timing():
    svg = start(274, "Active F1 and paired shift control. Horizontal lines show 95 percent donor intervals for F1.")
    svg.append('<text x="20" y="23" font-weight="bold">Timing F1</text><text x="165" y="23" fill="#17675f">● Recorded alignment with 95% interval</text>'
               '<text x="735" y="23" text-anchor="end" fill="#a53914">× Shifted</text>')
    for i in range(7):
        x = 165+i*91
        svg.append(f'<path d="M{x} 36V242" stroke="#d8e0df"/><text x="{x}" y="262" text-anchor="middle">{.05*i:.2f}</text>')
    for i,(a,name) in enumerate(names.items()):
        y = 53 + 29*i
        data = primary[a]
        lo,hi = [165+1820*t for t in data["active"]["ci"]]
        x = 165+1820*data["active"]["mean"]
        s = 165+1820*data["shifted"]["mean"]
        svg.append(f'<text x="20" y="{y+5}">{name}</text><path d="M{lo} {y}H{hi}" stroke="#17675f" stroke-width="3"/>'
                   f'<circle cx="{x}" cy="{y}" r="5.5" fill="#17675f"/>'
                   f'<path d="M{s-5} {y-5}l10 10m0 -10l-10 10" stroke="#ba4118" stroke-width="2.7"/>')
    return save(svg,"timing.svg")


def table():
    rows = []
    for a,name in names.items():
        s = primary[a]
        rows.append(f'<tr><th>{name}</th><td>{s["rmse"]["mean"]:.2f}</td><td>{s["mae"]["mean"]:.2f}</td>'
                    f'<td>{s["active"]["mean"]:.3f}</td><td>{s["excess"]["mean"]:+.3f}</td>'
                    f'<td>{s["predicted"]}</td><td>{s["silent_misses"]}/30</td></tr>')
    return "".join(rows)


def explorer():
    # Event ticks only. All published metrics are computed before rounding.
    cases = []
    for signal, r in zip(signals["signals"], result["rows"], strict=True):
        assert r["key"] == str(signal["specimen"])+"/"+str(signal["sweep"])
        events = {a:predict(models[a],signal["current"])[1] for a in names}
        assert all(len(events[a]) == r["arms"][a]["count"] for a in names)
        cases.append(dict(key=r["key"],donor=r["donor"],stim=str(r["pA"])+" pA" if r["pA"] else "Noise 2",
                          events=events, recorded=signal["events"],
                          rmse={k:round(v["rmse"],3) for k,v in r["arms"].items()},
                          timing={k:None if v["active"] is None else round(v["active"],3)
                                  for k,v in r["arms"].items()}))
    return json.dumps(dict(names=names,cases=cases),separators=(",",":"))


if __name__ == "__main__":
    page = (D/"report.in.html").read_text()
    for key, val in dict(SOURCE=URL,COUNTS=counts(),TIMING=timing(),TABLE=table(),DATA=explorer()).items():
        page = page.replace("@@"+key+"@@",val)
    (ROOT/"public/fidelity.html").write_text(page)
