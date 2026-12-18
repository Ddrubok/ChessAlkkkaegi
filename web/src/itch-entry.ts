import { installPortalBrowserGuards } from "./portal-browser-guards";

installPortalBrowserGuards();
await import("./main");
