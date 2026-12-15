import { useEffect, useRef, useState } from "react";
import { GhostButton } from "./Glass";
import SkandoCinematic from "./SkandoCinematic";

/**
 * The Kortexa intro film (media/intro-film, rendered in code). Plays muted first (browsers block sound
 * until a tap); "Play sound" unmutes it. Falls back to the 3D Skando intro if the video can't load.
 */
const SRC = `${import.meta.env.BASE_URL}intro/kortexa-intro.mp4`;
const POSTER = `${import.meta.env.BASE_URL}intro/poster.jpg`;
const REVEAL_AT = 6.0; // the prompt box lights up: the living background pulses with it

export default function IntroFilm({ still, leaving, onEnd }: { still: boolean; leaving: boolean; onEnd: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const revealed = useRef(false);
  const [muted, setMuted] = useState(true);
  const [failed, setFailed] = useState(false);

  // Reduced motion: show the last frame for a moment instead of playing the film.
  useEffect(() => {
    if (!still) return;
    const timer = window.setTimeout(onEnd, 1200);
    return () => window.clearTimeout(timer);
  }, [still, onEnd]);

  useEffect(() => { if (leaving) video.current?.pause(); }, [leaving]);

  if (failed) return <SkandoCinematic still={still} leaving={leaving} onEnd={onEnd} />;
  if (still) return <div className="intro-film is-still" style={{ backgroundImage: `url(${POSTER})` }} aria-hidden="true" />;

  return <div className="intro-film">
    <video ref={video} src={SRC} poster={POSTER} autoPlay muted={muted} playsInline preload="auto" aria-label="Kortexa intro film"
      onError={() => setFailed(true)}
      onEnded={onEnd}
      onTimeUpdate={event => {
        if (!revealed.current && event.currentTarget.currentTime >= REVEAL_AT) { revealed.current = true; window.dispatchEvent(new Event("kortexa:hero-reveal")); }
      }} />
    {!leaving && <GhostButton className="skando-cinema-sound" aria-pressed={!muted} onClick={() => {
      const element = video.current; if (!element) return;
      element.muted = !muted; setMuted(!muted);
      if (element.paused) void element.play().catch(() => undefined);
    }}>{muted ? "Play sound" : "Mute"}</GhostButton>}
  </div>;
}
