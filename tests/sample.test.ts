import test from "node:test";
import assert from "node:assert/strict";
import {confirmation,sampleCopy,nudge} from "../src/lib/instant/sampleCopy";
import {isOptOut} from "../src/lib/instant/replies";
const f={name:"Sam",company:"Example Fencing",handle:"@example",trade:"Timber fencing"};
test("sample separates private concept from public response",()=>{
 const sample=sampleCopy(f);
 assert.match(sample.caption,/your suburb/);
 assert.equal(sample.handle,"@example");
 assert.match(confirmation(f).email,/199 a month/);
 assert.doesNotMatch(confirmation(f).email,/140|Message @/);
 assert.match(nudge(f),/Timber fencing/);
 assert.ok(isOptOut("STOP please"));
});
