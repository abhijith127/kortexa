import { useEffect, useRef, useState } from "react";
import { apiFetch, readApiError, readApiJson } from "../../auth/supabase";

export function useComposerVoice(onText: (text: string) => void, onError: (error: string) => void) {
  const [listening, setListening] = useState(false);
  const recording = useRef<MediaRecorder>();
  const timer = useRef<number>();
  const active = useRef(true);
  const pending = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      window.clearTimeout(timer.current);
      if (recording.current?.state === "recording") recording.current.stop();
    };
  }, []);

  async function toggle() {
    if (recording.current?.state === "recording") { recording.current.stop(); return; }
    if (pending.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onError("Microphone recording is unavailable in this browser.");
      return;
    }
    pending.current = true;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const recorder = new MediaRecorder(stream);
      recording.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = async () => {
        window.clearTimeout(timer.current);
        stream?.getTracks().forEach(track => track.stop());
        recording.current = undefined;
        if (!active.current) return;
        setListening(false);
        if (!chunks.length) return;
        try {
          const type = recorder.mimeType || "audio/webm";
          const suffix = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
          const data = new FormData();
          data.set("file", new Blob(chunks, { type }), `forge-voice.${suffix}`);
          const response = await apiFetch("/api/audio/transcribe", { method: "POST", body: data });
          if (!response.ok) throw new Error(await readApiError(response, "Transcription unavailable."));
          const { text } = await readApiJson<{ text: string }>(response);
          if (active.current) onText(text);
        } catch (error) {
          if (active.current) onError(error instanceof Error ? error.message : "Could not transcribe the recording.");
        }
      };
      recorder.start();
      timer.current = window.setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, 60_000);
      setListening(true);
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      if (active.current) onError("Microphone access is unavailable.");
    } finally {
      pending.current = false;
    }
  }
  return { listening, toggle };
}
