/**
 * Interactive WebGL aurora behind the whole app.
 * - Domain-warped noise "light field" with a soft cursor spotlight and click ripples.
 * - Palette follows the scene (landing / student / personal / studio).
 * - Brightens and speeds up while Kortexa is thinking.
 * - Renders at reduced resolution and ~30 fps, pauses when hidden,
 *   and draws a single still frame under reduced motion. Falls back to the
 *   CSS glows silently if WebGL is unavailable.
 */
import { useEffect, useRef } from "react";
import { prefersStillness } from "./glassMotion";

type Scene = "loading" | "landing" | "student" | "family" | "studio";

const palettes: Record<Scene, [number[], number[], number[]]> = {
  loading: [[0.43, 0.38, 1.0], [0.25, 0.65, 1.0], [0.8, 0.5, 1.0]],
  landing: [[0.48, 0.36, 1.0], [0.2, 0.7, 1.0], [0.95, 0.45, 0.95]],
  student: [[0.45, 0.4, 1.0], [0.22, 0.72, 1.0], [0.55, 0.9, 0.85]],
  family: [[0.95, 0.5, 0.75], [0.55, 0.42, 1.0], [1.0, 0.72, 0.45]],
  studio: [[0.2, 0.85, 0.7], [0.25, 0.55, 1.0], [0.6, 0.4, 1.0]],
};

const vertex = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
const fragment = `
precision mediump float;
uniform vec2 r; uniform float t; uniform vec2 m; uniform float energy;
uniform vec3 c1; uniform vec3 c2; uniform vec3 c3; uniform vec3 ripple; uniform float light;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a*n(p); p = p*2.03 + 7.1; a *= 0.5; } return v; }
void main(){
  vec2 uv = gl_FragCoord.xy / r; vec2 p = (gl_FragCoord.xy - 0.5*r) / r.y;
  float s = t * (0.035 + energy * 0.05);
  vec2 q = vec2(fbm(p*1.4 + s), fbm(p*1.4 - s + 3.0));
  float f = fbm(p*1.1 + q*1.6 + vec2(s*0.6, -s*0.4));
  float bands = smoothstep(0.35, 0.95, f) * (0.55 + 0.45*sin(p.y*2.2 + f*4.0 + s*2.0));
  vec3 col = mix(c1, c2, smoothstep(0.2, 0.8, q.x));
  col = mix(col, c3, smoothstep(0.45, 0.95, q.y) * 0.6);
  vec2 mp = (m - 0.5*r) / r.y;
  float spot = exp(-3.2 * length(p - mp));
  float rp = 0.0;
  if (ripple.z > 0.0) { vec2 rc = (ripple.xy - 0.5*r) / r.y; float d = length(p - rc);
    rp = exp(-40.0 * abs(d - ripple.z * 0.9)) * (1.0 - ripple.z) * 0.8; }
  float vign = smoothstep(1.25, 0.2, length(uv - 0.5) * 1.4);
  float base = light > 0.5 ? 0.20 : 0.42;
  vec3 color = col * (bands * (base + energy*0.10) + spot*(0.22 + energy*0.10) + rp*0.25) * vign;
  float grain = (h(gl_FragCoord.xy + t) - 0.5) * 0.015;
  gl_FragColor = vec4(color + grain, 1.0);
}`;

export function AuroraCanvas({ scene, thinking }: { scene: Scene; thinking: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ scene, thinking });
  state.current = { scene, thinking };

  useEffect(() => {
    const element = canvas.current;
    const gl = element?.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!element || !gl) return;
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source); gl.compileShader(shader);
      return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
    };
    const vs = compile(gl.VERTEX_SHADER, vertex), fs = compile(gl.FRAGMENT_SHADER, fragment);
    if (!vs || !fs) return;
    const program = gl.createProgram()!;
    gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (name: string) => gl.getUniformLocation(program, name);
    const uR = u("r"), uT = u("t"), uM = u("m"), uE = u("energy"), uC1 = u("c1"), uC2 = u("c2"), uC3 = u("c3"), uRp = u("ripple"), uL = u("light");
    element.dataset.ready = "true";

    const scale = 0.5; // render at half resolution, CSS scales it up (it's blurry light anyway)
    let width = 0, height = 0;
    const resize = () => {
      width = Math.max(1, Math.floor(innerWidth * scale)); height = Math.max(1, Math.floor(innerHeight * scale));
      element.width = width; element.height = height; gl.viewport(0, 0, width, height);
    };
    resize();
    const mouse = { x: width * 0.5, y: height * 0.6, tx: width * 0.5, ty: height * 0.6 };
    const ripple = { x: 0, y: 0, start: -1 };
    const color = palettes[state.current.scene].map(c => [...c]);
    let energy = 0, frame = 0, last = 0, raf = 0;
    const start = performance.now();

    const onMove = (event: PointerEvent) => { mouse.tx = event.clientX * scale; mouse.ty = (innerHeight - event.clientY) * scale; };
    const onDown = (event: PointerEvent) => { ripple.x = event.clientX * scale; ripple.y = (innerHeight - event.clientY) * scale; ripple.start = performance.now(); };

    const draw = (now: number) => {
      const target = palettes[state.current.scene];
      for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) color[i][k] += (target[i][k] - color[i][k]) * 0.04;
      energy += ((state.current.thinking ? 1 : 0) - energy) * 0.05;
      mouse.x += (mouse.tx - mouse.x) * 0.08; mouse.y += (mouse.ty - mouse.y) * 0.08;
      const rp = ripple.start < 0 ? 0 : (now - ripple.start) / 1400;
      if (rp >= 1) ripple.start = -1;
      gl.uniform2f(uR, width, height);
      gl.uniform1f(uT, (now - start) / 1000);
      gl.uniform2f(uM, mouse.x, mouse.y);
      gl.uniform1f(uE, energy);
      gl.uniform3fv(uC1, color[0]); gl.uniform3fv(uC2, color[1]); gl.uniform3fv(uC3, color[2]);
      gl.uniform3f(uRp, ripple.x, ripple.y, ripple.start < 0 ? 0 : Math.min(rp, 0.999));
      gl.uniform1f(uL, document.documentElement.dataset.theme === "light" ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - last < 33) return; // ~30 fps
      last = now; frame++;
      draw(now);
    };
    const still = () => prefersStillness() || document.documentElement.dataset.theme === "contrast";
    const run = () => {
      cancelAnimationFrame(raf);
      if (still()) { draw(start + 12_000); return; }
      raf = requestAnimationFrame(loop);
    };
    run();
    const onResize = () => { resize(); if (still()) draw(start + 12_000); };
    addEventListener("resize", onResize);
    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("pointerdown", onDown, { passive: true });
    const observer = new MutationObserver(run);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    media.addEventListener("change", run);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", onResize);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onDown);
      observer.disconnect();
      media.removeEventListener("change", run);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      void frame;
    };
  }, []);

  return <canvas ref={canvas} className="aurora-canvas" aria-hidden="true" />;
}
