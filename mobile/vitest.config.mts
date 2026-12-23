import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@/lib": fileURLToPath(new URL("./core", import.meta.url)) } },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
