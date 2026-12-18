import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

// Execute the actual application presenters with the real run model; WebGL and network are substitutes.
const source = await readFile(new URL('../main.ts', import.meta.url), 'utf8');
const begin = source.indexOf('  let soloConfirmedPayout:');
const end = source.indexOf('  menuRuntime.onEndSoloRun = ', begin);
assert(begin >= 0 && end > begin);
const vite = await createServer({ root: fileURLToPath(new URL('../..', import.meta.url)), configFile:false,
  define:{__CRAZYGAMES_BUILD__:true,__ITCH_BUILD__:false,__POKI_BUILD__:false},
  logLevel:'error',server:{middlewareMode:true,hmr:false,ws:false} });
try {
  const { PLATFORM } = await vite.ssrLoadModule('/src/platform.ts');
  const model = await vite.ssrLoadModule('/src/solo-run.ts');
  const cards = await vite.ssrLoadModule('/src/cards.ts');
  const stage = await vite.ssrLoadModule('/src/stage.ts');
  const { readRecap, recordStage } = await vite.ssrLoadModule('/src/run-recap.ts');
  const saved = new Map();
  globalThis.localStorage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
  const stats = readRecap("same", null);
  const shot = { stage: 2, piece: "Rook", power: 1.25, enemyOut: 2, ownOut: 1 };
  recordStage(stats, null, 2, shot);
  recordStage(stats, null, 2, { ...shot, ownOut: 0 });
  recordStage(stats, null, 3, { ...shot, stage: 3, enemyOut: 1 });
  recordStage(stats, null, 3);
  assert.deepEqual(readRecap("same", null).shot, { ...shot, ownOut: 0 }, "best shot breaks ties by friendly losses");
  assert.deepEqual(readRecap("fresh", null), { id: "fresh", previous: 3, best: 3 });
  assert.equal(readRecap("fresh", "member").previous, 0);
  saved.set([...saved.keys()][0], "{");
  assert.equal(readRecap("same", null).shot, undefined, "malformed recap cannot block a run");
  const { PIECE_INSTANCES } = await vite.ssrLoadModule('/src/layout.ts');
  const { finalCardValues } = await vite.ssrLoadModule('/src/feedback-card-preview.ts');
  const meta=JSON.parse(await readFile(new URL('../../public/assets/chess-set.meta.json',import.meta.url),'utf8'));
  let resets=0, starts=0, settlements=0, displayed=null, pick=null, previews=null, failPrepare=false;
  const playEvents = [];
  const context = {
    ...model, ...cards, ...stage, PIECE_INSTANCES, finalCardValues, PLATFORM,
    showNextFormation(_runtime,_cards,options){assert.equal(options.stageNumber,context.soloRun.stage+1);},
    assets:{meta},physicsRuntime:{pieces:new Map()},cardTuningRuntime:{settings:{}},
    createCardEffectTuning:()=>undefined,I18nManager:{getLanguage:()=>'en'},
    soloRun: model.createSoloRun(null,1,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
    soloActionPending:false, soloLookupPending:false, soloSaved:true, soloSessionOnly:false,
    recap:{}, appendRecap(){}, playtest:null,
    soloLastShot:undefined, soloLastHumanShot:undefined,
    portalStoragePersistent:true, retryPortalWrites(){},
    progressStorage:{owner:null, lookupSoloRunSettlement:async()=>({status:'unpaid'}),
      settleSoloRun:async()=>{settlements++;return {status:'paid',payout:1};}},
    tuningRuntime:{settings:{cardEffectScale:1}}, gameModeRuntime:{stageNumber:1,mode:'hotseat'},
    menuRuntime:{visible:false}, turnRuntime:{phase:'ready'},inputRuntime:{},
    matchRuntime:{overlay:{hidden:true,dataset:{}},menuButton:{},restartButton:{},winnerHeading:{},actionStatus:{}},
    metaRuntime:{storage:{},state:{}},
    clearStageTip(){}, hideMainMenuAfterModeStart(){}, lockInputForMatchOver(){},
    restoreSoloBoundary(){}, setStageNumber(runtime,stage){runtime.stageNumber=stage;},
    async resetBoard(){resets++;if(failPrepare) throw Error('prepare failure');},
    async switchGameMode(runtime,mode,_force,stage){await context.resetBoard();runtime.mode=mode;runtime.stageNumber=stage;},
    ensureGameLoopStarted(){},
    commitSoloRun(run){context.soloRun=run;},
    showMatchResult(runtime,_winner,_mode,_stage,_retry,_cards,onPick,_menu,_side,values){runtime.overlay.hidden=false;displayed='card';pick=onPick;previews=values;},
    showSoloRunState(runtime,run){runtime.overlay.hidden=false;displayed=run.phase;},
    hideMatchResult(runtime){runtime.overlay.hidden=true;},
    gameplay:{enter(){starts++;}},marketingRuntime:{
      startLocalMatch(mode, n){playEvents.push([mode, n]);},
      upgrade(n, picked){playEvents.push([picked ? 'pick' : 'offer', n]);},
    },
    returnToMainMenu(){},countRemainingPieces:()=>({white:0,black:1}),
    loadMetaState:()=>({points:1}),renderMainMenu(){},soloRunText:key=>key,
  };
  const api=runInNewContext(`${stripTypeScriptTypes(source.slice(begin,end))}; ({prepare:prepareSoloRunBoard,resume:resumeSoloRun,present:presentSoloRun,settle:settleSoloRun})`,context);
  const humanShot={piece:'Knight',power:0.735,shooterOut:false};
  context.soloRun=model.recordSoloRunResult(context.soloRun,'black',undefined,
    {ownOut:1,enemyOut:0,forced:false,observed:true,byAI:true,humanShot});
  const id=context.soloRun.runId;
  api.present();assert.equal(displayed,'stage-result');
  assert.deepEqual(context.soloRun.result.humanShot,humanShot,'the last human shot stays distinct from the AI result');
  await api.prepare();
  assert.equal(context.gameModeRuntime.mode,'stage','retry from a saved result must enter stage rules');
  assert.equal(context.soloRun.runId,id);assert.equal(context.soloRun.stage,1);
  assert.equal(context.soloRun.phase,'stage-ready');assert.equal(starts,1);
  context.soloRun=model.recordSoloRunResult(context.soloRun,'white');
  const offer=JSON.stringify(context.soloRun.offer);
  await api.resume();assert.equal(displayed,'card');
  assert(previews.force.after>previews.force.before,'saved-card screen retains actual effect previews');
  assert.equal(JSON.stringify(context.soloRun.offer),offer,'resume must not reroll');
  failPrepare=true;
  await assert.rejects(pick(context.soloRun.offer.choices[0]),/prepare failure/);
  assert.equal(context.soloRun.phase,'preparing-stage');assert.equal(context.soloRun.cards.picksSoFar,1);
  assert.equal(context.soloRun.stage,2);assert.equal(context.soloRun.points.lastClearedStage,1);
  assert.equal(context.matchRuntime.actionStatus.textContent,'prepareFailed');
  assert.deepEqual(playEvents, [['stage',1], ['offer',1], ['pick',1]], 'a failed load must not count a board start');
  failPrepare=false;await api.prepare();
  assert.deepEqual(playEvents.at(-1), ['stage',2]);
  assert.equal(context.soloRun.phase,'stage-ready');assert.equal(context.soloRun.cards.picksSoFar,1);
  assert.equal(context.matchRuntime.overlay.hidden,true);
  context.soloRun=model.recordSoloRunResult(context.soloRun,'draw');
  await api.prepare();assert.equal(context.soloRun.stage,2);assert.equal(context.soloRun.cards.picksSoFar,1);
  context.progressStorage.lookupSoloRunSettlement=async()=>({status:'pending'});
  await api.resume();assert.equal(context.soloLookupPending,true);assert.equal(context.matchRuntime.overlay.hidden,false);
  assert.equal(context.matchRuntime.winnerHeading.textContent,'settlementPending');
  context.progressStorage.lookupSoloRunSettlement=async()=>({status:'unpaid'});
  context.soloRun=model.endSoloRun(context.soloRun);
  context.soloSaved=false;
  context.portalStoragePersistent=false;
  await api.settle();
  assert.equal(settlements,0,'an unconfirmed checkpoint cannot earn points');
  const settlementId=context.soloRun.settlementId;
  context.retryPortalWrites=()=>{context.portalStoragePersistent=true;};
  context.saveSoloRun=run=>run.phase==='ending' && run.settlementId===settlementId;
  await api.settle();assert.equal(context.soloRun.phase,'ended');assert.equal(settlements,1);
  context.progressStorage.lookupSoloRunSettlement=async()=>({status:'paid',payout:1});
  await api.resume();assert.equal(context.soloRun.phase,'ended');assert.equal(settlements,1);
  context.soloSessionOnly=true;
  context.soloRun=model.createSoloRun(null,1,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  await api.settle();
  assert.equal(context.soloRun.phase,'ended','session-only run can finish without a receipt');
  assert.equal(settlements,1,'session-only run never reaches account or guest settlement');
  await api.resume();
  assert.equal(settlements,1,'resuming a session-only result cannot settle twice');
  assert(resets>=4);

  const boundaryStart=source.indexOf('    // Saved results and card offers remain accessible');
  const boundaryEnd=source.indexOf('    const previousHotseatMapId = ',boundaryStart);
  assert(boundaryStart>=0&&boundaryEnd>boundaryStart);
  const boundary=stripTypeScriptTypes(`(async()=>{${source.slice(boundaryStart,boundaryEnd)};return 'prepare';})()`);
  for(const phase of ['stage-result','awaiting-card','preparing-stage','stage-ready']) {
    let resumed=0;
    const next=await runInNewContext(boundary,{
      PLATFORM:{features:{solo:true}},mode:'stage',webRecovery:false,soloRun:{phase},async resumeSoloRun(){resumed++;},
    });
    assert.equal(resumed,phase==='stage-ready'?0:1);
    assert.equal(next,phase==='stage-ready'?'prepare':undefined,'saved panels must bypass board setup');
  }

  // Run the real tail of startModeAction: a resumed result/card/pending lookup is not gameplay.
  const start=source.lastIndexOf('    ensureGameLoopStarted();',source.indexOf('  const startPreparedWeeklyRun = '));
  const stop=source.indexOf('\n  };',start);
  assert(start>=0&&stop>start);
  const tail=stripTypeScriptTypes(source.slice(start,stop));
  for(const [covered,solo,restarting,expected] of [
    [true,true,false,0], [false,true,false,1], [true,false,true,1], [true,false,false,0],
  ]) {
    let entered=0, matches=0;
    await runInNewContext(`(async()=>{${tail}})()`,{
      mode:'stage',gameModeRuntime:{stageNumber:3},PLATFORM:{features:{solo}},awaitingWeeklyCard:false,
      ensureGameLoopStarted(){},async resumeSoloRun(){},matchRuntime:{restarting,overlay:{hidden:!covered}},
      marketingRuntime:{startLocalMatch(mode,n){assert.equal(mode,'stage');assert.equal(n,3);matches++;}},gameplay:{enter(){entered++;}},
    });
    assert.equal(entered,expected);assert.equal(matches,expected);
  }
  console.log('PASS solo application flow: retry, saved offers, preparation recovery, draw, pending/paid receipt and gameplay gate');
} finally { await vite.close(); }
