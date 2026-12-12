import { RegierenApp } from "@/components/regieren-app";
import { getBootstrap } from "@/db/workspace";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const bootstrap = await getBootstrap();
  return <RegierenApp bootstrap={bootstrap} />;
}
