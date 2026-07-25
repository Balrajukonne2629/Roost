/**
 * Presence Repository.
 *
 * Single point of access for Supabase Presence channels.
 * Enables live status broadcasting, channel joining/leaving, and state sync callbacks.
 */

import { supabase } from "@/integrations/supabase/client";
import { networkStatusService } from "@/lib/offline/use-network-status";
import { offlinePresenceCache } from "@/lib/offline/offline-presence-cache";
import type { RealtimeChannel } from "@supabase/supabase-js";

export type PresenceStatus = "online" | "offline" | "studying";

export interface MemberPresence {
  user_id: string;
  user_name: string;
  user_avatar?: string | null;
  status: PresenceStatus;
  last_seen: string;
  current_activity?: string | null;
  current_subject?: string | null;
  study_session_started_at?: string | null;
  current_page?: string | null;
}

export class PresenceRepository {
  private channel: RealtimeChannel | null = null;
  private currentPresence: MemberPresence | null = null;

  /**
   * Joins the workspace presence channel and broadcasts the user's presence state.
   */
  public joinPresence(
    initialState: MemberPresence,
    onPresenceSync: (members: MemberPresence[]) => void
  ): () => void {
    this.currentPresence = initialState;

    if (!networkStatusService.isOnline) {
      onPresenceSync(offlinePresenceCache.getSnapshot());
      return () => {};
    }

    try {
      this.channel = supabase.channel("room:team_presence", {
        config: {
          presence: {
            key: initialState.user_id,
          },
        },
      });

      this.channel
        .on("presence", { event: "sync" }, () => {
          if (!this.channel) return;
          const presenceState = this.channel.presenceState<MemberPresence>();
          const members: MemberPresence[] = [];

          Object.keys(presenceState).forEach((key) => {
            const presences = presenceState[key];
            if (presences && presences.length > 0) {
              members.push(presences[0]);
            }
          });

          offlinePresenceCache.saveSnapshot(members);
          onPresenceSync(members);
        })
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED" && this.channel && this.currentPresence) {
            await this.channel.track(this.currentPresence);
          }
        });

      return () => {
        this.leavePresence();
      };
    } catch {
      onPresenceSync(offlinePresenceCache.getSnapshot());
      return () => {};
    }
  }

  /**
   * Broadcasts an updated presence payload to the active presence channel.
   */
  public async updatePresence(updatedState: Partial<MemberPresence>): Promise<void> {
    if (!this.currentPresence) return;

    this.currentPresence = {
      ...this.currentPresence,
      ...updatedState,
      last_seen: new Date().toISOString(),
    };

    if (this.channel && networkStatusService.isOnline) {
      try {
        await this.channel.track(this.currentPresence);
      } catch {
        // Fallback to local cache
      }
    }
  }

  /**
   * Leaves the active presence channel.
   */
  public async leavePresence(): Promise<void> {
    if (this.channel) {
      try {
        await this.channel.untrack();
        await supabase.removeChannel(this.channel);
      } catch {
        // Ignore disconnect errors
      }
      this.channel = null;
    }
  }
}

/** Singleton Presence Repository instance */
export const presenceRepository = new PresenceRepository();
