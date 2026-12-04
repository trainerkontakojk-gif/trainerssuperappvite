-- Gemini 4 Neon Standard paid tier in USD per million tokens.
-- https://aistudio.google.com/docs/pricing#gemini-4-neon
INSERT INTO public.ai_pricing_settings (
  model_id, input_price_usd_per_million, output_price_usd_per_million,
  cached_input_text_price_usd_per_million, updated_at
)
VALUES ('gemini-4-neon', 3.00, 15.00, 0.15, now())
ON CONFLICT (model_id) DO NOTHING;
