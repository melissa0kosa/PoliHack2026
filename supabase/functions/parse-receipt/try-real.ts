// Dev tool: run real receipt photos through the real AI (uses YOUR key and daily quota).
// deno run --env-file=supabase/functions/.env --allow-read --allow-env --allow-net --allow-write \
//   supabase/functions/parse-receipt/try-real.ts receipt-samples/*.jpg
// Writes <photo>.result.json next to each photo and prints a short summary.
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { completeFromEnv } from "../_shared/ai.ts";
import { readReceipt } from "./receipt.ts";

const complete = completeFromEnv();
for (const path of Deno.args) {
  const mime = /\.png$/i.test(path) ? "image/png" : /\.webp$/i.test(path) ? "image/webp" : "image/jpeg";
  const imageUrl = `data:${mime};base64,${encodeBase64(await Deno.readFile(path))}`;
  const started = Date.now();
  try {
    const r = await readReceipt({ imageUrl, complete });
    await Deno.writeTextFile(`${path}.result.json`, JSON.stringify(r, null, 2));
    console.log(`\n== ${path} (${((Date.now() - started) / 1000).toFixed(1)}s) store=${r.store} date=${r.purchaseDate} products=${r.products.length}`);
    for (const p of r.products) {
      console.log(`  ${p.uncertain ? "?" : " "} ${p.rawName.padEnd(28)} -> ${p.name} | ${p.category} | ${p.quantity} ${p.unit ?? ""} | ${p.shelfLifeDays}d`);
    }
  } catch (e) {
    console.log(`\n== ${path} FAILED after ${((Date.now() - started) / 1000).toFixed(1)}s: ${(e as Error).message}`);
  }
}
