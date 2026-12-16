// Runs the instant lead email for one stored lead: checks, live prices, Claude email, then a Gmail
// draft (or a send, in auto mode when the email is confident and clean) and a text to Heath.

import { salesBlocked } from "@/lib/leadSms/suppression";
import { isSocial07, introFor, canIntroduce } from "./intro";
import { getServiceSupabase } from "@/lib/supabase";
import { runChecks, type CheckResults } from "./checks";
import { composeEmail, type ComposeResult } from "./compose";
import { createDraft, getGmail, sendNow, alertHeath } from "./deliver";
import type { InstantLeadForm } from "./form";
import { fetchLivePackages, PACKAGES_URL, type LivePackage } from "./packages";
import { isSmartWebsiteLead, processSmartWebsiteLead } from "./smartWebsite";

export type InstantMode = "draft" | "auto" | "off";

export interface PreparedEmail {
  checks: CheckResults;
  packages: LivePackage[] | null;
  packagesError: string | null;
  composed: ComposeResult;
  ms: number;
}

export async function getMode(): Promise<InstantMode> {
  const { data } = await getServiceSupabase().from("settings").select("value").eq("key", "instant_email_mode").maybeSingle();
  const v = (data?.value as string | undefined) ?? process.env.INSTANT_EMAIL_MODE ?? "draft";
  return v === "auto" || v === "off" ? v : "draft";
}

function melbourneToday() {
  return new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
}

export async function prepareEmail(form: InstantLeadForm): Promise<PreparedEmail> {
  const start = Date.now();
  const [checks, pkg] = await Promise.all([
    runChecks(form),
    fetchLivePackages().then((p) => ({ packages: p.packages, error: null as string | null })).catch((e) => ({ packages: null, error: e instanceof Error ? e.message : String(e) })),
  ]);
  const composed = await composeEmail(form, checks.facts, pkg.packages, melbourneToday(), checks.checks.gbp?.region ?? null);
  return { checks, packages: pkg.packages, packagesError: pkg.error, composed, ms: Date.now() - start };
}

// Auto mode only sends what needs no judgement call; everything else becomes a draft for Heath
export function autoSendBlockers(p: PreparedEmail): string[] {
  const e = p.composed.email;
  const blockers: string[] = [];
  if (!p.composed.validation.ok) blockers.push(`validation: ${p.composed.validation.errors[0]}`);
  if (!p.packages) blockers.push("live prices unavailable");
  if (e.confidence !== "high") blockers.push(`confidence ${e.confidence}`);
  if (e.fit !== "good") blockers.push(`fit ${e.fit}`);
  if (p.checks.facts.some((f) => f.area === "identity")) blockers.push("business identity unconfirmed");
  return blockers;
}

function firstNameGuess(form: InstantLeadForm) {
  const n = form.name.trim();
  if (!n || /[|&@\d]/.test(n) || n.split(/\s+/).length > 3) {
    const c = form.company.trim();
    return c && c.split(/\s+/).length <= 2 && !/[|&@\d]/.test(c) ? c.split(/\s+/)[0] : "";
  }
  return n.split(/\s+/)[0];
}

// Used when the checks or Claude fail, so the lead still gets a reply from Heath
export function fallbackEmail(form: InstantLeadForm) {
  const first = firstNameGuess(form);
  const business = form.businessCandidates[0] || "your business";
  const what = form.helpWith.includes("social_media") ? "social media" : form.helpWith.includes("website") ? "your website" : "marketing";
  return {
    subject: `Your enquiry about ${what}`,
    body: [
      `Hi ${first || "there"},`,
      "",
      `Thanks for reaching out about ${what} for ${business}.`,
      "",
      "I'm having a look at your Google profile, website and socials now, and I'll send through the first few things I'd focus on. I do all the work myself, here in Australia.",
      "",
      "In the meantime, here's what's included in each plan:",
      PACKAGES_URL,
      "",
      "What's the main thing you'd like more of at the moment?",
      "",
      "Thanks,",
      "Heath",
    ].join("\n"),
  };
}

