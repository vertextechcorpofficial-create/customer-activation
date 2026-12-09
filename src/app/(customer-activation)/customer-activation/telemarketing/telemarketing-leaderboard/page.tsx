import type { Metadata } from "next";
import { UserLeaderboardModule } from "@/modules/customer-activation/telemarketing/telemarketing-leaderboard";
import { TelemarketingPageShell } from "../_shell/telemarketing-page-shell";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Leaderboard | VOS ERP",
  description: "Gamified telemarketing leaderboard with rankings, streaks, and score breakdowns.",
};

export default function TelemarketingLeaderboardPage() {
  return (
    <TelemarketingPageShell crumb="Leaderboard">
      <UserLeaderboardModule />
    </TelemarketingPageShell>
  );
}
