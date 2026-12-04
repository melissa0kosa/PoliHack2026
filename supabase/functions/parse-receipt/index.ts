// Edge function parse-receipt (issue #4).
// POST { receiptId } -> { store, purchaseDate, products: [{ rawName, name, category, quantity, unit, shelfLifeDays }] }
// The app first uploads the photo to the private "receipts" bucket at <user id>/<file>,
// inserts a receipts row with image_path, then calls this function.
// Runs as the caller, so row-level security limits it to the caller's own receipt and photo.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { AiProviderError, completeFromEnv, isDemoMode } from "../_shared/ai.ts";
import { type ParsedReceipt, readReceipt, ReceiptError } from "./receipt.ts";
import demoReceipt from "./fixtures/demo-receipt.json" with { type: "json" };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
};

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "use POST" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "not signed in" }, 401);

  let receiptId: unknown;
  try {
    receiptId = (await req.json())?.receiptId;
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  if (typeof receiptId !== "string" || !/^[0-9a-f-]{36}$/i.test(receiptId)) {
    return json({ error: "receiptId (uuid) is required" }, 400);
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return json({ error: "not signed in" }, 401);

  const { data: receipt, error: readError } = await supabase
    .from("receipts")
    .select("id, image_path")
    .eq("id", receiptId)
    .maybeSingle();
  if (readError) return json({ error: `could not read receipt: ${readError.message}` }, 500);
  if (!receipt) return json({ error: "receipt not found" }, 404);

  let result: ParsedReceipt;
  if (isDemoMode()) {
    result = demoReceipt as ParsedReceipt;
  } else {
    if (!receipt.image_path) return json({ error: "receipt has no image_path" }, 400);
    const { data: blob, error: downloadError } = await supabase.storage.from("receipts").download(receipt.image_path);
    if (downloadError || !blob) return json({ error: "could not download receipt photo" }, 404);

    const ext = receipt.image_path.split(".").pop()?.toLowerCase() ?? "";
    const mime = blob.type && blob.type.startsWith("image/") ? blob.type : MIME_BY_EXT[ext] ?? "image/jpeg";
    const imageUrl = `data:${mime};base64,${encodeBase64(new Uint8Array(await blob.arrayBuffer()))}`;

    try {
      result = await readReceipt({ imageUrl, complete: completeFromEnv() });
    } catch (e) {
      await supabase.from("receipts").update({ status: "failed" }).eq("id", receiptId);
      if (e instanceof ReceiptError) return json({ error: "could not read the receipt, try a clearer photo" }, 422);
      if (e instanceof AiProviderError) {
        const busy = e.status === 429;
        return json({ error: busy ? "AI is busy, try again in a minute" : "AI provider failed" }, busy ? 503 : 502);
      }
      throw e;
    }
  }

  const { error: updateError } = await supabase
    .from("receipts")
    .update({
      status: "parsed",
      store: result.store,
      purchase_date: result.purchaseDate,
      lines: result.products,
    })
    .eq("id", receiptId);
  if (updateError) return json({ error: `could not save result: ${updateError.message}` }, 500);

  return json(result);
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (err) {
    console.error("parse-receipt failed", err);
    return json({ error: "internal error" }, 500);
  }
});
