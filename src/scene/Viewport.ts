import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  Fog,
  GridHelper,
  Group,
  HemisphereLight,
  Mesh,
  MathUtils,
  OrthographicCamera,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Sphere,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CameraSpec } from '../types';
import { materials, STYLE_BACKGROUND, type RenderStyle } from './materials';

export type Projection = 'perspective' | 'orthographic';

const D = Math.PI / 180;

/**
 * Renderer, cameras and the studio floor. The viewport owns everything about
 * *looking* at the scene — orbit/zoom, perspective vs orthographic (artists
 * usually want ortho for tracing), render style and PNG export.
 */
export class Viewport {
  readonly scene = new Scene();
  readonly root = new Group();
  readonly renderer: WebGLRenderer;
  readonly perspective: PerspectiveCamera;
  readonly orthographic: OrthographicCamera;

  controls!: OrbitControls;
  projection: Projection = 'perspective';

  private readonly canvas: HTMLCanvasElement;
  private readonly container: HTMLElement;
  private readonly grid: GridHelper;
  private readonly shadowPlane: Mesh;
  private readonly keyLight: DirectionalLight;
  private readonly fillLight: DirectionalLight;
  private needsRender = true;
  private disposed = false;

  showGrid = true;
  showShadow = true;
  lightAzimuth = -35;

  onChange?: () => void;

