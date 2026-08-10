import { resolve } from "node:path";
import { createNavigationConfig } from "../../vite.config";

export default createNavigationConfig({
  root: __dirname,
  base: "/",
  outDir: resolve(__dirname, "../../dist/web"),
  target: "web",
});
