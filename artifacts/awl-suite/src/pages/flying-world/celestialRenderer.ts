import * as THREE from "three";
import { cosmodialAssetUrl, type CosmodialPointStar } from "./cosmodialSky";
import type { CelestialSnapshot } from "./celestialModel";
import { CelestialReflections } from "./celestialReflections";
import { DEFAULT_MOON_SIZE, moonRadiusDeg, normalizeMoonSize } from "./moonAppearance";

const SKY_FRAGMENT = `
uniform vec3 zenithColor, horizonColor, belowZenithColor, belowHorizonColor, sunGlowColor, sunDirection;
uniform float sunGlowStrength, horizonAirglow, belowAirglow, mwVisibility, hasMilkyWay;
uniform mat3 enuToGal;
uniform sampler2D milkyWay;
varying vec3 vDirection;
void main() {
  vec3 dir = normalize(vDirection);
  vec3 enu = vec3(dir.x, dir.z, dir.y);
  float below = 1.0 - smoothstep(-0.1, 0.0, dir.y);
  float grad = pow(clamp(abs(dir.y), 0.0, 1.0), 0.55);
  vec3 sky = mix(mix(horizonColor, belowHorizonColor, below),
    mix(zenithColor, belowZenithColor, below), grad);
  sky += sunGlowColor * pow(max(dot(dir, sunDirection), 0.0), 8.0) * sunGlowStrength * (1.0 - below);
  sky += mix(horizonAirglow, belowAirglow, below) * vec3(0.03,0.05,0.04) * (1.0-grad);
  if (hasMilkyWay > 0.5) {
    vec3 gal = normalize(enuToGal * enu);
    vec2 uv = vec2(0.5 - atan(gal.y,gal.x)/6.28318530718,
      0.5 + atan(gal.z,length(gal.xy))/3.14159265359);
    sky += texture2D(milkyWay, uv).rgb * mix(mwVisibility,1.0,below);
  }
  gl_FragColor = vec4(clamp(sky,0.0,1.0),1.0);
  #include <colorspace_fragment>
}`;

// Adapted from Cosmodial's MIT body-sphere.js: reconstruct a sphere, light it,
// apply libration to its surface map, then add the foreground atmospheric veil.
const MOON_FRAGMENT = `
uniform sampler2D moonMap;
uniform float phaseAngle, northAngle, subLat, subLon, fade;
uniform vec2 limb;
uniform vec3 veil;
uniform vec4 lunarShadow;
varying vec2 vUv;
void main() {
  vec2 d = (vUv-0.5)*2.0;
  float r2 = dot(d,d);
  if(r2>1.0) discard;
  float zc = sqrt(max(0.0,1.0-r2));
  vec3 normal = vec3(d,zc);
  vec3 lightDirection = vec3(sin(phaseAngle)*limb,cos(phaseAngle));
  float lit = smoothstep(-0.2,0.2,dot(normal,lightDirection));
  float c=cos(northAngle), s=sin(northAngle);
  vec3 p = vec3(d.x*c-d.y*s,d.x*s+d.y*c,zc);
  float ca=cos(subLat), sa=sin(subLat);
  p=vec3(p.x,p.y*ca+p.z*sa,p.z*ca-p.y*sa);
  vec2 uv=vec2(0.5+(atan(p.x,p.z)+subLon)/6.28318530718,
    0.5-asin(clamp(p.y,-1.0,1.0))/3.14159265359);
  vec3 surface=texture2D(moonMap,uv).rgb;
  if(lunarShadow.w>0.0) {
    float du=distance(d,lunarShadow.xy);
    float pen=1.0-smoothstep(lunarShadow.z,lunarShadow.w,du);
    float umb=1.0-smoothstep(lunarShadow.z-0.08,lunarShadow.z+0.08,du);
    surface *= mix(mix(vec3(1),vec3(0.55,0.50,0.46),pen),vec3(0.30,0.10,0.05),umb);
  }
  float edge=1.0-smoothstep(0.98,1.0,sqrt(r2));
  // Straight alpha: do not multiply color by alpha a second time at the rim.
  gl_FragColor=vec4(surface*lit+veil,edge*fade);
  #include <colorspace_fragment>
}`;
const QUAD_VERTEX = `
varying vec2 vUv;
void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}
`;