export async function processEnrichment(id: string) {
  const db = getServiceSupabase();
  const touch = (patch: Record<string, unknown>) => db.from("lead_enrichments").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  const { data: row, error } = await db.from("lead_enrichments").select("id, lead_id, form").eq("id", id).single();
  if (error || !row) throw new Error(`Enrichment ${id} not found`);
  const form = row.form as InstantLeadForm;
  const business = form.businessCandidates[0] || form.company || form.name;
  const what = form.helpWithRaw ? form.helpWithRaw.replace(/_/g, " ") : form.helpWith.join(", ").replace(/_/g, " ");

  const mode = await getMode();
  if (mode === "off") {
    await touch({ status: "skipped", mode });
    return;
  }
  const leadId = row.lead_id;
  const blocked = () => salesBlocked(db, leadId, form.email, form.phone);
  if (!leadId || await blocked()) {
    await touch({ status: "skipped", mode, error: "Suppressed or permission unavailable" });
    return;
  }
  // Smart Website leads get the $99 reply, not a Foundation/Growth pitch (Heath, 8 Nov 2026)
  if (isSmartWebsiteLead(form)) {
    await processSmartWebsiteLead(id, { source: form.platform, campaign: form.campaignName, ad: form.adName });
    return;
  }
  const claim = await db.from("lead_enrichments").update({ status: "checking", mode })
    .eq("id", id).eq("status", "received").select("id").maybeSingle();
  if (claim.error) throw claim.error;
  if (!claim.data) return;
  const intro = introFor(form);
  if (isSocial07(form) && form.previouslyEmailed) {
    await touch({ status: "skipped", error: "Lead Gen #07 already contacted" });
    return;
  }
  if (intro && !form.previouslyEmailed) {
    let attempted = false;
    try {
      const lead = await db.from("leads").select("stage,last_contacted,archived,instant_flow,source")
        .eq("id", leadId).single();
      if (!lead.data || !canIntroduce(form, lead.data)) {
        await touch({status: "skipped", error: "Existing contact, excluded form or missing Meta identification"});
        return;
      }
      const ctx = await getGmail();
      const previous = await ctx.gmail.users.messages.list({userId: "me", q: `{in:sent in:drafts} to:${form.email}`, maxResults: 1});
      if (previous.data.messages?.length) {
        await touch({ status: "skipped", error: "Existing Gmail conversation or draft" });
        return;
      }
      const reservation = await db.from("lead_enrichments").update({
        ...(intro.plan ? { recommended_plan: intro.plan } : {}),
        intro_recipient: form.email.toLowerCase(), email_subject: intro.subject, email_body: intro.body
      }).eq("id", id).eq("status", "checking").select("id").single();
      if (reservation.error?.code === "23505") {
        await touch({ status: "skipped", error: "Introduction already claimed" });
        return;
      }
      if (reservation.error) throw reservation.error;
      if (await blocked()) {
        await touch({status:"skipped",error:"Suppressed before dispatch"});
        return;
      }
      const sending = mode === "auto";
      attempted = true;
      const m = sending ? await sendNow(ctx,form.email,intro.subject,intro.body)
        : await createDraft(ctx,form.email,intro.subject,intro.body);
      if (!m.messageId) throw new Error("Missing Gmail receipt");
      const now = new Date().toISOString();
      const receipt = await touch({status: sending ? "sent" : "drafted", sent_at: sending ? now : null,
        gmail_message_id:m.messageId, gmail_thread_id:m.threadId, gmail_draft_id:"draftId" in m ? m.draftId : null});
      if (receipt.error) throw receipt.error;
      await db.from("leads").update({instant_flow:true, updated_at:now}).eq("id",leadId);
      await alertHeath(`Meta enquiry from ${business}. ${sending ? "Intro sent" : "Intro draft ready in Gmail"}. ${intro.subject}`).catch(()=>null);
    } catch {
      await touch({status:"failed",error: attempted ? "Verify Gmail before retrying introduction" : "Introduction checks failed"});
      await alertHeath(`Check Gmail for ${business} before replying. Intro could not be confirmed.`).catch(()=>null);
    }
    return;
  }

  try {
    const p = await prepareEmail(form);
    const e = p.composed.email;
    const blockers = autoSendBlockers(p);
    const send = mode === "auto" && blockers.length === 0;
    const ctx = await getGmail();
    const now = new Date().toISOString();
    const common = {
      facts: { facts: p.checks.facts, checks: p.checks.checks, errors: p.checks.errors, packagesError: p.packagesError, autoSendBlockers: blockers },
      email_subject: e.subject,
      email_body: e.body,
      recommended_plan: e.recommended_plan,
      fit: e.fit,
      confidence: e.confidence,
      notes_for_heath: e.notes_for_heath,
      validation: p.composed.validation,
      cost_usd: Math.round(p.checks.costUsd * 10000) / 10000,
      timings: { totalMs: p.ms, checksMs: p.checks.timingsMs, claude: { model: p.composed.model, attempts: p.composed.attempts, usage: p.composed.usage } },
    };

    if (await blocked()) {
      await touch({status:"skipped",error:"Suppressed before dispatch"});
      return;
    }
    if (send) {
      const s = await sendNow(ctx, form.email, e.subject, e.body);
      await touch({ ...common, status: "sent", sent_at: now, gmail_message_id: s.messageId, gmail_thread_id: s.threadId });
      if (row.lead_id) await db.from("leads").update({ instant_flow: true, last_contacted: now, updated_at: now }).eq("id", row.lead_id);
      await alertHeath(`Sent to ${business} (wants ${what}): "${e.subject}". ${e.notes_for_heath}`).catch((err) => console.error("[instant] text failed", err));
    } else {
      const d = await createDraft(ctx, form.email, e.subject, e.body);
      await touch({ ...common, status: "drafted", gmail_draft_id: d.draftId, gmail_message_id: d.messageId, gmail_thread_id: d.threadId });
      if (row.lead_id) await db.from("leads").update({ instant_flow: true, updated_at: now }).eq("id", row.lead_id);
      const check = p.composed.validation.ok ? "" : ` CHECK before sending: ${p.composed.validation.errors[0]}`;
      await alertHeath(`New Meta lead: ${business} wants ${what}. Draft ready in Gmail: "${e.subject}". ${e.notes_for_heath}${check}`).catch((err) => console.error("[instant] text failed", err));
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[instant] run failed", id, message);
    await touch({ status: "failed", error: message.slice(0, 1000) });
    try {
      const fb = fallbackEmail(form);
      const ctx = await getGmail();
      const d = await createDraft(ctx, form.email, fb.subject, fb.body);
      await touch({ status: "drafted", email_subject: fb.subject, email_body: fb.body, gmail_draft_id: d.draftId, gmail_message_id: d.messageId, gmail_thread_id: d.threadId, error: `fallback draft: ${message}`.slice(0, 1000) });
      if (row.lead_id) await db.from("leads").update({ instant_flow: true }).eq("id", row.lead_id);
      await alertHeath(`New Meta lead: ${business} wants ${what}. The automatic check failed, so a plain draft is in Gmail. Add a finding before sending.`).catch(() => null);
    } catch (fallbackErr) {
      // Leave instant_flow false so the old 24-hour follow-up still covers this lead
      console.error("[instant] fallback draft failed", fallbackErr);
      await alertHeath(`New Meta lead: ${business} (${form.email}). The automatic email failed completely. Please reply by hand.`).catch(() => null);
    }
  }
}
