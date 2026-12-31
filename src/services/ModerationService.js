"use strict";

const fs = require("fs");
const path = require("path");
const { COLOR_DANGER, COLOR_EMERALD, COLOR_WARNING, COLOR_MUTED } = require("../utils/constants");
const { formatDuration, getOrCreateMutedRole } = require("../utils/helpers");
const modLogger = require("./ModLogger");

const STORAGE_FILE = path.join(__dirname, "../../punishments.json");

/**
 * Object-Oriented Moderation Service
 * Manages timeouts, mutes, tempbans, and timed schedule triggers.
 */
class ModerationService {
  constructor() {
    this.client = null;
    this.activePunishments = {
      tempbans: [],
      tempmutes: [],
    };
    this.loadStorage();
  }

  init(client) {
    this.client = client;
    this.checkInterval = setInterval(() => this.checkExpiredPunishments(), 15000);
    this.checkExpiredPunishments();
    console.log("[MOD-SERVICE] ModerationService initialized with active watchdog.");
  }

  loadStorage() {
    try {
      if (fs.existsSync(STORAGE_FILE)) {
        const raw = fs.readFileSync(STORAGE_FILE, "utf8");
        this.activePunishments = JSON.parse(raw);
        if (!Array.isArray(this.activePunishments.tempbans)) this.activePunishments.tempbans = [];
        if (!Array.isArray(this.activePunishments.tempmutes)) this.activePunishments.tempmutes = [];
      }
    } catch (e) {
      console.error("[MOD-SERVICE] Error loading punishments.json:", e.message);
      this.activePunishments = { tempbans: [], tempmutes: [] };
    }
  }

  saveStorage() {
    try {
      fs.writeFileSync(STORAGE_FILE, JSON.stringify(this.activePunishments, null, 2), "utf8");
    } catch (e) {
      console.error("[MOD-SERVICE] Error saving punishments.json:", e.message);
    }
  }

  async checkExpiredPunishments() {
    if (!this.client || !this.client.isReady()) return;
    const now = Date.now();

    // 1. Process Expired Tempbans
    const remainingTempbans = [];
    for (const ban of this.activePunishments.tempbans) {
      if (now >= ban.expiresAt) {
        try {
          const guild = this.client.guilds.cache.get(ban.guildId);
          if (guild) {
            await guild.members.unban(ban.userId, "انقضاء مدة الحظر المؤقت تلقائياً");
            await modLogger.logModerationAction(guild, {
              actionTitle: "🔓 انتهاء مدة الحظر المؤقت (Auto Unban)",
              actionColor: COLOR_EMERALD,
              targetUser: { id: ban.userId, tag: ban.userTag || ban.userId },
              moderatorUser: { id: this.client.user.id, tag: this.client.user.tag },
              actionType: "فك حظر تلقائي",
              durationText: "انتهت المدة المحددة",
              reason: `انقضت مدة الحظر المؤقت (${formatDuration(ban.durationMs)})`,
              channelId: ban.channelId || null,
            });
          }
        } catch (err) {
          console.error(`[MOD-SERVICE] Auto-unban failed for ${ban.userId}:`, err.message);
        }
      } else {
        remainingTempbans.push(ban);
      }
    }
    this.activePunishments.tempbans = remainingTempbans;

    // 2. Process Expired Tempmutes
    const remainingTempmutes = [];
    for (const mute of this.activePunishments.tempmutes) {
      if (now >= mute.expiresAt) {
        try {
          const guild = this.client.guilds.cache.get(mute.guildId);
          if (guild) {
            const member = await guild.members.fetch(mute.userId).catch(() => null);
            const mutedRole = await getOrCreateMutedRole(guild);
            if (member && mutedRole && member.roles.cache.has(mutedRole.id)) {
              await member.roles.remove(mutedRole, "انقضاء مدة الكتم المؤقت تلقائياً");
              await modLogger.logModerationAction(guild, {
                actionTitle: "🔊 انتهاء مدة الكتم المؤقت (Auto Unmute)",
                actionColor: COLOR_EMERALD,
                targetUser: member.user,
                moderatorUser: { id: this.client.user.id, tag: this.client.user.tag },
                actionType: "فك كتم تلقائي",
                durationText: "انتهت المدة المحددة",
                reason: `انقضت مدة الكتم (${formatDuration(mute.durationMs)})`,
                channelId: mute.channelId || null,
              });
            }
          }
        } catch (err) {
          console.error(`[MOD-SERVICE] Auto-unmute failed for ${mute.userId}:`, err.message);
        }
      } else {
        remainingTempmutes.push(mute);
      }
    }
    this.activePunishments.tempmutes = remainingTempmutes;
    this.saveStorage();
  }

