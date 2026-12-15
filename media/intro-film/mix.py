"""mix.py — score + foley + ambience for the Kortexa intro → out/mix.wav
Disorder (0–4 s) sounds scattered: detuned pings, random pans, rising coil whine.
Kortexa sounds are one family: felt and glass, tuned to D Lydian, centred.
Score: an additive marimba process (one note per bar), pad, low pulse, shaker; subtractive at the end.
Run: $LIB/.venv/bin/python mix.py   (LIB = the Lemo-Opuscar library folder)
"""
import os, sys, json, numpy as np, soundfile as sf
D = os.path.dirname(os.path.abspath(__file__))
LIB = os.environ.get('LIB') or os.path.expanduser('~/lemo-opuscar')
sys.path.insert(0, LIB)
from core.audio.sfx import SR, t_, env_exp, bp, lp, hp, noise, norm, brown, add, compress, limit

E = json.load(open(os.path.join(D, 'events.json'))); DUR = E['dur']; EV = E['ev']
rng = np.random.default_rng(1215)
N = int(DUR * SR)
mus = np.zeros((N, 2)); fol = np.zeros((N, 2)); amb = np.zeros((N, 2))
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
LYD = [62, 64, 66, 68, 69, 71, 73]                       # D Lydian
HI = [74, 76, 78, 80, 81, 83, 85, 86, 88, 90]             # the same, an octave up (landings)

# ─────────── timbres ───────────
def sine(f, d, tau, ph=0): return np.sin(2 * np.pi * f * t_(d) + ph) * env_exp(d, tau)
def marimba(m, v=1.0, d=0.9):
    f = hz(m); x = sine(f, d, .28) + sine(f * 3.93, d, .05) * .28 + sine(f * 9.2, d, .015) * .08 + bp(noise(d), 1500, 6000) * env_exp(d, .003) * .08
    return norm(x) * v
def glass(f, v=1.0, d=.5): return norm(sine(f, d, d * .35) + sine(2 * f, d, d * .18) * .35 + sine(2.76 * f, d, d * .1) * .2 + hp(noise(d), 5000) * env_exp(d, .002) * .3) * v
def felt(v=1.0, f=300): d = .1; return norm(sine(f, d, .02) + lp(noise(d), 1400) * env_exp(d, .006) * .7 + sine(f * 2.01, d, .01) * .3) * v
def tick(v=1.0): d = .03; return norm(bp(noise(d), 1500, 3200) * env_exp(d, .0025) + sine(2100, d, .004) * .6) * v
def key(v=1.0):
    d = .07; p = 1 + rng.uniform(-.08, .08)
    return norm(bp(noise(d), 1400 * p, 5200 * p) * env_exp(d, .004) + sine(180 * p, d, .012) * .45 + sine(820 * p, d, .006) * .25) * v
def whoosh(d=.3, v=1.0, lo=400, hi=4000, rise=True):
    n = noise(d); tt = t_(d) / d; env = np.sin(np.pi * np.clip(tt, 0, 1)) ** 2
    a = bp(n, lo, (lo + hi) / 2) * (1 - tt if rise else tt); b = bp(n, (lo + hi) / 2, hi) * (tt if rise else 1 - tt)
    return norm((a + b) * env) * v
def drop(f0, f1, d, v=1.0):
    tt = t_(d); f = f0 * (f1 / f0) ** (tt / d); ph = 2 * np.pi * np.cumsum(f) / SR
    return norm(np.sin(ph) * env_exp(d, d * .45)) * v
def pad(ms, d, v=1.0):
    tt = t_(d); x = sum(np.sin(2 * np.pi * hz(m) * tt * (1 + det)) for m in ms for det in (-.002, .002))
    env = np.minimum(1, tt / 1.2) * np.minimum(1, (d - tt) / 1.0)
    return norm(lp(x, 1800)) * env * v

