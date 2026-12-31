import en from "@/messages/en.json";

export type MessageKey = keyof typeof en;

// Every text people see goes through here, so another language is one more
// file. A `{name}` in a text is replaced with `values.name`.
export function t(key: MessageKey, values: Record<string, string> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => values[name] ?? placeholder);
}

export function linkCount(n: number): string {
  return n === 1 ? t("count.link") : t("count.links", { n: String(n) });
}
