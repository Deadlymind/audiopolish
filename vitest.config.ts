import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The tests use the same short addresses as the code.
export default defineConfig({ resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } } });
