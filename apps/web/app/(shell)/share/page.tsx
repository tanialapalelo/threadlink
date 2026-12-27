import { Share } from "./share";

export default async function SharePage({ searchParams }: PageProps<"/share">) {
  const { url, text, title, space } = await searchParams;
  const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : null);
  // Android often puts the link inside the text.
  return <Share texts={[one(url), one(text), one(title)]} spaceId={one(space)} />;
}
