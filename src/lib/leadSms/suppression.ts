import type { SupabaseClient } from "@supabase/supabase-js";
import { toMobile } from "./rules";

// A STOP applies across sales channels, including a second signup. Never
// interpret a failed permission lookup as permission to contact someone.
export async function salesBlocked(db: SupabaseClient, id: string, recipient?: string, phone?: string | null) {
  const columns = "id,email,phone,sms_phone,sms_state,sms_opted_out_at";
  const current = await db.from("leads").select(columns).eq("id", id).single();
  if (current.error || !current.data) return true;
  const lead = current.data;
  if (lead.sms_state === "opted_out" || lead.sms_opted_out_at) return true;
  const email = String(lead.email || "").trim().toLowerCase();
  if (recipient !== undefined && (!email || email !== recipient.trim().toLowerCase())) return true;
  const ids = new Set([id]);
  if (email) {
    const exact = email.replace(/[\\%_]/g, "\\$&");
    const matches = await db.from("leads").select(columns).ilike("email", exact).limit(101);
    if (matches.error || !matches.data || matches.data.length > 100) return true;
    for (const other of matches.data) {
      if (String(other.email).trim().toLowerCase() !== email) continue;
      if (other.sms_state === "opted_out" || other.sms_opted_out_at) return true;
      ids.add(other.id);
    }
  }
  const stopped = await db.from("lead_enrichments").select("id").in("lead_id", [...ids]).eq("status", "opted_out").limit(1);
  if (stopped.error || !stopped.data || stopped.data.length) return true;
  const phones = [lead.sms_phone, lead.phone, phone].map(toMobile).filter((p): p is string => !!p);
  if (!phones.length) return false;
  const denied = await db.from("sms_optouts").select("phone").in("phone", phones).limit(1);
  return !!denied.error || !denied.data || denied.data.length > 0;
}