# ─────────── score (120 bpm, bar = 2 s, bars from the hero hit at 6.0) ───────────
PAT = [62, 69, 66, 73, 68, 76, 71, 74]                     # 8 eighth-notes per bar
ORDER = [0, 4, 2, 6, 1, 5, 3, 7]                           # additive: which note joins each bar
T0, BAR, E8 = 6.0, 2.0, 0.25
def active(t):
    if t < 49.0: return set(ORDER[:min(8, 1 + int((t - T0) // BAR))])
    gone = int((t - 49.0) // 0.5) + 1                      # subtractive: one note leaves per beat
    keep = [i for i in ORDER if PAT[i] == 76] + [i for i in ORDER if PAT[i] != 76]
    return set(keep[:max(1, 8 - gone)])
t = T0
while t < 55.2:
    b = int(round((t - T0) / E8)) % 8
    hush = 17.3 <= t < 17.95                                # near-silence for the number
    if b in active(t) and not hush:
        v = .5 * (1.15 if b % 2 == 0 else .85) * (0.75 if 17.95 <= t < 21.0 else 1)
        add(mus, marimba(PAT[b] + (12 if t >= 33.0 and b == 7 else 0), v, .9), t, 1.0, (b - 3.5) * .06)
    t += E8
add(mus, pad([62, 66, 69, 73], 17.3 - 14.0, .16), 14.0)    # pad enters at 14.0 …
add(mus, pad([62, 66, 69, 73, 76], 49.0 - 17.95, .17), 17.95)
add(mus, pad([69, 76, 81], 55.6 - 49.0, .12), 49.0)
for k in range(int((49.0 - 25.0) / 0.5)):                   # low pulse from 25.0, quarter notes
    tt = 25.0 + k * .5; f = hz(50); d = .45
    add(mus, norm(sine(f, d, .12) + sine(2 * f, d, .08) * .5 + sine(3 * f, d, .05) * .3) * .32, tt)
for k in range(int((49.0 - 33.0) / 0.125)):                 # shaker divides the beat from 33.0
    tt = 33.0 + k * .125; add(mus, norm(hp(noise(.05), 6000) * env_exp(.05, .012)) * (.09 if k % 2 else .14), tt, 1, .25)
add(mus, sum(marimba(m, .55, 2.2) for m in (62, 69, 73, 76, 81)) * .6, 41.2)   # the one chord (Studio)

# ─────────── foley from the film's events ───────────
for e in EV:
    t, ty = e['t'], e['type']
    if ty == 'ping':
        f = 900 + (e['app'] * 137) % 900; f *= 2 ** (e['det'] / 1200)
        add(fol, glass(f, .22 + .25 * min(1, t / 4), .35), t, 1, e['pan'])
    elif ty == 'tick': add(fol, tick(.45), t)
    elif ty == 'shimmer': add(fol, norm(hp(noise(1.0), 6000) * np.minimum(1, t_(1.0) / .9) ** 2 * env_exp(1.0, 2.0)) * .12, t)
    elif ty == 'hero':
        add(fol, felt(.9, 147), t); add(fol, drop(hz(74), hz(50), 1.4, .55), t); add(fol, glass(hz(86), .3, 1.6), t)
    elif ty == 'land': add(fol, glass(hz(HI[int(rng.integers(len(HI)))]), .07, .4), t, 1, 0)
    elif ty == 'pop': add(fol, felt(.35, 420), t)
    elif ty == 'key': add(fol, key(.16), t, 1, rng.uniform(-.1, .1))
    elif ty == 'press': add(fol, felt(.5, 220), t); add(fol, drop(hz(81), hz(69), .35, .18), t)
    elif ty == 'expand': add(fol, whoosh(.28, .12, 500, 5000, True), t - .05)
    elif ty == 'collapse': add(fol, whoosh(.22, .09, 400, 3500, False), t)
    elif ty == 'dive': add(fol, whoosh(.5, .2, 300, 7000, True), t)
    elif ty == 'digits':
        for k in range(int(e['dur'] * 24)): add(fol, tick(.12) * (1 + .5 * rng.random()), t + k / 24, 1, rng.uniform(-.2, .2))
    elif ty == 'lock': add(fol, felt(.8, 147), t); add(fol, glass(hz(86), .35, 1.2), t)
    elif ty == 'whip': add(fol, whoosh(.45, .35, 250, 6000, False), t)
    elif ty == 'sync':
        w = whoosh(.8, .2, 600, 5000, True)
        for i, ch in enumerate(np.array_split(np.arange(len(w)), 8)): add(fol, w[ch], t + ch[0] / SR, 1, -.6 + 1.2 * i / 7)
    elif ty == 'retract': add(fol, felt(.4, 260 - 30 * int((t - 49) * 2)), t)
    elif ty == 'crt': add(fol, drop(2400, 90, .35, .25), t); add(fol, tick(.3), t + .34)

# ─────────── ambience ───────────
fan = lp(brown(DUR), 380); fan = norm(fan) * .02
coil = np.sin(2 * np.pi * 7200 * t_(DUR)) * .006 * np.clip(t_(DUR) / 4.0, 0, 1) ** 2 * (t_(DUR) < 4.0)
for ch in (0, 1): amb[:, ch] = fan + coil

# ─────────── silences (digital zero) ───────────
def zero(a, b, bufs):
    for buf in bufs: buf[int(a * SR):int(b * SR)] = 0
zero(4.0, 4.48, [mus, fol, amb])                                          # the freeze
zero(4.48, 6.0, [mus, amb])
zero(17.3, 17.95, [mus])                                                  # before the number locks
zero(55.8, DUR, [mus, fol, amb])                                          # the end

st = lambda f, x: np.stack([f(x[:, 0]), f(x[:, 1])], 1)
mix = st(lambda c: compress(c, .3, 2.5), mus * .9) + fol * 1.0 + amb
mix = st(lambda c: limit(c, .95), mix)
os.makedirs(os.path.join(D, 'out'), exist_ok=True)
sf.write(os.path.join(D, 'out', 'mix.wav'), mix.astype(np.float32), SR)
print('mix.wav', round(DUR, 2), 's')
