import { LiquidGlassSlider } from "./ui/LiquidGlassSlider";
/**
 * PPT Builder Component - PptxGenJS assembly with slide transitions
 * Voice/Text-to-.pptx with Pexels images
 * Updated for Super LLM Workspace design
 */

import { useEffect, useState } from "react";
import { parseContentToSlides, type SlideData } from "./pptBuilderUtils";

interface PptBuilderProps {
  content?: string;
  onExport?: (blob: Blob) => void;
  onGenerate: (
    prompt: string,
    onComplete: (result: { output: string } | { error: string }) => void,
  ) => Promise<void>;
}

export function PptBuilder({ content, onExport, onGenerate }: PptBuilderProps) {
  const [slides, setSlides] = useState<SlideData[]>([]);
  const [title, setTitle] = useState("");
  const [currentSlide, setCurrentSlide] = useState(0);
  const [points, setPoints] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isOutlining, setIsOutlining] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [generationStatus, setGenerationStatus] = useState("");
  const [sourceNotes, setSourceNotes] = useState("");
  const [presentationTopic, setPresentationTopic] = useState("");
  const [slideCount, setSlideCount] = useState("6");

  useEffect(() => {
    const handleVoiceTranscript = (event: Event) => {
      const transcript = (event as CustomEvent<unknown>).detail;
      if (typeof transcript === "string") {
        setSourceNotes(transcript);
        setGenerationError("");
      }
    };
    window.addEventListener("voice-transcript", handleVoiceTranscript);
    return () => window.removeEventListener("voice-transcript", handleVoiceTranscript);
  }, []);

  // Generate PPT using PptxGenJS (browser)
  const generatePPT = async () => {
    setIsGenerating(true);
    setGenerationError("");
    setGenerationStatus("");

    try {
      // Dynamic import of PptxGenJS
      const { default: PptxGenJS } = await import("pptxgenjs") as any;

      const ppt = new PptxGenJS();
      ppt.layout = "LAYOUT_16x9";

      // Set default theme
      ppt.slideMaster = {
        background: { fill: "FFFFFF" },
        objects: [],
      };

      // Create slides from content
      for (let i = 0; i < slides.length; i++) {
        const slide = slides[i];
        const newSlide = ppt.addSlide();

        // Add title
        if (slide.title) {
          newSlide.addText(slide.title, {
            x: 0.5, y: 0.3, w: 9, h: 1,
            fontSize: 28,
            bold: true,
            color: "000000",
          });
        }

        // Add points
        if (slide.points && slide.points.length > 0) {
          newSlide.addText(slide.points.join("\n"), {
            x: 0.7, y: 1.5, w: 9, h: 4.5,
            fontSize: 18,
            bullet: true,
          });
        }

        // Add notes
        if (slide.notes) {
          newSlide.addNotes(slide.notes);
        }

        // Apply transition
        const transition = slide.transition || "fade";
        (newSlide as any).transition = {
          type: transition,
          duration: 0.5,
          trigger: "auto",
        };
      }

      if (onExport) {
        const data = await ppt.write({ outputType: "blob" });
        const blob = data instanceof Blob
          ? data
          : new Blob([data as BlobPart], {
              type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            });
        onExport(blob);
        setGenerationStatus("Presentation is ready to export.");
      } else {
        await ppt.writeFile({ fileName: "kortexa-presentation.pptx" });
        setGenerationStatus("PPTX export started. Check your browser downloads.");
      }

    } catch (error) {
      console.error("PPT generation error:", error);
      setGenerationError(error instanceof Error ? error.message : "Failed to generate presentation.");
    } finally {
      setIsGenerating(false);
    }
  };

  // Add current slide
  const addSlide = () => {
    if (!title.trim() && !points.trim()) return;

    const newSlides = [...slides];
    const lastSlide = newSlides[newSlides.length - 1] || { title: "", points: [] };

    // Update last slide if needed
    if (lastSlide.title && !lastSlide.points.length) {
      lastSlide.points = [lastSlide.title];
      lastSlide.title = "AI Presentation";
    }

    newSlides.push({
      title: title || `Slide ${newSlides.length + 1}`,
      points: points.split("\n").filter(p => p.trim()),
    });

    setSlides(newSlides);
    setCurrentSlide(newSlides.length - 1);
    setTitle("");
    setPoints("");
    setGenerationError("");
  };

  // Import content from AI
  const importFromAI = () => {
    if (content) {
      const parsedSlides = parseContentToSlides(content);
      if (parsedSlides.length === 0) {
        setGenerationError("No slide sections were found. Use the slide-outline format or generate a new outline.");
        return;
      }
      setSlides(parsedSlides);
      setCurrentSlide(0);
      setGenerationError("");
      setGenerationStatus(`Imported ${parsedSlides.length} slides from the latest AI response.`);
    }
  };

  const generateOutline = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTopic = presentationTopic.trim();
    const trimmedNotes = sourceNotes.trim();
    if (!trimmedTopic || !trimmedNotes) {
      setGenerationError("Enter a presentation topic and source notes.");
      return;
    }

    setIsOutlining(true);
    setGenerationError("");
    setGenerationStatus("");
    const prompt = [
      "Create a clear presentation outline from the source material below.",
      `Presentation topic: ${trimmedTopic}`,
      `Number of slides: ${slideCount}`,
      "Use only facts and claims supported by the source notes. Organize a coherent beginning, main points, and conclusion. Keep each slide focused with 2–5 concise bullets. Do not invent references, statistics, or quotations.",
      "Return only slide sections in this exact format. Use a markdown heading for each slide, bullets beneath it, and a line containing three hyphens between slides:",
      "# Slide 1: Title",
      "- Point",
      "- Point",
      "---",
      `Source notes or voice transcript:\n${trimmedNotes}`,
    ].join("\n\n");

    void onGenerate(prompt, result => {
      setIsOutlining(false);
      if ("error" in result) {
        setGenerationError(result.error);
        return;
      }
      const generatedSlides = parseContentToSlides(result.output);
      if (generatedSlides.length === 0) {
        setGenerationError("The response did not contain usable slide sections. Try again with clearer source notes.");
        return;
      }
      setSlides(generatedSlides);
      setCurrentSlide(0);
      setGenerationStatus(`Created ${generatedSlides.length} editable slides.`);
      setPresentationTopic("");
      setSourceNotes("");
    });
  };

  return (
    <div className="ppt-builder">
      <h3 className="ppt-builder-title">📊 PPT Builder</h3>

      <form className="ppt-ai-form" onSubmit={generateOutline}>
        <div className="ppt-ai-heading">
          <strong>Draft slides from notes or a voice transcript</strong>
          <span>AI will create an editable outline before export.</span>
        </div>
        <input
          type="text"
          value={presentationTopic}
          onChange={event => {
            setPresentationTopic(event.target.value);
            setGenerationError("");
          }}
          maxLength={120}
          placeholder="Presentation topic"
          className="ppt-input"
          required
        />
        <textarea
          value={sourceNotes}
          onChange={event => {
            setSourceNotes(event.target.value);
            setGenerationError("");
          }}
          maxLength={3000}
          rows={5}
          placeholder="Paste notes or a speech-to-text transcript. The outline will use only this source."
          className="ppt-textarea"
          required
        />
        <p className="ppt-voice-note">Use the composer microphone below to dictate; the transcript will appear here.</p>
        <div className="ppt-ai-actions">
          <label>
            <span>Slides</span>
            <select value={slideCount} onChange={event => setSlideCount(event.target.value)}>
              <option value="4">4</option>
              <option value="6">6</option>
              <option value="8">8</option>
              <option value="10">10</option>
            </select>
          </label>
          <button type="submit" className="ppt-button ppt-button-download" disabled={isOutlining}>
            {isOutlining ? "Drafting outline…" : "Draft slides"}
          </button>
        </div>
        {generationStatus && <p className="ppt-generation-status" role="status">{generationStatus}</p>}
      </form>

      {/* Import from AI button */}
      {content && (
        <button
          onClick={importFromAI}
          className="ppt-import-button"
        >
          Import from AI Response
        </button>
      )}

      {/* Slide Editor */}
      <div className="ppt-editor">
        <input
          type="text"
          placeholder="Slide Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="ppt-input"
        />

        <textarea
          placeholder="Slide points (one per line)"
          value={points}
          onChange={(e) => setPoints(e.target.value)}
          className="ppt-textarea"
        />

        <div className="ppt-actions">
          <button
            onClick={addSlide}
            className="ppt-button ppt-button-add"
          >
            ➕ Add Slide
          </button>

          <button
            onClick={generatePPT}
            disabled={isGenerating || slides.length === 0}
            className="ppt-button ppt-button-download"
          >
            {isGenerating ? "Generating..." : "📥 Download PPTX"}
          </button>
        </div>
      </div>

      {generationError && <p className="form-error" role="alert">{generationError}</p>}

      {/* Preview */}
      {slides.length > 0 && (
        <div className="ppt-preview">
          <h4 className="ppt-preview-title">Slide Preview: {slides.length}</h4>
          <LiquidGlassSlider label="Slide preview" value={String(currentSlide)} onChange={value => setCurrentSlide(Number(value))}
            options={slides.map((slide, index) => ({ value: String(index), label: slide.title }))} />
          {slides[currentSlide] && (
            <div className="slide-current" aria-live="polite">
              <span className="slide-index">Slide {currentSlide + 1} of {slides.length}</span>
              <h5 className="slide-current-title">{slides[currentSlide].title}</h5>
              <ul className="slide-current-points">
                {slides[currentSlide].points.map((point, index) => <li key={index}>{point}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Slide Statistics */}
      {slides.length > 0 && (
        <div className="ppt-stats">
          Total slides: {slides.length} | Transitions: {slides.filter(s => s.transition).length}
        </div>
      )}
    </div>
  );
}