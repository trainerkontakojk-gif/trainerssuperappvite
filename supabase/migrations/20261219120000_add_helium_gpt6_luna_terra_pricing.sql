-- Standard paid tier in USD per million tokens, checked 2026-12-19.
-- Gemini Helium (replaces Gemini 4 Hydrogen as a choice):
--   https://aistudio.google.com/docs/pricing#gemini-helium
--   input 1.50; output (including thinking) 7.50; implicit cached input 0.075.
-- GPT 6 Luna direct from OpenAI (registry id openai-gpt-6-luna, wire name
-- gpt-6-luna) and GPT 6.1 Terra, short-context rates (up to 272K input tokens):
--   https://developers.openai.com/api/docs/pricing
--   gpt-6-luna input 0.10, cached input 0.01, output 0.50
--   gpt-6.1-terra input 1.00, cached input 0.05, output 5.00
-- Add only: keep Hydrogen and GPT 5.6 Luna rows, every other price and old logs.
INSERT INTO public.ai_pricing_settings (
  model_id, input_price_usd_per_million, output_price_usd_per_million,
  cached_input_text_price_usd_per_million, updated_at
)
VALUES
  ('gemini-helium', 1.50, 7.50, 0.075, now()),
  ('openai-gpt-6-luna', 0.10, 0.50, 0.01, now()),
  ('gpt-6.1-terra', 1.00, 5.00, 0.05, now())
ON CONFLICT (model_id) DO NOTHING;
