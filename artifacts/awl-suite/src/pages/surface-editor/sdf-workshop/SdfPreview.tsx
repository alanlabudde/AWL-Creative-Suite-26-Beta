import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { WorkshopMesh } from './types';
import { captureCanvasThumbnail } from './objectSetStore';

interface Props {
  mesh: WorkshopMesh | null;
  mode: 'solid' | 'cloud';
  nodes: { position: [number, number, number]; enabled: boolean; label: string }[];
  onNodeToggle: (index: number) => void;
  captureRef?: { current: () => string | undefined };
}

export default function SdfPreview({ mesh, mode, nodes, onNodeToggle, captureRef }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const world = useRef<{ scene: THREE.Scene; shape: THREE.Group; cage: THREE.Group } | null>(null);
  const toggleRef = useRef(onNodeToggle);
  toggleRef.current = onNodeToggle;
  const [error, setError] = useState('');
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setError('This browser could not create a WebGL preview. Try closing another 3D tab.');
      return;
    }
    renderer.setClearColor('#102e31');
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
    renderer.domElement.setAttribute('aria-label', 'Orbit the blended shape; tap cage nodes to enable or disable them');
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
    camera.position.set(0.4, 0.25, 4.7);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableRotate = true;
    controls.enablePan = false;
    controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    controls.touches.ONE = THREE.TOUCH.ROTATE;
    controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
    controls.enableDamping = true;
    controls.minDistance = 2;
    controls.maxDistance = 9;
    const shape = new THREE.Group(), cage = new THREE.Group();
    scene.add(shape, cage, new THREE.HemisphereLight('#dbfff7', '#455067', 2.3));
    const light = new THREE.DirectionalLight('#fff1c9', 3);
    light.position.set(2, 4, 3);
    scene.add(light);
    world.current = { scene, shape, cage };
    if (captureRef) captureRef.current = () => {
      renderer.render(scene, camera);
      return captureCanvasThumbnail(renderer.domElement);
    };
    const resize = new ResizeObserver(() => {
      const { width, height } = host.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    });
    resize.observe(host);
    const raycaster = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const pointerDown = (event: PointerEvent) => { down = { x: event.clientX, y: event.clientY }; };
    const pointerUp = (event: PointerEvent) => {
      if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 7) return;
      const rect = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(new THREE.Vector2(
        (event.clientX - rect.left) / rect.width * 2 - 1,
        -(event.clientY - rect.top) / rect.height * 2 + 1,
      ), camera);
      const hit = raycaster.intersectObjects(cage.children, false).find(hit => Number.isInteger(hit.object.userData.node));
      if (hit) toggleRef.current(hit.object.userData.node);
      down = null;
    };
    renderer.domElement.addEventListener('pointerdown', pointerDown);
    renderer.domElement.addEventListener('pointerup', pointerUp);
    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      if (!document.hidden) {
        controls.update();
        renderer.render(scene, camera);
      }
    };
    animate();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', pointerDown);
      renderer.domElement.removeEventListener('pointerup', pointerUp);
      scene.traverse(object => {
        const item = object as THREE.Mesh;
        item.geometry?.dispose();
        const materials = Array.isArray(item.material) ? item.material : item.material ? [item.material] : [];
        materials.forEach(material => {
          (material as THREE.PointsMaterial).map?.dispose();
          material.dispose();
        });
      });
      renderer.dispose();
      renderer.domElement.remove();
      world.current = null;
      if (captureRef) captureRef.current = () => undefined;
    };
  }, []);

  useEffect(() => {
    const group = world.current?.shape;
    if (!group) return;
    const geometry = new THREE.BufferGeometry();
    let drawable: THREE.Mesh | THREE.Points | null = null;
    let texture: THREE.CanvasTexture | null = null;
    if (mesh) {
      if (mode === 'solid') {
        geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
        geometry.computeVertexNormals();
        drawable = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
          color: '#86dac2', metalness: 0.18, roughness: 0.3, side: THREE.DoubleSide,
        }));
      } else {
        const stride = Math.max(1, Math.ceil(mesh.positions.length / 3 / 18000));
        const points: number[] = [];
        for (let i = 0; i < mesh.positions.length; i += stride * 3) {
          points.push(mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]);
        }
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
        const sprite = document.createElement('canvas');
        sprite.width = sprite.height = 32;
        const ctx = sprite.getContext('2d')!;
        const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
        gradient.addColorStop(0, 'rgba(200,255,235,1)');
        gradient.addColorStop(0.3, 'rgba(100,235,220,.5)');
        gradient.addColorStop(1, 'rgba(80,210,220,0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 32, 32);
        texture = new THREE.CanvasTexture(sprite);
        drawable = new THREE.Points(geometry, new THREE.PointsMaterial({
          color: '#95efd8', map: texture, size: 0.04,
          transparent: true, opacity: 0.65, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
      }
      group.add(drawable);
    }
    return () => {
      if (drawable) {
        group.remove(drawable);
        (drawable.material as THREE.Material).dispose();
      }
      geometry.dispose();
      texture?.dispose();
    };
  }, [mesh, mode]);

  useEffect(() => {
    const group = world.current?.cage;
    if (!group) return;
    const objects: THREE.Object3D[] = [];
    nodes.forEach((node, index) => {
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.066, 12, 8),
        new THREE.MeshBasicMaterial({ color: node.enabled ? '#f4b77d' : '#597177', transparent: true, opacity: node.enabled ? 1 : 0.45 }),
      );
      marker.position.fromArray(node.position).multiplyScalar(1.3);
      marker.userData.node = index;
      group.add(marker);
      objects.push(marker);
    });
    const lengths: number[] = [];
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      lengths.push(new THREE.Vector3(...nodes[i].position).distanceTo(new THREE.Vector3(...nodes[j].position)));
    }
    const shortest = Math.min(...lengths.filter(d => d > 1e-5));
    const segments: number[] = [];
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = new THREE.Vector3(...nodes[i].position), b = new THREE.Vector3(...nodes[j].position);
      if (a.distanceTo(b) <= shortest * 1.05) segments.push(...a.multiplyScalar(1.3).toArray(), ...b.multiplyScalar(1.3).toArray());
    }
    const lines = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(segments, 3)),
      new THREE.LineBasicMaterial({ color: '#759992', transparent: true, opacity: 0.45 }),
    );
    objects.push(lines);
    group.add(lines);
    return () => objects.forEach(object => {
      group.remove(object);
      const drawable = object as THREE.Mesh;
      drawable.geometry.dispose();
      (drawable.material as THREE.Material).dispose();
    });
  }, [nodes]);

  return <div ref={hostRef} data-sdf-preview style={{ width: '100%', height: '100%', position: 'relative', cursor: 'grab' }}>
    {error && <p role="alert" style={{ color: '#fff', padding: 12 }}>{error}</p>}
  </div>;
}
