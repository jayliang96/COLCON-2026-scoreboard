"""Cross-check the page's scoring logic (logic.js) against an independent
re-implementation of the COLCON 2026 rulebook, on random matches."""
import json, random, subprocess, sys
from fractions import Fraction as F

random.seed(7)
FACE = [4, 6, 8]
STAIR_MUL = [F(1), F(7, 4), F(9, 4)]               # LOW x1, MID x1.75, HIGH x2.25
TOWER_MUL = {1: F(1), 2: F(3), 3: F(11, 2), 4: F(17, 2)}

def side():
    return {
        "st": [random.choice([0, 0, 0, 1, 2, 3]) for _ in range(9)],
        "tw": [{"h": random.choice([0, 0, 1, 2, 3, 4]), "t": random.randint(0, 2)} for _ in range(4)],
        "rp": sorted([random.randint(0, 1) for _ in range(5)], reverse=True),
        "pk": random.randint(0, 1),
        "f": [random.randint(0, 2), random.randint(0, 2), random.randint(0, 1)],
        "ps": [random.choice([0, 0, 0, 0, 1]) for _ in range(9)],
        "pt": [{"h": random.randint(1, 4), "t": random.randint(0, 2)} for _ in range(random.choice([0, 0, 1]))],
        "mt": 0, "ev": [],
    }

def oracle(a, o):
    stair = sum(a["st"][i] * FACE[i % 3] * STAIR_MUL[i // 3] for i in range(9))
    towers = sorted((FACE[t["t"]] * TOWER_MUL[t["h"]] for t in a["tw"] if t["h"]), reverse=True)
    tower = sum(towers[:3])
    ramp = 6 * sum(a["rp"])
    park = 16 if a["pk"] else 0
    foul = 10 * o["f"][1] + 30 * o["f"][2]          # opponent's fouls give us points
    prot = sum(a["ps"][i] * FACE[i % 3] * STAIR_MUL[i // 3] for i in range(9)) + \
           sum(FACE[t["t"]] * TOWER_MUL[t["h"]] for t in a["pt"])
    return {"stair": stair, "tower": tower, "ramp": ramp, "park": park, "foul": foul, "prot": prot,
            "total": stair + tower + ramp + park + foul + prot}

def winner(b, w):
    for k in ["total", "tower", "stair", "ramp"]:
        if b[k] != w[k]:
            return "b" if b[k] > w[k] else "w"
    return None

cases = [(side(), side()) for _ in range(3000)]
# force some ties to exercise the tie-break ladder
for i in range(0, 300, 3):
    cases[i] = (cases[i][0], json.loads(json.dumps(cases[i][0])))
json.dump(cases, open("/tmp/cases.json", "w"))

import os
LOGIC = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "logic.js")
js = open(LOGIC).read() + r"""
const cases=require('/tmp/cases.json');const out=[];
for(const [A,B] of cases){S.sides={'m01-b':A,'m01-w':B};S.meta={m01:{done:1}};const r=result('m01');
  out.push({b:r.b,w:r.w,winner:r.winner,draw:r.draw,reason:r.reason})}
console.log(JSON.stringify(out.map(o=>({b:Object.fromEntries(['stair','tower','ramp','park','foul','prot','total'].map(k=>[k,o.b[k]])),
  w:Object.fromEntries(['stair','tower','ramp','park','foul','prot','total'].map(k=>[k,o.w[k]])),winner:o.winner,draw:o.draw}))));
"""
res = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)

fails = 0
for (A, B), r in zip(cases, res):
    ob, ow = oracle(A, B), oracle(B, A)
    for side_name, exp, got in [("b", ob, r["b"]), ("w", ow, r["w"])]:
        for k, v in exp.items():
            if F(got[k], 2) != v:                    # page stores half points
                fails += 1
                if fails < 5: print("MISMATCH", side_name, k, "expected", v, "got", F(got[k], 2))
    ew = winner(ob, ow)
    if r["winner"] != ew or r["draw"] != (ew is None):
        fails += 1
        if fails < 5: print("WINNER MISMATCH expected", ew, "got", r["winner"], r["draw"])
    # every total must be a multiple of 0.5 (rulebook: smallest unit 0.5)
    if (ob["total"] * 2).denominator != 1: fails += 1; print("non-half total", ob["total"])

print(f"scoring cross-check: {len(cases)} matches, {fails} failures")
sys.exit(1 if fails else 0)
