import { confirmation, sampleCopy } from "@/lib/instant/sampleCopy";
import { graphic } from "@/lib/instant/sampleDraft";
import { NextRequest, NextResponse, after } from "next/server";
import { getServiceSupabase } from "@/lib/supabase";
import { normaliseLeadPayload } from "@/lib/instant/form";
import { alertHeath, getGmail } from "@/lib/instant/deliver";
import { GUIDES, guideFollowUp, guideMessages, processGuideLead, qualifierNote, readQualifier, sendGuideFollowUp, type GuideKind } from "@/lib/instant/guide";
import { processSmartWebsiteLead, smartWebsiteMessages } from "@/lib/instant/smartWebsite";
import { processWebsiteOfferLead, websiteOfferMessages } from "@/lib/instant/websiteOffer";
import { FINANCE_CHECK, HIGH_BUDGET_FLAG, isHighBudget } from "@/lib/instant/websiteOfferCopy";
import { processSocialManagerLead } from "@/lib/instant/socialManager";
import { socialManagerMessages, socialOffer } from "@/lib/instant/socialManagerCopy";
import { processQuickJobLead } from "@/lib/instant/quickJob";
import { QUICK_JOB_PLAN, looksLikeFinanceBroker, quickJobAlert, quickJobMessages, quickJobNextAction, quickJobNote, readQuickJob } from "@/lib/instant/quickJobCopy";
import { leadSmsEngine } from "@/lib/leadSms";

// Lead magnet opt-in (5 November 2026)
// POST /api/leads/guide, called by /api/guide-lead on seammedia.com.au when someone asks for the free guide.
//
// Header: x-api-key: LEAD_INTAKE_KEY (required)
// Body: name, company, email, phone_number, and any utm_* values.
//       offer: "smart-website" (from /smart-website, 8 Nov 2026) sends the Smart Website reply instead of the guide;
//       offer: "website-guide" (from /website-guide) sends the tradie website guide instead of the social one,
//       with optional trade and website.
//       offer: "website-offer" (from /website-offer, 17 Nov 2026) sends the website offer reply, with industry, budget,
//       trade and website.
//       offer: "social-manager" (from /social-media-manager, 19 Nov 2026) sends the social media manager reply
//       (budget-based reply), with industry, budget, trade, website and social (their Instagram or Facebook page).
//       offer: "quick-job" (from /quick-jobs, 25 Nov 2026) sends the one-off job reply, with job, budget, timing,
//       website and details. No guide, package or SMS follow-up.
// Query: ?dry_run=1 returns the emails and text without saving or sending anything.
//        ?followup_test=<enrichment id> sends that row's follow-up now (test addresses only).
//
// Saves the lead, responds straight away, then sends the guide and alerts Heath. It uses a lead_enrichments
// row, so /api/cron/instant-replies handles replies and opt-outs as it does for instant lead emails.

