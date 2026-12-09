import type { Slide } from "./creations";

export async function renderCreationVideo(slides: Slide[], signal: AbortSignal, progress: (message: string) => void,
  preview: (image: string) => void): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext("2d");
  if (!ctx || !canvas.captureStream || typeof MediaRecorder === "undefined") throw new Error("Motion-graphics video export is unavailable in this browser.");
  const format = ["video/webm;codecs=vp8", "video/mp4", "video/webm"].find(type => MediaRecorder.isTypeSupported(type));
  if (!format) throw new Error("This browser has no supported video recording format.");
  const stream = canvas.captureStream(24);
  let recorder: MediaRecorder;
  try { recorder = new MediaRecorder(stream, { mimeType: format, videoBitsPerSecond: 2_000_000 }); }
  catch (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
  const context = ctx;
  function wrap(text: string, x: number, y: number, width: number, lineHeight: number) {
    let line = "";
    for (const word of text.split(/\s+/)) {
      if (line && context.measureText(`${line} ${word}`).width > width) {
        context.fillText(line, x, y);
        y += lineHeight;
        line = word;
      } else line = [line, word].filter(Boolean).join(" ");
    }
    context.fillText(line, x, y, width);
    return y + lineHeight;
  }

  return new Promise<Blob>((resolve, reject) => {
    let animation = 0;
    let previous = -1;
    const chunks: Blob[] = [];
    const duration = 2400;
    const start = performance.now();
    function cleanup() {
      cancelAnimationFrame(animation);
      signal.removeEventListener("abort", abort);
      stream.getTracks().forEach(track => track.stop());
    }
    function abort() {
      if (recorder.state !== "inactive") recorder.stop();
      cleanup();
      reject(signal.reason);
    }
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { cleanup(); reject(new Error("Video recording failed.")); };
    recorder.onstop = () => {
      cleanup();
      if (!signal.aborted && chunks.length) resolve(new Blob(chunks, { type: recorder.mimeType }));
      else if (!signal.aborted) reject(new Error("The browser returned no video frames."));
    };
    function render(now: number) {
      if (signal.aborted) return;
      const elapsed = now - start;
      if (elapsed >= slides.length * duration) { recorder.stop(); return; }
      const index = Math.floor(elapsed / duration);
      const phase = (elapsed % duration) / duration;
      const slide = slides[index];
      context.fillStyle = "#090b16";
      context.fillRect(0, 0, 960, 540);
      const halo = context.createRadialGradient(760 - phase * 120, 120 + 20 * index, 8, 710, 120, 520);
      halo.addColorStop(0, index % 2 ? "#28649a" : "#5846a2");
      halo.addColorStop(1, "#090b16");
      context.fillStyle = halo;
      context.fillRect(0, 0, 960, 540);
      context.save();
      context.globalAlpha = Math.min(1, phase * 10, (1 - phase) * 10);
      context.translate(0, Math.max(0, .14 - phase) * 150);
      context.fillStyle = "#bcb5ff";
      context.font = "600 18px system-ui";
      context.fillText(`KORTEXA / ${String(index + 1).padStart(2, "0")}`, 70, 76);
      context.fillStyle = "#fff";
      context.font = "700 45px system-ui";
      let y = wrap(slide.title, 70, 150, 820, 51) + 20;
      context.font = "25px system-ui";
      context.fillStyle = "#e0e8ff";
      for (const bullet of slide.bullets.slice(0, 4)) {
        if (y > 465) break;
        y = wrap(`•  ${bullet.slice(0, 125)}`, 76, y, 800, 32) + 12;
      }
      context.restore();
      context.fillStyle = "#9c97ff";
      context.fillRect(0, 536, 960 * elapsed / (slides.length * duration), 4);
      if (previous !== index && phase > .2) {
        previous = index;
        preview(canvas.toDataURL("image/jpeg", .38));
        progress(`Rendering scene ${index + 1} of ${slides.length}`);
      }
      animation = requestAnimationFrame(render);
    }
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    try { recorder.start(350); animation = requestAnimationFrame(render); }
    catch (error) { cleanup(); reject(error); }
  });
}
