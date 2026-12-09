import { useState } from "react";
import { apiFetch, readApiError, readApiJson } from "../auth/supabase";
import { imageDataUrlPattern, type Creation } from "./artifacts/creations";
import {
  buildImagePrompt,
  type ImageLayout,
  type ImageStyle,
} from "./imageGeneratorUtils";

interface ImageGeneratorProps {
  onClose: () => void;
  onCreated?: (media: Blob, prompt: string, source: Pick<Creation, "model" | "provider">) => void;
}

interface GenerateImageResponse extends Pick<Creation, "model" | "provider"> {
  imageDataUrl: string;
}

const imageStyles: Array<{ value: ImageStyle; label: string }> = [
  { value: "photorealistic", label: "Photorealistic" },
  { value: "illustration", label: "Illustration" },
  { value: "3d", label: "3D render" },
  { value: "watercolor", label: "Watercolor" },
  { value: "vector", label: "Vector art" },
  { value: "pixel-art", label: "Pixel art" },
];

const imageLayouts: Array<{ value: ImageLayout; label: string }> = [
  { value: "square", label: "Square" },
  { value: "landscape", label: "Landscape" },
  { value: "portrait", label: "Portrait" },
];

export function ImageGenerator({ onClose, onCreated }: ImageGeneratorProps) {
  const [subject, setSubject] = useState("");
  const [style, setStyle] = useState<ImageStyle>("illustration");
  const [layout, setLayout] = useState<ImageLayout>("square");
  const [lighting, setLighting] = useState("");
  const [colorPalette, setColorPalette] = useState("");
  const [avoid, setAvoid] = useState("");
  const [prompt, setPrompt] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState("");
  const [steps, setSteps] = useState(4);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const buildPrompt = () => {
    try {
      const generatedPrompt = buildImagePrompt({ subject, style, layout, lighting, colorPalette, avoid });
      setPrompt(generatedPrompt);
      setImageDataUrl("");
      setError("");
      setStatus("Prompt built locally. Review it before generating.");
    } catch (promptError) {
      setError(promptError instanceof Error ? promptError.message : "Could not build the image prompt.");
      setStatus("");
    }
  };

  const generateImage = async () => {
    if (isGenerating) return;
    let finalPrompt = prompt;
    if (!finalPrompt.trim()) {
      try {
        finalPrompt = buildImagePrompt({ subject, style, layout, lighting, colorPalette, avoid });
        setPrompt(finalPrompt);
      } catch (promptError) {
        setError(promptError instanceof Error ? promptError.message : "Could not build the image prompt.");
        setStatus("");
        return;
      }
    }

    setIsGenerating(true);
    setError("");
    setStatus("");
    setImageDataUrl("");
    try {
      const response = await apiFetch("/api/images/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: finalPrompt, steps }),
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, "Image generation failed"));
      }
      const data = await readApiJson<GenerateImageResponse>(response);
      if (typeof data.imageDataUrl !== "string" || !imageDataUrlPattern.test(data.imageDataUrl)) {
        throw new Error("The image provider returned an invalid image. Please try again.");
      }
      setImageDataUrl(data.imageDataUrl);
      if (onCreated) onCreated(await (await fetch(data.imageDataUrl)).blob(), finalPrompt, { model: data.model, provider: data.provider });
      setStatus("Image generated. Download it or create another variation.");
    } catch (generationError) {
      console.error("Image generation failed:", generationError);
      setError(generationError instanceof Error ? generationError.message : "Image generation failed. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const downloadImage = () => {
    if (!imageDataUrl) return;
    const anchor = document.createElement("a");
    anchor.href = imageDataUrl;
    const type = imageDataUrl.split(/[\/;]/)[1];
    anchor.download = `kortexa-generated-image.${type === "jpeg" ? "jpg" : type}`;
    anchor.click();
  };

  return (
    <div
      className="image-generator-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="image-generator-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-generator-title"
      >
        <header className="image-generator-header">
          <div>
            <span className="eyebrow">MEDIA &amp; CREATION</span>
            <h2 id="image-generator-title">Image Generator</h2>
            <p>Build a detailed prompt, generate an image, and download it.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Image Generator">×</button>
        </header>

        <div className="image-generator-content">
          <section className="image-generator-section">
            <label>
              <span>Describe your image</span>
              <textarea value={subject} onChange={event => setSubject(event.target.value)} maxLength={1200} rows={4} placeholder="A tiny greenhouse on a rainy rooftop at dusk, with warm windows and trailing plants" />
            </label>
            <div className="image-generator-fields">
              <label>
                <span>Visual style</span>
                <select value={style} onChange={event => {
                  const nextStyle = imageStyles.find(option => option.value === event.target.value)?.value;
                  if (nextStyle) setStyle(nextStyle);
                }}>
                  {imageStyles.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label>
                <span>Composition guidance</span>
                <select value={layout} onChange={event => {
                  const nextLayout = imageLayouts.find(option => option.value === event.target.value)?.value;
                  if (nextLayout) setLayout(nextLayout);
                }}>
                  {imageLayouts.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label>
                <span>Lighting (optional)</span>
                <input value={lighting} onChange={event => setLighting(event.target.value)} maxLength={120} placeholder="Soft morning light" />
              </label>
              <label>
                <span>Color palette (optional)</span>
                <input value={colorPalette} onChange={event => setColorPalette(event.target.value)} maxLength={120} placeholder="Warm amber and forest green" />
              </label>
            </div>
            <label>
              <span>Things to avoid (optional)</span>
              <input value={avoid} onChange={event => setAvoid(event.target.value)} maxLength={250} placeholder="Text, logos, extra fingers" />
            </label>
            <div className="image-generator-step-control">
              <label htmlFor="image-generator-steps">Generation steps: {steps}</label>
              <input id="image-generator-steps" type="range" min={1} max={8} value={steps} onChange={event => setSteps(Number(event.target.value))} />
              <span>More steps can take longer. Flux supports up to 8.</span>
            </div>
            <div className="image-generator-actions">
              <button type="button" className="attendance-save-button" onClick={buildPrompt}>Build prompt</button>
              <button type="button" className="attendance-save-button" onClick={() => void generateImage()} disabled={isGenerating}>
                {isGenerating ? "Generating…" : "Generate image"}
              </button>
            </div>
          </section>

          {prompt && (
            <section className="image-generator-section" aria-label="Image prompt preview">
              <label>
                <span>Prompt preview (editable)</span>
                <textarea value={prompt} onChange={event => setPrompt(event.target.value)} maxLength={2048} rows={5} />
              </label>
            </section>
          )}

          {isGenerating && <p className="image-generator-status" role="status">Waiting for the image model…</p>}
          {error && <p className="image-generator-error" role="alert">{error}</p>}
          {status && <p className="image-generator-status" role="status">{status}</p>}

          {imageDataUrl && (
            <section className="image-generator-result" aria-label="Generated image">
              <img src={imageDataUrl} alt={`Generated image: ${prompt}`} />
              <button type="button" className="attendance-save-button" onClick={downloadImage}>Download image</button>
            </section>
          )}
          <p className="image-generator-note">
            Generation may use your Cloudflare AI allowance or OpenRouter credits. Prompt previews are local.
          </p>
        </div>
      </section>
    </div>
  );
}
