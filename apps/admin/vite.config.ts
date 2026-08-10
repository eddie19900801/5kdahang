import { resolve } from "node:path";
import { createNavigationConfig } from "../../vite.config";

export default createNavigationConfig({
  root: __dirname,
  base: "/dhang/",
  outDir: resolve(__dirname, "../../dist/admin"),
  target: "admin",
});
