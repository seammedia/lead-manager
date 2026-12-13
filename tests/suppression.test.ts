import { test } from "node:test";
import assert from "node:assert/strict";
import { salesBlocked } from "../src/lib/leadSms/suppression";
const lead = { id: "a", email: "a@example.test", phone: "0412 345 678" };
function mock(...results: unknown[]) {
  const chain = new Proxy({}, { get: (_, key) => key === "then"
    ? (resolve: (v: unknown) => void) => { const data = results.shift(); resolve({ data, error: data == null }); }
    : () => chain });
  return chain as Parameters<typeof salesBlocked>[0];
}
test("allow eligible lead with successful checks", async () => {
  assert.equal(await salesBlocked(mock(lead, [lead], [], []), "a", "A@example.test"), false);
});
test("suppress STOP, duplicate email, email opt-out, stopped mobile and failed checks", async () => {
  const stop = { ...lead, sms_state: "opted_out" };
  for (const db of [mock(stop,[lead],[],[]), mock(lead,[lead,stop],[],[]), mock(lead,[lead],[{id:"b"}],[]),
    mock(lead,[lead],[],[{}]), mock(lead,[lead],[],null), mock(lead,null,[],[]), mock(null)]) {
    assert.equal(await salesBlocked(db,"a"),true);
  }
});
