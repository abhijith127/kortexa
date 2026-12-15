import { useEffect, useRef } from "react";
import {
  ACESFilmicToneMapping, AdditiveBlending, CanvasTexture, CapsuleGeometry, Color, DirectionalLight, Float32BufferAttribute, Fog, GridHelper,
  Group, BufferGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MathUtils, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight,
  Points, PointsMaterial, Scene, SphereGeometry, SRGBColorSpace, Sprite, SpriteMaterial, WebGLRenderer, type Material,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { prefersStillness } from "../components/ui/glassMotion";

/**
 * The 3D stage behind the entry page: a glass Kortexa K that follows the scroll from chapter to chapter
 * (and comes apart across "Route"), word tokens floating at different depths, a receding grid and dust.
 * Visual grammar borrowed from the intro film's "Dark Tech Keynote" engine: near-black ground, thin grid lines, one accent.
 */
const sections = ["lp-top", "lp-features", "lp-how", "lp-privacy", "pricing", "lp-final"];
type Pose = { x: number; y: number; s: number; ry: number; rx: number; e: number; g: number };
const poses: Pose[] = [
  { x: .545, y: .44, s: .62, ry: -.55, rx: .12, e: 0, g: .9 },
  { x: .88, y: .24, s: .42, ry: .7, rx: .1, e: 0, g: .5 },
  { x: .9, y: .2, s: .42, ry: .3, rx: .05, e: 1, g: .8 },
  { x: .9, y: .5, s: .5, ry: 2.2, rx: -.1, e: 0, g: .5 },
  { x: .07, y: .3, s: .35, ry: 3.6, rx: .1, e: 0, g: .4 },
  { x: .84, y: .5, s: .5, ry: Math.PI * 2, rx: .08, e: 0, g: 1 },
];
const words = ["Ask", "Plan", "0 tokens", "CGPA", "Code", "Research", "Viva", "Decks", "75%", "∫ x²", "Flashcards", "Sources", "Esc to stop", "Sync"];
const ss = (t: number) => t * t * (3 - 2 * t);

type Part = { mesh: Mesh; base: [number, number, number]; away: [number, number, number]; node?: number };

function pillTexture(text: string, dark: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 320; canvas.height = 112;
  const draw = (isDark: boolean) => {
    const g = canvas.getContext("2d")!;
    g.clearRect(0, 0, 320, 112);
    g.beginPath(); g.roundRect(6, 6, 308, 100, 50);
    g.fillStyle = isDark ? "rgba(20,22,32,.88)" : "rgba(255,255,255,.92)"; g.fill();
    g.lineWidth = 3; g.strokeStyle = "rgba(139,124,255,.75)"; g.stroke();
    g.font = "600 40px Inter, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = isDark ? "#ecebf1" : "#1d1c24"; g.fillText(text, 160, 58);
  };
  draw(dark);
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
  return { texture, redraw: (isDark: boolean) => { draw(isDark); texture.needsUpdate = true; } };
}

export function Stage3D() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: WebGLRenderer;
    try { renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }); } catch { return; }
    const still = prefersStillness();
    const isDark = () => document.documentElement.dataset.theme !== "light";
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.domElement.setAttribute("aria-hidden", "true");
    el.append(renderer.domElement);

    const scene = new Scene();
    scene.fog = new Fog(0x0a0b0f, 14, 34);
    const camera = new PerspectiveCamera(32, 1, .1, 80);
    camera.position.set(0, 1.1, 12); camera.lookAt(0, 0, 0);
    const pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
    const key = new DirectionalLight(0xffffff, 1.4); key.position.set(3, 6, 7); scene.add(key);
    const rimCool = new PointLight(0x3fbfff, 90, 30, 2); rimCool.position.set(6, 3, 5); scene.add(rimCool);
    const rimViolet = new PointLight(0x8b7cff, 110, 30, 2); rimViolet.position.set(-6, -2, 4); scene.add(rimViolet);

    /* The K: a stem, two arms and three nodes, each its own mesh so it can come apart. */
    const k = new Group(); scene.add(k);
    const body = new MeshPhysicalMaterial({ color: 0x7a6cff, metalness: .35, roughness: .16, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 1.3 });
    const nodeMat = () => new MeshPhysicalMaterial({ color: 0xffffff, emissive: 0x8b7cff, emissiveIntensity: .8, roughness: .2, clearcoat: 1, envMapIntensity: 1.1 });
    const parts: Part[] = [];
    const r = .26;
    const capsule = (from: [number, number], to: [number, number], away: [number, number, number]) => {
      const dx = to[0] - from[0], dy = to[1] - from[1], len = Math.hypot(dx, dy);
      const mesh = new Mesh(new CapsuleGeometry(r, Math.max(.01, len - r * 2), 12, 28), body);
      mesh.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
      const base: [number, number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0];
      mesh.position.set(...base); k.add(mesh); parts.push({ mesh, base, away });
    };
    capsule([-1.08, 1.75], [-1.08, -1.75], [-3.6, 0, .6]);
    capsule([-1.08, .08], [.83, 1.42], [0, 2.1, 1.2]);
    capsule([-1.08, -.08], [.83, -1.42], [0, -2.1, 1.2]);
    const ball = (x: number, y: number, radius: number, away: [number, number, number], node?: number) => {
      const mesh = new Mesh(new SphereGeometry(radius, 32, 24), nodeMat());
      mesh.position.set(x, y, 0); k.add(mesh); parts.push({ mesh, base: [x, y, 0], away, node });
    };
    ball(1.2, 1.7, .34, [3.8, 2.1, 0], 0);
    ball(1.2, -1.7, .34, [3.8, -2.1, 0], 1);
    ball(-1.08, 0, .22, [-3.6, 0, .6], 2);
    (parts[parts.length - 1].mesh.material as MeshPhysicalMaterial).color = new Color(0x3fbfff);

    const glowCanvas = document.createElement("canvas"); glowCanvas.width = glowCanvas.height = 256;
    const gg = glowCanvas.getContext("2d")!; const grad = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, "rgba(139,124,255,.75)"); grad.addColorStop(.45, "rgba(80,150,255,.22)"); grad.addColorStop(1, "rgba(80,150,255,0)");
    gg.fillStyle = grad; gg.fillRect(0, 0, 256, 256);
    const glow = new Sprite(new SpriteMaterial({ map: new CanvasTexture(glowCanvas), blending: AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.set(9, 9, 1); glow.position.z = -1.4; k.add(glow);

    /* Word tokens at different depths. */
    const tokens = words.map((word, i) => {
      const pill = pillTexture(word, isDark());
      const mesh = new Mesh(new PlaneGeometry(1.1, .385), new MeshBasicMaterial({ map: pill.texture, transparent: true, opacity: .5, depthWrite: false }));
      const z = -7 + (i % 5) * 2.4;
      const t = { mesh, pill, x: ((i * 7919) % 100) / 100 * 16 - 8, y: ((i * 4217) % 100) / 100 * 14 - 7, z, f: .12 + (z + 7) / 10 * .5, spin: .15 + (i % 4) * .06, phase: i * 1.3 };
      scene.add(mesh); return t;
    });

    const grid = new GridHelper(90, 90, 0x8b7cff, 0x8b7cff);
    grid.position.y = -4.4;
    (grid.material as Material).transparent = true; (grid.material as Material).opacity = .16; scene.add(grid);

    const dustCount = 360, dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) { dustPos[i * 3] = (Math.random() - .5) * 26; dustPos[i * 3 + 1] = (Math.random() - .5) * 16; dustPos[i * 3 + 2] = -8 + Math.random() * 12; }
    const dustGeo = new BufferGeometry(); dustGeo.setAttribute("position", new Float32BufferAttribute(dustPos, 3));
    const dust = new Points(dustGeo, new PointsMaterial({ color: 0xb3a6ff, size: .05, transparent: true, opacity: .55, depthWrite: false, blending: AdditiveBlending }));
    scene.add(dust);

    const applyTheme = () => {
      const dark = isDark();
      scene.fog = new Fog(dark ? 0x0a0b0f : 0xfaf8f5, 14, 34);
      tokens.forEach(t => t.pill.redraw(dark));
      (grid.material as Material).opacity = dark ? .16 : .22;
      (dust.material as PointsMaterial).blending = dark ? AdditiveBlending : 0;
      (dust.material as PointsMaterial).opacity = dark ? .55 : .35;
      (dust.material as PointsMaterial).color = new Color(dark ? 0xb3a6ff : 0x5b4bd6);
      glow.material.blending = dark ? AdditiveBlending : 0;
      glow.material.opacity = dark ? 1 : .18;
      glow.material.needsUpdate = true; (dust.material as PointsMaterial).needsUpdate = true;
    };
    applyTheme();
    const themeWatch = new MutationObserver(() => { applyTheme(); if (still) draw(0); });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    let width = 1, height = 1, visH = 1, visW = 1;
    const resize = () => {
      width = window.innerWidth; height = window.innerHeight;
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%";
      camera.aspect = width / height; camera.updateProjectionMatrix();
      visH = 2 * Math.tan(MathUtils.degToRad(camera.fov / 2)) * camera.position.z; visW = visH * camera.aspect;
    };
    resize();

    const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    const onMove = (event: PointerEvent) => { pointer.x = event.clientX / width - .5; pointer.y = event.clientY / height - .5; };
    const cur: Pose = { ...poses[0] };
    let scrollY = window.scrollY;

    /** Where we are in the page: the chapter number plus how far through it (0..1). */
    const chapter = () => {
      let index = 0, frac = 0;
      sections.forEach((id, i) => {
        const section = document.getElementById(id);
        if (!section) return;
        const box = section.getBoundingClientRect();
        if (box.top <= height * .55) { index = i; frac = Math.min(1, Math.max(0, (height * .55 - box.top) / Math.max(1, box.height))); }
      });
      if (window.scrollY + height >= document.documentElement.scrollHeight - 6) return { index: sections.length - 1, frac: 1 };
      return { index, frac };
    };
    const target = (): Pose => {
      const { index, frac } = chapter();
      const a = poses[index], b = poses[Math.min(index + 1, poses.length - 1)], t = ss(Math.min(1, Math.max(0, (frac - .35) / .65)));
      const mix = (key: keyof Pose) => a[key] + (b[key] - a[key]) * t;
      const out: Pose = { x: mix("x"), y: mix("y"), s: mix("s"), ry: mix("ry"), rx: mix("rx"), e: mix("e"), g: mix("g") };
      if (width < 760) { out.x = .82; out.y = .13 + (out.y - .13) * .1; out.s *= .5; out.e = 0; }
      return out;
    };

    let last = 0;
    const draw = (time: number) => {
      const goal = still ? poses[0] : target();
      const dt = Math.min(.25, Math.max(.001, time - last)); last = time;
      const k1 = still ? 1 : 1 - Math.exp(-dt * 4.5);
      (Object.keys(cur) as (keyof Pose)[]).forEach(key => { cur[key] += (goal[key] - cur[key]) * k1; });
      const kp = 1 - Math.exp(-dt * 4); pointer.sx += (pointer.x - pointer.sx) * kp; pointer.sy += (pointer.y - pointer.sy) * kp;
      const spin = still ? 0 : Math.sin(time * .5) * .18;
      k.position.set((cur.x - .5) * visW, (.5 - cur.y) * visH, 0);
      k.scale.setScalar(cur.s * (visH / 6.88));
      k.rotation.set(cur.rx + pointer.sy * .35, cur.ry + spin + pointer.sx * .5, 0);
      parts.forEach((part, i) => {
        part.mesh.position.set(part.base[0] + part.away[0] * cur.e, part.base[1] + part.away[1] * cur.e, part.base[2] + part.away[2] * cur.e);
        if (part.node !== undefined) {
          const pulse = cur.e > .4 ? .6 + .9 * Math.max(0, Math.sin(time * 2.2 - part.node * 1.4)) : .8;
          (part.mesh.material as MeshPhysicalMaterial).emissiveIntensity = pulse;
        }
        if (!part.node && part.node !== 0) part.mesh.rotation.y = cur.e * Math.sin(time * .8 + i) * .5;
      });
      glow.material.opacity = (isDark() ? 1 : .18) * cur.g;

      const pxToWorld = visH / height;
      tokens.forEach(t => {
        const range = visH + 3;
        const raw = t.y + scrollY * pxToWorld * t.f * (still ? 0 : 1) + Math.sin(time * .5 + t.phase) * .12;
        const y = ((raw + visH / 2 + 1.5) % range + range) % range - visH / 2 - 1.5;
        t.mesh.position.set(t.x * (visW / 16) + pointer.sx * (t.z + 9) * .08, y, t.z);
        t.mesh.rotation.set(pointer.sy * .4 + Math.sin(time * t.spin + t.phase) * .12, pointer.sx * .6 + Math.cos(time * t.spin + t.phase) * .25, 0);
      });
      grid.position.z = ((scrollY * .012) % 1 + 1) % 1;
      dust.position.y = (scrollY * pxToWorld * .1) % 4;
      dust.rotation.y = time * .02;
      camera.position.x = pointer.sx * .6; camera.position.y = 1.1 - pointer.sy * .4; camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    };

    let frame = 0;
    const loop = (ms: number) => { if (!document.hidden) draw(ms / 1000); frame = requestAnimationFrame(loop); };
    const onScroll = () => { scrollY = window.scrollY; };
    if (still) draw(0); else { frame = requestAnimationFrame(loop); window.addEventListener("pointermove", onMove, { passive: true }); window.addEventListener("scroll", onScroll, { passive: true }); }
    const onResize = () => { resize(); if (still) draw(0); };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(frame); themeWatch.disconnect();
      window.removeEventListener("pointermove", onMove); window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onResize);
      scene.traverse(object => {
        const mesh = object as Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as Material | Material[] | undefined;
        (Array.isArray(material) ? material : material ? [material] : []).forEach(item => { (item as MeshBasicMaterial).map?.dispose(); item.dispose(); });
      });
      pmrem.dispose(); renderer.dispose(); renderer.domElement.remove();
    };
  }, []);

  return <div className="lp-stage" ref={host} aria-hidden="true" />;
}
