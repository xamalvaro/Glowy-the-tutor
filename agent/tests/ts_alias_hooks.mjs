import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";

const SRC = process.env.GLOWY_WEB_SRC ?? "";

export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    const base = `${SRC}/${specifier.slice(2)}`;
    const file = [".ts", ".tsx", "/index.ts"].map((ext) => base + ext).find(existsSync);
    if (file) return next(pathToFileURL(file).href, context);
  }
  return next(specifier, context);
}
