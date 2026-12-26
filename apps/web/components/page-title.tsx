export function PageTitle({ children }: Readonly<{ children: React.ReactNode }>) {
  return <h1 className="px-5 pt-6 font-serif text-[26px] leading-[1.25] font-medium tracking-[-0.01em] break-words">{children}</h1>;
}
