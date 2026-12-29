import { createNodeResolver, importX } from "eslint-plugin-import-x";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import { layers } from "./eslint/layers.js";

const domSearch = [
  "querySelector",
  "querySelectorAll",
  "getElementById",
  "getElementsByClassName",
  "getElementsByTagName",
].map((name) => ({
  selector: `MemberExpression[property.name='${name}']`,
  message: "Поиск по DOM — только в ui/ (docs/react-plan.md, раздел 4, правило 10).",
}));
const noHtml = "Разметка строкой запрещена: React экранирует сам.";
// Текст интерфейса — только по ключу словаря (правило 11); ошибки для разработчика — можно
const byKey = "Текст — по ключу словаря: useT() и lang/*.json.";
const noText = [
  { selector: "JSXText[value=/\\p{L}/u]", message: byKey },
  { selector: ":not(NewExpression) > Literal[value=/[А-Яа-яЁё]/]", message: byKey },
  { selector: ":not(NewExpression) > TemplateLiteral > TemplateElement[value.raw=/[А-Яа-яЁё]/]", message: byKey },
];
// Письмо справа налево: «начало/конец» вместо «лево/право» (правило 12)
const noSides = [
  {
    selector:
      "JSXAttribute[name.name='style'] Property[key.name=/^(left|right|float|(margin|padding|border).*(Left|Right).*)$/]",
    message: "Вместо «лево/право» — «начало/конец»: marginInlineStart, insetInlineEnd.",
  },
];
const noTextOrSides = [...noText, ...noSides];
const banned = [
  { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: noHtml },
  { selector: "Property[key.name='dangerouslySetInnerHTML']", message: noHtml },
  { selector: "AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]", message: noHtml },
  {
    selector: ":matches(Program, Program > ExportNamedDeclaration) > VariableDeclaration[kind!='const']",
    message: "Общая изменяемая переменная модуля запрещена: состояние — в хранилище.",
  },
  {
    selector: "MemberExpression[property.name='randomUUID']",
    message: "По HTTP в браузере нет crypto.randomUUID: бери uuid() из core/uuid.ts.",
  },
  {
    selector: ":matches(JSXAttribute[name.name='data-tip'], Property[key.value='data-tip'])",
    message: "Подсказку показывает ui/Tips.tsx, и читает он только title: с data-tip её не будет.",
  },
];

export default tseslint.config(
  { ignores: ["dist", "node_modules", "guards", "src/core/api/gen", "protos"] },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        project: ["tsconfig.json", "tsconfig.node.json", "guards/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-confusing-void-expression": ["error", { ignoreArrowShorthand: true }],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    files: ["**/src/**/*.{ts,tsx}"],
    plugins: { "import-x": importX, "react-hooks": reactHooks, local: { rules: { layers } } },
    settings: {
      "import-x/extensions": [".ts", ".tsx"],
      "import-x/parsers": { "@typescript-eslint/parser": [".ts", ".tsx"] },
      "import-x/resolver-next": [createNodeResolver({ extensions: [".ts", ".tsx", ".js", ".json"] })],
    },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      // Замечание для React Compiler, его в сборке нет
      "react-hooks/incompatible-library": "off",
      "import-x/no-cycle": ["error", { ignoreExternal: true }],
      "local/layers": "error",
      "no-eval": "error",
      "no-new-func": "error",
      "no-restricted-syntax": ["error", ...banned, ...noTextOrSides, ...domSearch],
    },
  },
  // Тестам и витрине слова в коде можно
  { files: ["**/*.test.{ts,tsx}", "**/*.stories.tsx"], rules: { "no-restricted-syntax": "off" } },
  // Язык называет себя сам: «Русский», «English»
  {
    files: ["src/core/i18n/languages.ts"],
    rules: { "no-restricted-syntax": ["error", ...banned, ...noSides, ...domSearch] },
  },
  // ui/ ищет по DOM (фокус, размеры), вход — корневой узел страницы
  {
    files: ["**/src/ui/**/*.{ts,tsx}", "src/main.tsx"],
    ignores: ["**/*.stories.tsx", "**/*.test.*"],
    rules: { "no-restricted-syntax": ["error", ...banned, ...noTextOrSides] },
  },
);
