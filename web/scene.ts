import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const HEIGHT = 1.75;

export function createStage(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps the texture's own colours (ACES greyed the shirt and skin)
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  // Soft studio reflections: gives skin, hair and glasses real specular instead of flat light.
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();
  // Soft, even studio light: a bright wrap-around fill and a gentle key, so he reads clearly at buddy size.
  scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x8a7f78, 1.3));
  const light = (color: number, intensity: number, x: number, y: number, z: number) => {
    const l = new THREE.DirectionalLight(color, intensity);
    l.position.set(x, y, z);
    scene.add(l);
  };
  light(0xfff4e8, 1.6, 1.5, 3, 2.5);   // key
  light(0xe2ebff, 0.8, -2, 1.5, 1.5);  // fill
  light(0xffffff, 0.9, 0, 2.5, -3);    // rim (lower: it burned streaks into the hair)

  scene.add(contactShadow());

  // Full body, small in the frame: head to feet with room for the bubble and the mini clones.
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  camera.position.set(0, 1.05, 5.4);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.98, 0);
  controls.update();

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas);   // the island grows and shrinks his face
  resize();

  return { renderer, scene, camera, controls };
}

function contactShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.45)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.9),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.002;
  return plane;
}

export async function loadCharacter(url: string) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = gltf.scene;
  normalise(root);
  return { root, clips: gltf.animations };
}

// Box3.setFromObject reads un-skinned geometry (tiny for this model), so measure skinned vertices.
function normalise(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.skeleton.update();
    const count = mesh.geometry.attributes.position.count;
    const step = Math.max(1, Math.floor(count / 4000));
    for (let i = 0; i < count; i += step) {
      v.fromBufferAttribute(mesh.geometry.attributes.position, i);
      mesh.applyBoneTransform(i, v);
      box.expandByPoint(v.applyMatrix4(mesh.matrixWorld));
    }
  });
  const size = box.getSize(new THREE.Vector3());
  const s = HEIGHT / size.y;
  const c = box.getCenter(new THREE.Vector3());
  root.scale.multiplyScalar(s);
  root.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  root.traverse((o) => { o.frustumCulled = false; });
}
