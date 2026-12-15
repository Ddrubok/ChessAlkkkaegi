import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { PGlite } = await import(process.env.PGLITE_MODULE
  ? pathToFileURL(process.env.PGLITE_MODULE).href
  : '../../.orca/sql-check/node_modules/@electric-sql/pglite/dist/index.js');

const db = new PGlite();
const alice = '00000000-0000-4000-8000-000000000001';
const bob = '00000000-0000-4000-8000-000000000002';
const request = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const migration = await readFile(new URL('../migrations/202612150001_shop_v1.sql', import.meta.url), 'utf8');

async function asUser(id, sql, params = [], anonymous = false) {
  await db.exec('SET ROLE authenticated');
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('test.anonymous',$2,false)", [id, String(anonymous)]);
  try { return (await db.query(sql, params)).rows; }
  finally { await db.exec('RESET ROLE'); }
}
const state = id => asUser(id, 'SELECT public.get_shop_v1($1) AS result', [id]).then(rows => rows[0].result);
const buy = (id, sku, price, n) => asUser(id, 'SELECT public.buy_shop_v1($1,$2,$3,$4) AS result', [id, sku, price, request(n)]).then(rows => rows[0].result);
const equip = (id, sku, on) => asUser(id, 'SELECT public.equip_shop_v1($1,$2,$3) AS result', [id, sku, on]).then(rows => rows[0].result);

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT jsonb_build_object('is_anonymous',coalesce(nullif(current_setting('test.anonymous',true),''),'false')::boolean) $$;
    GRANT USAGE ON SCHEMA public,auth TO authenticated,anon;
    CREATE TABLE public.quest_periods(period_id text PRIMARY KEY,cadence text NOT NULL,starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,catalogue_version integer NOT NULL,definitions jsonb NOT NULL);
    CREATE TABLE public.account_quest_progress(user_id uuid NOT NULL REFERENCES auth.users(id),period_id text NOT NULL REFERENCES public.quest_periods(period_id),quest_id text NOT NULL,condition_version integer NOT NULL,status text NOT NULL,updated_at timestamptz NOT NULL,PRIMARY KEY(user_id,period_id,quest_id,condition_version));
    REVOKE ALL ON public.quest_periods,public.account_quest_progress FROM PUBLIC,anon,authenticated;
    INSERT INTO auth.users VALUES ('${alice}'),('${bob}');
    INSERT INTO public.quest_periods VALUES
      ('daily:old','daily',now()-interval '2 days',now()+interval '1 day',1,'[{"id":"daily-wins","conditionVersion":1}]'),
      ('daily:new','daily',now()-interval '2 days',now()+interval '1 day',1,'[{"id":"daily-wins","conditionVersion":1},{"id":"daily-piece-types","conditionVersion":1},{"id":"daily-puzzle-clears","conditionVersion":1}]'),
      ('weekly:new','weekly',now()-interval '2 days',now()+interval '1 day',1,'[{"id":"weekly-wins","conditionVersion":1},{"id":"weekly-piece-types","conditionVersion":1},{"id":"weekly-puzzle-clears","conditionVersion":1}]');
    INSERT INTO public.account_quest_progress VALUES
      ('${alice}','daily:old','daily-wins',1,'completed',now()-interval '1 day');
  `);
  await db.exec(migration);
  assert.deepEqual(await state(alice), { balance: 0, owned: [], equipped: [] });
  await db.query(`INSERT INTO public.account_quest_progress VALUES
    ($1,'daily:new','daily-wins',1,'completed',clock_timestamp()),
    ($1,'weekly:new','weekly-wins',1,'completed',clock_timestamp()),
    ($2,'daily:new','daily-wins',1,'completed',clock_timestamp())`, [alice, bob]);
  assert.equal((await state(alice)).balance, 30);
  assert.equal((await state(alice)).balance, 30);
  assert.equal((await state(bob)).balance, 10);
  assert.deepEqual(await buy(alice, 'B01', 10, 1), { balance: 20, owned: ['B01'], equipped: [] });
  assert.deepEqual(await buy(alice, 'B01', 10, 1), { balance: 20, owned: ['B01'], equipped: [] });
  await assert.rejects(buy(alice, 'N01', 10, 1), /shop_request_mismatch/);
  await assert.rejects(buy(alice, 'B02', 60, 2), /shop_insufficient_balance/);
  await assert.rejects(buy(alice, 'N01', 60, 3), /shop_invalid_purchase/);
  await assert.rejects(equip(alice, 'N01', true), /shop_item_not_owned/);
  assert.deepEqual((await equip(alice, 'B01', true)).equipped, ['B01']);
  assert.deepEqual((await equip(alice, 'B01', false)).equipped, []);
  await db.query(`INSERT INTO public.account_quest_progress VALUES
    ($1,'daily:new','daily-piece-types',1,'completed',clock_timestamp()),
    ($1,'daily:new','daily-puzzle-clears',1,'completed',clock_timestamp()),
    ($1,'weekly:new','weekly-piece-types',1,'completed',clock_timestamp()),
    ($1,'weekly:new','weekly-puzzle-clears',1,'completed',clock_timestamp())`, [alice]);
  assert.equal((await state(alice)).balance, 80);
  assert.equal((await buy(alice, 'N02', 60, 4)).balance, 20);
  assert.deepEqual((await equip(alice, 'N02', true)).equipped, ['N02']);
  assert.equal((await buy(alice, 'N01', 10, 5)).balance, 10);
  assert.deepEqual((await equip(alice, 'B01', true)).equipped, ['B01', 'N02']);
  assert.deepEqual((await equip(alice, 'N01', true)).equipped, ['N01', 'N02']);
  assert.deepEqual((await equip(alice, 'B01', false)).equipped, ['N01', 'N02']);
  assert.deepEqual((await asUser(bob, 'SELECT public.get_player_shop_v1($1) AS result', [alice]))[0].result, ['N01', 'N02']);
  await db.query("UPDATE public.quest_periods SET ends_at=clock_timestamp()-interval '1 second' WHERE period_id='weekly:new'");
  assert.equal((await state(alice)).balance, 10);
  await db.exec(`INSERT INTO public.quest_periods VALUES
    ('daily:closing','daily',clock_timestamp()-interval '1 hour',clock_timestamp()+interval '500 milliseconds',1,'[{"id":"daily-wins","conditionVersion":1}]')`);
  await db.query(`INSERT INTO public.account_quest_progress VALUES
    ($1,'daily:closing','daily-wins',1,'completed',clock_timestamp())`, [alice]);
  await db.exec("SELECT pg_sleep(0.6)");
  assert.equal((await state(alice)).balance, 20);
  await assert.rejects(asUser(alice, 'SELECT public.get_shop_v1($1)', [bob]), /shop_account_mismatch/);
  await assert.rejects(asUser(alice, 'SELECT public.get_shop_v1($1)', [alice], true), /shop_authentication_required/);
  await assert.rejects(asUser(alice, 'SELECT * FROM public.shop_v1_wallets'), /permission denied/);
  await assert.rejects(asUser(alice, 'UPDATE public.shop_v1_wallets SET balance=100000'), /permission denied/);
  await db.exec(migration);
  assert.equal((await state(alice)).balance, 20);
  console.log('PASS shop v1 SQL: no retro credit, once per quest, fixed prices, insufficient funds, idempotent purchase, equipment, public opponent, access controls, migration rerun');
} finally {
  await db.close();
}
