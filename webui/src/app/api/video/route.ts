import { rejectForeignRequest } from "@/lib/task-http";
import { campaignDirFor } from "@/lib/campaigns";
import { workflow } from "../../../../../scripts/video-workflow.mjs";
import { VIDEO_PLATFORMS, channelBrief } from "../../../../../scripts/video-production.mjs";

export async function POST(request: Request) {
  const blocked = rejectForeignRequest(request,{requireJson:true});
  if (blocked) return blocked;
  try {
    const reader=request.body?.getReader();
    if (!reader) throw Error("缺请求");
    let size=0, body="";
    const decoder=new TextDecoder("utf8",{fatal:true});
    for (;;) {
      const chunk=await reader.read();
      if (chunk.done) break;
      size+=chunk.value.byteLength;
      if (size>8*1024*1024) {
        await reader.cancel();
        return Response.json({error:"超过 8 MiB，请改用本地命令核验"},{status:413});
      }
      body+=decoder.decode(chunk.value,{stream:true});
    }
    const {slug,action,input}=JSON.parse(body+decoder.decode());
    if (action==="platforms") return Response.json({result:VIDEO_PLATFORMS});
    if (action==="channels") return Response.json({result:channelBrief(input?.platforms,input?.purpose)});
    const dir=typeof slug==="string" && campaignDirFor(slug);
    if (!dir || !["intake","load","save","pack","freeze","record","review","history"].includes(action)) throw Error("无效战役或操作");
    return Response.json({result:workflow(action,dir,input)},{headers:{"Cache-Control":"no-store"}});
  } catch (e) {
    const safe = e instanceof Error && !(e instanceof SyntaxError) && !(e instanceof TypeError) && !("code" in e);
    return Response.json({error:safe ? (e as Error).message.replace(/\/[^ ]+/g,"文件") : "请核对项目、资料格式与文件权限"},{status:422});
  }
}
