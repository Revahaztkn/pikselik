import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

vi.stubGlobal("navigator", { language: "tr-TR" });
const { t } = await import("./i18n");

it("sayfalardaki her çeviri anahtarı sözlükte var", () => {
  for (const page of ["index.html", "live.html", "studio.html"]) {
    const html = readFileSync(page, "utf8");
    for (const [, key] of html.matchAll(/data-(?:i18n(?:-title|-label)?|title)="([^"]+)"/g)) {
      expect(() => t(key as never), `${page}: ${key}`).not.toThrow();
    }
  }
});
it("değerleri yerine koyar", () => expect(t("st.preparing", 40)).toBe("Hazırlanıyor %40"));

it("her dilde aynı değer yerleri var ve boş metin yok", async () => {
  const { LANGUAGES, setLang } = await import("./i18n");
  const { ru } = await import("./diller/ru");
  vi.stubGlobal("document", { querySelectorAll: () => [], documentElement: {}, body: { dataset: {} } });
  const read = (key: string) => t(key as never, "<0>");
  const keys = Object.keys(ru);
  const places = keys.map((key) => read(key).includes("<0>"));
  for (const [code] of LANGUAGES) {
    setLang(code);
    keys.forEach((key, i) => {
      expect(read(key).trim(), `${code} ${key}`).not.toBe("");
      expect(read(key).includes("<0>"), `${code} ${key}`).toBe(places[i]);
    });
  }
  setLang("tr");
});
