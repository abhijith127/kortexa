import { REVEAL_SECONDS } from "./skandoIntroTimeline";

export function playIntroScore(context: AudioContext, elapsed: number) {
  const origin = context.currentTime - elapsed;
  const master = context.createGain();
  master.gain.value = .27;
  master.connect(context.destination);
  const notes: OscillatorNode[] = [];
  function note(at: number, duration: number, frequency: number, level: number, type: OscillatorType = "sine", attack = .05, target = frequency) {
    if (at + duration <= elapsed) return;
    const starts = Math.max(context.currentTime, origin + at);
    const end = origin + at + duration;
    const voice = context.createOscillator();
    const volume = context.createGain();
    voice.type = type;
    voice.frequency.setValueAtTime(frequency, starts);
    voice.frequency.exponentialRampToValueAtTime(target, end);
    volume.gain.setValueAtTime(.0001, starts);
    volume.gain.exponentialRampToValueAtTime(level, Math.min(end - .001, starts + attack));
    volume.gain.exponentialRampToValueAtTime(.0001, end);
    voice.connect(volume).connect(master);
    voice.start(starts);
    voice.stop(end);
    voice.onended = () => { voice.disconnect(); volume.disconnect(); };
    notes.push(voice);
  }

  note(0, REVEAL_SECONDS, 46, .16, "sine", 4.7, 68);
  note(0, REVEAL_SECONDS, 92, .05, "triangle", 4.9, 136);
  for (const frequency of [55, 110, 164.81, 220, 329.63]) note(REVEAL_SECONDS, 2.7, frequency, .18, "triangle", .018);
  note(8, 2, 87, .19, "sine", .55, 176);
  for (let beat = 0; beat < 16; beat++) {
    const start = 10 + beat * .375;
    const root = [55, 65.41, 73.42, 82.41][Math.floor(beat / 4)];
    note(start, .34, root, .2 + beat * .014, "sine", .016, root * .8);
    note(start + .12, .24, root * (beat % 2 ? 4 : 3), .085 + beat * .009, "triangle", .025);
    if (beat >= 8) note(start + .185, .14, root * 6, .06, "triangle");
  }
  for (const frequency of [55, 110, 164.81, 220, 277.18]) note(16, 2, frequency, .13, "triangle", .09);

  return () => {
    for (const voice of notes) {
      try { voice.stop(); } catch { /* Already stopped. */ }
    }
    master.disconnect();
  };
}
