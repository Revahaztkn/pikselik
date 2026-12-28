import "@fontsource-variable/schibsted-grotesk";
import "@fontsource/climate-crisis";
import "./base.css";
import { REPO } from "./config";
import { type Key, type Lang, LANGUAGES, lang, setLang, translate } from "./i18n";

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const link = (href: string, key: Key | null, text = "", page = "") => {
  const a = document.createElement("a");
  a.href = href;
  if (key) a.dataset.i18n = key;
  else a.textContent = text;
  if (page && page === document.body.dataset.page) a.setAttribute("aria-current", "page");
  if (href.startsWith("http")) {
    a.target = "_blank";
    a.rel = "noopener";
  }
  return a;
};

/** Her sayfanın üstündeki menü. */
function buildHeader() {
  const header = $("site");
  const brand = link("./", null, "Pikselik");
  brand.className = "brand";

  const toggle = document.createElement("button");
  toggle.className = "menu-toggle";
  toggle.dataset.i18n = "nav.menu";
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "site-nav");
  toggle.addEventListener("click", () => {
    const open = header.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
  });

  const nav = document.createElement("nav");
  nav.id = "site-nav";
  nav.append(
    link("./", "nav.home", "", "home"),
    link("./studio.html", "nav.studio", "", "studio"),
    link("./live.html", "nav.live", "", "live"),
    link(REPO, null, "GitHub"),
    link(`${REPO}/issues`, "nav.bug"),
  );

  const languages = document.createElement("select");
  languages.className = "languages";
  languages.dataset.i18nLabel = "nav.lang";
  for (const [code, name] of LANGUAGES) {
    const option = new Option(name, code, false, code === lang);
    option.lang = code;
    languages.add(option);
  }
  languages.addEventListener("change", () => setLang(languages.value as Lang));
  nav.append(languages);
  header.append(brand, toggle, nav);
}

let noticeTimer = 0;
export function notify(text: string) {
  let notice = document.getElementById("notice");
  if (!notice) {
    notice = document.createElement("p");
    notice.id = "notice";
    notice.setAttribute("role", "status");
    document.body.append(notice);
  }
  notice.textContent = text;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => (notice.hidden = true), 7000);
}

buildHeader();
translate();