  // --- Timeout Execution ---
  async applyTimeout(guild, targetMember, adminUser, durationMs, reason, executionChannel) {
    const fullReason = `${reason || "لم يذكر سبب محدد"} [بواسطة: ${adminUser.tag || adminUser.username}]`;
    await targetMember.timeout(durationMs, fullReason);
    const durationText = formatDuration(durationMs);

    // Send Embed ONLY to the channel where the command was executed
    if (executionChannel) {
      await modLogger.logModerationAction(guild, {
        actionTitle: "⚡ عقوبة إدارية: كتم مؤقت (Timeout)",
        actionColor: COLOR_WARNING,
        targetUser: targetMember.user,
        moderatorUser: adminUser,
        actionType: "كتم مؤقت (Timeout)",
        durationText,
        reason: reason || "لم يذكر سبب محدد",
      }, executionChannel);
    }

    return { success: true, durationText };
  }

  async removeTimeout(guild, targetMember, adminUser, reason, executionChannel) {
    const fullReason = `${reason || "إلغاء الكتم"} [بواسطة: ${adminUser.tag || adminUser.username}]`;
    await targetMember.timeout(null, fullReason);

    if (executionChannel) {
      await modLogger.logModerationAction(guild, {
        actionTitle: "✨ إزالة عقوبة: إلغاء الكتم المؤقت (Untimeout)",
        actionColor: COLOR_EMERALD,
        targetUser: targetMember.user,
        moderatorUser: adminUser,
        actionType: "إلغاء كتم مؤقت",
        durationText: "فوري",
        reason: reason || "إلغاء إداري",
      }, executionChannel);
    }

    return { success: true };
  }

  // --- Mute Role Execution ---
  async applyMute(guild, targetMember, adminUser, durationMs, reason, executionChannel) {
    const mutedRole = await getOrCreateMutedRole(guild);
    if (!mutedRole) throw new Error("تعذر إنشاء أو العثور على رول Muted.");

    const fullReason = `${reason || "كتم رول"} [بواسطة: ${adminUser.tag || adminUser.username}]`;
    await targetMember.roles.add(mutedRole, fullReason);
    const durationText = durationMs ? formatDuration(durationMs) : "دائم (حتى فك الكتم يدوياً)";

    if (durationMs && durationMs > 0) {
      this.activePunishments.tempmutes.push({
        guildId: guild.id,
        userId: targetMember.id,
        userTag: targetMember.user.tag,
        durationMs,
        expiresAt: Date.now() + durationMs,
        reason: reason || "لا يوجد سبب",
        channelId: executionChannel?.id || null,
      });
      this.saveStorage();
    }

    if (executionChannel) {
      await modLogger.logModerationAction(guild, {
        actionTitle: "🔇 عقوبة إدارية: كتم رول (Mute)",
        actionColor: COLOR_MUTED,
        targetUser: targetMember.user,
        moderatorUser: adminUser,
        actionType: "كتم رول (Muted Role)",
        durationText,
        reason: reason || "لم يذكر سبب محدد",
      }, executionChannel);
    }

    return { success: true, durationText };
  }

