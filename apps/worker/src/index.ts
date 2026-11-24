import { assertEncryptionKey } from "@bother-me-not/db";
import { startWorker } from "./signalWorker.js";
import { startNotificationWorker } from "./notificationWorker.js";

assertEncryptionKey();
startWorker();
startNotificationWorker();
console.log("[worker] listening on signal-processing and notification-delivery");
