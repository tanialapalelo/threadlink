import { SessionGate } from "../(shell)/session-gate";
import { Welcome } from "./welcome";

export default function WelcomePage() {
  return (
    <SessionGate>
      <Welcome />
    </SessionGate>
  );
}
