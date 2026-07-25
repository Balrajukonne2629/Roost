/**
 * Team Presence Service & React Hook.
 *
 * Provides central tracking for team member status, active study timers,
 * current focus subjects, and live realtime presence state.
 */

import { useEffect, useState } from "react";
import { presenceRepository, type MemberPresence, type PresenceStatus } from "@/lib/repositories/presence.repository";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { offlinePresenceCache } from "@/lib/offline/offline-presence-cache";

export class TeamPresenceService {
  private members: MemberPresence[] = [];
  private listeners: Set<() => void> = new Set();
  private currentMember: MemberPresence | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      networkStatusService.subscribe(() => this.notify());
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  public init(initialUser: MemberPresence): () => void {
    this.currentMember = initialUser;

    const unsubscribe = presenceRepository.joinPresence(initialUser, (syncedMembers) => {
      this.members = syncedMembers;
      this.notify();
    });

    return () => {
      unsubscribe();
    };
  }

  public updatePresence(patch: Partial<MemberPresence>): void {
    if (this.currentMember) {
      this.currentMember = { ...this.currentMember, ...patch };
      presenceRepository.updatePresence(patch);
      this.notify();
    }
  }

  public getMembers(): MemberPresence[] {
    if (!networkStatusService.isOnline) {
      return offlinePresenceCache.getSnapshot();
    }
    return this.members.length > 0 ? this.members : offlinePresenceCache.getSnapshot();
  }

  public getCurrentMember(): MemberPresence | null {
    return this.currentMember;
  }
}

/** Singleton Team Presence Service instance */
export const teamPresenceService = new TeamPresenceService();

/**
 * Reusable React Hook to consume Team Presence state and broadcast presence updates.
 */
export function useTeamPresence(initialUser?: MemberPresence): {
  members: MemberPresence[];
  isOnline: boolean;
  currentMember: MemberPresence | null;
  updatePresence: (patch: Partial<MemberPresence>) => void;
} {
  const [members, setMembers] = useState<MemberPresence[]>(() => teamPresenceService.getMembers());
  const [isOnline, setIsOnline] = useState(() => networkStatusService.isOnline);

  useEffect(() => {
    let cleanup: (() => void) | undefined;

    if (initialUser) {
      cleanup = teamPresenceService.init(initialUser);
    }

    const update = () => {
      setMembers(teamPresenceService.getMembers());
      setIsOnline(networkStatusService.isOnline);
    };

    update();
    const unsubService = teamPresenceService.subscribe(update);

    return () => {
      unsubService();
      if (cleanup) cleanup();
    };
  }, []);

  return {
    members,
    isOnline,
    currentMember: teamPresenceService.getCurrentMember(),
    updatePresence: (patch) => teamPresenceService.updatePresence(patch),
  };
}
