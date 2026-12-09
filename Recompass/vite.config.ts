import path from "path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import compassHandler from "./api/compass.ts";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiKey = env.AI_API_KEY || process.env.AI_API_KEY || "";
  const firebaseProjectId = env.VITE_FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || "";
  process.env.AI_API_KEY = apiKey;
  if (firebaseProjectId && !process.env.VITE_FIREBASE_PROJECT_ID) {
    process.env.VITE_FIREBASE_PROJECT_ID = firebaseProjectId;
  }

  return {
    plugins: [
      react(),
      {
        name: "api-compass-dev-middleware",
        configureServer(server) {
          server.middlewares.use(async (req, res, next) => {
            if (req.url?.startsWith("/api/compass") && req.method === "POST") {
              const chunks: Buffer[] = [];
              let byteLen = 0;
              let aborted = false;
              req.on("data", (chunk: Buffer | string) => {
                if (aborted) return;
                const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
                byteLen += buf.length;
                if (byteLen > 16 * 1024 * 1024) {
                  aborted = true;
                  res.statusCode = 413;
                  res.setHeader("Content-Type", "application/json");
                  res.end(JSON.stringify({ error: "Payload too large" }));
                  return;
                }
                chunks.push(buf);
              });
              req.on("end", async () => {
                if (aborted) return;
                const body = Buffer.concat(chunks).toString("utf8");
                try {
                  const parsed = JSON.parse(body || "{}");
                  const fakeReq = {
                    method: "POST",
                    headers: req.headers,
                    socket: req.socket,
                    body: parsed,
                  };
                  const fakeRes = {
                    statusCode: 200,
                    setHeader: (k: string, v: string) => res.setHeader(k, v),
                    status: (code: number) => {
                      res.statusCode = code;
                      return {
                        json: (data: any) => {
                          res.setHeader("Content-Type", "application/json");
                          res.end(JSON.stringify(data));
                        },
                      };
                    },
                    json: (data: any) => {
                      res.setHeader("Content-Type", "application/json");
                      res.end(JSON.stringify(data));
                    },
                  };
                  await compassHandler(fakeReq, fakeRes);
                } catch (err: any) {
                  res.statusCode = 500;
                  res.setHeader("Content-Type", "application/json");
                  res.end(JSON.stringify({ error: err.message }));
                }
              });
            } else {
              next();
            }
          });
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) return undefined;
            if (id.includes("@firebase/firestore") || id.includes("firebase/firestore")) {
              return "firebase-firestore";
            }
            if (id.includes("@firebase/auth") || id.includes("firebase/auth")) {
              return "firebase-auth";
            }
            if (id.includes("firebase")) return "firebase-core";
            if (id.includes("recharts") || id.includes("d3-")) return "recharts";
            if (
              id.includes("react-markdown") ||
              id.includes("remark-") ||
              id.includes("micromark") ||
              id.includes("mdast") ||
              id.includes("unified")
            ) {
              return "markdown";
            }
            if (id.includes("lucide-react")) return "icons";
            if (id.includes("react-dom") || id.includes("react-router") || /[/\\]react[/\\]/.test(id)) {
              return "react";
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
  };
});
