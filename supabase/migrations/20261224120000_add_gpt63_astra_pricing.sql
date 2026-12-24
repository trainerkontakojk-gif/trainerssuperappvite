-- Standard short-context rates in USD per million tokens, checked 2026-12-24:
--   https://developers.openai.com/api/docs/models/gpt-6.3-astra
--   input 8.00, cached input 0.40, output 40.00
-- Recorded audio is billed as input tokens (1,200 per minute, the 2x audio
-- multiplier included), so there is no separate audio rate.
-- Add only: every other price and old logs stay.
INSERT INTO public.ai_pricing_settings (
  model_id, input_price_usd_per_million, output_price_usd_per_million,
  cached_input_text_price_usd_per_million, updated_at
)
VALUES ('gpt-6.3-astra', 8.00, 40.00, 0.40, now())
ON CONFLICT (model_id) DO NOTHING;
