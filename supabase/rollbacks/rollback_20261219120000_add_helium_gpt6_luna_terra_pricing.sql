-- Revert the model choices first (code), then reset any Monitoring -> Model
-- policy that uses these models. Keeps usage history and every other price.
-- Removes only the unchanged rows seeded by this migration; a row someone
-- edited since apply stays.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.ai_model_policy
    WHERE model_id IN ('gemini-helium', 'openai-gpt-6-luna', 'gpt-6.1-terra')
  ) THEN
    RAISE EXCEPTION 'Reset Helium, GPT 6 Luna (OpenAI) and GPT 6.1 Terra model policies before removing their pricing';
  END IF;
END;
$$;
DELETE FROM public.ai_pricing_settings
WHERE input_text_price_usd_per_million IS NULL
  AND input_audio_price_usd_per_million IS NULL
  AND cached_input_audio_price_usd_per_million IS NULL
  AND output_text_price_usd_per_million IS NULL
  AND output_audio_price_usd_per_million IS NULL
  AND (
    (model_id = 'gemini-helium'
      AND input_price_usd_per_million = 1.50
      AND output_price_usd_per_million = 7.50
      AND cached_input_text_price_usd_per_million = 0.075)
    OR (model_id = 'openai-gpt-6-luna'
      AND input_price_usd_per_million = 0.10
      AND output_price_usd_per_million = 0.50
      AND cached_input_text_price_usd_per_million = 0.01)
    OR (model_id = 'gpt-6.1-terra'
      AND input_price_usd_per_million = 1.00
      AND output_price_usd_per_million = 5.00
      AND cached_input_text_price_usd_per_million = 0.05)
  );
