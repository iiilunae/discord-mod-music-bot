"use strict";

const { EmbedBuilder } = require("discord.js");
const { COLOR_EMERALD, COLOR_DANGER, COLOR_WARNING, LOG_CHANNELS } = require("../utils/constants");

/**
 * Object-Oriented Moderation Logger
 * Handles channel resolution, rich embed logging, and public announcements.
 */
class ModLogger {
  constructor() {
    this.fallbackChannelNames = [
      "العقوبات",
      "log-عقوبات",
      "سجل-العقوبات",
      "mod-logs",
      "mod-log",
      "punishments",
      "logs"
    ];
  }

  async resolveChannel(guild, channelKeyOrId) {
    if (!guild) return null;

    const targetId = LOG_CHANNELS[channelKeyOrId] || channelKeyOrId;
    if (targetId && /^\d+$/.test(targetId)) {
      try {
        const fetched = await guild.channels.fetch(targetId);
        if (fetched && fetched.isTextBased()) return fetched;
      } catch (_) {}
    }

    if (targetId) {
      const cached = guild.channels.cache.get(targetId);
      if (cached && cached.isTextBased()) return cached;
    }

    const fallback = guild.channels.cache.find(
      (ch) => ch.isTextBased() && this.fallbackChannelNames.some((name) => ch.name.toLowerCase().includes(name))
    );
    if (fallback) return fallback;

    if (channelKeyOrId !== "MEMBER" && LOG_CHANNELS.MEMBER) {
      try {
        const memberChannel = await guild.channels.fetch(LOG_CHANNELS.MEMBER);
        if (memberChannel && memberChannel.isTextBased()) return memberChannel;
      } catch (_) {}
    }

    return null;
  }

  /**
   * Sends the requested dedicated Moderation Log Embed to the configured channel.
   * Exactly matches the user's requested specification:
   *  • اسم العضو المخالف (مع المنشن والـ Tag).
   *  • السبب بالتفصيل.
   *  • مدة العقوبة.
   *  • اسم المشرف الذي قام بتطبيقها.
   */
  async logModerationAction(guild, data, targetChannel = null) {
    try {
      let modChannel = targetChannel;
      if (!modChannel && data.channelId && guild) {
        modChannel =
          guild.channels.cache.get(data.channelId) ||
          (await guild.channels.fetch(data.channelId).catch(() => null));
      }

      if (!modChannel || !modChannel.isTextBased()) {
        return false;
      }

      const {
        actionTitle = "⚡ إجراء إداري",
        actionColor = COLOR_WARNING,
        targetUser,
        moderatorUser,
        durationText,
        reason,
      } = data;

      const modText = moderatorUser?.id
        ? `<@${moderatorUser.id}>`
        : (moderatorUser?.tag || moderatorUser?.username || "النظام التلقائي");

      const embed = new EmbedBuilder()
        .setTitle(actionTitle)
        .setColor(actionColor)
        .setThumbnail(targetUser?.displayAvatarURL ? targetUser.displayAvatarURL({ dynamic: true }) : null)
        .setDescription(
          (targetUser ? `👤 **العضو:** <@${targetUser.id}>\n` : "") +
          `👮 **المشرف:** ${modText}\n` +
          `⏳ **المدة:** \`${durationText || "غير محدد"}\`\n` +
          `📝 **السبب:** ${reason || "لم يذكر سبب"}`
        )
        .setTimestamp();

      await modChannel.send({ embeds: [embed] });
      return true;
    } catch (err) {
      console.error("[MOD-LOGGER] Failed to dispatch mod log embed:", err.message);
      return false;
    }
  }

  async sendPublicAnnouncement(channel, data) {
    try {
      if (!channel || !channel.send) return false;

      const {
        targetUser,
        moderatorUser,
        actionType,
        durationText,
        reason,
        color = COLOR_WARNING
      } = data;

      const modTag = moderatorUser?.tag || moderatorUser?.username || "النظام";

      const embed = new EmbedBuilder()
        .setTitle(`⚡ تنبيه إداري: تم تطبيق ${actionType}`)
        .setColor(color)
        .setDescription(
          `تم تطبيق **${actionType}** على المخالف <@${targetUser.id}> من قبل الإدارة.\n\n` +
          `👤 **العضو:** <@${targetUser.id}> (\`${targetUser.tag || targetUser.username}\`)\n` +
          `⌛ **المدة:** \`${durationText || "دائم / غير محدد"}\`\n` +
          `📝 **سبب العقوبة:** ${reason || "لم يذكر سبب"}`
        )
        .setFooter({ text: `المسؤول: ${modTag}` })
        .setTimestamp();

      await channel.send({
        content: `⚠️ تنبيه: تم عزل <@${targetUser.id}> | **المدة:** \`${durationText || "غير محدد"}\` | **السبب:** ${reason || "بدون سبب"}`,
        embeds: [embed]
      });
      return true;
    } catch (err) {
      console.error("[MOD-LOGGER] Failed to send public announcement:", err.message);
      return false;
    }
  }
}

const modLogger = new ModLogger();
module.exports = modLogger;
