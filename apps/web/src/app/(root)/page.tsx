import { Site } from "@/components/Site";

// The root is the English site itself: no language chooser and no redirect, so a first visit never flashes or blocks.
export default function Home() {
  return <Site locale="en" slug={[]} />;
}
