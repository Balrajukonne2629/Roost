import { defineConfig as defineLovableConfig } from "@lovable.dev/vite-tanstack-config";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

function emptyManifestPlugin() {
  const virtualModuleId = "tanstack-start-manifest:v";
  const resolvedVirtualModuleId = "\0" + virtualModuleId;
  return {
    name: "empty-tanstack-start-manifest",
    resolveId(id: string) {
      if (id === virtualModuleId) return resolvedVirtualModuleId;
    },
    load(id: string) {
      if (id === resolvedVirtualModuleId) {
        return `export const tsrStartManifest = () => ({ routes: {} });`;
      }
    },
  };
}

export default defineConfig((env) => {
  const isCapacitor = env.mode === "capacitor" || process.env.VITE_APP_TARGET === "capacitor";

  if (isCapacitor) {
    return {
      plugins: [
        emptyManifestPlugin(),
        TanStackRouterVite({ target: "react", autoCodeSplitting: true }),
        react(),
        tailwindcss(),
        tsconfigPaths({ projects: ["./tsconfig.json"] }),
      ],
      build: {
        outDir: ".output/public",
        emptyOutDir: true,
      },
      resolve: {
        alias: {
          "@": path.resolve(__dirname, "./src"),
          "@assets": path.resolve(__dirname, "./assets"),
          "#tanstack-start-entry": path.resolve(__dirname, "./src/start.ts"),
          "#tanstack-router-entry": path.resolve(__dirname, "./src/router.tsx"),
          "#tanstack-start-plugin-adapters": path.resolve(
            __dirname,
            "./node_modules/@tanstack/start-client-core/dist/esm/empty-plugin-adapters.js"
          ),
        },
      },
    };
  }

  return defineLovableConfig({
    tanstackStart: {
      // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
      // nitro/vite builds from this
      server: { entry: "server" },
    },
  })(env);
});


