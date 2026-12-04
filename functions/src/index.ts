import { setGlobalOptions } from "firebase-functions/v2";
import { onCall } from "firebase-functions/v2/https";
import { initializeApp } from "firebase-admin/app";
import { REGION } from "./config";
import { pingHandler } from "./ping";

initializeApp();
setGlobalOptions({ region: REGION, maxInstances: 10 });

/** Health check: proves the app can reach the backend. Remove once real functions exist. */
export const ping = onCall((request) => pingHandler(request.auth?.uid));
