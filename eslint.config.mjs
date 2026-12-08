import { FlatCompat } from "@eslint/eslintrc";
import { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const compat = new FlatCompat({ baseDirectory: __dirname });

const config = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  { ignores: [".deploy/**", ".next*/**", "apps/*/.next*/**", "apps/*/node_modules/**", "apps/*/next-env.d.ts", "node_modules/**", "prisma/*.db", "src/generated/**", "storage/**", "backups/**", "output/**", "tmp/**", "next-env.d.ts"] },
];

export default config;
