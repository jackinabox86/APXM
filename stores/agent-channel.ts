/**
 * The player's private "refined-agent" chat channel, where Refined PrUn posts
 * the stages of a dispatch: action packages to run when a ship lands (its XIT
 * AGENT). Ported from refined-prun prun-api/data/agent-channel.ts.
 *
 * The game sends a channel's history once per connection, when the channel is
 * first opened, so `isCurrent` says whether this connection has had it yet.
 * Messages outlive a reconnect: they stay usable until the next load.
 */

import { create } from 'zustand';
import type { PrunApi } from '../types/prun-api';

export const AGENT_CHANNEL = 'refined-agent';
export const AGENT_CHANNEL_COMMAND = `COMG ${AGENT_CHANNEL}`;

interface AgentChannelState {
  /** Known once the game has said which id belongs to the channel's name. */
  channelId: string | null;
  /** The game says the player has no such channel. */
  isMissing: boolean;
  isCurrent: boolean;
  messages: PrunApi.ChannelMessage[];
  setMembership: (membership: PrunApi.ChannelMembership) => void;
  /** Ignored unless the list belongs to the agent channel. */
  setHistory: (channelId: string, messages: PrunApi.ChannelMessage[]) => void;
  /** The game never sends our own posts back, so they are added here. */
  addPosted: (text: string) => void;
  onReconnect: () => void;
}

export const useAgentChannelStore = create<AgentChannelState>((set, get) => ({
  channelId: null,
  isMissing: false,
  isCurrent: false,
  messages: [],

  setMembership: ({ identifier, channelId, joined }) => {
    if (identifier !== AGENT_CHANNEL) return;
    set(
      joined && channelId !== null
        ? { channelId, isMissing: false }
        : { channelId: null, isMissing: true, messages: [] }
    );
  },

  setHistory: (channelId, messages) => {
    if (channelId !== get().channelId) return;
    set({ messages, isCurrent: true });
  },

  addPosted: (text) =>
    set((state) => ({
      messages: [
        ...state.messages,
        {
          messageId: `posted-${Date.now()}-${state.messages.length}`,
          type: 'CHAT',
          message: text,
          time: { timestamp: Date.now() },
          channelId: state.channelId ?? '',
        },
      ],
    })),

  onReconnect: () => set({ channelId: null, isMissing: false, isCurrent: false }),
}));
