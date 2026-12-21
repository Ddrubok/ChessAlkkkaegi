import './headless-browser-env.mjs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { PerspectiveCamera, Mesh, SphereGeometry, MeshBasicMaterial, Raycaster, Vector2, Vector3, Group } from 'three';

globalThis.HTMLElement = class HTMLElement {};
globalThis.HTMLInputElement = class HTMLInputElement extends HTMLElement {};
globalThis.HTMLOutputElement = class HTMLOutputElement extends HTMLElement {};
globalThis.HTMLSelectElement = class HTMLSelectElement extends HTMLElement {};
globalThis.HTMLParagraphElement = class HTMLParagraphElement extends HTMLElement {};
globalThis.HTMLFieldSetElement = class HTMLFieldSetElement extends HTMLElement {};
globalThis.HTMLLabelElement = class HTMLLabelElement extends HTMLElement {};
globalThis.HTMLSpanElement = class HTMLSpanElement extends HTMLElement {};
globalThis.HTMLButtonElement = class HTMLButtonElement extends HTMLElement {};
globalThis.HTMLDivElement = class HTMLDivElement extends HTMLElement {};

globalThis.window = Object.assign(globalThis.window || {}, {
  location: { search: '' },
  localStorage: globalThis.localStorage,
});
const createMockElement = (tag) => {
  const children = [];
  const attrs = new Map();
  const classes = new Set();
  const element = {
    tagName: tag.toUpperCase(),
    style: {},
    dataset: {},
    className: '',
    hidden: false,
    textContent: '',
    children,
    parentElement: null,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) ?? null,
    hasAttribute: (k) => attrs.has(k),
    removeAttribute: (k) => attrs.delete(k),
    append: (...items) => items.forEach((item) => {
      children.push(item);
      if (item && typeof item === 'object') item.parentElement = element;
    }),
    appendChild: (item) => {
      children.push(item);
      if (item && typeof item === 'object') item.parentElement = element;
      return item;
    },
    remove: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    querySelectorAll: () => [],
    querySelector: (sel) => {
      const child = createMockElement('span');
      child.className = sel.replace('.', '');
      return child;
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 40, width: 100, height: 40 }),
  };
  return element;
};
globalThis.document.createElement = (tag) => createMockElement(tag);

const webRoot = fileURLToPath(new URL('../..', import.meta.url));
const vite = await createServer({
  root: webRoot,
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false },
  plugins: [{
    name: 'classic-cancel-check-plugin',
    transform(code, id) {
      if (id.replaceAll('\\', '/').endsWith('/src/input.ts')) {
        return code + '\nexport { bindBoardPointerEvents, handleCanvasPointerDown as pointerDown, handleCanvasPointerMove as pointerMove, handleCanvasPointerUp as pointerUp, cancelInteraction as internalCancel, createStrategies as testCreateStrategies };';
      }
    }
  }],
});

