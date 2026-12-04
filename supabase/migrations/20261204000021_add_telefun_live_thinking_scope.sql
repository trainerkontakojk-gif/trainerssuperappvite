-- Add the voice simulation scope to the existing audited thinking policy.
ALTER TABLE public.ai_thinking_policy
  DROP CONSTRAINT ai_thinking_policy_scope_check,
  ADD CONSTRAINT ai_thinking_policy_scope_check CHECK (scope IN (
    'ketik_reply', 'ketik_review', 'pdkt_reply', 'pdkt_evaluation',
    'telefun_live', 'telefun_transcription', 'telefun_assessment',
    'telefun_coaching', 'sidak_forecast'
  ));

ALTER TABLE public.ai_thinking_policy_audit
  DROP CONSTRAINT ai_thinking_policy_audit_scope_check,
  ADD CONSTRAINT ai_thinking_policy_audit_scope_check CHECK (scope IN (
    'ketik_reply', 'ketik_review', 'pdkt_reply', 'pdkt_evaluation',
    'telefun_live', 'telefun_transcription', 'telefun_assessment',
    'telefun_coaching', 'sidak_forecast'
  ));
