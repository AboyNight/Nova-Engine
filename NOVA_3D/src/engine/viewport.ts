import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';

export interface PickResult {
  object: THREE.Object3D;
  point: THREE.Vector3;
  faceIndex: number;
  distance: number;
}

export interface ViewportCallbacks {
  onSelectRequest: (picked: PickResult | null, additive: boolean) => void;
  onSculptDown: (picked: PickResult, event: PointerEvent) => void;
  onSculptMove: (picked: PickResult | null, event: PointerEvent) => void;
  onSculptUp: () => void;
  onExtrudeDown: (picked: PickResult) => void;
  onExtrudeMove: (picked: PickResult | null, event: PointerEvent) => void;
  onExtrudeUp: () => void;
  onTransformChanged: () => void;
  onBackgroundClick: () => void;
}

export type ShadingMode = 'solid' | 'wireframe' | 'material';

export class Viewport {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  orbit: OrbitControls;
  transformControls: TransformControls;
  grid: THREE.GridHelper;
  axes: THREE.Group;
  contentRoot: THREE.Group;
  helperRoot: THREE.Group;

  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2();
  private container: HTMLElement;
  private cb: ViewportCallbacks;
  private frameId = 0;
  private clock = new THREE.Clock();
  private renderListeners = new Set<(dt: number) => void>();
  private sculpting = false;
  private extruding = false;
  private mouseButtonsSculpt: { LEFT: THREE.MOUSE; MIDDLE: THREE.MOUSE; RIGHT: THREE.MOUSE };
  performanceMode = false;

  constructor(container: HTMLElement, cb: ViewportCallbacks) {
    this.container = container;
    this.cb = cb;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = false;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1a1d22');

    this.camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.01, 100);
    this.camera.position.set(2.4, 1.8, 3);

    const hemi = new THREE.HemisphereLight('#dfe8ff', '#3a3226', 0.9);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight('#ffffff', 1.6);
    key.position.set(3, 6, 4);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight('#8899bb', 0.5);
    fill.position.set(-4, 2, -3);
    this.scene.add(fill);

    this.grid = new THREE.GridHelper(10, 20, 0x3d434d, 0x2a2e35);
    (this.grid.material as THREE.Material).transparent = true;
    (this.grid.material as THREE.Material).opacity = 0.55;
    this.scene.add(this.grid);

