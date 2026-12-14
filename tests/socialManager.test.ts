import { test } from "node:test";
import assert from "node:assert/strict";
import { socialManagerMessages } from "../src/lib/instant/socialManagerCopy";

const cases: [string | null, string, string][] = [
  ["Under $250 a month", "199", "sample posts"],
  ["$250 to $500 a month", "499", "enquiry tracking"],
  ["$500 to $1,000 a month", "140", "a week + GST"],
  ["$1,000 to $2,500 a month", "", "personalised growth strategy"],
  ["$2,500+ a month", "", "personalised growth strategy"],
  ["Just looking for now", "", "overview"],
  ["unexpected", "", "overview"],
  [null, "", "overview"],
];
for (const [budget, price, phrase] of cases) {
  test("Social manager reply for " + budget, () => {
    const { email, plan } = socialManagerMessages({ name: "Sam Test", company: "Example Cafe" }, { industry: null, budget, qualified: false });
    for (const line of [email, plan]) assert.deepEqual(line.match(/\$\d+/g) ?? [], price ? ["$" + price] : []);
    assert.ok(email.includes(phrase));
    assert.match(email, /^Hi Sam,\n\nThanks for asking about social media for Example Cafe\./);
    assert.doesNotMatch(email, /call|https:|—/i);
    assert.equal(email.split("?").length, 2);
    assert.ok(email.endsWith("\n\nThanks,\nHeath"));
  });
}
