import type { AgentStage } from '../../lib/act/agent-sync';
import { useGameState } from '../../stores/gameState';

interface AgentButtonProps {
  shipName: string;
  /** The ship's stage that can run now, if any. */
  stage: AgentStage | undefined;
}

/** Grey until the ship has landed where its agent stage wants it, then yellow. */
export function AgentButton({ shipName, stage }: AgentButtonProps) {
  const setActTarget = useGameState((s) => s.setActTarget);
  return (
    <button
      type="button"
      disabled={!stage}
      onClick={() => stage && setActTarget({ type: 'agent', messageId: stage.messageId })}
      aria-label={
        stage
          ? `Run the agent stage for ${shipName} at ${stage.destination?.name}`
          : `No agent stage ready for ${shipName}`
      }
      className={`w-12 shrink-0 min-h-touch border font-mono text-xs font-bold tracking-wider ${
        stage
          ? 'bg-prun-yellow border-prun-yellow text-apxm-bg'
          : 'bg-apxm-surface border-apxm-accent text-apxm-muted opacity-50'
      }`}
    >
      AGT
    </button>
  );
}
