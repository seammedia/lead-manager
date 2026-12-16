import { ImageResponse } from "next/og";
import type { GmailContext } from "./deliver";
import {sampleCopy,type Brief} from "./sampleCopy";
export async function graphic(f:Brief){
 const {hook,topic,handle}=sampleCopy(f);
 const colours=[["#112e31","#cbf58d"],["#29203b","#ffb584"],["#172a53","#aedfff"]];
 const [ink,accent]=colours[Array.from(f.company).reduce((n,c)=>n+c.charCodeAt(0),0)%3];
 const image=new ImageResponse(<div style={{display:"flex",flexDirection:"column",width:"100%",height:"100%",background:ink,color:"#fffefa",padding:80,justifyContent:"space-between"}}>
 <div style={{display:"flex",alignItems:"center",fontSize:f.company.length>35?36:48,maxWidth:920,wordBreak:"break-word"}}><span style={{background:accent,width:28,height:28,borderRadius:20,marginRight:22}}/>{f.company}</div>
 <div style={{display:"flex",flexDirection:"column"}}>
 <div style={{display:"flex",marginBottom:36}}>{[0,1,2,3].map(i=><span key={i} style={{width:140,height:140,marginRight:-58,borderRadius:90,border:"5px solid "+accent,background:i===3?accent:"transparent"}}/>)}</div>
 <div style={{color:accent,fontSize:46,marginBottom:22}}>{hook}</div>
 <div style={{fontWeight:700,fontSize:topic.length>60?65:topic.length>32?84:110,lineHeight:1.04,letterSpacing:-3,wordBreak:"break-word"}}>{topic}</div>
 </div>
 <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",borderTop:"2px solid "+accent,paddingTop:36,fontSize:34}}><span>{handle}</span><span style={{borderRadius:46,padding:"17px 30px",color:ink,background:accent}}>Message us ↗</span></div>
 </div>,{width:1080,height:1350});
 return Buffer.from(await image.arrayBuffer());
}
// Never put the artwork in a customer's thread.
export async function reviewDraft(ctx:GmailContext,f:Brief,id:string){
 const png=await graphic(f);
 if(png.length<5000)throw Error("Empty sample");
 const boundary="seam_"+id;
 const base=(v:Buffer)=>v.toString("base64").match(/.{1,76}/g)!.join("\r\n");
 const copy=sampleCopy(f);
 const body=["Private concept for review. Check the handle, imagery and wording before sharing.",f.company+" • "+copy.handle,"Suggested caption",copy.caption].join("\n\n");
 const mime=["From: "+ctx.from,"Subject: =?UTF-8?B?"+Buffer.from("SM199 review | "+f.company).toString("base64")+"?=","MIME-Version: 1.0",'Content-Type: multipart/mixed; boundary="'+boundary+'"',"","--"+boundary,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",base(Buffer.from(body)),"--"+boundary,"Content-Type: image/png","Content-Disposition: attachment; filename=sample-post.png","Content-Transfer-Encoding: base64","",base(png),"--"+boundary+"--",""].join("\r\n");
 const r=await ctx.gmail.users.drafts.create({userId:"me",requestBody:{message:{raw:Buffer.from(mime).toString("base64url")}}});
 if(!r.data.id)throw Error("No review draft ID");
 return r.data.id;
}
