import Digger from "@/components/Digger";
import { DEMO_RECORDS } from "@/data/demo-records";

// The home page. Today it hands the demo records to the digger;
// next step, these come from the Supabase database instead.
export default function Home() {
  return <Digger records={DEMO_RECORDS} />;
}
