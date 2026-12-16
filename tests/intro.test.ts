import test from "node:test";
import assert from "node:assert/strict";
import { introFor, canIntroduce } from "../src/lib/instant/intro";
import { normaliseLeadPayload } from "../src/lib/instant/form";
const base = normaliseLeadPayload({name:"Alex", email:"alex@example.org", platform:"ig", leadgen_id:"123"});
const fresh = {stage:"pending_contact",last_contacted:null,archived:false,instant_flow:false,source:"meta_ads"};
test("Meta intro requests missing details without a package pitch",()=>{
  assert.ok(canIntroduce(base,fresh));
  assert.match(introFor(base)!.body,/Hi Alex,[\s\S]*business called.*hand with/);
  assert.doesNotMatch(introFor(base)!.body,/\$|http|package/);
  assert.equal(introFor({...base,company:"Example",helpWithRaw:"SEO"}),null);
  assert.doesNotMatch(introFor({...base,company:"Example"})!.body,/business called/);
  assert.doesNotMatch(introFor({...base,helpWithRaw:"SEO"})!.body,/hand with/);
});
test("previous sends, drafts, archived leads and excluded forms cannot get an intro",()=>{
  for(const patch of [{archived:true},{instant_flow:true},{last_contacted:"2026-12-16"},{stage:"contacted_1"},{stage:"on_hold"},{source:"manual"}])
    assert.equal(canIntroduce(base,{...fresh,...patch}),false);
  for(const patch of [{metaLeadId:null},{previouslyEmailed:true},{campaignName:"Guide download"},{helpWithRaw:"STOP"},{email:"invalid"}])
    assert.equal(canIntroduce({...base,...patch},fresh),false);
});
