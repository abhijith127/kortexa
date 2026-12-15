import { workspaceSound } from "./ui/WorkspaceFeedback";
import { CraftIcon, shake } from "./ui/craft";
import { previewRoute } from "../lib/routePreview";
import { prefersStillness } from "./ui/glassMotion";
import { ComposerAttach } from "./ui/ComposerAttach";
import { Composer, Pill, PrimaryButton } from "./ui/Glass";
import { apiFetch, readApiError, readApiJson } from "../auth/supabase";
/**
 * Prompt Bar Component - Floating pill-style Super LLM composer
 * Redesigned for Claude × Gemini × Copilot × Grok inspired workspace
 */

import { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo } from "react";
import { useAgentTyping, useTypedText } from "../lib/agentTyping";
import type { CSSProperties } from "react";

import { AtTokens, useAtCommands } from "./ui/AtCommandMenu";
import { kortiEvent } from "./ui/kortiEvents";
import "./prompt-morph.css";

interface PromptBarProps {
  mode: "student" | "family";
  activeAlias: string;
  isProcessing: boolean;
  zeroToken?: boolean;
  poolLabel: string;
  onStop: () => void;
  onProcess: (prompt: string, media?: { dataUrl: string; name: string; type: string }) => Promise<void>;
  disabled: boolean;
  depth?: "brief" | "balanced" | "deep";
  /** Changes response depth from the box's own menu (moved here from the top bar). */
  onDepth?: (depth: "brief" | "balanced" | "deep") => void;
  /** Live status of the agent while it works, typed into the box. */
  status?: string;
  /** Unsent text is kept under this key, so a refresh or a switch of session does not lose it. */
  draftKey?: string;
}

// Extend Window interface for SpeechRecognition
declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

const studentIdeas = ["Explain recursion simply", "∫ x² dx from 0 to 3", "Make a deck on photosynthesis", "Plan my week around exams", "Fix the error in my C code", "Quiz me on DBMS normal forms"];
const personalIdeas = ["Plan a 3-day trip to Goa", "Write a polite follow-up email", "Split ₹2,400 between 3 people", "Summarise this PDF for me", "Make a weekly workout plan"];
const depthLabels = { brief: "Brief", balanced: "Balanced", deep: "Deep" } as const;
const depthHints = { brief: "Short and fast", balanced: "Clear, with steps", deep: "Full reasoning · Pro" } as const;

