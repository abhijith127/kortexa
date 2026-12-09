import type { Creation } from "./creations";

const xml = (value: string) => value.replace(/[<>&"']/g, character => ({
  "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;",
})[character] ?? character);

async function wordFile(markdown: string) {
  const { default: Zip } = await import("jszip");
  const zip = new Zip();
  zip.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const inline = (line: string) => line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((part, index) => {
    const bold = index % 2 && part.startsWith("**");
    const italic = index % 2 && !bold;
    const safe = bold ? part.slice(2, -2) : italic ? part.slice(1, -1) : part;
    return `<w:r><w:rPr>${bold ? "<w:b/>" : italic ? "<w:i/>" : ""}</w:rPr><w:t xml:space="preserve">${xml(safe)}</w:t></w:r>`;
  }).join("");
  const lines = markdown.split("\n");
  const blocks: string[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const heading = /^(#{1,6})\s+(.*)/.exec(line);
    if (heading) {
      blocks.push(`<w:p><w:r><w:rPr><w:b/><w:sz w:val="${heading[1].length < 2 ? 38 : 30}"/></w:rPr><w:t>${xml(heading[2])}</w:t></w:r></w:p>`);
    } else if (line.includes("|") && /^\s*\|?[\s|:\-]+$/.test(lines[index+1] ?? "") && (lines[index+1] ?? "").includes("---")) {
      const rows = [line];
      index++;
      while (lines[index + 1]?.includes("|")) rows.push(lines[++index]);
      blocks.push(`<w:tbl>${rows.map(row => `<w:tr>${row.trim().replace(/^\||\|$/g, "").split("|").map(cell => `<w:tc><w:p>${inline(cell.trim())}</w:p></w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`);
    } else blocks.push(`<w:p>${inline(line.replace(/^\s*[-*]\s+/, "• "))}</w:p>`);
  }
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${blocks.join("")}</w:body></w:document>`);
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

export async function creationFile(creation: Creation, format?: "markdown" | "word"): Promise<File> {
  const name = creation.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 54) || "kortexa-creation";
  if (creation.media) {
    const mime = creation.media.type.split(";")[0];
    const extension = mime === "image/jpeg" ? "jpg" : mime.split("/")[1] || "bin";
    return new File([creation.media], `${name}.${extension}`, { type: mime });
  }
  if (creation.kind === "doc") {
    if (format === "markdown") return new File([creation.markdown ?? ""], `${name}.md`, { type: "text/markdown" });
    const content = await wordFile(creation.markdown ?? "");
    return new File([content], `${name}.docx`, { type: content.type });
  }
  const { default: PptxGenJS } = await import("pptxgenjs");
  const ppt = new PptxGenJS();
  ppt.layout = "LAYOUT_WIDE";
  ppt.title = creation.title;
  for (const [index, page] of (creation.slides ?? []).entries()) {
    const slide = ppt.addSlide();
    slide.background = { color: "111326" };
    slide.addText(`KORTEXA  /  ${String(index + 1).padStart(2, "0")}`, { x: .75, y: .45, w: 10, h: .3, color: "A99EFF", fontSize: 12, bold: true });
    slide.addText(page.title, { x: .75, y: .95, w: 11.5, h: 1.1, fontSize: 31, bold: true, color: "FFFFFF", fit: "shrink" });
    slide.addText(page.bullets.map(text => ({ text, options: { bullet: true, breakLine: true } })),
      { x: .85, y: 2.2, w: 11.5, h: 4.65, fontSize: 20, color: "E1E6F8", fit: "shrink", valign: "top", paraSpaceAfter: 12 });
  }
  const output = await ppt.write({ outputType: "blob" }) as Blob;
  return new File([output], `${name}.pptx`, { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}

export function downloadCreation(file: File) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function cropImage(media: Blob, ratio: string, zoom: number): Promise<File> {
  const image = await createImageBitmap(media);
  try {
    const [x, y] = ratio.split("/").map(Number);
    const aspect = ratio === "original" ? image.width / image.height : x / y;
    const width = Math.min(image.width, image.height * aspect) / zoom;
    const height = width / aspect;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image cropping is unavailable.");
    context.drawImage(image, (image.width - width) / 2, (image.height - height) / 2, width, height, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error("Could not encode the crop.")), "image/png"));
    return new File([blob], "kortexa-crop.png", { type: "image/png" });
  } finally { image.close(); }
}
