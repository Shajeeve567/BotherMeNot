import { assertEncryptionKey } from "@bother-me-not/db";
import { startNotificationWorker } from "./notificationWorker.js";

assertEncryptionKey();
startNotificationWorker();
console.log("[worker] listening on notification-delivery");
