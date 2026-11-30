import { compose, dockerIsRunning, t } from "./shared.ts";

if (dockerIsRunning() && compose(["stop"]) !== 0) process.exit(1);
console.log(t("dev.info.parado"));