  async removeMute(guild, targetMember, adminUser, reason, executionChannel) {
    const mutedRole = await getOrCreateMutedRole(guild);
    if (mutedRole && targetMember.roles.cache.has(mutedRole.id)) {
      await targetMember.roles.remove(mutedRole, `${reason || "فك الكتم"} [بواسطة: ${adminUser.tag}]`);
    }

    this.activePunishments.tempmutes = this.activePunishments.tempmutes.filter(
      (m) => !(m.guildId === guild.id && m.userId === targetMember.id)
    );
    this.saveStorage();

    if (executionChannel) {
      await modLogger.logModerationAction(guild, {
        actionTitle: "🔊 إزالة عقوبة: فك الكتم (Unmute)",
        actionColor: COLOR_EMERALD,
        targetUser: targetMember.user,
        moderatorUser: adminUser,
        actionType: "فك كتم رول",
        durationText: "فوري",
        reason: reason || "فك الكتم إدارياً",
      }, executionChannel);
    }

    return { success: true };
  }

  // --- Tempban Execution ---
  async applyTempBan(guild, targetUser, adminUser, durationMs, reason, executionChannel) {
    const fullReason = `${reason || "حظر مؤقت"} [بواسطة: ${adminUser.tag || adminUser.username}]`;
    await guild.members.ban(targetUser.id, { reason: fullReason });
    const durationText = durationMs ? formatDuration(durationMs) : "دائم";

    if (durationMs && durationMs > 0) {
      this.activePunishments.tempbans.push({
        guildId: guild.id,
        userId: targetUser.id,
        userTag: targetUser.tag || targetUser.username,
        durationMs,
        expiresAt: Date.now() + durationMs,
        reason: reason || "لا يوجد سبب",
        channelId: executionChannel?.id || null,
      });
      this.saveStorage();
    }

    if (executionChannel) {
      await modLogger.logModerationAction(guild, {
        actionTitle: "🔨 عقوبة إدارية: حظر مؤقت (Tempban)",
        actionColor: COLOR_DANGER,
        targetUser,
        moderatorUser: adminUser,
        actionType: "حظر مؤقت (Tempban)",
        durationText,
        reason: reason || "لم يذكر سبب محدد",
      }, executionChannel);
    }

    return { success: true, durationText };
  }

  async applyUnban(guild, userId, adminUser, reason, executionChannel) {
    const fullReason = `${reason || "إلغاء الحظر"} [بواسطة: ${adminUser.tag || adminUser.username}]`;
    const unbannedUser = await guild.members.unban(userId, fullReason);

    this.activePunishments.tempbans = this.activePunishments.tempbans.filter(
      (b) => !(b.guildId === guild.id && b.userId === userId)
    );
    this.saveStorage();

    const target = unbannedUser || { id: userId, tag: userId };

    if (executionChannel) {
      await modLogger.logModerationAction(guild, {
        actionTitle: "🔓 إزالة عقوبة: إلغاء الحظر (Unban)",
        actionColor: COLOR_EMERALD,
        targetUser: target,
        moderatorUser: adminUser,
        actionType: "إلغاء حظر (Unban)",
        durationText: "فوري",
        reason: reason || "فك الحظر إدارياً",
      }, executionChannel);
    }

    return { success: true, target };
  }

  // --- Kick Execution ---
  async applyKick(guild, targetMember, adminUser, reason, executionChannel) {
    const fullReason = `${reason || "طرد"} [بواسطة: ${adminUser.tag || adminUser.username}]`;
    await targetMember.kick(fullReason);

    if (executionChannel) {
      await modLogger.logModerationAction(guild, {
        actionTitle: "👢 إجراء إداري: طرد (Kick)",
        actionColor: COLOR_WARNING,
        targetUser: targetMember.user,
        moderatorUser: adminUser,
        actionType: "طرد من السيرفر (Kick)",
        durationText: "فوري",
        reason: reason || "لم يذكر سبب محدد",
      }, executionChannel);
    }

    return { success: true };
  }
}

const moderationService = new ModerationService();
module.exports = moderationService;
