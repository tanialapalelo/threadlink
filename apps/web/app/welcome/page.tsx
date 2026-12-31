import { AccountGate } from "@/components/shell/account-gate";
import { SessionGate } from "../(shell)/session-gate";
import { Welcome } from "./welcome";

export default function WelcomePage() {
  return (
    <SessionGate>
      <AccountGate>
        <Welcome />
      </AccountGate>
    </SessionGate>
  );
}
