import { SpaceGate } from "./space-gate";

export default async function SpaceLayout({ params, children }: LayoutProps<"/spaces/[spaceId]">) {
  const { spaceId } = await params;
  return (
    <SpaceGate key={spaceId} id={spaceId}>
      {children}
    </SpaceGate>
  );
}
