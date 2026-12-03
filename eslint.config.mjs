import { defineConfig } from "eslint/config";
import raycastConfig from "@raycast/eslint-config";
import regexp from "eslint-plugin-regexp";
import security from "eslint-plugin-security";
import tseslint from "typescript-eslint";

export default defineConfig([
  { ignores: ["node_modules/", "dist/", "raycast-env.d.ts"] },
  ...raycastConfig,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  // Regular expressions here parse output that the other computer influences: catch slow ones.
  regexp.configs["flat/recommended"],
  security.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Every fs call takes a computed path (transfer folders, received files): this flags them all.
      "security/detect-non-literal-fs-filename": "off",
      // Flags any obj[key]; noUncheckedIndexedAccess covers the real risk.
      "security/detect-object-injection": "off",
      "regexp/no-super-linear-backtracking": "error",
      "regexp/no-super-linear-move": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "no-console": "error",
      eqeqeq: "error",
    },
  },
  {
    files: ["test/**/*.ts"],
    rules: {
      // node:test's describe/it return promises that the runner handles.
      "@typescript-eslint/no-floating-promises": "off",
    },
  },
  {
    files: ["**/*.mjs"],
    extends: [tseslint.configs.disableTypeChecked],
  },
]);
