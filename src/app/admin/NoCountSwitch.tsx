"use client";

// "Don't count this browser": for the owner and testers, so their own visits and plays stay out of the Traffic
// numbers. Stored only in this browser (localStorage, see NO_COUNT_KEY in src/lib/analytics.ts); nothing is sent.
// The same switch works from any home or record page link with ?nocount=1 (off) or ?nocount=0 (back on).

import { useEffect, useState } from "react";
import { countingOff, setCountingOff } from "@/lib/track";

export default function NoCountSwitch() {
  const [off, setOff] = useState<boolean | null>(null);
  useEffect(() => setOff(countingOff()), []);
  if (off === null) return null;
  const flip = () => {
    setCountingOff(!off);
    setOff(!off);
  };
  return (
    <p className="no-count">
      This browser: <b>{off ? "not counted" : "counted"}</b>.{" "}
      <button type="button" className="btn ghost" onClick={flip}>
        {off ? "Count this browser again" : "Don't count this browser"}
      </button>{" "}
      <small>Use it on each browser and phone you test with. Nothing personal is stored; it only lives in this browser.</small>
    </p>
  );
}
