// Ported from refined-prun src/features/XIT/ACT/action-steps/AGENT_DONE.ts.

import { act } from '../act-registry';
import { findChatInput, postToOpenChannel } from '../agent-channel-driver';
import { AGENT_CHANNEL_COMMAND } from '../../../stores/agent-channel';

interface Data {
  id: string;
}

export const AGENT_DONE = act.addActionStep<Data>({
  type: 'AGENT_DONE',
  description: data => `Mark stage [${data.id}] done in the agent channel`,
  execute: async ctx => {
    const { data, requestTile, waitAct, setStatus, complete, fail } = ctx;
    const tile = await requestTile(AGENT_CHANNEL_COMMAND, findChatInput);
    await waitAct();
    setStatus('Posting to the agent channel...');
    const error = await postToOpenChannel(tile.anchor, data.id);
    if (error) {
      fail(error);
      return;
    }
    complete();
  },
});
