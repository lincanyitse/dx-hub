import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const hookConfig = reactHooks.configs.flat?.recommended ?? reactHooks.configs.recommended;

/**
 * @param {{ ignores?: string[] }} [options]
 */
export function createConfig(options = {}) {
  return tseslint.config(
    {
      ignores: [
        "dist/**",
        "build/**",
        "coverage/**",
        ".react-router/**",
        ...(options.ignores ?? []),
      ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      files: ["**/*.{js,mjs,cjs}"],
      languageOptions: {
        globals: { ...globals.node },
      },
    },
    {
      files: ["**/*.{ts,tsx}"],
      languageOptions: {
        globals: { ...globals.browser, ...globals.node },
      },
      plugins: {
        "react-hooks": reactHooks,
      },
      rules: {
        ...(hookConfig.rules ?? {}),
      },
    },
  );
}

export default createConfig();
