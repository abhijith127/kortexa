import { useEffect, useRef } from "react";
import { ACESFilmicToneMapping, AmbientLight, AnimationMixer, Box3, DirectionalLight, Mesh, MeshStandardMaterial, NoToneMapping, PerspectiveCamera, PMREMGenerator, SRGBColorSpace, Scene, Vector3, WebGLRenderer, type Object3D } from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { getHeroModel, getModel } from "./SkandoScene";
import { elevationFrame, REVEAL_SECONDS, smooth } from "./skandoIntroTimeline";

export default function SkandoCinematicScene({ clock, still }: { clock: { current: number }; still: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas: element, alpha: true, antialias: true });
    } catch { return; }
    renderer.outputColorSpace = SRGBColorSpace;
    const scene = new Scene();
    const camera = new PerspectiveCamera(35, 1, .015, 80);
    const ambient = new AmbientLight(0xffdbc5, .045);
    const violet = new DirectionalLight(0x8b7cff, .23);
    const blue = new DirectionalLight(0x5ec8ff, .16);
    violet.position.set(-4, 3, -2);
    blue.position.set(4, 2, -1);
    scene.add(ambient, violet, blue);
    let stopped = false;
    let frame = 0;
    let render = () => {};
    const iris: MeshStandardMaterial[] = [];
    const resize = new ResizeObserver(() => {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
      renderer.setSize(element.clientWidth, element.clientHeight, false);
      camera.aspect = element.clientWidth / Math.max(1, element.clientHeight);
      camera.updateProjectionMatrix();
      render();
    });
    resize.observe(element);
    let environment: { dispose(): void } | undefined;
    void Promise.all([getModel(), getHeroModel()]).then(([asset, heroAsset]) => {
      if (stopped) return;
      const model = asset.scene.clone();
      scene.add(model);
      // Realistic finale: the Meshy model, fitted to the rigged model's footprint, takes over
      // as the camera pulls back out of the eye. Studio environment light gives PBR its sheen.
      let hero: Object3D | undefined;
      if (heroAsset) {
        hero = heroAsset.scene.clone();
        const fit = new Box3().setFromObject(model), own = new Box3().setFromObject(hero);
        const size = fit.getSize(new Vector3()), ownSize = own.getSize(new Vector3());
        const k = size.y / Math.max(ownSize.y, 1e-6);
        hero.scale.setScalar(k);
        const centre = own.getCenter(new Vector3()).multiplyScalar(k), target = fit.getCenter(new Vector3());
        hero.position.set(target.x - centre.x, fit.min.y - own.min.y * k, target.z - centre.z);
        hero.visible = false;
        scene.add(hero);
        const pmrem = new PMREMGenerator(renderer);
        const env = pmrem.fromScene(new RoomEnvironment(), .04).texture;
        pmrem.dispose();
        environment = env;
      }
      const mixer = new AnimationMixer(model);
      const removal = asset.animations.find(clip => clip.name === "sunglasses-off");
      const pose = removal && mixer.clipAction(removal).play();
      const eye = model.getObjectByName("Eye");
      model.traverse(object => {
        if (!(object instanceof Mesh) || !/^Eye(?:_|$)/.test(object.name) || !(object.material instanceof MeshStandardMaterial)) return;
        object.material = object.material.clone();
        object.material.emissive.setHex(iris.length ? 0x5ec8ff : 0x8b7cff);
        iris.push(object.material);
      });
      const target = new Vector3();
      const eyePoint = new Vector3();
      render = () => {
        const t = still ? 17.55 : clock.current;
        if (t >= 10 && t < 16) return;
        const elevation = elevationFrame(t - 4);
        const glasses = t < 4 ? 0 : t < 8 ? elevation.glasses : 1;
        if (pose && removal) {
          pose.time = glasses * (removal.duration - .001);
          mixer.update(0);
        }
        const heroScale = Math.max(1, .66 / camera.aspect);
        if (t < 4) {
          camera.position.set(1.2, 2.1, 17 - 2.8 * smooth((t - 2) / 2));
          target.set(0, 2.12, 0);
        } else if (t < 8) {
          camera.position.set(.78, .46 + .09 * elevation.approach, (6.1 - .32 * elevation.approach) * heroScale);
          target.set(.03, 2.08, 0);
        } else {
          model.updateMatrixWorld(true);
          eye?.getWorldPosition(eyePoint);
          if (!eye) eyePoint.set(-.2, 2.4, .52);
          const dive = t < 10 ? smooth((t - 8) / 2) : 1 - smooth((t - 16) / 1.65);
          camera.position.set(.78, .55, 5.78 * heroScale).lerp(new Vector3(eyePoint.x, eyePoint.y, eyePoint.z + .1), dive);
          target.set(.03, 2.08, 0).lerp(eyePoint, dive);
        }
        camera.lookAt(target);
        if (hero) {
          const finale = t >= 16;
          hero.visible = finale;
          model.visible = !finale;
          scene.environment = finale ? environment as never : null;
          renderer.toneMapping = finale ? ACESFilmicToneMapping : NoToneMapping;
        }
        const hit = t >= REVEAL_SECONDS ? Math.exp(-(t - REVEAL_SECONDS) * 2.8) : 0;
        ambient.intensity = t < 4 ? .045 : t < REVEAL_SECONDS ? .55 : 1.55 + .7 * hit;
        violet.intensity = t < REVEAL_SECONDS ? .23 : 2.2 + 3.9 * hit;
        blue.intensity = t < REVEAL_SECONDS ? .16 : 2 + 3.4 * hit;
        for (const material of iris) material.emissiveIntensity = t < REVEAL_SECONDS ? 0 : .45 + .9 * hit;
        renderer.render(scene, camera);
      };
      element.dataset.ready = "true";
      function draw() {
        render();
        if (!still) frame = requestAnimationFrame(draw);
      }
      draw();
    }).catch(() => { /* The transparent still remains available. */ });
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      delete element.dataset.ready;
      iris.forEach(material => material.dispose());
      environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, [clock, still]);
  return <canvas ref={canvas} className="skando-cinema-canvas" />;
}
