"use strict";

const { Events, EmbedBuilder } = require("discord.js");
const { COLOR_DANGER } = require("../utils/constants");
const configService = require("../services/ConfigService");
const dashboardServer = require("../services/DashboardServer");

module.exports = {
  name: Events.MessageDelete,
  async execute(message) {
    if (!message || message.partial || !message.guild || message.author?.bot) return;

    dashboardServer.pushLog({
      type: "MSG",
      action: "MESSAGE_DELETE",
      author: message.author.tag || message.author.username,
      channelName: message.channel?.name,
      channelId: message.channel?.id,
      content: message.content || "",
    });

    const logChannel = await configService.resolveLogChannel(message.guild, "MSG");
    if (!logChannel) return;

    const embed = new EmbedBuilder()
      .setTitle("🗑️ حذف رسالة | Message Deleted")
      .setColor(COLOR_DANGER)
      .addFields(
        { name: "👤 الكاتب:", value: `<@${message.author.id}> (\`${message.author.tag}\`)`, inline: true },
        { name: "📍 القناة:", value: `<#${message.channel.id}>`, inline: true },
        { name: "💬 محتوى الرسالة:", value: message.content ? `\`\`\`\n${message.content.slice(0, 1000)}\n\`\`\`` : "`لا يوجد محتوى نصي (صورة أو ملف)`" }
      )
      .setTimestamp()
      .setFooter({ text: `Message ID: ${message.id}` });

    logChannel.send({ embeds: [embed] }).catch(() => {});
  },
};
