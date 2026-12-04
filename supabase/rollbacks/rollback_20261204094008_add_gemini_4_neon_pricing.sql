-- Revert Neon selections and application code first. If Neon pricing already
-- existed before the migration, preserve it instead of running this rollback.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ai_model_policy WHERE model_id = 'gemini-4-neon') THEN
    RAISE EXCEPTION 'Reset Neon model policies before removing its pricing';
  END IF;

  DELETE FROM public.ai_pricing_settings
  WHERE model_id = 'gemini-4-neon'
    AND input_price_usd_per_million = 3.00
    AND output_price_usd_per_million = 15.00
    AND cached_input_text_price_usd_per_million = 0.15
    AND input_text_price_usd_per_million IS NULL
    AND input_audio_price_usd_per_million IS NULL
    AND cached_input_audio_price_usd_per_million IS NULL
    AND output_text_price_usd_per_million IS NULL
    AND output_audio_price_usd_per_million IS NULL;
END;
$$;
