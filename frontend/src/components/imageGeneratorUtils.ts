export type ImageStyle = "photorealistic" | "illustration" | "3d" | "watercolor" | "vector" | "pixel-art";
export type ImageLayout = "square" | "landscape" | "portrait";

export interface ImagePromptInput {
  subject: string;
  style: ImageStyle;
  layout: ImageLayout;
  lighting: string;
  colorPalette: string;
  avoid: string;
}

export function buildImagePrompt(input: ImagePromptInput): string {
  const subject = input.subject.trim();
  if (!subject) throw new Error("Describe the image you want to create.");

  const details = [
    subject,
    `Style: ${input.style.replace("-", " ")}.`,
    `Composition: ${input.layout}.`,
    input.lighting.trim() ? `Lighting: ${input.lighting.trim()}.` : "",
    input.colorPalette.trim() ? `Color palette: ${input.colorPalette.trim()}.` : "",
    input.avoid.trim() ? `Avoid: ${input.avoid.trim()}.` : "",
  ].filter(Boolean);
  const prompt = details.join(" ");
  if (prompt.length > 2048) {
    throw new Error("The generated prompt is too long. Shorten the image description or optional details.");
  }
  return prompt;
}
