import type { InstantLeadForm } from "./form";
import { businessName, firstName } from "./leadName";

export function introFor(form: InstantLeadForm) {
  const missingBusiness = !businessName(form) || /^(unknown|n\/a|none|-)$/i.test(form.company.trim());
  const missingService = !form.helpWithRaw.trim() && !form.helpWith.length;
  if (!missingBusiness && !missingService) return null;
  const name = firstName(form);
  const greeting = /^[\p{L}'’-]{1,35}$/u.test(name) ? name : "there";
  const question = missingBusiness && missingService
    ? "What’s your business called and what would you like a hand with?"
    : missingBusiness ? "What’s your business called? A link to your website or social page would be handy too."
    : "What would you like a hand with at the moment?";
  return {subject: "A quick question about your enquiry",
    body: ["Hi " + greeting + ",", "Thanks for getting in touch with Seam Media.", question, "Thanks,\nHeath"].join("\n\n")};
}

export function canIntroduce(form: InstantLeadForm, lead: {
  stage: string; last_contacted: string | null; archived: boolean; instant_flow: boolean; source: string
}) {
  return !form.previouslyEmailed && !!form.metaLeadId && /^(ig|fb|instagram|facebook)$/i.test(form.platform || "") &&
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(form.email) &&
    !/guide|download|quick.job|smart.website|do.not.contact|unsubscribe|\bstop\b/i.test([form.campaignName,form.formName,form.adName,form.helpWithRaw].join(" ")) &&
    lead.source === "meta_ads" && lead.stage === "pending_contact" && !lead.last_contacted && !lead.archived && !lead.instant_flow;
}
