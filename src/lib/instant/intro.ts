import type { InstantLeadForm } from "./form";
import { businessName, firstName } from "./leadName";

// Zapier supplies the campaign and ad set but not the form or ad name.
export function isSocial07(form: InstantLeadForm) {
  return form.campaignName?.trim() === "Lead Gen #07 - 22.04.24";
}

export function introFor(form: InstantLeadForm) {
  const missingBusiness = !businessName(form) || /^(unknown|n\/a|none|-)$/i.test(form.company.trim());
  const missingService = !form.helpWithRaw.trim() && !form.helpWith.length;

  const name = firstName(form);
  const greeting = /^[\p{L}'’-]{1,35}$/u.test(name) ? name : "there";
  if (isSocial07(form)) {
    const sample = missingBusiness && !form.socialLinks.length
      ? "Could you send me your business name or Instagram handle so I can put together a sample post for you?"
      : "Would you like me to put together a sample post for your business?";
    return {
      subject: "A sample post for your business",
      plan: "Lead Gen #07 | Social media from $199/month + GST",
      body: [
        "Hi " + greeting + ",",
        "Thanks for getting in touch. My social media packages start at $199 a month + GST. I can turn your photos and customer reviews into posts for Facebook and Instagram.",
        sample,
        "Thanks,\nHeath",
      ].join("\n\n"),
    };
  }
  if (!missingBusiness && !missingService) return null;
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
    !/guide|download|quick.job|smart.website|do.not.contact|unsubscribe|\bstop\b/i.test([form.campaignName,form.formName,form.adsetName,form.adName,form.helpWithRaw].join(" ")) &&
    lead.source === "meta_ads" && lead.stage === "pending_contact" && !lead.last_contacted && !lead.archived && !lead.instant_flow;
}