    this.axes = new THREE.Group();
    const axisMat = (c: number) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.8 });
    const mk = (a: THREE.Vector3, b: THREE.Vector3, c: number) => {
      const g = new THREE.BufferGeometry().setFromPoints([a, b]);
      return new THREE.Line(g, axisMat(c));
    };
    this.axes.add(mk(new THREE.Vector3(-0.8, 0, 0), new THREE.Vector3(0.8, 0, 0), 0xd9584a));
    this.axes.add(mk(new THREE.Vector3(0, 0, -0.8), new THREE.Vector3(0, 0, 0.8), 0x4a90d9));
    this.axes.add(mk(new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(0, 0.8, 0), 0x54b06a));
    this.scene.add(this.axes);

    this.contentRoot = new THREE.Group();
    this.scene.add(this.contentRoot);
    this.helperRoot = new THREE.Group();
    this.scene.add(this.helperRoot);

    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.12;
    this.orbit.target.set(0, 0.8, 0);
    this.mouseButtonsSculpt = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };

    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setSize(0.8);
    const tcAny = this.transformControls as unknown as { getHelper?: () => THREE.Object3D };
    const tcHelper: THREE.Object3D = tcAny.getHelper ? tcAny.getHelper() : (this.transformControls as unknown as THREE.Object3D);
    this.scene.add(tcHelper);
    this.transformControls.addEventListener('dragging-changed', (e) => {
      this.orbit.enabled = !(e as unknown as { value: boolean }).value;
      if (!(e as unknown as { value: boolean }).value) this.cb.onTransformChanged();
    });
    this.transformControls.addEventListener('objectChange', () => this.cb.onTransformChanged());

    this.bindPointerEvents();

    const resizeObserver = new ResizeObserver(() => this.resize());
    resizeObserver.observe(container);

    this.animate();
  }

  private bindPointerEvents(): void {
    const el = this.renderer.domElement;
    let downPos: { x: number; y: number } | null = null;
    let downButton = -1;

    el.addEventListener('pointerdown', (e) => {
      downPos = { x: e.clientX, y: e.clientY };
      downButton = e.button;
      if (this.transformControls.dragging) return;
      if (e.button !== 0) return;

      const pick = this.pickAt(e.clientX, e.clientY);
      const mode = this.currentInteraction;
      if (mode === 'sculpt' || mode === 'paint') {
        if (pick) {
          this.sculpting = true;
          this.orbit.enabled = false;
          this.cb.onSculptDown(pick, e);
        }
      } else if (mode === 'extrude') {
        if (pick) {
          this.extruding = true;
          this.orbit.enabled = false;
          this.cb.onExtrudeDown(pick);
        }
      } else {
        this.cb.onSelectRequest(pick, e.ctrlKey || e.metaKey || e.shiftKey);
      }
    });

    el.addEventListener('pointermove', (e) => {
      this.updatePointerNDC(e);
      if (this.sculpting) {
        const pick = this.pickAt(e.clientX, e.clientY);
        this.cb.onSculptMove(pick, e);
      } else if (this.extruding) {
        const pick = this.pickAt(e.clientX, e.clientY);
        this.cb.onExtrudeMove(pick, e);
      }
    });

    const up = () => {
      if (this.sculpting) {
        this.sculpting = false;
        this.orbit.enabled = true;
        this.cb.onSculptUp();
      }
      if (this.extruding) {
        this.extruding = false;
        this.orbit.enabled = true;
        this.cb.onExtrudeUp();
      }
    };
    window.addEventListener('pointerup', up);
    void downPos; void downButton;
  }

  currentInteraction: 'select' | 'sculpt' | 'extrude' | 'paint' = 'select';

  setInteraction(mode: 'select' | 'sculpt' | 'extrude' | 'paint'): void {
    this.currentInteraction = mode;
    if (mode === 'sculpt' || mode === 'paint') {
      this.orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE } as never;
      this.orbit.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE } as never;
    } else {
      this.orbit.mouseButtons = { ...this.mouseButtonsSculpt } as never;
      this.orbit.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE } as never;
    }
  }

  private updatePointerNDC(e: { clientX: number; clientY: number }): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  pickAt(clientX: number, clientY: number, objects?: THREE.Object3D[]): PickResult | null {
    this.updatePointerNDC({ clientX, clientY });
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const targets = objects || this.contentRoot.children;
    const first = this.raycaster.intersectObjects(targets, true)[0];
    if (!first) return null;
    return {
      object: first.object,
      point: first.point.clone(),
      faceIndex: first.faceIndex ?? -1,
      distance: first.distance
    };
  }

  raycastPoint(clientX: number, clientY: number): THREE.Vector3 | null {
    const p = this.pickAt(clientX, clientY);
    return p ? p.point : null;
  }

  screenDirectionOfNormal(worldNormal: THREE.Vector3, origin: THREE.Vector3): THREE.Vector2 {
    const a = origin.clone().project(this.camera);
    const b = origin.clone().add(worldNormal.clone().multiplyScalar(0.3)).project(this.camera);
    return new THREE.Vector2(b.x - a.x, b.y - a.y).normalize();
  }

  ndcFromClient(clientX: number, clientY: number): THREE.Vector2 {
    this.updatePointerNDC({ clientX, clientY });
    return this.pointerNDC.clone();
  }

  attachTransform(obj: THREE.Object3D | null, mode: 'translate' | 'rotate' | 'scale'): void {
    if (!obj) {
      this.transformControls.detach();
      return;
    }
    this.transformControls.attach(obj);
    this.transformControls.setMode(mode);
  }

  detachTransform(): void {
    this.transformControls.detach();
  }

  setTransformMode(mode: 'translate' | 'rotate' | 'scale'): void {
    this.transformControls.setMode(mode);
  }

  setTransformVisible(v: boolean): void {
    this.transformControls.enabled = v;
    (this.transformControls as unknown as { visible?: boolean; helper?: THREE.Object3D }).visible = v;
    const helper = (this.transformControls as unknown as { getHelper?: () => THREE.Object3D }).getHelper?.();
    if (helper) helper.visible = v;
  }

  focusOn(box: THREE.Box3 | null): void {
    if (!box || box.isEmpty()) {
      this.orbit.target.set(0, 0.8, 0);
      this.camera.position.set(2.4, 1.8, 3);
      this.orbit.update();
      return;
    }
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const dist = maxDim * 1.9 + 0.5;
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.orbit.target).normalize();
    if (dir.lengthSq() < 0.01) dir.set(0.6, 0.5, 0.8).normalize();
    this.orbit.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.orbit.update();
  }

  setView(view: 'front' | 'back' | 'left' | 'right' | 'top' | 'perspective'): void {
    const target = this.orbit.target.clone();
    const d = this.camera.position.distanceTo(target) || 4;
    const views: Record<string, THREE.Vector3> = {
      front: new THREE.Vector3(0, 0, 1),
      back: new THREE.Vector3(0, 0, -1),
      left: new THREE.Vector3(-1, 0, 0),
      right: new THREE.Vector3(1, 0, 0),
      top: new THREE.Vector3(0, 1, 0.001),
      perspective: new THREE.Vector3(0.6, 0.5, 0.8)
    };
    const dir = views[view].normalize();
    this.camera.position.copy(target).addScaledVector(dir, d);
    this.camera.lookAt(target);
    this.orbit.update();
  }

  setGridVisible(v: boolean): void { this.grid.visible = v; }
  setAxesVisible(v: boolean): void { this.axes.visible = v; }

  setShading(mode: ShadingMode): void {
    this.contentRoot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material && !m.userData.isHelper) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          const sm = mat as THREE.MeshStandardMaterial;
          if (sm.userData && sm.userData.baseWireframe) continue;
          if (mode === 'wireframe') {
            if (sm.userData.baseWireframeState === undefined) {
              sm.userData.baseWireframeState = sm.wireframe;
            }
            sm.wireframe = true;
          } else {
            if (sm.userData.baseWireframeState !== undefined) {
              sm.wireframe = sm.userData.baseWireframeState;
              delete sm.userData.baseWireframeState;
            }
          }
        }
      }
    });
  }

  setPerformanceMode(on: boolean): void {
    this.performanceMode = on;
    this.renderer.setPixelRatio(on ? 1 : Math.min(window.devicePixelRatio, 1.5));
  }

  onRender(cb: (dt: number) => void): () => void {
    this.renderListeners.add(cb);
    return () => this.renderListeners.delete(cb);
  }

  requestRender(): void {
    this.needsRender = true;
  }

  private needsRender = true;

  private animate = (): void => {
    this.frameId = requestAnimationFrame(this.animate);
    const dt = this.clock.getDelta();
    for (const cb of this.renderListeners) cb(dt);
    if (this.orbit.enableDamping) this.orbit.update();
    this.renderer.render(this.scene, this.camera);
    this.needsRender = false;
  };

  resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  dispose(): void {
    cancelAnimationFrame(this.frameId);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  screenshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }
}
