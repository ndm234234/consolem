import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { isSafeUrl, MarkdownText, parseMarkdown } from "./MarkdownText";

const render = (text: string) => renderToStaticMarkup(<MarkdownText text={text} />);

describe("MarkdownText", () => {
  test("заголовки #..#### и обычная строка с # без пробела", () => {
    const html = render(
      ["# Заголовок 1", "## Заголовок 2", "### Заголовок **3**", "#### Заголовок 4", "#123"].join("\n\n"),
    );
    expect(html).toContain("<h1>Заголовок 1</h1>");
    expect(html).toContain("<h2>Заголовок 2</h2>");
    expect(html).toContain("<h3>Заголовок <strong>3</strong></h3>");
    expect(html).toContain("<h4>Заголовок 4</h4>");
    expect(html).toContain("<p>#123</p>");
  });

  test("маркированные и нумерованные списки, включая вложенные", () => {
    const md = [
      "- Камера 1",
      "  - Основной поток",
      "  - Субпоток",
      "* Камера 2",
      "",
      "1. Проверить сеть",
      "   - Порт `554`",
      "2. Включить запись",
    ].join("\n");
    const html = render(md);
    expect(html).toContain(
      "<ul><li>Камера 1<ul><li>Основной поток</li><li>Субпоток</li></ul></li><li>Камера 2</li></ul>",
    );
    expect(html).toContain(
      "<ol><li>Проверить сеть<ul><li>Порт <code>554</code></li></ul></li><li>Включить запись</li></ol>",
    );
  });

  test("блоки кода с языком и без разбора звёздочек внутри", () => {
    const md = ["```yaml", "camera: **main**", "fps: 25", "```"].join("\n");
    const html = render(md);
    expect(html).toContain('<div class="asst-md-code">');
    expect(html).toContain('<div class="asst-md-lang">yaml</div>');
    expect(html).toContain("<pre><code>camera: **main**\nfps: 25</code></pre>");
    expect(html).not.toContain("<strong>");
  });

  test("незакрытый блок кода при потоковом выводе", () => {
    const md = ["Результат проверки:", "", "```json", '{"camera": "Вход",', '"state": "online"'].join("\n");
    const blocks = parseMarkdown(md);
    expect(blocks).toHaveLength(2);
    expect(blocks[1]).toEqual({
      type: "code",
      lang: "json",
      code: '{"camera": "Вход",\n"state": "online"',
    });
    const html = render(md);
    expect(html).toContain("<p>Результат проверки:</p>");
    expect(html).toContain('<div class="asst-md-lang">json</div>');
    expect(html).toContain("<pre><code>");
    expect(html).toContain("&quot;state&quot;: &quot;online&quot;");
  });

  test("цитаты, горизонтальная линия, абзацы и переносы строк", () => {
    const md = [
      "> Важно: **архив** заполнен",
      "> - проверьте диск",
      "",
      "---",
      "",
      "Первая строка",
      "Вторая строка",
    ].join("\n");
    const html = render(md);
    expect(html).toContain(
      "<blockquote><p>Важно: <strong>архив</strong> заполнен</p><ul><li>проверьте диск</li></ul></blockquote>",
    );
    expect(html).toContain("<hr/>");
    expect(html).toContain("<p>Первая строка<br/>Вторая строка</p>");
  });

  test("GFM-таблица в прокручиваемой обёртке с выравниванием и инлайн-форматированием", () => {
    const md = [
      "| Камера | Состояние | Поток |",
      "| --- | :---: | ---: |",
      "| **Вход** | `online` | `a|b` |",
      "| *Двор* | ~~offline~~ | 1080p |",
    ].join("\n");
    const html = render(md);
    expect(html).toContain('<div class="asst-md-table-wrap"><table>');
    expect(html).toContain('<th class="asst-md-align-center">Состояние</th>');
    expect(html).toContain('<th class="asst-md-align-end">Поток</th>');
    expect(html).toContain("<td><strong>Вход</strong></td>");
    expect(html).toContain('<td class="asst-md-align-center"><code>online</code></td>');
    expect(html).toContain('<td class="asst-md-align-end"><code>a|b</code></td>');
    expect(html).toContain("<td><em>Двор</em></td>");
    expect(html).toContain('<td class="asst-md-align-center"><del>offline</del></td>');
  });

  test("инлайн-форматирование: код, жирный, курсив, зачёркнутый и идентификаторы с подчёркиваниями", () => {
    const md = "Код `*не курсив* _и не это_`, **жирный**, *курсив*, ~~старое~~, ***оба***, cam_main_01";
    const html = render(md);
    expect(html).toContain("<code>*не курсив* _и не это_</code>");
    expect(html).toContain("<strong>жирный</strong>");
    expect(html).toContain("<em>курсив</em>");
    expect(html).toContain("<del>старое</del>");
    expect(html).toContain("<strong><em>оба</em></strong>");
    expect(html).toContain("cam_main_01");
    expect(html).not.toContain("<em>main</em>");
  });

  test("безопасные ссылки и защита от javascript:/data: и сырого HTML", () => {
    expect(isSafeUrl("https://example.com/docs")).toBe(true);
    expect(isSafeUrl("http://127.0.0.1:8080/")).toBe(true);
    expect(isSafeUrl("#section")).toBe(true);
    expect(isSafeUrl("/cameras/1")).toBe(true);
    expect(isSafeUrl("//evil.example/x")).toBe(false);
    expect(isSafeUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeUrl("  JaVaScRiPt:alert(1)")).toBe(false);
    expect(isSafeUrl("data:text/html,<script>alert(1)</script>")).toBe(false);

    const html = render(
      [
        "[Документация](https://example.com/a(b))",
        "[Раздел](#rules)",
        "[Камера](/cam/1)",
        "[Опасная](javascript:alert(1))",
        "[Данные](data:text/html;base64,PHNjcmlwdD4=)",
        '<script>alert("xss")</script><img src=x onerror=alert(1)>',
      ].join("\n"),
    );

    expect(html).toContain(
      '<a href="https://example.com/a(b)" target="_blank" rel="noopener noreferrer">Документация</a>',
    );
    expect(html).toContain('<a href="#rules">Раздел</a>');
    expect(html).toContain('<a href="/cam/1">Камера</a>');
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("data:text/html");
    expect(html).toContain("Опасная");
    expect(html).toContain("Данные");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;img");
  });
});
