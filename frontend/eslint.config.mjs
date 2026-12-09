import tseslint from "typescript-eslint";

export default [{
  files: ["src/**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser },
  plugins: { "@typescript-eslint": tseslint.plugin },
  rules: {
    "no-duplicate-case": "error",
    "no-unreachable": "error",
    "no-sparse-arrays": "error",
    "@typescript-eslint/no-non-null-asserted-optional-chain": "error",
  },
}];
