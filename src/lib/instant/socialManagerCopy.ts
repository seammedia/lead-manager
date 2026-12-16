import type { InstantLeadForm } from "./form";
import type { GuideQualifier } from "./guide";
import { businessPhrase, firstName } from "./leadName";

// Match the website's OFFER_BUDGETS exactly. Never guess a price from an unknown answer.
export function socialOffer(budget: string | null) {
  switch (budget?.trim()) {
    case "Under $250 a month":
      return {
        plan: "Social media ($199/month + GST)",
        offer: "My social media packages start at $199 a month + GST. I can turn your existing photos and reviews into branded posts with captions for Facebook and Instagram.",
        question: "Would you like me to send through a couple of sample posts for your business?",
      };
    case "$250 to $500 a month":
      return {
        plan: "Foundation ($499/month)",
        offer: "My Foundation package is $499 a month. It covers social posts and enquiry tracking so you can see which channels bring people to you.",
        question: "Would you like me to send through a sample post and show you what I’d track?",
      };
    case "$500 to $1,000 a month":
      return {
        plan: "Social media management ($140/week + GST)",
        offer: "I manage Facebook and Instagram for $140 a week + GST, with no lock-in. I write and schedule posts for your approval and send you a report every Monday.",
        question: "Would you like me to show you how I’d redesign three of your posts for free?",
      };
    case "$1,000 to $2,500 a month":
    case "$2,500+ a month":
      return {
        plan: "Personalised growth strategy",
        offer: "I can put together a personalised growth strategy covering what to post, where to advertise and how to track enquiries.",
        question: "Which product or service would you most like to grow over the next three months?",
      };
    default:
      return {
        plan: "Social media enquiry (no quote)",
        offer: "I can help with planning, writing and scheduling your social posts.",
        question: "Would you like a quick overview of the options by email?",
      };
  }
}

export function socialManagerMessages(form: Pick<InstantLeadForm, "name" | "company">, qual: GuideQualifier) {
  const { plan, offer, question } = socialOffer(qual.budget);
  const email = [
    `Hi ${firstName(form) || "there"},`,
    `Thanks for asking about social media${businessPhrase(form)}.`,
    offer,
    question,
    "Thanks,\nHeath",
  ].join("\n\n");
  return { subject: "Your social media, done for you", email, plan };
}
