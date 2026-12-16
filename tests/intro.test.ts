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

test("Lead Gen #07 honours the advertised monthly offer with one sample request", () => {
  for (const platform of ["ig","fb"]) {
    const form = {...base, platform, campaignName:"Lead Gen #07 - 22.04.24", adsetName:"ADSET #07 - 22.04.24"};
    assert.ok(canIntroduce(form, fresh));
    const intro = introFor(form)!;
    assert.match(intro.body, /start at \$199 a month \+ GST/);
    assert.match(intro.body, /business name or Instagram handle/);
    assert.equal(intro.body.split("?").length, 2);
    assert.doesNotMatch(intro.body, /week|140|235|—/);
    const complete = introFor({...form, company:"Test Cafe", helpWithRaw:"social media"})!;
    assert.match(complete.body, /sample post/);
    assert.doesNotMatch(complete.body, /business name/);
    assert.equal(canIntroduce({...form,previouslyEmailed:true},fresh),false);
    assert.equal(canIntroduce({...form,adsetName:"Guide download"},fresh),false);
    assert.doesNotMatch(introFor({...form,campaignName:"Lead Gen #070"})!.body,/199/);
  }
});
