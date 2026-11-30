import { compose, dockerIsRunning, t } from "./shared.ts";

if (!dockerIsRunning()) {
  console.error(t("dev.erro.docker"));
  process.exit(1);
}
if (compose(["down", "--volumes"]) !== 0) process.exit(1);
console.log(t("dev.info.zerado"));
