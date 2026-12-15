-- Optional shop, deliberately separate from legacy account-progress cosmetics.
-- Apply after 20260918_quest_mvp.sql. No existing completion is backfilled.
BEGIN;

CREATE TABLE IF NOT EXISTS public.shop_v1_activation (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  activated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO public.shop_v1_activation(id) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.shop_v1_wallets (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0)
);
CREATE TABLE IF NOT EXISTS public.shop_v1_earnings (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  period_id text NOT NULL REFERENCES public.quest_periods(period_id) ON DELETE RESTRICT,
  quest_id text NOT NULL,
  condition_version integer NOT NULL,
  amount integer NOT NULL CHECK (amount IN (10,20)),
  PRIMARY KEY (user_id,period_id,quest_id,condition_version)
);
CREATE TABLE IF NOT EXISTS public.shop_v1_purchases (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  sku text NOT NULL CHECK (sku IN ('B01','N01','B02','N02','B03','N03')),
  price integer NOT NULL CHECK (price IN (10,60,150)),
  PRIMARY KEY (user_id,request_id),
  UNIQUE (user_id,sku)
);
CREATE TABLE IF NOT EXISTS public.shop_v1_equipment (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slot text NOT NULL CHECK (slot IN ('title','frame','background')),
  sku text NOT NULL CHECK (sku IN ('B01','N01','B02','N02','B03','N03')),
  PRIMARY KEY (user_id,slot),
  UNIQUE (user_id,sku)
);

ALTER TABLE public.shop_v1_activation ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_v1_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_v1_earnings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_v1_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_v1_equipment ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_v1_activation, public.shop_v1_wallets, public.shop_v1_earnings,
  public.shop_v1_purchases, public.shop_v1_equipment FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._shop_v1_auth(p_expected_user_id uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean,false) THEN
    RAISE EXCEPTION 'shop_authentication_required' USING ERRCODE='42501';
  END IF;
  IF p_expected_user_id IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'shop_account_mismatch' USING ERRCODE='42501';
  END IF;
  RETURN v_user;
END;
$$;

