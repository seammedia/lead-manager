import {firstName} from "./leadName";
export type Brief={company:string;name:string;trade:string;handle:string};
export function sampleCopy(f:Brief){
 const topic=f.trade.trim().replace(/[.!?]+$/,"");
 const handle="@"+f.handle.replace(/^@/,"");
 const trade=/fenc|plumb|build|deck|roof|landscap|painting|carpent|tiling|renovat|electri/i.test(topic);
 const food=/restaurant|brunch|coffee|pizza|cafe|dining|bakery|catering/i.test(topic);
 const shop=/gift|florist|flower|bouquet|jewel|clothing|hamper/i.test(topic);
 const hook=trade?"Planning a project?":food?"What’s on the menu?":shop?"Who’s it for?":"Have a question?";
 const prompt=trade?"Send a photo of the space, your suburb and what you’d like to change.":food?"Tell us how many people you’re feeding and what you’re in the mood for.":shop?"Tell us the occasion and your budget. We can help you choose.":"Tell us what you’re looking for and when you’d like to get started.";
 return {hook,topic,handle,caption:[topic+" • "+f.company,prompt,"Message "+handle+" to get started."].join("\n\n")};
}
export function confirmation(f:Brief){
 return {subject:"Your free sample post",plan:"Social sample | $199/month + GST",email:[
  "Hi "+(firstName(f)||"there")+",",
  "Thanks for requesting a sample for "+f.company+". I’ll review your brief and put together a post for you. My Facebook and Instagram packages start at $199 a month + GST.",
  "If you have a favourite photo you’d like me to use, just reply with it. You can opt out by replying STOP.",
  "Thanks,\nHeath"
 ].join("\n\n")};
}
export function nudge(f:{name:string;company:string;trade:string}){
 return ["Hi "+(firstName(f)||"there")+",",f.company?
 "For "+f.company+", would you prefer a post about "+(f.trade||"your main service")+" or one that answers a question customers often ask?":
 "Could you send me your business name or Instagram handle? That’s all I need to get started on your sample post.",
 "If you’d prefer no more emails, just reply STOP.","Thanks,\nHeath"].join("\n\n");
}
