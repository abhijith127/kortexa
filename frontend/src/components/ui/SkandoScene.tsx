import { skandoActions, skandoClips } from "./skandoActions";
import { useEffect, useRef } from "react";
import {
  AmbientLight, AnimationMixer, DirectionalLight, LoopOnce, OrthographicCamera, Scene,
  WebGLRenderer, type AnimationAction, type Group,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

type Pose = "idle" | "thinking" | "success" | "listening";
const asset = `${import.meta.env.BASE_URL}mascots/skando.glb`;
let model: ReturnType<GLTFLoader["loadAsync"]> | undefined;

let hero: Promise<Awaited<ReturnType<GLTFLoader["loadAsync"]>> | null> | undefined;
/** Realistic Meshy-generated Skando for the intro finale; resolves null when the file isn't there. */
export function getHeroModel() {
  hero ??= new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}mascots/skando-hd.glb`).catch(() => null);
  return hero;
}

export function getModel() {
  model ??= new GLTFLoader().loadAsync(asset).catch(error => { model = undefined; throw error; });
  return model;
}

export default function SkandoScene({ state, intro }: { state: Pose; intro?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const host = element.parentElement;
    if (!host) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas: element, alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      return;
    }

    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 25);
    camera.position.set(4.2, 2.35, 10);
    camera.lookAt(0, 1.59, 0);
    scene.add(new AmbientLight(0xffeee7, 1.65));
    const light = (color: number, intensity: number, x: number, y: number, z: number) => {
      const source = new DirectionalLight(color, intensity);
      source.position.set(x, y, z);
      scene.add(source);
    };
    light(0xffe6cd, 2.45, -3, 6, 6);
    light(0x8b7cff, 2.2, -4, 2, -2);
    const accent = new DirectionalLight(0x5ec8ff, 2);
    accent.position.set(4, 3, -2);
    scene.add(accent);
    const tintColors = [0x5ec8ff, 0xb89aff, 0x64e8ac, 0xffbb72];
    let eyes: ReturnType<Group["getObjectByName"]>[] = [];
    let head: ReturnType<Group["getObjectByName"]>;
    let glasses: ReturnType<Group["getObjectByName"]>;
    let aviatorsOn = true;
    let preview: { name: string; until: number } | undefined;
    const actions = new Set<string>(Object.values(skandoActions));
    const perform = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (!actions.has(detail)) return;
      current = undefined;
      if (detail === "glasses") {
        aviatorsOn = !aviatorsOn;
        preview = { name: aviatorsOn ? "sunglasses-on" : "sunglasses-off", until: performance.now() + 1450 };
        if (still() && glasses) { applyGlasses(); drawStill?.(); }
      } else {
        preview = { name: detail, until: performance.now() + 2100 };
      }
    };

    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const companion = host.closest<HTMLElement>(".korti");
    const still = () => motion.matches || document.documentElement.classList.contains("reduce-motion");
    let frame = 0;
    let disposed = false;
    let previous = 0;
    let lastDraw = 0;
    let current: string | undefined;
    let reactUntil = 0;
    const react = (event: Event) => {
      if (/^(greeting|success|win|zero)$/.test((event as CustomEvent<string>).detail)) {
        reactUntil = performance.now() + 1450;
      }
    };
    let action: AnimationAction | undefined;
    let figure: Group | undefined;
    let mixer: AnimationMixer | undefined;
    let drawStill: (() => void) | undefined;

    function resize() {
      const { clientWidth: width, clientHeight: height } = host!;
      if (!width || !height) return;
      const aspect = width / height;
      const halfHeight = Math.max(1.69, .93 / aspect);
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.left = -halfHeight * aspect;
      camera.right = halfHeight * aspect;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(width, height, false);
      if (figure) renderer.render(scene, camera);
    }

    function sync() {
      cancelAnimationFrame(frame);
      frame = 0;
      previous = 0;
      if (!drawStill || document.hidden) return;
      if (still()) drawStill();
      else frame = requestAnimationFrame(draw);
    }

    function draw(time: number) {
      frame = requestAnimationFrame(draw);
      if (!mixer || !figure || time - lastDraw < 30) return;
      const pose = companion?.dataset.pose ?? "";
      const requested = stateRef.current;
      const live = skandoClips.get(pose);
      const scripted = intro || (preview && time < preview.until);
      const next = intro ? (current === "sunglasses-on" || (current === "sunglasses-off" && action?.paused) ? "sunglasses-on" : "sunglasses-off")
        : scripted && preview ? preview.name
        : requested === "listening" || companion?.hasAttribute("data-listening") ? "listening"
        : requested === "success" || time < reactUntil && !["greet-bow", "greet-spin"].includes(pose) ? "greeting"
        : requested === "thinking" ? "thinking"
        : live ?? (companion?.hasAttribute("data-seated") ? "sitting"
          : companion?.hasAttribute("data-walking") ? "walking" : "idle");
      if (current !== next) play(next);
      mixer.update(previous ? Math.min(.08, (time - previous) / 1000) : 0);
      if (!intro && !next.startsWith("sunglasses-")) applyGlasses();
      for (const eye of eyes) {
        if (eye) eye.scale.y = companion?.hasAttribute("data-blink") || next === "nap" ? .016 : .077;
      }
      if (head && !scripted) {
        const gaze = Number.parseFloat(companion?.style.getPropertyValue("--korti-neck-angle") ?? "") || 0;
        head.rotateY(gaze * Math.PI / 180 * .55);
      }
      figure.rotation.y = !scripted && companion?.hasAttribute("data-walking")
        ? (Number(companion.style.getPropertyValue("--korti-facing")) || 0) * .6 : 0;
      accent.color.setHex(tintColors[Number(companion?.dataset.tint) || 0] ?? tintColors[0]);
      accent.intensity = next === "thinking" || next === "scan" ? 2.4 + .7 * Math.sin(time / 255) : 2;
      renderer.render(scene, camera);
      previous = lastDraw = time;
    }

    function applyGlasses() {
      if (!glasses) return;
      glasses.visible = true;
      if (aviatorsOn) {
        glasses.position.set(0, .449, .485);
        glasses.rotation.set(0, 0, 0);
      } else {
        glasses.position.set(.34, -.23, .35);
        glasses.rotation.set(1.26, 0, -.49);
      }
    }

    const clips = new Map<string, AnimationAction>();
    function play(name: string) {
      const next = clips.get(name);
      if (!next) return;
      if (action !== next) action?.fadeOut(.16);
      next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
      if (["greeting", "spin", "bow", "land", "high-five", "stretch", "alert", "reach"].includes(name) || name.startsWith("sunglasses-")) {
        next.setLoop(LoopOnce, 1);
        next.clampWhenFinished = true;
      }
      if (action && action !== next) next.fadeIn(.16);
      next.play();
      host!.dataset.clip = name;
      current = name;
      action = next;
    }

    const layout = new ResizeObserver(resize);
    layout.observe(host);
    const preferences = new MutationObserver(sync);
    preferences.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    if (companion?.matches("button")) {
      window.addEventListener("korti:reaction", react);
      window.addEventListener("korti:perform", perform);
    }
    const lost = () => { delete host.dataset.modelReady; cancelAnimationFrame(frame); };
    element.addEventListener("webglcontextlost", lost);
    void getModel().then(gltf => {
      if (disposed) return;
      figure = gltf.scene.clone();
      scene.add(figure);
      head = figure.getObjectByName("Head");
      glasses = figure.getObjectByName("Aviators");
      figure.traverse(part => { if (/^Eye(?:_|$)/.test(part.name)) eyes.push(part); });
      mixer = new AnimationMixer(figure);
      for (const clip of gltf.animations) clips.set(clip.name, mixer.clipAction(clip));
      drawStill = () => {
        mixer?.stopAllAction();
        applyGlasses();
        delete host.dataset.clip;
        current = undefined;
        action = undefined;
        renderer.render(scene, camera);
      };
      resize();
      host.dataset.modelReady = "true";
      sync();
    }).catch(() => { /* Static artwork remains visible if the asset cannot load. */ });

    return () => {
      disposed = true;
      delete host.dataset.modelReady;
      delete host.dataset.clip;
      cancelAnimationFrame(frame);
      element.removeEventListener("webglcontextlost", lost);
      layout.disconnect();
      preferences.disconnect();
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("korti:reaction", react);
      window.removeEventListener("korti:perform", perform);
      if (mixer && figure) {
        mixer.stopAllAction();
        mixer.uncacheRoot(figure);
      }
      renderer.dispose();
    };
  }, [intro]);

  return <canvas ref={canvas} className="skando-canvas" />;
}