try {
  const {
    pointerDown,
    bindBoardPointerEvents,
    pointerMove,
    pointerUp,
    internalCancel,
    isPointerOverElement,
    testCreateStrategies,
    cancelInputInteraction,
  } = await vite.ssrLoadModule('/src/input.ts');

  const { createAimRuntime } = await vite.ssrLoadModule('/src/aim.ts');
  const { createAimParametersRuntime } = await vite.ssrLoadModule('/src/aimparams.ts');
  const { createTuningRuntime } = await vite.ssrLoadModule('/src/tuning.ts');
  const { inputCancelCopy } = await vite.ssrLoadModule('/src/input-cancel-copy.ts');

  // 1. 9-language copy dictionary validation
  console.log('[검증 1] 9개 언어 다국어 복사본 사전 검증');
  const supportedLanguages = ['ko', 'en', 'ja', 'zh-CN', 'de', 'fr', 'es', 'ru', 'pt-BR'];
  for (const lang of supportedLanguages) {
    const copy = inputCancelCopy(lang);
    assert.ok(copy, `Language copy missing for ${lang}`);
    assert.ok(copy.cancelTitle && copy.cancelTitle.length > 0, `cancelTitle missing for ${lang}`);
    assert.ok(copy.cancelHintDesktop && copy.cancelHintDesktop.length > 0, `cancelHintDesktop missing for ${lang}`);
    assert.ok(copy.cancelHintMobile && copy.cancelHintMobile.length > 0, `cancelHintMobile missing for ${lang}`);
    assert.ok(copy.cancelZoneText && copy.cancelZoneText.length > 0, `cancelZoneText missing for ${lang}`);
  }
  console.log('  -> 9개 언어 사전(ko, en, ja, zh-CN, de, fr, es, ru, pt-BR) 정상 로드 완료');

  // 2. Headless Mock Environment Setup
  console.log('[검증 2] 헤드리스 런타임 및 취소 UI 엘리먼트 셋업');
  const camera = new PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 5, 5);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);

  const makeMesh = (id, x, z, radius) => {
    const mesh = new Mesh(new SphereGeometry(radius, 24, 16), new MeshBasicMaterial());
    mesh.name = id;
    mesh.position.set(x, 0, z);
    mesh.updateMatrixWorld(true);
    return mesh;
  };

  const whitePieceMesh = makeMesh('white-pawn-a2', 0, 0, 0.3);
  const pieceMeshes = new Map([[whitePieceMesh.name, whitePieceMesh]]);
  const bindings = new Map([[whitePieceMesh.name, {
    instance: { id: whitePieceMesh.name, side: 'white', kind: 'pawn' },
    body: {
      isSleeping: () => true,
      translation: () => ({ x: 0, y: 0, z: 0 }),
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
      worldCom: () => ({ x: 0, y: 0, z: 0 }),
      linvel: () => ({ x: 0, y: 0, z: 0 }),
      angvel: () => ({ x: 0, y: 0, z: 0 }),
      collider: () => ({ shape: { radius: 0.3 } }),
      effectiveWorldInvInertia: () => ({ x: 1, y: 1, z: 1 }),
      mass: () => 1,
      invMass: () => 1,
    },
  }]]);

  let launchQueueCalls = [];
  const physicsRuntime = { pieces: bindings };

  const capturedPointerIds = new Set();
  const canvasClasses = new Set();
  const mockCanvas = {
    classList: {
      toggle: (name, active) => active ? canvasClasses.add(name) : canvasClasses.delete(name),
      remove: (name) => canvasClasses.delete(name),
      contains: (name) => canvasClasses.has(name),
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400 }),
    setPointerCapture: (id) => capturedPointerIds.add(id),
    releasePointerCapture: (id) => capturedPointerIds.delete(id),
    hasPointerCapture: (id) => capturedPointerIds.has(id),
    addEventListener: () => {},
    removeEventListener: () => {},
    parentElement: createMockElement('div'),
  };

  const classListSet = new Set();
  const mockCancelControl = {
    hidden: true,
    classList: {
      add: (cls) => classListSet.add(cls),
      remove: (cls) => classListSet.delete(cls),
      contains: (cls) => classListSet.has(cls),
      toggle: (cls, active) => active ? classListSet.add(cls) : classListSet.delete(cls),
    },
    getBoundingClientRect: () => ({ left: 300, top: 10, right: 390, bottom: 60, width: 90, height: 50 }),
    setAttribute: () => {},
    addEventListener: () => {},
  };

  const sceneGroup = new Group();
  const mockScene = {
    camera,
    pieceMeshes,
    renderer: { domElement: mockCanvas },
    scene: sceneGroup,
    controls: {
      enabled: true,
      enableDamping: true,
      target: new Vector3(0, 0, 0),
      minPolarAngle: 0,
      maxPolarAngle: Math.PI,
      minDistance: 1,
      maxDistance: 20,
      getAzimuthalAngle: () => 0,
      update: () => {},
    },
    minimumCameraDistance: 5,
    boardHalfExtent: 4,
  };

  const createTestRuntime = (mode = 'classic') => {
    launchQueueCalls = [];
    capturedPointerIds.clear();
    canvasClasses.clear();
    classListSet.clear();
    mockCancelControl.hidden = true;

    const strategies = testCreateStrategies();
    const aimRuntime = createAimRuntime(mockScene, camera);
    const tuningRuntime = createTuningRuntime(createMockElement('div'), mockScene, physicsRuntime, camera);
    const aimParametersRuntime = createAimParametersRuntime(createMockElement('div'), tuningRuntime, mockScene);

    const runtime = {
      sceneRuntime: mockScene,
      physicsRuntime,
      aimRuntime,
      aimParametersRuntime,
      policy: {
        isInputBlocked: () => false,
        isExternalAimActive: () => false,
        isCameraRotating: () => false,
        canSelectPiece: () => true,
        queueLaunch: (req) => {
          launchQueueCalls.push(req);
          return { accepted: true };
        },
        onModeChanged: () => {},
      },
      mode,
      strategies,
      strategy: strategies[mode],
      raycaster: new Raycaster(),
      pointerNdc: new Vector2(),
      selectablePieceIds: new Set([whitePieceMesh.name]),
      state: 'idle',
      activePointerId: null,
      activeCaptureElement: null,
      gesture: null,
      orbitTouchPointerIds: new Set(),
      cameraTransition: null,
      preparedStrikeSolution: null,
      lastValidAzimuth: 0,
      heldCameraKeys: new Set(),
      lastUpdateTime: null,
      hiddenPieceIds: new Set(),
      failureReason: null,
      adaptiveCloseDistance: null,
      modeToggle: { querySelectorAll: () => [] },
      actionBar: { querySelectorAll: () => [], style: {}, offsetWidth: 100, offsetHeight: 40 },
      actionBarSelectedPieceId: null,
      actionBarLastPositionedAt: 0,
      actionBarLastLeft: null,
      actionBarLastTop: null,
      actionBarPanelWasVisible: false,
      strikeMode: false,
      strikePointPanel: { root: { addEventListener: () => {} }, canvas: { addEventListener: () => {} }, resetButton: { addEventListener: () => {} } },
      kingSwapMode: false,
      kingSwapBanner: { hidden: true },
      cancelControl: mockCancelControl,
      cancelControlTitle: {},
      cancelControlHint: {},
      cancelFeedback: { hidden: true },
      isPointerOverCancel: false,
    };
    return runtime;
  };

  // 3. Test isPointerOverElement Helper
  console.log('[검증 3] isPointerOverElement 경계 및 판정 테스트');
  assert.equal(isPointerOverElement(mockCancelControl, 350, 30), false, 'hidden control must return false');
  mockCancelControl.hidden = false;
  assert.equal(isPointerOverElement(mockCancelControl, 350, 30), true, 'inside coordinates return true');
  assert.equal(isPointerOverElement(mockCancelControl, 300, 10), true, 'top-left boundary returns true');
  assert.equal(isPointerOverElement(mockCancelControl, 390, 60), true, 'bottom-right boundary returns true');
  assert.equal(isPointerOverElement(mockCancelControl, 299, 30), false, 'outside left returns false');
  assert.equal(isPointerOverElement(mockCancelControl, 391, 30), false, 'outside right returns false');
  assert.equal(isPointerOverElement(mockCancelControl, 350, 9), false, 'outside top returns false');
  assert.equal(isPointerOverElement(mockCancelControl, 350, 61), false, 'outside bottom returns false');
  mockCancelControl.hidden = true;
  console.log('  -> isPointerOverElement 경계값 및 히든 상태 판정 통과');

  // 4. Test Classic Aiming -> Drag to Cancel Zone -> PointerUp Cancellation
  console.log('[검증 4] 클래식 조준 중 취소 영역 드래그 릴리스 취소 (미발사)');
  {
    const runtime = createTestRuntime('classic');
    const point = whitePieceMesh.position.clone().project(camera);
    const canvasX = (point.x + 1) * 200;
    const canvasY = (1 - point.y) * 200;

    // Start aim by pointerdown on piece
    pointerDown(runtime, {
      clientX: canvasX, clientY: canvasY, pointerId: 1, pointerType: 'touch', button: 0,
      preventDefault() {}, stopImmediatePropagation() {},
    });
    assert.equal(runtime.state, 'aiming', 'State must be aiming');
    assert.equal(runtime.cancelControl.hidden, false, 'Cancel control must be visible during aim');
    assert.equal(capturedPointerIds.has(1), true, 'Pointer capture must be active');

    // Drag over cancel zone
    pointerMove(runtime, {
      clientX: 350, clientY: 30, pointerId: 1,
      preventDefault() {},
    });
    assert.equal(runtime.isPointerOverCancel, true, 'isPointerOverCancel must be true');
    assert.equal(mockCancelControl.classList.contains('is-hovered'), true, 'is-hovered class must be added');

    // Release over cancel zone
    pointerUp(runtime, {
      clientX: 350, clientY: 30, pointerId: 1, pointerType: 'touch',
      preventDefault() {},
    });

    assert.equal(launchQueueCalls.length, 0, 'Launch MUST NOT be queued/fired on cancel');
    assert.equal(runtime.state, 'selected-preview', 'State must return to selected-preview when selection is preserved');
    assert.equal(runtime.cancelControl.hidden, true, 'Cancel control must be hidden after cancel');
    assert.equal(capturedPointerIds.has(1), false, 'Pointer capture must be released');
    console.log('  -> 취소 영역 릴리스 취소 정상 작동 (발사 0회, 캡처 해제 완료)');
  }

  // 5. Test Desktop Right-Click Cancellation During Aim
  console.log('[검증 5] 데스크톱 우클릭(Secondary Mouse Down) 조준 취소');
  {
    const runtime = createTestRuntime('classic');
    const point = whitePieceMesh.position.clone().project(camera);
    const canvasX = (point.x + 1) * 200;
    const canvasY = (1 - point.y) * 200;

    // Start aim with mouse left button
    pointerDown(runtime, {
      clientX: canvasX, clientY: canvasY, pointerId: 1, pointerType: 'mouse', button: 0,
      preventDefault() {}, stopImmediatePropagation() {},
    });
    assert.equal(runtime.state, 'aiming', 'Mouse aim active');
    assert.equal(runtime.cancelControl.hidden, false, 'Cancel control visible');

    // Right-click down event during active aim
    pointerDown(runtime, {
      clientX: 250, clientY: 220, pointerId: 1, pointerType: 'mouse', button: 2,
      preventDefault() {}, stopImmediatePropagation() {},
    });

    assert.equal(launchQueueCalls.length, 0, 'No launch committed');
    assert.equal(runtime.state, 'selected-preview', 'Aiming cancelled by right click');
    assert.equal(runtime.cancelControl.hidden, true, 'Cancel control hidden');
    console.log('  -> 데스크톱 마우스 우클릭 즉시 취소 확인');
  }

  // 6. Test Mobile Multi-Touch / Second Touch Cancellation
  console.log('[검증 6] 모바일 드래그 중 두 번째 손가락 터치(멀티터치) 조준 취소');
  {
    const runtime = createTestRuntime('classic');
    const point = whitePieceMesh.position.clone().project(camera);
    const canvasX = (point.x + 1) * 200;
    const canvasY = (1 - point.y) * 200;

    // First finger down and aiming
    pointerDown(runtime, {
      clientX: canvasX, clientY: canvasY, pointerId: 10, pointerType: 'touch', button: 0,
      preventDefault() {}, stopImmediatePropagation() {},
    });
    assert.equal(runtime.state, 'aiming', 'First touch aiming');
    assert.equal(runtime.activePointerId, 10);

    // Second finger touches screen
    pointerDown(runtime, {
      clientX: 100, clientY: 100, pointerId: 11, pointerType: 'touch', button: 0,
      preventDefault() {}, stopImmediatePropagation() {},
    });

    assert.equal(launchQueueCalls.length, 0, 'No launch committed');
    assert.equal(runtime.state, 'selected-preview', 'Aiming cancelled by second touch');
    assert.equal(runtime.cancelControl.hidden, true, 'Cancel control hidden');
    assert.equal(capturedPointerIds.has(10), false, 'First pointer capture released');
    console.log('  -> 두 번째 손가락 터치 감지 시 즉시 안전 취소 확인');
  }

  // 7. Test Explicit cancelInputInteraction (Turn change / Mode change / Menu open)
  console.log('[검증 7] 외부 cancelInputInteraction 호출 (턴 전환 / 모드 변경 / 메뉴 오픈)');
  {
    const runtime = createTestRuntime('classic');
    const point = whitePieceMesh.position.clone().project(camera);
    const canvasX = (point.x + 1) * 200;
    const canvasY = (1 - point.y) * 200;

    pointerDown(runtime, {
      clientX: canvasX, clientY: canvasY, pointerId: 5, pointerType: 'touch', button: 0,
      preventDefault() {}, stopImmediatePropagation() {},
    });
    assert.equal(runtime.state, 'aiming');

    // External cancellation triggered
    cancelInputInteraction(runtime, true);

    assert.equal(runtime.state, 'idle');
    assert.equal(runtime.cancelControl.hidden, true);
    assert.equal(runtime.activePointerId, null);
    assert.equal(capturedPointerIds.has(5), false);
    assert.equal(launchQueueCalls.length, 0);
    console.log('  -> 외부 cancelInputInteraction 시 상태 및 포인터 캡처 완전 초기화 확인');
  }

  // 8. Normal Release (No Cancel) Commits Launch
  console.log('[검증 8] 일반 영역 릴리스 시 정상 발사 커밋 확인');
  {
    const runtime = createTestRuntime('classic');
    const point = whitePieceMesh.position.clone().project(camera);
    const canvasX = (point.x + 1) * 200;
    const canvasY = (1 - point.y) * 200;

    pointerDown(runtime, {
      clientX: canvasX, clientY: canvasY, pointerId: 7, pointerType: 'mouse', button: 0,
      preventDefault() {}, stopImmediatePropagation() {},
    });
    assert.equal(runtime.state, 'aiming');

    pointerMove(runtime, {
      clientX: canvasX + 40, clientY: canvasY + 40, pointerId: 7,
      preventDefault() {},
    });
    assert.equal(runtime.isPointerOverCancel, false);

    pointerUp(runtime, {
      clientX: canvasX + 40, clientY: canvasY + 40, pointerId: 7, pointerType: 'mouse',
      preventDefault() {},
    });

    assert.equal(launchQueueCalls.length, 1, 'Normal release must commit exactly 1 launch');
    assert.equal(launchQueueCalls[0].pieceId, 'white-pawn-a2');
    assert.equal(runtime.cancelControl.hidden, true, 'Cancel control hidden on launch');
    pointerUp(runtime, {
      clientX: canvasX + 40, clientY: canvasY + 40, pointerId: 7, pointerType: 'mouse',
      preventDefault() {},
    });
    assert.equal(launchQueueCalls.length, 1, 'Repeated pointerup must not queue another launch');
    console.log('  -> 일반 조준 후 정상 릴리스 시 1회 발사 커밋 정상 동작');
  }

  // Android WebView can deliver contextmenu while the finger still owns the drag.
  {
    const runtime = createTestRuntime('classic');
    const canvas = new EventTarget();
    const original = mockCanvas.addEventListener;
    mockCanvas.addEventListener = canvas.addEventListener.bind(canvas);
    bindBoardPointerEvents(runtime);
    mockCanvas.addEventListener = original;
    const send = (type, options = {}) => canvas.dispatchEvent(Object.assign(
      new Event(type, { cancelable: true }),
      { pointerId: 12, pointerType: 'touch', button: 0, clientX: 200, clientY: 200, ...options },
    ));
    send('pointerdown');
    assert.equal(send('touchstart'), false, 'Board suppresses Android text selection');
    assert.equal(send('contextmenu'), false);
    send('pointercancel', { pointerId: 13 });
    window.dispatchEvent(Object.assign(new Event('touchcancel'), { touches: [{}] }));
    assert.equal(runtime.activePointerId, 12, 'Unrelated cancellations keep the aiming finger');
    send('pointermove', { clientY: 230 });
    assert.equal(runtime.aimRuntime.groundGuide.visible, true);
    const arrows = runtime.aimRuntime.groundGuide.children.filter(mesh => mesh.isInstancedMesh);
    assert.equal(arrows.length, 4);
    assert.ok(arrows.every(mesh => mesh.count === 5 && mesh.material.forceSinglePass));
    send('pointerup', { clientY: 230 });
    assert.equal(launchQueueCalls.length, 1, 'Long touch launches once on release');
    assert.equal(runtime.aimRuntime.groundGuide.visible, false);
    for (const type of ['pointercancel', 'lostpointercapture', 'touchcancel', 'contextmenu']) {
      const pointerType = type === 'contextmenu' ? 'mouse' : 'touch';
      send('pointerdown', { pointerType });
      assert.equal(runtime.activePointerId, 12);
      if (type === 'touchcancel') window.dispatchEvent(Object.assign(new Event(type), { touches: [] }));
      else send(type, { pointerType });
      send('pointerup', { pointerType, clientY: 230 });
      assert.equal(runtime.activePointerId, null, type);
      assert.equal(launchQueueCalls.length, 1, type + ' must not fire');
    }
  }

  // The final pointerup coordinates win if an earlier move hovered the cancel zone.
  {
    const runtime = createTestRuntime('classic');
    const point = whitePieceMesh.position.clone().project(camera);
    const event = (clientX, clientY) => ({
      clientX, clientY, pointerId: 70, pointerType: 'mouse', button: 0,
      preventDefault() {}, stopImmediatePropagation() {},
    });
    pointerDown(runtime, event((point.x + 1) * 200, (1 - point.y) * 200));
    pointerMove(runtime, event(350, 30));
    assert.equal(runtime.isPointerOverCancel, true);
    pointerUp(runtime, event(250, 250));
    assert.equal(launchQueueCalls.length, 1, 'Release back on canvas must launch once');
    assert.equal(runtime.activePointerId, null);
    assert.equal(capturedPointerIds.size, 0);
  }

  // A valid drag may release beyond the board, anywhere inside the canvas.
  // The HUD below it is outside the shot area; the cancel control stays explicit.
  console.log('[검증 9] 캔버스 여백 발사와 HUD/화면 바깥 취소 경계');
  const originalCancelRect = mockCancelControl.getBoundingClientRect;
  mockCancelControl.getBoundingClientRect = () => ({
    left: 100, right: 300, top: 480, bottom: 550, width: 200, height: 70,
  });
  try {
    for (const pointerType of ['mouse', 'touch']) {
      for (const [label, x, y, launches] of [
        ['canvas side margin', 2, 200, true],
        ['HUD center', 200, 440, false],
        ['HUD left edge', 100, 440, false],
        ['HUD right edge', 300, 440, false],
        ['left banner', 99.99, 440, false],
        ['right banner', 300.01, 440, false],
        ['read-only power label', 40, 440, false],
        ['outside power label', 81, 440, false],
        ['canvas bottom', 200, 400, true],
        ['just above cancel', 200, 479.99, false],
        ['cancel top edge', 200, 480, false],
        ['cancel center', 200, 520, false],
        ['below cancel', 200, 600, false],
        ['outside screen', -1, 440, false],
        ['above canvas', 200, -1, false],
      ]) {
        const runtime = createTestRuntime('classic');
        runtime.aimRuntime.powerReadout.getBoundingClientRect = () => ({
          left: 10, right: 80, top: 420, bottom: 460, width: 70, height: 40,
        });
        const point = whitePieceMesh.position.clone().project(camera);
        const event = (clientX, clientY) => ({
          clientX, clientY, pointerId: 71, pointerType, button: 0,
          preventDefault() {}, stopImmediatePropagation() {},
        });
        pointerDown(runtime, event((point.x + 1) * 200, (1 - point.y) * 200));
        assert.equal(runtime.state, 'aiming');
        pointerMove(runtime, event(x, y));
        assert.ok(runtime.aimRuntime.activeAim.normalizedPower > 0);
        const outside = !launches && !['cancel top edge', 'cancel center'].includes(label);
        assert.equal(canvasClasses.has('is-outside-aim-release'), outside, `${pointerType}: ${label} preview`);
        pointerUp(runtime, event(x, y));
        assert.equal(launchQueueCalls.length, launches ? 1 : 0, `${pointerType}: ${label}`);
        assert.equal(runtime.cancelFeedback.hidden, !outside, `${pointerType}: ${label} cancellation status`);
        assert.equal(canvasClasses.has('is-outside-aim-release'), false, `${pointerType}: ${label} preview resets`);
        assert.equal(runtime.cancelControl.hidden, true, `${label}: cancel feedback resets`);
        assert.equal(capturedPointerIds.size, 0, `${label}: pointer capture released`);
      }
    }
    console.log('  -> mouse/touch 30개 캔버스·HUD·취소·화면 밖 경계 통과');
  } finally {
    mockCancelControl.getBoundingClientRect = originalCancelRect;
  }

  {
    const runtime = createTestRuntime('classic');
    const actions = ['swap', 'defend'].map(action => ({
      dataset: { action }, hidden: true, setAttribute() {},
    }));
    runtime.actionBar.querySelectorAll = () => actions;
    runtime.actionBar.hidden = true;
    runtime.policy.canKingSwap = id => id === whitePieceMesh.name;
    const point = whitePieceMesh.position.clone().project(camera);
    const event = {
      clientX: (point.x + 1) * 200, clientY: (1 - point.y) * 200,
      pointerId: 81, pointerType: 'mouse', button: 0,
      preventDefault() {}, stopImmediatePropagation() {},
    };
    pointerDown(runtime, event);
    pointerUp(runtime, event);
    assert.equal(runtime.actionBar.hidden, false, 'Classic king selection exposes actions');
    assert.ok(actions.every(button => !button.hidden), 'Swap and Defend are reachable');
    const target = makeMesh('white-pawn-b2', 1, 0, .3);
    pieceMeshes.set(target.name, target);
    bindings.set(target.name, { ...bindings.get(whitePieceMesh.name), instance: { id: target.name, side: 'white', type: 'Pawn' } });
    runtime.selectablePieceIds.add(target.name);
    runtime.kingSwapMode = true;
    const swaps = [];
    runtime.policy.onKingSwap = (...ids) => swaps.push(ids);
    const projected = target.position.clone().project(camera);
    const tap = { ...event, pointerId: 82, clientX: (projected.x + 1) * 200, clientY: (1 - projected.y) * 200 };
    pointerDown(runtime, tap);
    pointerUp(runtime, tap);
    assert.deepEqual(swaps, [[whitePieceMesh.name, target.name]], 'Classic swap tap targets another piece instead of aiming it');
    pieceMeshes.delete(target.name);
    bindings.delete(target.name);
    console.log('PASS classic king actions and swap target tap');
  }

  console.log('\n========================================');
  console.log('PASS: Classic Firing Cancel UX Headless Verification Completed Successfully!');
  console.log('========================================');
} finally {
  await vite.close();
}
