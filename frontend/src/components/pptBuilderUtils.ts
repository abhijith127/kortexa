export interface SlideData {
  title: string;
  points: string[];
  notes?: string;
  background?: string;
  transition?: "fade" | "appear" | "slide" | "cut";
}

export function parseContentToSlides(text: string): SlideData[] {
  const normalized = text
    .replace(/^\s*(?:AIM|ALGO|CODE|VIVA|SLIDE)\|/gm, "")
    .replace(/```(?:markdown)?/gi, "");
  const slides: SlideData[] = [];
  let heading = "";
  let points: string[] = [];

  const saveSlide = () => {
    const match = heading.match(/^#{1,6}\s*Slide\s+\d+\s*[:.)-]\s*(.+)$/i) ||
      heading.match(/^Slide\s+\d+\s*[:.)-]\s*(.+)$/i);
    if (match && points.length > 0) {
      slides.push({
        title: match[1].trim(),
        points,
        transition: slides.length === 0 ? "fade" : "slide",
      });
    }
    heading = "";
    points = [];
  };

  for (const rawLine of normalized.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^===+$/.test(line)) continue;
    if (/^---+$/.test(line)) {
      saveSlide();
      continue;
    }
    if (/^#{1,6}\s*Slide\s+\d+\s*[:.)-]/i.test(line) || /^Slide\s+\d+\s*[:.)-]/i.test(line)) {
      saveSlide();
      heading = line;
      continue;
    }
    if (heading) {
      const point = line.replace(/^(?:[-*+]|\d+[.)])\s*/, "").trim();
      if (point) points.push(point);
    }
  }
  saveSlide();
  return slides;
}