export class CelestialRenderer {
  readonly group = new THREE.Group();
  readonly reflection: THREE.CanvasTexture;
  private readonly reflections = new CelestialReflections();
  private moonSize = DEFAULT_MOON_SIZE;
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly sun: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly moon: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly planets: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly milkyWay: THREE.Texture;
  private readonly moonMap: THREE.Texture;
  private snapshot: CelestialSnapshot | null = null;
  private disposed = false;
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.group.name = "astronomical-sky";
    this.group.visible = false;
    this.reflection = this.reflections.texture;
    const texture = (path: string) => new THREE.TextureLoader().load(cosmodialAssetUrl(path), tex => {
      if (this.disposed) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.needsUpdate = true;
      if (path === "data/moon-2k.webp") this.reflections.setMoonImage(tex.image);
      if (path.includes("milkyway")) this.dome.material.uniforms.hasMilkyWay.value = 1;
    }, undefined, error => console.error(`[Flying World] Could not load ${path}`, error));
    this.milkyWay = texture("data/milkyway-4k.webp");
    this.moonMap = texture("data/moon-2k.webp");
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.ShaderMaterial({
      uniforms: {
        zenithColor: { value: new THREE.Vector3() }, horizonColor: { value: new THREE.Vector3() },
        belowZenithColor: { value: new THREE.Vector3() }, belowHorizonColor: { value: new THREE.Vector3() },
        sunGlowColor: { value: new THREE.Vector3() }, sunDirection: { value: new THREE.Vector3() },
        sunGlowStrength: { value: 0 }, horizonAirglow: { value: 0 }, belowAirglow: { value: 0 },
        mwVisibility: { value: 0 }, hasMilkyWay: { value: 0 },
        enuToGal: { value: new THREE.Matrix3() }, milkyWay: { value: this.milkyWay },
      },
      vertexShader: `varying vec3 vDirection; void main(){vDirection=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false,
    }));
    this.dome.renderOrder = -9999;
    this.sun = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { alpha: { value: 1 }, corona: { value: 0 }, sunColor: { value: new THREE.Color("#ffd27f") } },
      vertexShader: QUAD_VERTEX,
      fragmentShader: `
        uniform float alpha,corona; uniform vec3 sunColor; varying vec2 vUv;
        void main(){
          float d=length(vUv-0.5)*2.0;
          float core=1.0/6.0;
          float glow=d<=core?1.0:pow(clamp(1.0-(d-core)/(1.0-core),0.0,1.0),9.0);
          float ring=exp(-pow((d-0.2)/0.07,2.0))*corona;
          float a=max(glow*alpha,ring);
          if(a<0.003) discard;
          gl_FragColor=vec4(sunColor*glow*alpha*2.0+vec3(ring),a);
          #include <colorspace_fragment>
        }`,
      transparent: true, blending: THREE.AdditiveBlending, premultipliedAlpha: true,
      depthWrite: false, toneMapped: false,
    }));
    this.sun.renderOrder = 1;
    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: {
        moonMap: { value: this.moonMap }, phaseAngle: { value: 0 }, northAngle: { value: 0 },
        subLat: { value: 0 }, subLon: { value: 0 }, fade: { value: 1 },
        limb: { value: new THREE.Vector2(0, 1) }, veil: { value: new THREE.Vector3() },
        lunarShadow: { value: new THREE.Vector4() },
      },
      vertexShader: QUAD_VERTEX, fragmentShader: MOON_FRAGMENT,
      transparent: true, depthWrite: false, toneMapped: false,
    }));
    this.moon.renderOrder = 3;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(15), 3));
    geometry.setAttribute("bodyColor", new THREE.BufferAttribute(new Float32Array(15), 3));
    geometry.setAttribute("brightness", new THREE.BufferAttribute(new Float32Array(5), 1));
    this.planets = new THREE.Points(geometry, new THREE.ShaderMaterial({
      uniforms: { dpr: { value: 1 } },
      vertexShader: `
        attribute vec3 bodyColor; attribute float brightness; uniform float dpr;
        varying vec3 vColor; varying float vAlpha;
        void main(){vColor=bodyColor;vAlpha=brightness;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
          gl_PointSize=min(64.0,24.0*dpr);}`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main(){float d=length(gl_PointCoord-0.5)*2.0;
          float a=pow(clamp(1.0-d,0.0,1.0),8.0)*vAlpha;
          if(a<0.003) discard; gl_FragColor=vec4(vColor*a,a);
          #include <colorspace_fragment>
        }`,
      transparent: true, blending: THREE.AdditiveBlending, premultipliedAlpha: true,
      depthWrite: false, toneMapped: false,
    }));
    this.planets.renderOrder = 2;
    this.group.add(this.dome, this.sun, this.moon, this.planets);
    this.group.traverse(object => { object.frustumCulled = false; });
    scene.add(this.group);
  }

  apply(snapshot: CelestialSnapshot) {
    this.snapshot = snapshot;
    const u = this.dome.material.uniforms, a = snapshot.atmosphere;
    for (const key of ["zenithColor", "horizonColor", "belowZenithColor", "belowHorizonColor", "sunGlowColor"] as const) {
      (u[key].value as THREE.Vector3).set(...a[key]);
    }
    for (const key of ["sunGlowStrength", "horizonAirglow", "belowAirglow", "mwVisibility"] as const) u[key].value = a[key];
    u.sunDirection.value.set(...snapshot.sun.direction);
    // Verified: upstream returns column-major; Matrix3.fromArray uses the same layout.
    u.enuToGal.value.fromArray(snapshot.enuToGal);
    const m = this.moon.material.uniforms;
    m.phaseAngle.value = THREE.MathUtils.degToRad(snapshot.moon.phaseAngleDeg);
    m.subLat.value = THREE.MathUtils.degToRad(snapshot.moon.libration.latDeg);
    m.subLon.value = THREE.MathUtils.degToRad(snapshot.moon.libration.lonDeg);
    m.veil.value.set(...snapshot.moon.veil);
    const p = this.planets.geometry;
    snapshot.planets.forEach((planet, i) => {
      p.attributes.position.setXYZ(i, ...planet.direction);
      this.color.set(planet.color);
      p.attributes.bodyColor.setXYZ(i, this.color.r, this.color.g, this.color.b);
      const alpha = planet.altDeg > 0
        ? (a.starDayFade + (1 - a.starDayFade) * (planet.name === "Venus" ? 0.08 : 0))
          * THREE.MathUtils.clamp(1 - (planet.magnitude + 4) / 14, 0.1, 1) * 1.8 : 0;
      p.attributes.brightness.setX(i, alpha);
    });
    Object.values(p.attributes).forEach(attribute => { attribute.needsUpdate = true; });
    this.updateReflection(snapshot);
  }

  update(camera: THREE.PerspectiveCamera, dpr: number) {
    const s = this.snapshot;
    if (!s || !this.group.visible) return;
    this.group.position.copy(camera.position);
    this.dome.scale.setScalar(camera.far * 0.94);
    this.planets.scale.setScalar(camera.far * 0.93);
    this.planets.material.uniforms.dpr.value = dpr;
    const place = (mesh: THREE.Mesh, direction: [number, number, number], radiusDeg: number, distance: number, scale: number) => {
      mesh.position.set(...direction).multiplyScalar(distance);
      // Face the observer along the body's own sightline, not a parallel camera plane.
      mesh.lookAt(camera.position);
      mesh.scale.setScalar(distance * Math.tan(THREE.MathUtils.degToRad(radiusDeg)) * 2 * scale);
    };
    this.group.updateMatrixWorld(true);
    const sunScale = 4 - 3 * Math.min(1, s.obscuration / 0.4);
    place(this.sun, s.sun.direction, s.sun.radiusDeg, camera.far * 0.91, sunScale * 6);
    this.sun.visible = s.sun.altDeg > -s.sun.radiusDeg;
    this.sun.material.uniforms.alpha.value = 1 - s.obscuration;
    this.sun.material.uniforms.corona.value = s.obscuration > 0.985 ? (s.obscuration - 0.985) / 0.015 * 0.85 : 0;
    const visibleMoonRadius = moonRadiusDeg(s.moon.radiusDeg, this.moonSize);
    place(this.moon, s.moon.direction, visibleMoonRadius, camera.far * 0.90, 1);
    this.moon.visible = s.moon.altDeg > -visibleMoonRadius;
    this.moon.updateMatrixWorld(true);
    this.right.setFromMatrixColumn(this.moon.matrixWorld, 0).normalize();
    this.up.setFromMatrixColumn(this.moon.matrixWorld, 1).normalize();
    this.direction.set(...s.moon.direction);
    const u = this.moon.material.uniforms;
    this.tangent.set(...s.sun.direction).addScaledVector(this.direction, -this.tangent.dot(this.direction));
    if (this.tangent.lengthSq() > 1e-10) {
      this.tangent.normalize();
      u.limb.value.set(this.tangent.dot(this.right), this.tangent.dot(this.up)).normalize();
    }
    this.tangent.set(...s.moon.poleDirection).addScaledVector(this.direction, -this.tangent.dot(this.direction)).normalize();
    u.northAngle.value = Math.atan2(this.tangent.dot(this.right), this.tangent.dot(this.up));
    if (s.moon.shadow) {
      this.tangent.set(...s.moon.shadow.direction).sub(this.direction);
      const radius = THREE.MathUtils.degToRad(s.moon.radiusDeg);
      u.lunarShadow.value.set(this.tangent.dot(this.right) / radius, this.tangent.dot(this.up) / radius,
        s.moon.shadow.umbraDeg / s.moon.radiusDeg, s.moon.shadow.penumbraDeg / s.moon.radiusDeg);
    } else u.lunarShadow.value.set(0, 0, 0, 0);
  }

  private updateReflection(snapshot: CelestialSnapshot) {
    this.reflections.apply(snapshot, this.moonSize);
  }

  setMoonSize(size: number): void {
    this.moonSize = normalizeMoonSize(size);
    if (this.snapshot) this.reflections.apply(this.snapshot, this.moonSize);
  }
  setReflectionStars(stars: CosmodialPointStar[]): void { this.reflections.setStars(stars); }
  setReflectionBrightness(brightness: number): void { this.reflections.setBrightness(brightness); }
  setReflectionStarsVisible(visible: boolean): void { this.reflections.setStarsVisible(visible); }
  getReflectionStats() { return this.reflections.getStats(); }
  getReflectionEnvironment(renderer: THREE.WebGLRenderer) { return this.reflections.getEnvironment(renderer); }

  dispose() {
    this.disposed = true;
    this.group.removeFromParent();
    for (const mesh of [this.dome, this.sun, this.moon, this.planets]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.milkyWay.dispose();
    this.moonMap.dispose();
    this.reflections.dispose();
  }
}