export const maxDuration = 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  const key = process.env.LEAD_INTAKE_KEY;
  if (!key || request.headers.get("x-api-key") !== key) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const testId = request.nextUrl.searchParams.get("followup_test");
  if (testId) {
    const { data: row } = await getServiceSupabase().from("lead_enrichments").select("id, lead_id, form, facts, gmail_thread_id, gmail_message_id, email_subject").eq("id", testId).single();
    if (!row || !String((row.form as { email?: string }).email).includes("+guide-test@")) {
      return NextResponse.json({ error: "Test addresses only" }, { status: 400 });
    }
    if (!await sendGuideFollowUp(await getGmail(), row)) return NextResponse.json({ ok: false }, { status: 409 });
    return NextResponse.json({ ok: true });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }

  const smart = body.offer === "smart-website";
  const websiteOffer = body.offer === "website-offer";
  const sample = body.offer === "social-199";
  const socialManager = sample || body.offer === "social-manager";
  const quickJob = body.offer === "quick-job" ? readQuickJob(body) : null;
  const social = socialManager && typeof body.social === "string" && body.social.trim() ? body.social.trim().slice(0, 200) : null;
  // offer "website-guide" comes from /website-guide (8 Nov 2026): the tradie website guide, leading with the Smart Website
  const kind: GuideKind = body.offer === "website-guide" ? "website" : "social";
  // Industry and monthly budget from the guide forms (10 Nov 2026); qualified "no" means don't call
  const qual = readQualifier(body);
  const form = normaliseLeadPayload(body);
  const brief = { ...form, handle:social || "" };
  if (sample && (!form.company || !form.name || !form.trade || !/^@?[a-zA-Z0-9_.]{1,30}$/.test(brief.handle) || /[\r\n]/.test(form.company+form.name+form.trade+form.email) || Math.max(form.company.length,form.trade.length)>90)) {
    return NextResponse.json({error:"Incomplete brief"},{status:400});
  }
  if(sample) qual.qualified=false;
  if (!EMAIL_RE.test(form.email)) {
    return NextResponse.json({ error: "A valid email is required" }, { status: 400 });
  }
  // So the pipeline note says what they asked for if they reply
  if (quickJob) form.helpWithRaw = quickJob.label;
  const finance = !!quickJob && looksLikeFinanceBroker(form, quickJob);
  const utm = {
    source: typeof body.utm_source === "string" ? body.utm_source : null,
    campaign: typeof body.utm_campaign === "string" ? body.utm_campaign : null,
    ad: typeof body.utm_content === "string" ? body.utm_content : null,
  };

  if (request.nextUrl.searchParams.get("dry_run") === "1") {
    if(sample) return NextResponse.json({...confirmation(brief),preview:sampleCopy(brief),png:(await graphic(brief)).toString("base64"),sms:null});
    if (quickJob) return NextResponse.json({ form, utm, quickJob, note: quickJobNote(quickJob, finance), alert: quickJobAlert(quickJob, form, utm.ad, "Dry run", finance), ...quickJobMessages(form, quickJob) });
    if (websiteOffer) return NextResponse.json({ form, utm, qual, note: qualifierNote(qual), ...websiteOfferMessages(form, qual) });
    if (socialManager) return NextResponse.json({ form, utm, qual, social, note: qualifierNote(qual), ...socialManagerMessages(form, qual) });
    return NextResponse.json(smart ? { form, utm, ...smartWebsiteMessages(form) } : { form, utm, kind, qual, note: qualifierNote(qual), ...guideMessages(form, kind, qual.qualified !== false), followUp: guideFollowUp(form, kind) });
  }

  const supabase = getServiceSupabase();
  const summary = [sample ? "Social sample $199/month + GST | Email only" : quickJob ? quickJobNote(quickJob, finance) : smart ? "Asked about the Smart Website ($99 a week)" : websiteOffer ? "Asked about the website offer" : socialManager ? `Social media enquiry. Suggested offer: ${socialOffer(qual.budget).plan}` : GUIDES[kind].summary, !sample && !smart && !quickJob && qualifierNote(qual), social && `Social: ${social}`, utm.campaign && `Campaign: ${utm.campaign}`, utm.ad && `Ad: ${utm.ad}`].filter(Boolean).join(" | ");

  const { data: existing } = await supabase.from("leads").select("id, notes").eq("email", form.email).order("created_at", { ascending: false }).limit(1);
  let leadId = existing?.[0]?.id as string | undefined;
  if (!leadId) {
    const { data: lead, error } = await supabase
      .from("leads")
      .insert({
        name: form.name || "Unknown",
        email: form.email,
        company: form.company || "",
        phone: form.phone,
        stage: (socialManager || (!quickJob && !websiteOffer && !smart)) ? "pending_contact" : "contacted_1",
        source: "meta_ads",
        owner: "Heath",
        conversion_probability: 30,
        notes: summary,
        ...(quickJob ? { next_action: quickJobNextAction(quickJob, finance) } : websiteOffer && isHighBudget(qual.budget) ? { next_action: `${HIGH_BUDGET_FLAG}: top budget band (${qual.budget}). The reply is held as a Gmail draft, not sent. Look at the business and decide whether to call. ${FINANCE_CHECK}` } : qual.qualified === false ? { next_action: websiteOffer ? "Don't call: not eligible for the website offer (under 10 Google reviews, e-commerce, just looking or under $250 a month). Email only." : socialManager ? "Social media enquiry. Email only, do not call." : "Don't call: said just the guide, or under $250 a month. Guide and follow-up emails only." } : {}),
        instant_flow: true,
        archived: false,
      })
      .select("id")
      .single();
    if (error || !lead) {
      console.error("[guide] lead insert failed", error);
      return NextResponse.json({ error: "Failed to save lead" }, { status: 500 });
    }
    leadId = lead.id;
  } else {
    const notes = (existing?.[0]?.notes as string | null | undefined) ?? "";
    await supabase.from("leads").update({ notes: notes ? `${notes} | ${summary}` : summary, instant_flow: true, updated_at: new Date().toISOString() }).eq("id", leadId);
  }

  // A double submit shouldn't send the guide twice. For quick jobs only an earlier quick job counts (a guide download
  // 10 minutes ago mustn't swallow the job), and a second job gets an alert to Heath but not a second email.
  const since = new Date(Date.now() - 30 * 60_000).toISOString();
  const { data: recent } = await supabase.from("lead_enrichments").select("id, recommended_plan, form").eq("lead_id", leadId).gte("created_at", since).order("created_at", { ascending: false }).limit(10);
  const repeat = quickJob ? recent?.find((r) => r.recommended_plan === QUICK_JOB_PLAN) : sample ? recent?.find(r=>r.form?.sample199) : recent?.[0];
  if (repeat) {
    const before = (repeat.form as { quickJob?: { job?: string; details?: string } } | null)?.quickJob;
    if (quickJob && (before?.job !== quickJob.job || before?.details !== quickJob.details)) {
      after(() => alertHeath(quickJobAlert(quickJob, form, utm.ad, "ANOTHER job from the same person, no second email sent", finance)).catch((err) => console.error("[guide] alert failed", err)));
    }
    return NextResponse.json({ ok: true, duplicate: true, lead_id: leadId });
  }

  const { data: row, error: rowError } = await supabase.from("lead_enrichments").insert({ lead_id: leadId, form: sample ? {...brief,sample199:true,measurement:body.measurement==="yes" && !existing?.length && (utm.source==="meta" || utm.source==="fb" || utm.source==="ig" || !!body.fbclid),measurementVersion:"sm199-v1",utm} : quickJob ? { ...form, quickJob } : socialManager ? {...form,managementEnquiry:true} : form, status: "received", ...(quickJob ? { recommended_plan: QUICK_JOB_PLAN } : {}) }).select("id").single();
  if (rowError || !row) {
    console.error("[guide] enrichment insert failed", rowError);
    return NextResponse.json({ error: "Failed to queue lead" }, { status: 500 });
  }

  after(async () => {
    if (quickJob) await processQuickJobLead(row.id, utm, quickJob).catch((err) => console.error("[guide] processQuickJobLead crashed", err));
    else if (websiteOffer) await processWebsiteOfferLead(row.id, utm, qual).catch((err) => console.error("[guide] processWebsiteOfferLead crashed", err));
    else if (socialManager) await processSocialManagerLead(row.id, utm, qual, social).catch((err) => console.error("[guide] processSocialManagerLead crashed", err));
    else if (smart) await processSmartWebsiteLead(row.id, utm).catch((err) => console.error("[guide] processSmartWebsiteLead crashed", err));
    else {
      const allowText = await processGuideLead(row.id, utm, kind, qual).catch((err) => console.error("[guide] processGuideLead crashed", err));
      // Lead texting (16 Nov 2026): queues the instant text, or does nothing while settings.lead_sms_mode is off
      if (allowText && leadId) await leadSmsEngine().queueLead(leadId).catch((err) => console.error("[guide] lead text queue failed", err));
    }
  });

  return NextResponse.json({ ok: true, lead_id: leadId }, { status: 202 });
}
