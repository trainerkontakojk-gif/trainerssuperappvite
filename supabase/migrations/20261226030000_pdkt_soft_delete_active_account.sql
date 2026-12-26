-- Deleting a PDKT email requires an active account.
--
-- The function checked only profiles.role. A signup can request the trainer
-- role and stays 'pending' until approved, and a deleted account keeps its
-- role, so either could delete any email by calling the RPC directly with its
-- id. active_profile_role() is NULL for pending, deleted and expired accounts.
-- Signature, grants and the rules for active accounts do not change.
CREATE OR REPLACE FUNCTION public.soft_delete_pdkt_mailbox_item(p_mailbox_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID;
    v_actor_role TEXT;
    v_creator_id UUID;
BEGIN
    v_actor_id := auth.uid();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    v_actor_role := app_internal.active_profile_role();
    IF v_actor_role IS NULL THEN
        RAISE EXCEPTION 'FORBIDDEN: akun tidak aktif' USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(created_by_user_id, user_id) INTO v_creator_id FROM public.pdkt_mailbox_items WHERE id = p_mailbox_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Mailbox item not found';
    END IF;

    -- Policy: admin/trainer can delete any. Others only their own.
    IF LOWER(TRIM(v_actor_role)) IN ('admin', 'trainer') OR v_creator_id = v_actor_id THEN
        UPDATE public.pdkt_mailbox_items
        SET status = 'deleted',
            deleted_at = now(),
            updated_at = now()
        WHERE id = p_mailbox_id;
    ELSE
        RAISE EXCEPTION 'Forbidden: Anda hanya dapat menghapus email yang Anda buat sendiri.';
    END IF;
END;
$$;
