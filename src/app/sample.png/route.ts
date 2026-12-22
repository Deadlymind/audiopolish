import { firstPicture } from "@/home/first";

export const dynamic = "force-static";
export const GET = () => new Response(firstPicture(), { headers: { "Content-Type": "image/png" } });
