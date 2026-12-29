import { h } from "../dom.js";
export function categoryTag(c, config) {
  const i = config.categories.findIndex((x) => x.id === c.id), n = config.categories.length;
  return h("span", { class: `lf-status ${i < 0 ? "lf-cat-none" : i === n - 1 ? "lf-cat-low" : i === 0 ? "lf-cat-top" : i === 1 && n > 2 ? "lf-cat-good" : "lf-cat-mid"}` }, c.label);
}
