import {getServiceSupabase} from "@/lib/supabase";
import {salesBlocked} from "../leadSms/suppression";
import {sendInThread, type GmailContext, alertHeath} from "./deliver";
import {getMode} from "./run";
import {nudge} from "./sampleCopy";
import {inBusinessHours} from "../leadSms/rules";

// New, explicitly tagged management enquiries only. No historic sends.
export async function socialFollow(ctx:GmailContext){
 const now=new Date();
 if(!inBusinessHours(now)||await getMode()!=="auto")return 0;
 const db=getServiceSupabase();
 const {data,error}=await db.from("lead_enrichments").select("id,lead_id,form,facts,sent_at,gmail_message_id,gmail_thread_id,email_subject")
 .eq("status","sent").eq("mode","auto").is("facts->>social_claim",null)
 .lte("sent_at",new Date(+now-86400000).toISOString()).gte("sent_at",new Date(+now-4*86400000).toISOString());
 if(error)throw error;
 let count=0;
 for(const row of data||[]){
  const f=row.form;
  if(!(f.sample199||f.managementEnquiry)||!row.gmail_message_id||!row.gmail_thread_id||!row.lead_id||count>=4)continue;
  if(!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(f.email))continue;
  const {data:l}=await db.from("leads").select("stage,archived,last_contacted,sms_state,notes").eq("id",row.lead_id).single();
  if(!l||l.archived||l.stage!=="contacted_1"||l.sms_state||Date.parse(l.last_contacted)>Date.parse(row.sent_at)||/do not contact|no follow.up|unsubscribe/i.test(l.notes||""))continue;
  if(await salesBlocked(db,row.lead_id,f.email,f.phone))continue;
  const thread=await ctx.gmail.users.threads.get({userId:"me",id:row.gmail_thread_id,format:"minimal"});
  const msgs=thread.data.messages||[];
  if(msgs.length!==1||msgs[0].id!==row.gmail_message_id||!msgs[0].labelIds?.includes("SENT"))continue;
  const recent=await ctx.gmail.users.messages.list({userId:"me",q:"{from:"+f.email+" to:"+f.email+"} after:"+ (Math.floor(Date.parse(row.sent_at)/1000)-120),maxResults:5});
  if(recent.data.messages?.some(m=>m.id!==row.gmail_message_id))continue;
  const facts={...row.facts,social_claim:now.toISOString()};
  const claim=await db.from("lead_enrichments").update({facts}).eq("id",row.id).eq("status","sent").is("facts->>social_claim",null).select("id").maybeSingle();
  if(!claim.data||await salesBlocked(db,row.lead_id,f.email,f.phone))continue;
  try{
   const receipt=await sendInThread(ctx,f.email,"Re: "+row.email_subject,nudge(f),row.gmail_thread_id,row.gmail_message_id);
   if(!receipt.messageId)throw Error("Check Gmail");
   await db.from("lead_enrichments").update({facts:{...facts,social_receipt:receipt.messageId}}).eq("id",row.id);
   await db.from("leads").update({last_contacted:new Date().toISOString()}).eq("id",row.lead_id).eq("stage","contacted_1");
   count++;
  }catch{await alertHeath("Check the social follow-up in Gmail for "+f.company+". No automatic retry.",ctx)}
 }
 return count;
}
