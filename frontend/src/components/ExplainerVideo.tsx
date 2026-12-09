import { useEffect, useState } from "react";
import {
  buildExplainerStoryboard,
  buildSrtCaptions,
  buildStoryboardText,
  type ExplainerScene,
} from "./explainerVideoUtils";

interface ExplainerVideoProps {
  onClose: () => void;
}

const durationOptions = [30, 60, 90, 120];
const visualStyles = ["Clean motion graphics", "Hand-drawn illustration", "Paper cutout", "Cinematic documentary", "Minimal 3D"];

export function ExplainerVideo({ onClose }: ExplainerVideoProps) {
  const [topic, setTopic] = useState("");
  const [audience, setAudience] = useState("Beginners");
  const [keyPoints, setKeyPoints] = useState("");
  const [durationSeconds, setDurationSeconds] = useState(60);
  const [visualStyle, setVisualStyle] = useState(visualStyles[0]);
  const [scenes, setScenes] = useState<ExplainerScene[]>([]);
  const [showCaptions, setShowCaptions] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const invalidateStoryboard = () => {
    setScenes([]);
    setShowCaptions(false);
    setError("");
    setStatus("");
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setIsSpeaking(false);
  };

  const createStoryboard = () => {
    try {
      setScenes(buildExplainerStoryboard({ topic, audience, keyPoints, durationSeconds, visualStyle }));
      setError("");
      setStatus("Starter storyboard created locally. Edit the narration and visual prompts to fit your video.");
      setShowCaptions(false);
      stopNarration();
    } catch (storyboardError) {
      setError(storyboardError instanceof Error ? storyboardError.message : "Could not create the storyboard.");
      setStatus("");
    }
  };

  const updateScene = (id: string, field: "narration" | "visualPrompt", value: string) => {
    setScenes(current => current.map(scene => scene.id === id ? { ...scene, [field]: value } : scene));
    setError("");
  };

  const downloadFile = (filename: string, content: string, type: string) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const exportScript = () => {
    try {
      const content = buildStoryboardText(topic, scenes);
      downloadFile("kortexa-explainer-storyboard.txt", content, "text/plain;charset=utf-8");
      setError("");
      setStatus("Storyboard script downloaded.");
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Could not export the storyboard.");
      setStatus("");
    }
  };

  const exportCaptions = () => {
    try {
      const captions = buildSrtCaptions(scenes);
      downloadFile("kortexa-explainer-captions.srt", captions, "application/x-subrip;charset=utf-8");
      setError("");
      setStatus("SRT captions downloaded.");
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Could not export captions.");
      setStatus("");
    }
  };

  const playNarration = () => {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      setError("Narration preview is not supported in this browser.");
      setStatus("");
      return;
    }
    const script = scenes.map(scene => scene.narration.trim()).filter(Boolean).join("\n\n");
    if (!script) {
      setError("Add narration to at least one scene before previewing.");
      setStatus("");
      return;
    }

    const voices = window.speechSynthesis.getVoices().filter(voice => voice.localService);
    const voice = voices.find(candidate => candidate.lang === "en-IN") ??
      voices.find(candidate => candidate.lang.startsWith("en")) ?? voices[0];
    if (!voice) {
      setError("No on-device speech voice is available in this browser.");
      setStatus("");
      return;
    }
    window.speechSynthesis.cancel();
    try {
      const utterance = new SpeechSynthesisUtterance(script);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = event => {
        setIsSpeaking(false);
        if (event.error !== "canceled" && event.error !== "interrupted") {
          setError(`Narration preview failed: ${event.error}.`);
          setStatus("");
        }
      };
      window.speechSynthesis.speak(utterance);
      setError("");
      setStatus("Playing narration with your browser's local voice.");
    } catch (speechError) {
      setIsSpeaking(false);
      setError(speechError instanceof Error ? speechError.message : "Narration preview could not start.");
      setStatus("");
    }
  };

  const stopNarration = () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setIsSpeaking(false);
  };

  const prefillChat = () => {
    const prompt = [
      `Improve this explainer storyboard about "${topic}" for ${audience}. Keep it within ${durationSeconds} seconds.`,
      "Use only the supplied key points. Do not invent facts. Return four scenes with duration, narration, and a visual prompt for each.",
      `Key points:\n${keyPoints}`,
      "",
      buildStoryboardText(topic, scenes),
    ].join("\n");
    window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: prompt }));
    onClose();
  };

  let captions = "";
  if (showCaptions && scenes.length > 0) {
    try {
      captions = buildSrtCaptions(scenes);
    } catch (captionError) {
      captions = captionError instanceof Error ? captionError.message : "Could not preview captions.";
    }
  }

  return (
    <div
      className="explainer-video-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="explainer-video-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="explainer-video-title"
      >
        <header className="explainer-video-header">
          <div>
            <span className="eyebrow">MEDIA &amp; CREATION</span>
            <h2 id="explainer-video-title">Explainer Video</h2>
            <p>Create a scene-by-scene script, narration preview, and caption files.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Explainer Video">×</button>
        </header>

        <div className="explainer-video-content">
          <section className="explainer-video-section">
            <label>
              <span>Topic</span>
              <input value={topic} onChange={event => {
                setTopic(event.target.value);
                invalidateStoryboard();
              }} maxLength={180} placeholder="How rainwater harvesting works" />
            </label>
            <div className="explainer-video-fields">
              <label>
                <span>Audience</span>
                <input value={audience} onChange={event => {
                  setAudience(event.target.value);
                  invalidateStoryboard();
                }} maxLength={100} placeholder="Beginners" />
              </label>
              <label>
                <span>Target duration</span>
                <select value={durationSeconds} onChange={event => {
                  setDurationSeconds(Number(event.target.value));
                  invalidateStoryboard();
                }}>
                  {durationOptions.map(duration => <option key={duration} value={duration}>{duration} seconds</option>)}
                </select>
              </label>
              <label>
                <span>Visual style</span>
                <select value={visualStyle} onChange={event => {
                  const nextStyle = visualStyles.find(style => style === event.target.value);
                  if (nextStyle) {
                    setVisualStyle(nextStyle);
                    invalidateStoryboard();
                  }
                }}>
                  {visualStyles.map(style => <option key={style} value={style}>{style}</option>)}
                </select>
              </label>
            </div>
            <label>
              <span>Key points (one per line)</span>
              <textarea value={keyPoints} onChange={event => {
                setKeyPoints(event.target.value);
                invalidateStoryboard();
              }} maxLength={1600} rows={4} placeholder={"Collects rain from rooftops\nStores water for dry periods"} />
            </label>
            <button type="button" className="attendance-save-button" onClick={createStoryboard}>Build storyboard</button>
          </section>

          {scenes.length > 0 && (
            <section className="explainer-video-scenes" aria-label="Editable storyboard scenes">
              <div className="explainer-video-scenes-heading">
                <div>
                  <h3>{topic}</h3>
                  <span>{scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0)} seconds · {scenes.length} scenes</span>
                </div>
              </div>
              {scenes.map((scene, index) => (
                <article className="explainer-video-scene" key={scene.id}>
                  <h4><span>Scene {index + 1}</span> {scene.title} <small>{scene.durationSeconds}s</small></h4>
                  <label>
                    <span>Narration</span>
                    <textarea value={scene.narration} onChange={event => updateScene(scene.id, "narration", event.target.value)} maxLength={1200} rows={3} />
                  </label>
                  <label>
                    <span>Visual prompt</span>
                    <textarea value={scene.visualPrompt} onChange={event => updateScene(scene.id, "visualPrompt", event.target.value)} maxLength={800} rows={2} />
                  </label>
                </article>
              ))}
              <div className="explainer-video-actions">
                <button type="button" className="attendance-save-button" onClick={isSpeaking ? stopNarration : playNarration}>
                  {isSpeaking ? "Stop narration" : "Play narration preview"}
                </button>
                <button type="button" className="explainer-video-secondary" onClick={() => setShowCaptions(current => !current)}>
                  {showCaptions ? "Hide SRT preview" : "Preview SRT captions"}
                </button>
                <button type="button" className="explainer-video-secondary" onClick={exportScript}>Download storyboard</button>
                <button type="button" className="explainer-video-secondary" onClick={exportCaptions}>Download SRT</button>
                <button type="button" className="explainer-video-secondary" onClick={prefillChat}>Refine with AI in chat</button>
              </div>
              {showCaptions && <pre className="explainer-video-captions" aria-label="SRT caption preview">{captions}</pre>}
            </section>
          )}

          {error && <p className="explainer-video-error" role="alert">{error}</p>}
          {status && <p className="explainer-video-status" role="status">{status}</p>}
          <p className="explainer-video-note">
            Storyboards are created locally. Narration uses your browser's voice; the AI handoff only fills the chat and does not send a request. This tool exports scripts and captions, not a rendered video.
          </p>
        </div>
      </section>
    </div>
  );
}
