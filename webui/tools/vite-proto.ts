import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

const EXTENSIONS = ["", ".ts", ".tsx", ".js", ".json", ".css", "/index.ts", "/index.tsx"];
const isFile = (file: string) => fs.existsSync(file) && fs.statSync(file).isFile();
const inside = (dir: string, file: string) => file.startsWith(dir + path.sep);

/**
 * Прототип: его папка повторяет webui/, и файл прототипа встаёт на место общего. Импорты файла прототипа считаются
 * от места, которое он занимает: рядом с ним лежат общие файлы и новые файлы прототипа.
 */
export function protoFiles(root: string, proto: string): Plugin {
  return {
    name: "consolem-proto",
    enforce: "pre",
    // Страница прототипа: его index.html вместо общего, до остальных правок страницы (CSP, сайт)
    transformIndexHtml: {
      order: "pre",
      handler(html, { filename }) {
        const own = path.join(proto, "index.html");
        return path.resolve(filename) === path.join(root, "index.html") && isFile(own)
          ? fs.readFileSync(own, "utf8")
          : html;
      },
    },
    async resolveId(source, importer, options) {
      const from = importer && inside(proto, importer) ? path.join(root, path.relative(proto, importer)) : importer;
      // Файл прототипа: подмена общего или новый
      if (source.startsWith(".") && from) {
        const target = path.resolve(path.dirname(from), source);
        if (inside(root, target)) {
          const base = path.join(proto, path.relative(root, target));
          const own = EXTENSIONS.map((ext) => base + ext).find(isFile);
          if (own) return own;
        }
      }
      const found = await this.resolve(source, from, { ...options, skipSelf: true });
      // Страницу меняет transformIndexHtml: подмена самого файла увела бы её в сборке в protos/NN/index.html
      if (!found || !inside(root, found.id) || found.id.endsWith(".html")) return found;
      const own = path.join(proto, path.relative(root, found.id));
      return isFile(own) ? own : found;
    },
  };
}
