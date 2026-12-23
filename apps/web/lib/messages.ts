import en from "@/messages/en.json";

export type MessageKey = keyof typeof en;

// Every text people see goes through here, so another language is one more file.
export function t(key: MessageKey): string {
  return en[key];
}