  constructor(canvas: HTMLCanvasElement, container: HTMLElement) {
    this.canvas = canvas;
    this.container = container;

    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;

    this.scene.background = new Color(STYLE_BACKGROUND.clay);
    this.scene.fog = new Fog(STYLE_BACKGROUND.clay, 14, 40);
    this.scene.add(this.root);

    const { clientWidth: w, clientHeight: h } = container;
    const aspect = Math.max(w / Math.max(h, 1), 0.01);
    this.perspective = new PerspectiveCamera(40, aspect, 0.05, 200);
    this.orthographic = new OrthographicCamera(-2, 2, 2, -2, -50, 200);

    this.scene.add(new HemisphereLight(0xdfe8ff, 0x30251c, 1.15));
    this.scene.add(new AmbientLight(0xffffff, 0.35));

    this.keyLight = new DirectionalLight(0xfff2e0, 2.1);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 24;
    this.keyLight.shadow.camera.left = -5;
    this.keyLight.shadow.camera.right = 5;
    this.keyLight.shadow.camera.top = 5;
    this.keyLight.shadow.camera.bottom = -5;
    this.keyLight.shadow.bias = -0.0012;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.fillLight = new DirectionalLight(0x9fc0ff, 0.55);
    this.scene.add(this.fillLight);

    this.grid = new GridHelper(24, 24, 0x3a4250, 0x232830);
    (this.grid.material as { opacity: number; transparent: boolean }).opacity = 0.5;
    (this.grid.material as { opacity: number; transparent: boolean }).transparent = true;
    this.scene.add(this.grid);

    this.shadowPlane = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ opacity: 0.3 }));
    this.shadowPlane.rotation.x = -Math.PI / 2;
    this.shadowPlane.receiveShadow = true;
    this.shadowPlane.position.y = 0.001;
    this.scene.add(this.shadowPlane);

    this.makeControls();
    this.setLightAzimuth(this.lightAzimuth);
    this.resize();
    window.addEventListener('resize', this.resize);
    this.renderer.setAnimationLoop(this.tick);
  }

  // ---- cameras ---------------------------------------------------------
  get camera(): PerspectiveCamera | OrthographicCamera {
    return this.projection === 'perspective' ? this.perspective : this.orthographic;
  }

  private makeControls(): void {
    this.controls?.dispose();
    const controls = new OrbitControls(this.camera, this.canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.8;
    controls.minDistance = 0.4;
    controls.maxDistance = 40;
    controls.maxPolarAngle = Math.PI * 0.98;
    controls.screenSpacePanning = true;
    controls.target.set(0, 0.95, 0);
    controls.addEventListener('change', () => {
      this.invalidate();
      this.onChange?.();
    });
    this.controls = controls;
  }

  setProjection(projection: Projection): void {
    if (projection === this.projection) return;
    const spec = this.getCameraSpec();
    this.projection = projection;
    this.applyCameraSpec(spec);
    this.makeControls();
    this.applyCameraSpec(spec);
    this.resize();
  }

  setFov(fov: number): void {
    this.perspective.fov = fov;
    this.perspective.updateProjectionMatrix();
    this.resize();
    this.invalidate();
  }

  getCameraSpec(): CameraSpec {
    const target = this.controls?.target ?? new Vector3(0, 0.95, 0);
    const offset = this.camera.position.clone().sub(target);
    const distance = offset.length() || 4;
    const azimuth = Math.atan2(offset.x, offset.z) / D;
    const elevation = Math.asin(MathUtils.clamp(offset.y / distance, -1, 1)) / D;
    return {
      azimuth: Math.round(azimuth * 10) / 10,
      elevation: Math.round(elevation * 10) / 10,
      distance: Math.round(distance * 100) / 100,
      target: [target.x, target.y, target.z],
    };
  }

  applyCameraSpec(spec: CameraSpec): void {
    const target = new Vector3(...(spec.target ?? [0, 0.95, 0]));
    const el = MathUtils.clamp(spec.elevation, -85, 85) * D;
    const az = spec.azimuth * D;
    const d = Math.max(0.5, spec.distance);
    const pos = new Vector3(
      target.x + d * Math.cos(el) * Math.sin(az),
      target.y + d * Math.sin(el),
      target.z + d * Math.cos(el) * Math.cos(az),
    );
    this.camera.position.copy(pos);
    this.controls.target.copy(target);
    this.updateOrthoFrustum(d);
    this.camera.lookAt(target);
    this.controls.update();
    this.invalidate();
  }

  private updateOrthoFrustum(distance: number): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    const aspect = Math.max(w / Math.max(h, 1), 0.01);
    const halfHeight = Math.tan((this.perspective.fov * D) / 2) * distance;
    const halfWidth = halfHeight * aspect;
    this.orthographic.left = -halfWidth;
    this.orthographic.right = halfWidth;
    this.orthographic.top = halfHeight;
    this.orthographic.bottom = -halfHeight;
    this.orthographic.updateProjectionMatrix();
  }

  /** Moves the camera so `box` fills a comfortable part of the frame. */
  frame(box: Box3, keepAngle = true): void {
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new Sphere());
    const spec = this.getCameraSpec();
    const fov = this.perspective.fov * D;
    const distance = (sphere.radius * 1.9) / Math.tan(fov / 2);
    this.applyCameraSpec({
      azimuth: keepAngle ? spec.azimuth : 20,
      elevation: keepAngle ? spec.elevation : 8,
      distance: Math.max(0.8, distance),
      target: [sphere.center.x, sphere.center.y, sphere.center.z],
    });
  }

  /**
   * Widens (or tightens) the shot so the subject actually fits. Skipped for
   * deliberate close-ups — anything asking to sit closer than 2.6 m, or a
   * camera spec that opted out — so "클로즈업" stays a close-up while a horse
   * or a crowd is not cropped.
   */
  fitIfNeeded(box: Box3, spec?: CameraSpec): void {
    if (box.isEmpty()) return;
    const current = spec ?? this.getCameraSpec();
    if (current.fit === false || current.distance < 2.6) return;
    const sphere = box.getBoundingSphere(new Sphere());
    if (sphere.radius <= 0) return;
    const needed = (sphere.radius * 1.35) / Math.tan((this.perspective.fov * D) / 2);
    if (needed < current.distance * 1.05 && needed > current.distance * 0.55) return;
    this.applyCameraSpec({
      ...current,
      distance: Math.max(0.8, needed),
      target: [sphere.center.x, sphere.center.y, sphere.center.z],
    });
  }

  // ---- look ------------------------------------------------------------
  setStyle(style: RenderStyle): void {
    materials.setStyle(style);
    const bg = STYLE_BACKGROUND[style];
    this.scene.background = new Color(bg);
    (this.scene.fog as Fog).color = new Color(bg);
    const flat = materials.isFlat();
    this.grid.visible = this.showGrid && !flat;
    this.shadowPlane.visible = this.showShadow && !flat;
    (this.scene.fog as Fog).far = flat ? 1e6 : 40;
    this.invalidate();
  }

  setGrid(on: boolean): void {
    this.showGrid = on;
    this.grid.visible = on && !materials.isFlat();
    this.invalidate();
  }

  setShadow(on: boolean): void {
    this.showShadow = on;
    this.shadowPlane.visible = on && !materials.isFlat();
    this.keyLight.castShadow = on;
    this.invalidate();
  }

  setLightAzimuth(deg: number): void {
    this.lightAzimuth = deg;
    const a = deg * D;
    this.keyLight.position.set(Math.sin(a) * 6, 7.5, Math.cos(a) * 6);
    this.fillLight.position.set(-Math.sin(a) * 5, 3.2, -Math.cos(a) * 5);
    this.invalidate();
  }

  // ---- loop ------------------------------------------------------------
  invalidate(): void {
    this.needsRender = true;
  }

  private tick = (): void => {
    if (this.disposed) return;
    const damped = this.controls.enableDamping && this.controls.update();
    if (this.needsRender || damped) {
      this.needsRender = false;
      this.renderer.render(this.scene, this.camera);
    }
  };

  resize = (): void => {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.perspective.aspect = w / h;
    this.perspective.updateProjectionMatrix();
    this.updateOrthoFrustum(this.getCameraSpec().distance);
    this.invalidate();
  };

  /** Screen-space (0..1) position of a world point — used to place labels. */
  project(point: Vector3): { x: number; y: number } {
    const v = point.clone().project(this.camera);
    return { x: (v.x * 0.5 + 0.5), y: (-v.y * 0.5 + 0.5) };
  }

  /** Camera that frames `box` from the given angle. */
  frameSpecFor(box: Box3, azimuth: number, elevation: number): CameraSpec {
    const sphere = box.getBoundingSphere(new Sphere());
    const distance = (Math.max(sphere.radius, 0.3) * 1.25) / Math.tan((this.perspective.fov * D) / 2);
    return {
      azimuth,
      elevation,
      distance,
      target: [sphere.center.x, sphere.center.y, sphere.center.z],
      fit: false,
    };
  }

  /**
   * Renders one square frame from an arbitrary camera without disturbing the
   * user's view — used to show the AI what it just built.
   */
  captureView(spec: CameraSpec, size = 768): string {
    const saved = this.getCameraSpec();
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const gridWas = this.grid.visible;

    this.grid.visible = false;
    this.applyCameraSpec({ ...spec, fit: false });
    this.perspective.aspect = 1;
    this.perspective.updateProjectionMatrix();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(size, size, false);
    this.renderer.render(this.scene, this.camera);
    const url = this.canvas.toDataURL('image/jpeg', 0.85);

    this.grid.visible = gridWas;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.perspective.aspect = w / Math.max(h, 1);
    this.perspective.updateProjectionMatrix();
    this.applyCameraSpec(saved);
    this.invalidate();
    return url;
  }

  /**
   * Renders one clean frame (no grid, no handles) and returns it as a PNG data
   * URL — the artist's actual output.
   */
  exportPNG(options: { transparent?: boolean; scale?: number; hide?: (() => void) | null; restore?: (() => void) | null } = {}): string {
    const { transparent = false, scale = 2, hide, restore } = options;
    const gridWas = this.grid.visible;
    const shadowWas = this.shadowPlane.visible;
    const bgWas = this.scene.background;
    const fog = this.scene.fog as Fog;
    const fogFar = fog.far;

    this.grid.visible = false;
    if (transparent) {
      this.scene.background = null;
      this.shadowPlane.visible = false;
      fog.far = 1e6;
    }
    hide?.();

    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.renderer.setPixelRatio(scale);
    this.renderer.setSize(w, h, false);
    this.renderer.render(this.scene, this.camera);
    const url = this.canvas.toDataURL('image/png');

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.grid.visible = gridWas;
    this.shadowPlane.visible = shadowWas;
    this.scene.background = bgWas;
    fog.far = fogFar;
    restore?.();
    this.invalidate();
    return url;
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    window.removeEventListener('resize', this.resize);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
