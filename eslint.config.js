import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * Project rule: comments are JSDoc blocks only.
 * Line comments and plain block comments are reported, so every comment reads the same way.
 */
const commentsPlugin = {
  rules: {
    "jsdoc-only": {
      meta: {
        type: "suggestion",
        schema: [],
        messages: {
          line: "Use a /** ... */ comment instead of //.",
          block: "Use a /** ... */ comment instead of /* ... */.",
        },
      },
      create(context) {
        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              if (comment.type === "Line") context.report({ loc: comment.loc, messageId: "line" });
              else if (!comment.value.startsWith("*")) context.report({ loc: comment.loc, messageId: "block" });
            }
          },
        };
      },
    },
  },
};

export default tseslint.config(
  { ignores: ["dist/", "node_modules/", "coverage/", "worlds/"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,js}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { comments: commentsPlugin },
    rules: {
      "comments/jsdoc-only": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", ignoreRestSiblings: true }],
      eqeqeq: ["error", "always"],
      "no-console": "off",
    },
  },
  {
    files: ["src/engine/**/*.ts", "src/world/**/*.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          object: "Math",
          property: "random",
          message: "Use createRng from src/engine/random.ts so results follow the seed.",
        },
      ],
      "no-restricted-globals": ["error", "window", "document", "localStorage", "navigator"],
    },
  },
  {
    files: ["tests/**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "off", "@typescript-eslint/no-non-null-assertion": "off" },
  },
);
