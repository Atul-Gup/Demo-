// Vercel build step: writes web/config.js with the Railway API URL from the API_URL env var.
import { writeFileSync } from "node:fs";
const url = (process.env.API_URL ?? "").replace(/\/$/, "");
if (!url) { console.error("API_URL is not set (the Railway API address)."); process.exit(1); }
writeFileSync("web/config.js", `window.DEMO_API = ${JSON.stringify(url)};\n`);
console.log("config.js ->", url);