CREATE OR REPLACE FUNCTION public._shop_v1_slot(p_sku text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_sku WHEN 'B01' THEN 'title' WHEN 'N01' THEN 'title'
    WHEN 'B02' THEN 'frame' WHEN 'N02' THEN 'frame'
    WHEN 'B03' THEN 'background' WHEN 'N03' THEN 'background' END;
$$;

-- Call only while holding the per-user quest advisory lock. Qualify by the
-- server-written updated_at, since completed_at comes from client event time.
CREATE OR REPLACE FUNCTION public._shop_v1_claim(p_user_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_earned integer;
BEGIN
  INSERT INTO public.shop_v1_wallets(user_id) VALUES (p_user_id) ON CONFLICT DO NOTHING;
  WITH newly_claimed AS (
    INSERT INTO public.shop_v1_earnings(user_id,period_id,quest_id,condition_version,amount)
    SELECT q.user_id,q.period_id,q.quest_id,q.condition_version,
      CASE p.cadence WHEN 'daily' THEN 10 ELSE 20 END
    FROM public.account_quest_progress q
    JOIN public.quest_periods p ON p.period_id=q.period_id
    CROSS JOIN public.shop_v1_activation a
    WHERE a.id AND q.user_id=p_user_id AND q.status='completed'
      AND q.updated_at >= a.activated_at AND p.starts_at <= q.updated_at
      AND q.updated_at < p.ends_at AND p.cadence IN ('daily','weekly')
      AND q.condition_version=1 AND p.catalogue_version=1
      AND EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(p.definitions) AS d(item)
        WHERE d.item->>'id'=q.quest_id AND d.item->>'conditionVersion'='1')
    ON CONFLICT (user_id,period_id,quest_id,condition_version) DO NOTHING
    RETURNING amount
  ) SELECT coalesce(sum(amount),0)::integer INTO v_earned FROM newly_claimed;
  UPDATE public.shop_v1_wallets SET balance=balance+v_earned WHERE user_id=p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public._shop_v1_state(p_user_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT pg_catalog.jsonb_build_object(
    'balance',(SELECT balance FROM public.shop_v1_wallets WHERE user_id=p_user_id),
    'owned',coalesce((SELECT pg_catalog.jsonb_agg(sku ORDER BY sku) FROM public.shop_v1_purchases WHERE user_id=p_user_id),'[]'::jsonb),
    'equipped',coalesce((SELECT pg_catalog.jsonb_agg(sku ORDER BY sku) FROM public.shop_v1_equipment WHERE user_id=p_user_id),'[]'::jsonb)
  );
$$;

CREATE OR REPLACE FUNCTION public.get_shop_v1(p_expected_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid;
BEGIN
  v_user := public._shop_v1_auth(p_expected_user_id);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text,7319));
  PERFORM public._shop_v1_claim(v_user);
  RETURN public._shop_v1_state(v_user);
END;
$$;

CREATE OR REPLACE FUNCTION public.buy_shop_v1(
  p_expected_user_id uuid,p_sku text,p_price integer,p_request_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid; v_price integer; v_existing public.shop_v1_purchases%ROWTYPE;
BEGIN
  v_user := public._shop_v1_auth(p_expected_user_id);
  v_price := CASE WHEN p_sku IN ('B01','N01') THEN 10
    WHEN p_sku IN ('B02','N02') THEN 60
    WHEN p_sku IN ('B03','N03') THEN 150 END;
  IF v_price IS NULL OR p_price IS DISTINCT FROM v_price OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'shop_invalid_purchase' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text,7319));
  PERFORM public._shop_v1_claim(v_user);
  SELECT * INTO v_existing FROM public.shop_v1_purchases
    WHERE user_id=v_user AND request_id=p_request_id;
  IF FOUND THEN
    IF v_existing.sku IS DISTINCT FROM p_sku OR v_existing.price IS DISTINCT FROM p_price THEN
      RAISE EXCEPTION 'shop_request_mismatch' USING ERRCODE='22023';
    END IF;
    RETURN public._shop_v1_state(v_user);
  END IF;
  IF EXISTS (SELECT 1 FROM public.shop_v1_purchases WHERE user_id=v_user AND sku=p_sku) THEN
    RAISE EXCEPTION 'shop_already_owned' USING ERRCODE='22023';
  END IF;
  UPDATE public.shop_v1_wallets SET balance=balance-v_price
    WHERE user_id=v_user AND balance>=v_price;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'shop_insufficient_balance' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.shop_v1_purchases(user_id,request_id,sku,price)
    VALUES (v_user,p_request_id,p_sku,v_price);
  RETURN public._shop_v1_state(v_user);
END;
$$;

CREATE OR REPLACE FUNCTION public.equip_shop_v1(
  p_expected_user_id uuid,p_sku text,p_equipped boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid; v_slot text;
BEGIN
  v_user := public._shop_v1_auth(p_expected_user_id);
  v_slot := public._shop_v1_slot(p_sku);
  IF v_slot IS NULL OR p_equipped IS NULL THEN
    RAISE EXCEPTION 'shop_invalid_equipment' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text,7319));
  PERFORM public._shop_v1_claim(v_user);
  IF p_equipped THEN
    IF NOT EXISTS (SELECT 1 FROM public.shop_v1_purchases WHERE user_id=v_user AND sku=p_sku) THEN
      RAISE EXCEPTION 'shop_item_not_owned' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.shop_v1_equipment(user_id,slot,sku) VALUES (v_user,v_slot,p_sku)
      ON CONFLICT (user_id,slot) DO UPDATE SET sku=excluded.sku;
  ELSE
    DELETE FROM public.shop_v1_equipment WHERE user_id=v_user AND sku=p_sku;
  END IF;
  RETURN public._shop_v1_state(v_user);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_player_shop_v1(p_user_id uuid)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._shop_v1_auth(auth.uid());
  RETURN coalesce((SELECT pg_catalog.array_agg(sku ORDER BY sku)
    FROM public.shop_v1_equipment WHERE user_id=p_user_id),ARRAY[]::text[]);
END;
$$;

REVOKE ALL ON FUNCTION public._shop_v1_auth(uuid), public._shop_v1_slot(text),
  public._shop_v1_claim(uuid), public._shop_v1_state(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_shop_v1(uuid), public.buy_shop_v1(uuid,text,integer,uuid),
  public.equip_shop_v1(uuid,text,boolean), public.get_player_shop_v1(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_shop_v1(uuid), public.buy_shop_v1(uuid,text,integer,uuid),
  public.equip_shop_v1(uuid,text,boolean), public.get_player_shop_v1(uuid) TO authenticated;
COMMIT;
