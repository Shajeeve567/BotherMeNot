import { assertEncryptionKey } from "@bother-me-not/db";
import { github } from "./github.js";
import { startWorker } from "./signalWorker.js";

assertEncryptionKey();
github(); // fail at startup, not on the first event, if the GitHub App credentials are missing or bad
startWorker();
console.log("[ai-engine] Worker started, listening on ai-engine-processing queue");
