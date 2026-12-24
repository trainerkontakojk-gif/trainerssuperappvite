-- Reset any Monitoring -> Model policy that uses GPT 6.3 Astra first. Keeps
-- usage history and every other price. Removes only the unchanged row seeded by
-- this migration; a row someone edited since apply stays.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.ai_model_policy WHERE model_id = 'gpt-6.3-astra'
  ) THEN
    RAISE EXCEPTION 'Reset GPT 6.3 Astra model policies before removing its pricing';
  END IF;
END;
$$;
DELETE FROM public.ai_pricing_settings
WHERE model_id = 'gpt-6.3-astra'
  AND input_price_usd_per_million = 8.00
  AND output_price_usd_per_million = 40.00
  AND cached_input_text_price_usd_per_million = 0.40
  AND input_text_price_usd_per_million IS NULL
  AND input_audio_price_usd_per_million IS NULL
  AND cached_input_audio_price_usd_per_million IS NULL
  AND output_text_price_usd_per_million IS NULL
  AND output_audio_price_usd_per_million IS NULL;
