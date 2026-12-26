import { useMemo } from 'react';
import { readAgentStages, type AgentStage } from '../../lib/act/agent-sync';
import { useAgentChannelStore } from '../../stores/agent-channel';
import { useShipsStore, useSitesStore, useStorageStore } from '../../stores/entities';
import { useWarehouseStore } from '../../stores/warehouses';

/** The agent stages not yet done, kept in step with where the ships are. */
export function useAgentStages(): AgentStage[] {
  const messages = useAgentChannelStore((s) => s.messages);
  // Read inside readAgentStages; listed here so the stages follow them.
  const ships = useShipsStore((s) => s.entities);
  const sites = useSitesStore((s) => s.entities);
  const stores = useStorageStore((s) => s.entities);
  const warehouses = useWarehouseStore((s) => s.warehouses);

  return useMemo(
    () => readAgentStages(messages, Date.now()),
    [messages, ships, sites, stores, warehouses]
  );
}
