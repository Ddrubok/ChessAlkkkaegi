import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";

const source = readFileSync(new URL("../input.ts", import.meta.url), "utf8");
const names = ["reportInputIssue", "buildLaunchRequest", "commitActiveLaunch", "handleCanvasPointerUp"];
const functions = names.map((name) => {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  const end = source.indexOf("\n}", start);
  assert.ok(end > start, name);
  return source.slice(start, end + 2);
});
const code = stripTypeScriptTypes(functions.join("\n"));

const issues = [];
let launches = 0;
let cancelled = 0;
const context = vm.createContext({
  formatInteractionError: String,
  cancelInteraction: () => { cancelled++; },
  showAimError: () => {},
  prepareLaunchFeedback: () => {},
  uiText: () => "rejected",
  isTouchPointerEvent: () => false,
  hidePieceHover: () => {},
  isPointerOverElement: (element) => Boolean(element?.over),
  isInsideAimReleaseArea: () => true,
  isArmedPowerDrag: (gesture) => gesture.maximumDistance > 4,
  getMousePowerDistance: () => 1,
  shouldLaunchRedDotPull: (power) => power > 0,
  handleCanvasPointerMove: () => {},
  refreshBilliardsPreview: () => {},
  console: { info: () => {} },
});
vm.runInContext(code, context);
const runtime = (mode = "classic") => ({
  mode, state: "aiming", activePointerId: 1,
  gesture: { source: mode === "classic" ? "classic-canvas" : "red-dot", mousePowerDistance: 1, maximumDistance: 10 },
  aimRuntime: { activeAim: { pieceId: "piece", normalizedPower: 0.5 } },
  aimParametersRuntime: { currentSolution: null, normalizedPower: 0.5 },
  strategy: { computeLaunchDirection: () => ({}), computeApplicationPoint: () => ({}) },
  policy: { onInputIssue: (issue, control) => issues.push([issue, control]), queueLaunch: () => { launches++; return { accepted: true }; }, isInputBlocked: () => false },
  cancelControl: null,
});
const event = { pointerId: 1, preventDefault() {} };
const runRelease = (r) => context.handleCanvasPointerUp(r, event);

let r = runtime();
r.aimRuntime.activeAim.normalizedPower = 0;
runRelease(r);
assert.equal(issues.at(-1).join("/"), "weak/classic");
assert.equal(launches, 0);

r = runtime();
r.policy.queueLaunch = () => ({ accepted: false, reason: "bad" });
runRelease(r);
assert.equal(issues.at(-1).join("/"), "rejected/classic");

r = runtime();
r.policy.queueLaunch = () => { throw Error("queue"); };
runRelease(r);
assert.equal(issues.at(-1).join("/"), "error/classic");

r = runtime("billiards");
r.aimParametersRuntime.normalizedPower = 0;
runRelease(r);
assert.equal(issues.at(-1).join("/"), "weak/billiards");

r = runtime();
r.policy.onInputIssue = () => { throw Error("observer"); };
r.policy.queueLaunch = () => ({ accepted: false });
assert.doesNotThrow(() => runRelease(r));
assert.ok(cancelled >= 5);

r = runtime();
r.gesture.maximumDistance = 0;
const issueCount = issues.length;
runRelease(r);
assert.equal(issues.length, issueCount, "simple tap must not report");

r = runtime();
r.cancelControl = { over: true };
runRelease(r);
assert.equal(issues.at(-1).join("/"), "cancelled/classic");
context.isInsideAimReleaseArea = () => false;
runRelease(runtime());
assert.equal(issues.at(-1).join("/"), "interrupted/classic");
console.log("play input handlers: weak, rejected, error, cancelled, simple tap, and observer isolation passed");
