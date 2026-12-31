"use strict";

const { Events, EmbedBuilder } = require("discord.js");
const { buildDashboardPayload } = require("../commands/moderation/panel");
const { isAdminOnly } = require("../utils/helpers");
const { COLOR_DANGER } = require("../utils/constants");
const dashboardServer = require("../services/DashboardServer");

const PREFIX = process.env.PREFIX || "!";

module.exports = {
  name: Events.MessageCreate,
  async execute(message, client) {
    if (!message || message.author.bot) return;

    // Capture incoming DMs sent to the bot
    if (!message.guild) {
      const attachmentText = message.attachments?.size
        ? ` [مرفقات: ${message.attachments.map((a) => a.url).join(" , ")}]`
        : "";
      const content = ((message.content || "") + attachmentText).trim() || "[رسالة فارغة]";
      dashboardServer.pushDmMessage({
        userId: message.author.id,
        username: message.author.username,
        tag: message.author.tag || message.author.username,
        avatar: message.author.displayAvatarURL({ dynamic: true }),
        content,
        direction: "in",
      });
      return;
    }

    // Broadcast guild messages to dashboard live chat
    const attachments = message.attachments?.size
      ? Array.from(message.attachments.values()).map((a) => ({
        url: a.url,
        name: a.name,
        contentType: a.contentType || "",
      }))
      : [];
    let replyTo = null;
    if (message.reference?.messageId) {
      const ref = await message.fetchReference().catch(() => null);
      if (ref) {
        replyTo = {
          id: ref.id,
          author: ref.member?.displayName || ref.author?.username || "Unknown",
          content: (ref.content || "[مرفق]").slice(0, 80),
        };
      }
    }

    dashboardServer.pushChannelMessage({
      guildId: message.guild.id,
      channelId: message.channel.id,
      id: message.id,
      author: message.member?.displayName || message.author.username,
      avatar: message.author.displayAvatarURL({ dynamic: true }),
      isBot: false,
      content: message.content || "",
      attachments,
      replyTo,
      timestamp: message.createdTimestamp,
    });

    if (!message.content.startsWith(PREFIX)) return;

    const args = message.content.slice(PREFIX.length).trim().split(/ +/);
    const cmd = args.shift().toLowerCase();

    if (cmd === "panel" || cmd === "dashboard") {
      if (!isAdminOnly(message.member)) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLOR_DANGER)
              .setDescription("⛔ لوحة الإشراف مخصصة للمسؤولين والمشرفين فقط!"),
          ],
        });
      }

      // Ephemeral panel can only be sent via slash command /panel
      return message.reply({
        content: "🔒 لحماية خصوصيتك، لوحة التحكم تظهر لك وحدك فقط عبر الأمر التفاعلي **`/panel`**.",
      });
    }

    if (cmd === "help") {
      return message.reply("💡 يرجى استخدام الأمر التفاعلي السريع `/help` لعرض قائمة الأوامر التفاعلية الكاملة.");
    }
  },
};
