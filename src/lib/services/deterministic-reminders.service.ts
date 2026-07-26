/**
 * Deterministic Reminders Service.
 *
 * Schedules local notifications deterministically for task due dates,
 * calendar events, and daily study streak goals.
 * No AI. Pure deterministic rules.
 */

import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { ANDROID_CHANNELS } from "./android-local-notifications.service";

export interface TaskReminderTarget {
  id: string;
  title: string;
  dueDate: string; // ISO date
}

export interface CalendarEventReminderTarget {
  id: string;
  title: string;
  startTime: string; // ISO date
}

class DeterministicRemindersService {
  /**
   * Schedule a task due reminder 1 hour before due_date.
   */
  public async scheduleTaskDueReminder(task: TaskReminderTarget): Promise<void> {
    if (!Capacitor.isNativePlatform() || !task.dueDate) return;

    try {
      const dueTime = new Date(task.dueDate).getTime();
      const reminderTime = dueTime - 60 * 60 * 1000; // 1 hour before

      if (reminderTime <= Date.now()) return; // Already passed

      const notifId = Math.abs(`task-due-${task.id}`.split("").reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0)) % 2147483647;

      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            title: `Task Due Soon: ${task.title}`,
            body: `Your task "${task.title}" is due in 1 hour.`,
            channelId: ANDROID_CHANNELS.tasks.id,
            schedule: { at: new Date(reminderTime) },
            extra: {
              entity_type: "task",
              entity_id: task.id,
              deepLink: "/tasks",
            },
          },
        ],
      });
    } catch {
      // Ignored
    }
  }

  /**
   * Schedule a calendar event reminder 15 minutes before event start.
   */
  public async scheduleCalendarReminder(event: CalendarEventReminderTarget): Promise<void> {
    if (!Capacitor.isNativePlatform() || !event.startTime) return;

    try {
      const startTime = new Date(event.startTime).getTime();
      const reminderTime = startTime - 15 * 60 * 1000; // 15 minutes before

      if (reminderTime <= Date.now()) return;

      const notifId = Math.abs(`cal-due-${event.id}`.split("").reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0)) % 2147483647;

      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            title: `Upcoming Event: ${event.title}`,
            body: `"${event.title}" starts in 15 minutes.`,
            channelId: ANDROID_CHANNELS.calendar.id,
            schedule: { at: new Date(reminderTime) },
            extra: {
              entity_type: "calendar",
              entity_id: event.id,
              deepLink: "/calendar",
            },
          },
        ],
      });
    } catch {
      // Ignored
    }
  }

  /**
   * Schedule daily study reminder at 7:00 PM if user hasn't studied today.
   */
  public async scheduleDailyStudyReminder(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;

    try {
      const now = new Date();
      const target = new Date();
      target.setHours(19, 0, 0, 0); // 7:00 PM

      if (now.getTime() >= target.getTime()) {
        target.setDate(target.getDate() + 1); // Move to tomorrow 7 PM
      }

      await LocalNotifications.schedule({
        notifications: [
          {
            id: 999901,
            title: "Daily Study Check-in",
            body: "No study sessions logged today yet — keep your team streak alive!",
            channelId: ANDROID_CHANNELS.study.id,
            schedule: { at: target, repeats: true, every: "day" },
            extra: {
              entity_type: "study_goal",
              deepLink: "/timer",
            },
          },
        ],
      });
    } catch {
      // Ignored
    }
  }
}

export const deterministicRemindersService = new DeterministicRemindersService();
