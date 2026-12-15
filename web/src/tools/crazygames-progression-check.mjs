import assert from 'node:assert/strict';
import { presentCard } from '../crazygames-progression.ts';
import { formationPreviewText } from '../crazygames-player-copy.ts';

const cases = [
  ['size', '상대도 내 말을 맞히기 쉬워집니다.'],
  ['weight', '같은 세기로 튕기면 출발 속도는 그대로입니다.'],
  ['force', null],
  ['giantPawn', '다음 단계에서 일부 폰 제거'],
  ['proneStart', null],
];

for (const [id, tradeoff] of cases) {
  const card = {
    id,
    name: id === 'size' ? '크기 강화 · 중급' : id,
    description: id === 'size' ? '크기 증가 · 효과 +20%' : 'generic',
    category: id === 'giantPawn' || id === 'proneStart' ? 'special' : 'general',
    oneShot: id === 'giantPawn' || id === 'proneStart',
  };
  const ko = presentCard(card, 'ko');
  const en = presentCard(card, 'en');
  assert.ok(ko.icon && ko.effect && en.effect);
  assert.equal(ko.tradeoff, tradeoff);
  if (id === 'size') {
    assert.equal(ko.grade, '중급');
  }
  assert.equal(ko.bonusChange, null, 'description text must not invent a measured bonus');
}

const weeklyCard = { id: 'force', name: '힘 강화', description: '이동거리 증가', category: 'general', oneShot: false };
assert.equal(presentCard(weeklyCard, 'en').bonusChange, null);
const locales = ['en','ko','de','es','fr','ja','pt-BR','ru','zh-CN'];
assert.equal(new Set(locales.map(code => presentCard(weeklyCard, code).effect)).size, locales.length);
assert.equal(formationPreviewText.ko('중량 강화'), '중량 강화 미리보기');
assert.ok(locales.every(code => formationPreviewText[code]('Card').includes('Card')));
assert.equal(presentCard(weeklyCard, 'en').icon, '➚');
assert.equal(presentCard({ ...weeklyCard, id: 'size' }, 'en').icon, '↔');
assert.equal(presentCard({ ...weeklyCard, id: 'weight' }, 'en').icon.trim(), '');
assert.equal(presentCard(weeklyCard, 'unknown').effect, presentCard(weeklyCard, 'en').effect);
assert.equal(presentCard(weeklyCard, 'en', { before: .1, after: .2 }).bonusChange, '+10% → +20%');
const giant = {id:'giantPawn', name:'Giant Pawn', description:'', category:'special', oneShot:true};
assert.equal(presentCard(giant, 'en').icon, '♟');
assert.equal(presentCard(giant, 'en', {pawnsLost:1}).tradeoff, '1 pawn removed next stage');
const measured=presentCard(weeklyCard,'en',{appliedValues:[{piece:'Pawn',stat:'speed',before:4,after:5,unit:'m/s'}]});
assert.ok(measured.appliedValues[0].includes('4m/s → 5m/s'));
assert.ok(measured.detail.includes('50% → ≈40%'));
for(const [piece,after] of [['Knight',5],['Pawn',4]]) {
  const preview=presentCard(weeklyCard,'en',{appliedValues:[{piece,stat:'speed',before:4,after}]});
  assert.ok(!preview.detail.includes('≈'));
}
console.log('CrazyGames card presentation: 5 cards, supplied bonuses/applied values, actual pawn loss, fallback OK');
