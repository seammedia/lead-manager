import { confirmation } from "./sampleCopy";
import { reviewDraft } from "./sampleDraft";
// Social manager intake only. Keep delivery mode and suppression checks in the shared sender.
import { getServiceSupabase } from "@/lib/supabase";
import { alertHeath, createDraft, getGmail, sendNow } from "./deliver";
import type { InstantLeadForm } from "./form";
import type { GuideQualifier } from "./guide";
import { salesBlocked } from "@/lib/leadSms/suppression";
import { getMode } from "./run";

import { socialManagerMessages } from "./socialManagerCopy";

export async function processSocialManagerLead(id: string, utm: { source: string | null; campaign: string | null; ad: string | null }, qual: GuideQualifier, social: string | null) {
  const db = getServiceSupabase();
  const touch = (patch: Record<string, unknown>) => db.from("lead_enrichments").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  const { data: row, error } = await db.from("lead_enrichments").select("id, lead_id, form").eq("id", id).single();
  if (error || !row) throw new Error(`Social manager lead ${id} not found`);
  const form = row.form as InstantLeadForm & {sample199?:boolean;handle:string};
  const who = [form.name, form.company].filter(Boolean).join(", ");
  const extra = [qual.industry, qual.budget, form.trade && `Does: ${form.trade}`, form.website && `Site: ${form.website}`, social && `Social: ${social}`, utm.ad && `Ad: ${utm.ad}`].filter(Boolean).join(" | ");
  const callLine = `${form.phone ?? "no number"} | ${form.email}${extra ? ` | ${extra}` : ""}`;
  const { subject, email, plan } = form.sample199 ? confirmation(form) : socialManagerMessages(form, qual);
  const now = new Date().toISOString();

  try {
    const mode = await getMode();
    if (mode === "off" || !row.lead_id || await salesBlocked(db, row.lead_id, form.email, form.phone)) {
      await touch({ status: "skipped", mode, error: "Disabled, suppressed or permission unavailable" });
      return false;
    }
    const ctx = await getGmail();
    let review = "";
    if (form.sample199) {
      const claim=await db.from("lead_enrichments").update({status:"checking"}).eq("id",id).eq("status","received").select("id").maybeSingle();
      if(!claim.data)return false;
      try {
        const draft=await reviewDraft(ctx,form,id);
        await touch({facts:{sample_draft_id:draft}});
        review="Sample in Gmail Drafts. Search SM199 review.";
      } catch {
        review="Sample generation failed. Prepare manually.";
      }
      if(await salesBlocked(db,row.lead_id,form.email,form.phone)) {
        await touch({status:"skipped",mode});return false;
      }
    }
    if (mode === "auto") {
      const s = await sendNow(ctx, form.email, subject, email);
      await touch({ status: "sent", mode, sent_at: now, recommended_plan: plan, email_subject: subject, email_body: email, gmail_message_id: s.messageId, gmail_thread_id: s.threadId });
    } else {
      const d = await createDraft(ctx, form.email, subject, email);
      await touch({ status: "drafted", mode, recommended_plan: plan, email_subject: subject, email_body: email, gmail_draft_id: d.draftId, gmail_message_id: d.messageId, gmail_thread_id: d.threadId });
    }
    if (row.lead_id) await db.from("leads").update({ instant_flow: true, last_contacted: mode === "auto" ? now : undefined, updated_at: now }).eq("id", row.lead_id);
    const sent = mode === "auto" ? "Reply emailed" : "Reply is in Drafts";
    await alertHeath(`Social media manager lead, email first${qual.qualified === false ? ", DON'T CALL" : ""}: ${who}. ${callLine}. ${sent}. ${plan}. ${review}`, ctx).catch((err) => console.error("[social-manager] alert failed", err));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[social-manager] send failed", id, message);
    await touch({ status: "failed", error: message.slice(0, 1000) });
    await alertHeath(`Social media manager lead, the email FAILED so reply by hand: ${who}. ${callLine}.`).catch(() => null);
  }
}
