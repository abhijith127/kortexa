import { useEffect, useRef, useState } from "react";

interface AudioReaderProps {
  onClose: () => void;
}

export function AudioReader({ onClose }: AudioReaderProps) {
  const [text, setText] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI, setVoiceURI] = useState("");
  const [rate, setRate] = useState(1);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [error, setError] = useState("");
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    if (!("speechSynthesis" in window)) {
      setError("Text-to-speech is not supported in this browser.");
      return;
    }

    const loadVoices = () => setVoices(window.speechSynthesis.getVoices().filter(voice => voice.localService));
    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
      window.speechSynthesis.cancel();
    };
  }, []);

  const stop = () => {
    window.speechSynthesis.cancel();
    utteranceRef.current = null;
    setIsSpeaking(false);
    setIsPaused(false);
  };

  const speak = () => {
    const content = text.trim();
    if (!content) {
      setError("Paste or type text to read aloud.");
      return;
    }
    if (!("speechSynthesis" in window)) {
      setError("Text-to-speech is not supported in this browser.");
      return;
    }

    const selectedVoice = voices.find(voice => voice.voiceURI === voiceURI) ?? voices.find(voice => voice.default) ?? voices[0];
    if (!selectedVoice) {
      setError("No on-device speech voice is available in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(content);
    utterance.voice = selectedVoice;
    utterance.lang = selectedVoice.lang;
    utterance.rate = rate;
    utterance.onstart = () => {
      setError("");
      setIsSpeaking(true);
      setIsPaused(false);
    };
    utterance.onend = () => {
      utteranceRef.current = null;
      setIsSpeaking(false);
      setIsPaused(false);
    };
    utterance.onerror = event => {
      utteranceRef.current = null;
      setIsSpeaking(false);
      setIsPaused(false);
      if (event.error !== "canceled" && event.error !== "interrupted") {
        setError(`Speech playback failed: ${event.error}.`);
      }
    };

    utteranceRef.current = utterance;
    setError("");
    window.speechSynthesis.speak(utterance);
  };

  const togglePause = () => {
    if (isPaused) {
      window.speechSynthesis.resume();
      setIsPaused(false);
    } else {
      window.speechSynthesis.pause();
      setIsPaused(true);
    }
  };

  return (
    <div
      className="note-summarizer-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="note-summarizer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="audio-reader-title"
      >
        <header className="note-summarizer-header">
          <div>
            <span className="eyebrow">STUDENT TOOL</span>
            <h2 id="audio-reader-title">Audio Reader</h2>
            <p>Listen to your notes with speech synthesis provided by this browser.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Audio Reader">
            ×
          </button>
        </header>

        <div className="note-summarizer-form">
          <label className="note-summarizer-field">
            <span>Text to read</span>
            <textarea
              value={text}
              onChange={event => {
                setText(event.target.value);
                setError("");
              }}
              maxLength={5000}
              rows={12}
              placeholder="Paste lecture notes or study material here."
              autoFocus
            />
            <small>{text.length}/5,000 characters</small>
          </label>

          <div className="note-summarizer-options">
            <label className="note-summarizer-field">
              <span>Voice</span>
              <select value={voiceURI} onChange={event => setVoiceURI(event.target.value)} disabled={isSpeaking}>
                <option value="">System default</option>
                {voices.map(voice => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name} ({voice.lang}){voice.default ? " — default" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="note-summarizer-field">
              <span>Speed <small>{rate.toFixed(1)}×</small></span>
              <input
                type="range"
                min="0.7"
                max="1.3"
                step="0.1"
                value={rate}
                onChange={event => setRate(Number(event.target.value))}
              />
            </label>
          </div>

          {error && <p className="note-summarizer-error" role="alert">{error}</p>}

          <div className="note-summarizer-note">
            <span aria-hidden="true">ⓘ</span>
            <p>Playback stays in your browser. The browser speech engine does not provide an audio-file download.</p>
          </div>

          <footer className="note-summarizer-actions">
            {isSpeaking ? (
              <>
                <button type="button" className="quiet-button" onClick={stop}>Stop</button>
                <button type="button" className="attendance-save-button" onClick={togglePause}>
                  {isPaused ? "Resume" : "Pause"}
                </button>
              </>
            ) : (
              <button type="button" className="attendance-save-button" onClick={speak} disabled={!text.trim()}>
                Read aloud
              </button>
            )}
          </footer>
        </div>
      </section>
    </div>
  );
}
