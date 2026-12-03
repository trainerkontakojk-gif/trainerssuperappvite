-- Gemini 4 Live standard pricing in USD per million tokens.
-- https://ai.google.dev/gemini-api/docs/pricing#gemini-4-live
INSERT INTO public.ai_pricing_settings (
  model_id,
  input_price_usd_per_million,
  output_price_usd_per_million,
  input_text_price_usd_per_million,
  input_audio_price_usd_per_million,
  output_text_price_usd_per_million,
  output_audio_price_usd_per_million,
  updated_at
)
VALUES ('gemini-4-live', 3.00, 12.00, 0.75, 3.00, 4.50, 12.00, now())
ON CONFLICT (model_id) DO NOTHING;
