import * as THREE from "three";
import type { CelestialSnapshot } from "./celestialModel";
import { moonRadiusDeg } from "./moonAppearance";

/** A depth-tested sky label, independent of the ground-target HUD and sky graphics. */
export class MoonHud {
  private readonly canvas = document.createElement("canvas");
  private readonly texture: THREE.CanvasTexture;
  readonly sprite: THREE.Sprite;
  private text = "";
  private side = 1;
  private readonly direction = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly projected = new THREE.Vector3();
  private readonly depthUniforms = {
    moonSceneDepth: { value: null as THREE.Texture | null },
    moonDepthMask: { value: 0 },
    moonViewport: { value: new THREE.Vector2(1, 1) },
  };

  constructor(scene: THREE.Scene) {
    this.canvas.width = 600;
    this.canvas.height = 84;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({
      map: this.texture, transparent: true, depthTest: true, depthWrite: false, toneMapped: false,
    });
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.depthUniforms);
      shader.fragmentShader = `
        uniform sampler2D moonSceneDepth;
        uniform float moonDepthMask;
        uniform vec2 moonViewport;
      ` + shader.fragmentShader.replace("#include <clipping_planes_fragment>", `
        #include <clipping_planes_fragment>
        if (moonDepthMask > 0.5 &&
          texture2D(moonSceneDepth, gl_FragCoord.xy / moonViewport).x < 0.999999) discard;
      `);
    };
    material.customProgramCacheKey = () => "moon-hud-depth-mask";
    this.sprite = new THREE.Sprite(material);
    this.sprite.name = "moon-phase-hud";
    this.sprite.visible = false;
    this.sprite.renderOrder = 5;
    this.sprite.frustumCulled = false;
    scene.add(this.sprite);
  }

  update(camera: THREE.PerspectiveCamera, snapshot: CelestialSnapshot | null,
    size: number, enabled: boolean, viewportHeight: number): void {
    this.sprite.visible = false;
    if (!enabled || !snapshot) return;
    const radius = moonRadiusDeg(snapshot.moon.radiusDeg, size);
    if (snapshot.moon.altDeg < -radius) return;
    const text = `Moon · ${snapshot.moon.phaseName} · ${snapshot.moon.illumination}% illuminated`;
    if (text !== this.text) {
      this.text = text;
      const ctx = this.canvas.getContext("2d");
      if (!ctx) throw new Error("Could not create the Moon HUD label.");
      ctx.clearRect(0, 0, 600, 84);
      ctx.fillStyle = "rgba(5,20,29,0.86)";
      ctx.beginPath(); ctx.roundRect(1, 1, 598, 82, 14); ctx.fill();
      ctx.strokeStyle = "rgba(214,226,222,0.8)"; ctx.stroke();
      ctx.font = "600 24px system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "#f4f5e9";
      ctx.fillText(text, 300, 43, 574);
      this.texture.needsUpdate = true;
      this.sprite.userData.label = text;
    }
    const distance = camera.far * 0.88;
    this.direction.set(...snapshot.moon.direction);
    this.sprite.position.copy(camera.position).addScaledVector(this.direction, distance);
    camera.updateMatrixWorld();
    this.projected.copy(this.sprite.position).project(camera);
    if (this.projected.z < -1 || this.projected.z > 1 ||
      Math.abs(this.projected.x) > 1 || Math.abs(this.projected.y) > 1) return;
    // Fixed readable CSS-pixel text; only the gap follows the artistic Moon radius.
    const worldPixel = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
      / Math.max(1, viewportHeight);
    const viewportWidth = Math.max(1, viewportHeight * camera.aspect);
    const labelWidth = Math.min(270, viewportWidth - 24);
    const width = labelWidth * worldPixel, height = 38 * worldPixel;
    this.right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    this.up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    // Hysteresis avoids a left/right flip from tiny floating-point drift at screen center.
    if (this.projected.x > 0.15) this.side = -1;
    else if (this.projected.x < -0.15) this.side = 1;
    const radiusPixels = distance * Math.tan(THREE.MathUtils.degToRad(radius)) / worldPixel;
    const cx = (this.projected.x + 1) * viewportWidth / 2;
    const cy = (1 - this.projected.y) * viewportHeight / 2;
    let labelX = cx + this.side * (radiusPixels + 12 + labelWidth / 2), labelY = cy;
    if (labelX < labelWidth / 2 + 8 || labelX > viewportWidth - labelWidth / 2 - 8) {
      labelX = Math.max(labelWidth / 2 + 8, Math.min(viewportWidth - labelWidth / 2 - 8, cx));
      labelY = cy + radiusPixels + 12 + 19;
      if (labelY > viewportHeight - 27) labelY = cy - radiusPixels - 12 - 19;
    }
    this.sprite.position.addScaledVector(this.right, (labelX - cx) * worldPixel)
      .addScaledVector(this.up, -(labelY - cy) * worldPixel);
    this.sprite.scale.set(width, height, 1);
    this.sprite.visible = true;
  }

  /** The sharp HUD overlay has no world depth buffer; supply the scene's depth explicitly. */
  setOverlayDepth(depth: THREE.Texture | null, width = 1, height = 1): void {
    this.depthUniforms.moonSceneDepth.value = depth;
    this.depthUniforms.moonDepthMask.value = depth ? 1 : 0;
    this.depthUniforms.moonViewport.value.set(width, height);
  }
  dispose(): void {
    this.sprite.removeFromParent();
    this.sprite.material.dispose();
    this.texture.dispose();
  }
}