export function PromptBar({ mode, activeAlias, isProcessing, zeroToken, poolLabel, onStop, onProcess, disabled, depth = "balanced", onDepth, status, draftKey }: PromptBarProps) {
  const readDraft = (key?: string) => { try { return key ? localStorage.getItem(`kortexa-draft:${key}`) ?? "" : ""; } catch { return ""; } };
  const [input, setInput] = useState(() => readDraft(draftKey));
  const loadedKey = useRef(draftKey);
  useEffect(() => {
    if (loadedKey.current !== draftKey) { loadedKey.current = draftKey; setInput(readDraft(draftKey)); }
  }, [draftKey]);
  useEffect(() => {
    if (!draftKey || loadedKey.current !== draftKey) return;
    const timer = window.setTimeout(() => {
      try { input ? localStorage.setItem(`kortexa-draft:${draftKey}`, input) : localStorage.removeItem(`kortexa-draft:${draftKey}`); } catch { /* optional */ }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [input, draftKey]);
  const [focused, setFocused] = useState(false);
  const [depthOpen, setDepthOpen] = useState(false);
  const ideas = useMemo(() => mode === "student" ? studentIdeas : personalIdeas, [mode]);
  const agent = useAgentTyping(ideas, !input && !isProcessing && !focused && !disabled);
  const thinking = useTypedText(isProcessing ? (status?.trim() || "Thinking") : "");
  useEffect(() => {
    if (!depthOpen) return;
    const close = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !(event.target as Element).closest?.(".composer-depth")) setDepthOpen(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", close); };
  }, [depthOpen]);
  const commands = useAtCommands(input, setInput);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [attachedMedia, setAttachedMedia] = useState<{ dataUrl: string; name: string; type: string } | null>(null);
  const recorder = useRef<MediaRecorder>();
  const recordingTimeout = useRef(0);
  const micActive = useRef(false);
  const recognitionRef = useRef<any | null>(null);
  const toggleListeningRef = useRef<() => Promise<void>>(async () => {});
  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);
  const composer = useRef<HTMLDivElement>(null);
  const lineMirror = useRef<HTMLDivElement>(null);
  const widthSettled = useRef(false);
  const [renderedLines, setRenderedLines] = useState(1);
  const [visibleLines, setVisibleLines] = useState(1);
  const focusOnOpen = useRef(false);
  const commandOnOpen = useRef<string>();
  const returningFocus = useRef(false);
  const compact = !isExpanded;
  const measureLines = useCallback(() => {
    const mirror = lineMirror.current;
    if (!mirror || !widthSettled.current) return;
    const style = getComputedStyle(mirror);
    const contentHeight = mirror.scrollHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    setRenderedLines(Math.min(6, Math.max(1, Math.round(contentHeight / parseFloat(style.lineHeight)))));
  }, []);

  useEffect(() => {
    micActive.current = true;
    const handleFeatureSelected = (event: Event) => {
      const feature = (event as CustomEvent<{ name: string }>).detail;
      if (feature?.name) {
        if (feature.name === "Note Translator") {
          window.dispatchEvent(new Event("open-note-translator"));
          return;
        }
        if (feature.name === "Audio Reader") {
          window.dispatchEvent(new Event("open-audio-reader"));
          return;
        }
        if (feature.name === "Lab Record Exporter") {
          window.dispatchEvent(new Event("open-lab-record-exporter"));
          return;
        }
        setInput(`Use the ${feature.name} feature to help me with: `);
      }
    };
    const handlePromptPrefill = (event: Event) => {
      const prompt = (event as CustomEvent<string>).detail;
      if (typeof prompt === "string") {
        setInput(prompt);
        setIsExpanded(Boolean(prompt.trim()));
      }
    };
    const handleNewConversation = () => {
      setInput("");
      setImagePreview(null);
      setAttachedMedia(null);
      setUploadError("");
      setIsExpanded(false);
    };
    const handleOpenVoiceInput = () => {
      setIsExpanded(true);
      void toggleListeningRef.current();
    };

    window.addEventListener("feature-selected", handleFeatureSelected);
    window.addEventListener("prompt-prefill", handlePromptPrefill);
    window.addEventListener("new-conversation", handleNewConversation);
    window.addEventListener("open-voice-input", handleOpenVoiceInput);
    return () => {
      window.removeEventListener("feature-selected", handleFeatureSelected);
      window.removeEventListener("prompt-prefill", handlePromptPrefill);
      window.removeEventListener("new-conversation", handleNewConversation);
      window.removeEventListener("open-voice-input", handleOpenVoiceInput);
      micActive.current = false;
      window.clearTimeout(recordingTimeout.current);
      recorder.current?.stream.getTracks().forEach(track => track.stop());
      recognitionRef.current?.stop?.();
    };
  }, []);

  useEffect(() => {
    if (input.trim() || attachedMedia || isListening || isUploading || isCapturing || isDragOver) setIsExpanded(true);
  }, [input, attachedMedia, isListening, isUploading, isCapturing, isDragOver]);

  useLayoutEffect(() => {
    const textarea = promptInputRef.current;
    if (!textarea || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(input.length, input.length);
    const draft = commandOnOpen.current;
    if (draft !== undefined) {
      commandOnOpen.current = undefined;
      commands.update(draft, draft.length);
    }
  });

  useLayoutEffect(() => {
    const node = composer.current;
    widthSettled.current = false;
    if (!node || compact) {
      setRenderedLines(1);
      setVisibleLines(1);
      return;
    }
    const finishWidth = () => {
      widthSettled.current = true;
      measureLines();
    };
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === node && event.propertyName === "width") finishWidth();
    };
    const dock = node.parentElement;
    const dockStyle = dock && getComputedStyle(dock);
    const dockWidth = dock && dockStyle ? dock.clientWidth - parseFloat(dockStyle.paddingLeft) - parseFloat(dockStyle.paddingRight) : innerWidth;
    const widthUnchanged = Math.abs(node.getBoundingClientRect().width - Math.min(dockWidth, innerWidth - 32, 760)) < 1;
    const ready = widthUnchanged || matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("reduce-motion");
    if (ready) finishWidth();
    node.addEventListener("transitionend", onTransitionEnd);
    // On narrow screens the two widths can be equal, so no transition event fires.
    const fallback = ready ? undefined : window.setTimeout(finishWidth, 320);
    const observer = new ResizeObserver(measureLines);
    if (lineMirror.current) observer.observe(lineMirror.current);
    return () => {
      node.removeEventListener("transitionend", onTransitionEnd);
      window.clearTimeout(fallback);
      observer.disconnect();
    };
  }, [compact, measureLines]);

  useLayoutEffect(measureLines, [input, measureLines]);

  useLayoutEffect(() => {
    if (compact || renderedLines === visibleLines) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("reduce-motion");
    if (reduced) {
      setVisibleLines(renderedLines);
      return;
    }
    const timer = window.setTimeout(() => setVisibleLines(visibleLines + Math.sign(renderedLines - visibleLines)), 45);
    return () => window.clearTimeout(timer);
  }, [compact, renderedLines, visibleLines]);

  useEffect(() => {
    if (!compact) kortiEvent("composer-expand");
  }, [compact]);

  useEffect(() => {
    const node = composer.current;
    if (!node || compact || !input) return;
    node.setAttribute("data-typing", "");
    const end = window.setTimeout(() => node.removeAttribute("data-typing"), 420);
    return () => { window.clearTimeout(end); node.removeAttribute("data-typing"); };
  }, [compact, input]);

  const closeCommands = commands.close;
  useEffect(() => {
    if (!compact || disabled) return;
    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey
        || (event.key !== "@" && event.key !== "/") || document.querySelector('[role="dialog"][aria-modal="true"]')
        || (event.target instanceof Element && event.target.closest("input,textarea,select,button,[contenteditable]"))) return;
      event.preventDefault();
      const draft = input + event.key;
      closeCommands();
      commandOnOpen.current = draft;
      setInput(draft);
      focusOnOpen.current = true;
      setIsExpanded(true);
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [compact, disabled, input, closeCommands]);

  // Speech recognition for voice input
  const initializeSpeechRecognition = useCallback(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return null;

    const recognition = new SpeechRecognition();
    if (!("processLocally" in recognition)) return null;
    recognition.processLocally = true;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-IN";

    recognition.onresult = (event: any) => {
      const transcript = Array.from(event.results)
        .map((result: any) => result[0])
        .map((result: any) => result.transcript)
        .join("");
      setInput(transcript);
      window.dispatchEvent(new CustomEvent("voice-transcript", { detail: transcript }));
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.onerror = (event: any) => {
      setUploadError(event.error === "language-not-supported" ? "On-device speech recognition needs a supported browser language pack." : "On-device speech recognition could not complete.");
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    return recognition;
  }, []);

  const toggleListening = async () => {
    if (isListening) {
      if (recorder.current?.state === "recording") recorder.current.stop();
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const recognition = initializeSpeechRecognition();
    if (!recognition) {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        setUploadError("Microphone recording is unavailable. Type or paste a command instead.");
        return;
      }
      let stream: MediaStream | undefined;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!micActive.current) { stream.getTracks().forEach(track => track.stop()); return; }
        const recording = new MediaRecorder(stream);
        const chunks: Blob[] = [];
        recorder.current = recording;
        recording.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recording.onstop = async () => {
          stream?.getTracks().forEach(track => track.stop());
          window.clearTimeout(recordingTimeout.current);
          recorder.current = undefined;
          if (!micActive.current) return;
          setIsListening(false);
          setIsUploading(true);
          try {
            const type = recording.mimeType || "audio/webm";
            const suffix = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
            const form = new FormData();
            form.set("file", new Blob(chunks, { type }), `korti-voice.${suffix}`);
            const response = await apiFetch("/api/audio/transcribe", { method: "POST", body: form });
            if (!response.ok) throw new Error(await readApiError(response, "Whisper unavailable"));
            const { text } = await readApiJson<{ text: string }>(response);
            if (micActive.current) setInput(text);
          } catch (error) {
            if (micActive.current) setUploadError(error instanceof Error ? error.message : "Could not transcribe the recording.");
          } finally { if (micActive.current) setIsUploading(false); }
        };
        recording.start();
        recordingTimeout.current = window.setTimeout(() => { if (recording.state === "recording") recording.stop(); }, 60000);
        setIsExpanded(true);
        setIsListening(true);
        setUploadError("");
      } catch {
        stream?.getTracks().forEach(track => track.stop());
        setUploadError("Microphone access is unavailable. Type or paste a command instead.");
      }
      return;
    }
    try {
      recognition.start();
      setIsListening(true);
      setUploadError("");
    } catch (error) {
      console.error("Could not start speech recognition:", error);
      setUploadError("Voice input could not start. Check microphone permissions.");
    }
  };
  toggleListeningRef.current = toggleListening;

  // Handle file upload (PDF/image)
  const processFile = async (file: File) => {
    if (!file) return;

    setIsUploading(true);
    setUploadError("");

    try {
      if (file.type === "application/pdf" || file.type.startsWith("image/")) {
        const maxSize = file.type === "application/pdf" ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
        if (file.size > maxSize) throw new Error(`Choose a ${file.type === "application/pdf" ? "PDF" : "image"} smaller than ${file.type === "application/pdf" ? "10" : "5"} MB.`);
        const dataUrl = await fileToDataURL(file);
        setAttachedMedia({ dataUrl, name: file.name, type: file.type });
        setImagePreview(file.type.startsWith("image/") ? dataUrl : null);
        setInput(previous => previous.trim() ? previous : file.type === "application/pdf"
          ? "Summarize this PDF and explain its key points."
          : "Describe this image and help me understand it.");
      } else {
        throw new Error("Choose a PDF or image file.");
      }
    } catch (error) {
      console.error("Upload error:", error);
      setUploadError(error instanceof Error ? error.message : "The file could not be processed.");
    } finally {
      setIsUploading(false);
    }
  };

  useEffect(() => {
    const browse = () => { setIsExpanded(true); requestAnimationFrame(() => {
      const input = promptInputRef.current;
      if (input) { input.focus(); setInput(value => `${value.trimEnd()} @`.trimStart()); }
      requestAnimationFrame(() => { if (input) { commands.update(input.value, input.value.length); input.setSelectionRange(input.value.length, input.value.length); } });
    }); };
    const image = (event: Event) => {
      const file = (event as CustomEvent<File>).detail;
      if (file?.type.startsWith("image/")) {
        setIsExpanded(true);
        setInput("Read this screenshot and return concise DEF|, RULE|, and EX| concept cards.");
        void processFile(file);
      }
    };
    window.addEventListener("korti:browse", browse);
    window.addEventListener("korti:image", image);
    return () => { window.removeEventListener("korti:browse", browse); window.removeEventListener("korti:image", image); };
  });

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) await processFile(file);
    event.target.value = "";
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    const file = event.dataTransfer.files[0];
    if (file) void processFile(file);
  };

  // Handle camera image capture
  const captureImage = async () => {
    setIsCapturing(true);
    setUploadError("");
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: true });
      const video = document.createElement("video");
      video.srcObject = stream;
      await video.play();

      await new Promise(r => setTimeout(r, 1000));

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (ctx && video.videoWidth > 0 && video.videoHeight > 0) {
        const scale = Math.min(1, 1800 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
        setImagePreview(dataUrl);

        setAttachedMedia({ dataUrl, name: "camera-capture.jpg", type: "image/jpeg" });
        setInput(previous => previous.trim() ? previous : "Read and explain this image.");
      } else {
        throw new Error("The camera did not provide an image.");
      }
    } catch (error) {
      console.error("Camera error:", error);
      setUploadError(error instanceof Error ? error.message : "Camera capture failed.");
    } finally {
      stream?.getTracks().forEach(track => track.stop());
      setIsCapturing(false);
    }
  };

  // Convert file to data URL
  const fileToDataURL = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  // Handle send
  const handleSend = async () => {
    if (disabled) return;
    if (!input.trim()) {
      shake(promptInputRef.current?.closest(".prompt-composer") ?? promptInputRef.current);
      return;
    }
    const box = composer.current;
    if (box) { box.removeAttribute("data-launch"); void box.offsetWidth; box.setAttribute("data-launch", ""); window.setTimeout(() => box.removeAttribute("data-launch"), 460); }
    const field = promptInputRef.current;
    if (field && !prefersStillness()) {
      field.classList.remove("craft-dissolve");
      void field.offsetWidth;
      field.classList.add("craft-dissolve");
      window.setTimeout(() => field.classList.remove("craft-dissolve"), 260);
    }

    // Mode-specific prompts
    let prompt = input;

    if (mode === "student" && !/(?:^|\s)@[a-z-]+\b|\bat (?:app|system)\b/i.test(input)) {
      const studentPrompts = {
        attendance: "Calculate my attendance status and predict if I can maintain 75%",
        cgpa: "Predict if I can achieve my target CGPA with upcoming exams",
        exam: "Rank these exam questions by difficulty and importance",
        lab: "Create a lab procedure for: " + input,
        code: "Debug this code: " + input,
      };
      // Auto-detect student needs
      const lowerInput = input.toLowerCase();
      if (lowerInput.includes("attendance") || lowerInput.includes("bunk")) {
        prompt = studentPrompts.attendance + "\nContext: " + input;
      } else if (lowerInput.includes("cgpa") || lowerInput.includes("sgpa")) {
        prompt = studentPrompts.cgpa + "\nContext: " + input;
      } else if (lowerInput.includes("exam") || lowerInput.includes("question") || lowerInput.includes("rank")) {
        prompt = studentPrompts.exam + "\nContext: " + input;
      } else if (lowerInput.includes("lab")) {
        prompt = studentPrompts.lab + "\nContext: " + input;
      } else if (lowerInput.match(/\b(def|class|function|return|print|import)\b/)) {
        prompt = studentPrompts.code + "\nContext: " + input;
      } else if (lowerInput.match(/\b(int|float|sqrt|sin|cos|log|pi|integral|derivative)\b/)) {
        prompt = input;
      }
    } else {
      const familyPrompts = {
        expense: "Parse this UPI expense: " + input,
        bill: "Calculate how much each person should pay: " + input,
        remind: "Create a reminder: " + input,
        event: "Schedule an event: " + input,
        search: "Search the web for: " + input,
      };
      const lowerInput = input.toLowerCase();
      if (lowerInput.includes("expense") || lowerInput.includes("upi") || lowerInput.includes("paid")) {
        prompt = familyPrompts.expense + "\nContext: " + input;
      } else if (lowerInput.includes("split") || lowerInput.includes("bill") || lowerInput.includes("settle")) {
        prompt = familyPrompts.bill + "\nContext: " + input;
      } else if (lowerInput.includes("remind") || lowerInput.includes("reminder") || lowerInput.includes("alert")) {
        prompt = familyPrompts.remind + "\nContext: " + input;
      } else if (lowerInput.includes("schedule") || lowerInput.includes("event") || lowerInput.includes("meeting") || lowerInput.includes("calendar")) {
        prompt = familyPrompts.event + "\nContext: " + input;
      } else if (lowerInput.includes("search") || lowerInput.includes("find") || lowerInput.includes("google")) {
        prompt = familyPrompts.search + "\nContext: " + input;
      }
    }

    workspaceSound("send");
    const media = attachedMedia || undefined;
    setInput("");
    setAttachedMedia(null);
    setImagePreview(null);
    setIsExpanded(false);
    setShowOptions(false);
    commands.close();
    kortiEvent("prompt-submit");
    await onProcess(prompt, media);
  };

  const expandComposer = () => {
    if (!compact) {
      promptInputRef.current?.focus({ preventScroll: true });
      return;
    }
    focusOnOpen.current = true;
    setIsExpanded(true);
  };
  const collapseComposer = () => {
    commands.close();
    setShowOptions(false);
    setIsExpanded(false);
    requestAnimationFrame(() => {
      returningFocus.current = true;
      promptInputRef.current?.focus({ preventScroll: true });
      returningFocus.current = false;
    });
  };

  const route = !compact && !isProcessing && !attachedMedia ? previewRoute(input, depth, activeAlias) : null;

  return (
    <Composer ref={composer} listening={isListening} data-route={isProcessing ? "thinking" : route ? (route.zero ? "zero" : "ai") : undefined}
      className={`prompt-composer morphing-composer kortexa-glow ${compact ? "is-compact" : "is-expanded"} ${isProcessing ? "is-answering" : ""} ${isDragOver ? "is-drag-over" : ""}`}
      data-lines={compact ? 1 : visibleLines}
      style={{ "--composer-lines": compact ? 1 : visibleLines } as CSSProperties}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setShowOptions(false);
          if (!input.trim() && !attachedMedia && !isListening && !isUploading && !isCapturing) setIsExpanded(false);
        }
      }}
      onKeyDown={event => {
        if (!compact && event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          if (showOptions) {
            setShowOptions(false);
            promptInputRef.current?.focus({ preventScroll: true });
          } else collapseComposer();
        }
      }}
      onDragOver={event => {
        event.preventDefault();
        setIsDragOver(true);
        setIsExpanded(true);
      }}
      onDragLeave={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragOver(false);
      }}
      onDrop={handleDrop}
    >
      <div className="composer-line">
        <div className="composer-left">
          <button type="button" className={`notch-mic ${isListening ? "is-listening" : ""}`} onClick={() => {
            setIsExpanded(true);
            void toggleListening();
          }} disabled={disabled || isUploading} aria-label={isListening ? "Stop voice input" : "Start voice input"} aria-pressed={isListening}><CraftIcon name={isListening ? "micOn" : "mic"} size={16} /></button>
          <ComposerAttach disabled={disabled || isUploading} accept="application/pdf,image/*"
            onUpload={event => { setIsExpanded(true); void handleFileUpload(event); }}
            onSnippet={() => {
              setIsExpanded(true);
              setInput(value => value + "\n```\n\n```");
              requestAnimationFrame(() => {
                const input = promptInputRef.current;
                input?.focus();
                if (input) input.selectionStart = input.selectionEnd = input.value.length - 4;
              });
            }} />

        </div>
        <div className="composer-field at-anchor">
          {commands.menu}
          {compact && isProcessing ? <button type="button" className="notch-prompt" onClick={expandComposer}>
            <span className="notch-status" role="status">{zeroToken ? "Running 0t Skill…" : "Thinking…"}</span>
          </button> : <>
            <textarea
              ref={element => { promptInputRef.current = element; commands.control.current = element; }}
              value={input}
              {...commands.inputProps}
              data-cursor="input"
              onChange={event => {
                setIsExpanded(true);
                commands.update(event.target.value, event.target.selectionStart);
              }}
              onSelect={event => commands.caret(event.currentTarget.selectionStart)}
              onBlur={() => { setFocused(false); commands.close(); }}
              placeholder={focused && agent.idea ? `${agent.idea}  ⇥` : focused ? "Ask Kortexa…" : ""}
              aria-label="Ask Kortexa"
              className="prompt-input" rows={1}
              disabled={disabled}
              onFocus={() => { setFocused(true); if (!returningFocus.current) setIsExpanded(true); }}
              onClick={() => setIsExpanded(true)}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing || commands.onKeyDown(event)) return;
                if (event.key === "Tab" && !event.shiftKey && !input && agent.idea) {
                  event.preventDefault();
                  commands.update(agent.idea, agent.idea.length);
                  return;
                }
                if (event.key === "ArrowUp" && !input && !isProcessing) {
                  event.preventDefault();
                  window.dispatchEvent(new Event("prompt-recall"));
                  return;
                }
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void handleSend();
                }
              }}
            />
            {!input && !focused && !isProcessing && <span className="composer-agent-type" aria-hidden="true">{agent.shown || "Ask Kortexa…"}<i className="composer-agent-caret" /></span>}
            {!compact && <div ref={lineMirror} className="composer-line-mirror" aria-hidden="true">
              {!input || input.endsWith("\n") ? input + "\u200b" : input}
            </div>}
          </>}
        </div>
        <div className="composer-right">
          {!compact && !isProcessing && <button type="button" className="composer-at-trigger composer-inline"
            aria-label="Browse @ skills" onClick={commands.browse}>@</button>}
          {onDepth && !isProcessing && <div className="composer-depth">
            <button type="button" className="composer-inline composer-depth-trigger" aria-haspopup="menu" aria-expanded={depthOpen}
              onClick={() => setDepthOpen(open => !open)}>{depthLabels[depth]}<span aria-hidden="true">▾</span></button>
            {depthOpen && <div className="composer-depth-menu" role="menu" aria-label="Response depth">
              {(["brief", "balanced", "deep"] as const).map(value => <button key={value} type="button" role="menuitemradio" aria-checked={depth === value}
                onClick={() => { setDepthOpen(false); onDepth(value); }}><strong>{depthLabels[value]}</strong><span>{depthHints[value]}</span></button>)}
            </div>}
          </div>}
          {!compact && <button type="button" className="composer-model composer-inline" aria-label={`Composer options, ${activeAlias}`}
            aria-expanded={showOptions} onClick={() => { setShowOptions(value => !value); }}>
            <span>{activeAlias}</span><span aria-hidden="true">⋯</span>
          </button>}
          {isProcessing ? <button type="button" className="notch-stop" onClick={onStop} aria-label="Stop generating"><CraftIcon name="stop" size={14} filled /> Stop</button>
            : <PrimaryButton ripple={Boolean(input.trim())} className="notch-expand glass-send" onClick={input.trim() ? handleSend : expandComposer}
                disabled={disabled || isUploading || isCapturing} aria-label={input.trim() ? "Send prompt" : "Expand composer"}><CraftIcon name="send" size={17} /></PrimaryButton>}
        </div>
      </div>

      {isProcessing && !compact && <div className="composer-thinking" role="status" aria-live="polite">
        <span className="composer-thinking-orb" aria-hidden="true" /><span>{thinking}</span><span className="composer-thinking-dots" aria-hidden="true"><i /><i /><i /></span>
      </div>}
      {route && <div className="composer-route" data-zero={route.zero || undefined} aria-live="polite">
        <span className="composer-route-dot" aria-hidden="true" />
        <span>{route.label}</span>
        <span className="composer-route-hint">{route.zero ? "Answered on the edge, free" : "Shift + Enter for a new line"}</span>
      </div>}
      {(isUploading || isCapturing || isDragOver || uploadError || attachedMedia || imagePreview) && <div className="composer-context">
        {(isUploading || isCapturing || isDragOver) && (
          <p className="action-status" role="status">
            {isDragOver ? "Drop a PDF or image to upload" : isCapturing ? "Capturing and reading image…" : "Processing upload…"}
          </p>
        )}
        {uploadError && <p className="form-error" role="alert">{uploadError}</p>}

        {attachedMedia && !imagePreview && (
          <div className="image-preview media-file-preview"><span aria-hidden="true">PDF</span><strong>{attachedMedia.name}</strong><button type="button" onClick={() => setAttachedMedia(null)} aria-label="Remove attached PDF">×</button></div>
        )}
        {imagePreview && (
          <div className="image-preview">
            <img
              src={imagePreview}
              alt="Preview"
              className="image-preview-img"
            />
            <button
              type="button"
              onClick={() => { setImagePreview(null); setAttachedMedia(null); }}
              className="icon-button"
              title="Remove image"
            >
              ×
            </button>
          </div>
        )}
      </div>}

      {!compact && showOptions && <div className="composer-settings" aria-label="Composer options">
        <div className="composer-settings-meta">
          <strong>{activeAlias}</strong><span>{mode === "student" ? "Student" : "Personal"}</span><span>{poolLabel}</span>
        </div>
        <AtTokens tokens={commands.tokens} />
        <p className="composer-note media-privacy-note">Attached media is sent to Kortexa’s configured AI provider only when you submit it. Voice input uses on-device speech recognition when supported.</p>
        {mode === "student" ? (
          <div className="quick-actions">
            <QuickAction
              label="Attendance Guard"
              onClick={() => window.dispatchEvent(new Event("open-attendance-guard"))}
              disabled={disabled}
            />
            <QuickAction
              label="CGPA Predictor"
              onClick={() => window.dispatchEvent(new Event("open-cgpa-predictor"))}
              disabled={disabled}
            />
            <QuickAction
              label="Exam Ranker"
              onClick={() => window.dispatchEvent(new Event("open-exam-sniper"))}
              disabled={disabled}
            />
            <QuickAction
              label="Math Solver"
              onClick={() => setInput("Solve: ")}
              disabled={disabled}
            />
          </div>
        ) : (
          <div className="quick-actions">
            <QuickAction
              label="Expense Parser"
              onClick={() => window.dispatchEvent(new Event("open-expense-parser"))}
              disabled={disabled}
            />
            <QuickAction
              label="Split-Bill Settler"
              onClick={() => window.dispatchEvent(new Event("open-split-bill-settler"))}
              disabled={disabled}
            />
            <QuickAction
              label=".ics Calendar"
              onClick={() => window.dispatchEvent(new Event("open-calendar-builder"))}
              disabled={disabled}
            />
            <QuickAction
              label="Search & Web"
              onClick={() => window.dispatchEvent(new Event("open-search-web"))}
              disabled={disabled}
            />
          </div>
        )}
      </div>}
    </Composer>
  );
}

interface QuickActionProps {
  label: string;
  onClick: () => void;
  disabled: boolean;
}

function QuickAction({ label, onClick, disabled }: QuickActionProps) {
  return (
    <Pill
      onClick={onClick}
      disabled={disabled}
      className="quick-action-chip"
    >
      {label}
    </Pill>
  );
}
