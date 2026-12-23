export function PageTitle({ children }: Readonly<{ children: React.ReactNode }>) {
  return <h1 className="px-4 pt-6 font-serif text-headline font-normal break-words">{children}</h1>;
}
