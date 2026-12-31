"use strict";

const { Events, EmbedBuilder } = require("discord.js");
const { COLOR_INFO } = require("../utils/constants");
const configService = require("../services/ConfigService");
const musicService = require("../services/MusicService");
const dashboardServer = require("../services/DashboardServer");

module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(oldState, newState) {
    const member = newState.member || oldState.member;
    if (!member || !member.guild) return;

    const guild = member.guild;

    // 1. Music: Only check auto-leave when a NON-BOT member LEAVES the bot's channel
    if (!member.user.bot) {
      const player = musicService.getPlayer(guild.id);
      if (player && player.voiceChannel && oldState.channelId === player.voiceChannel.id && newState.channelId !== player.voiceChannel.id) {
        const channel = guild.channels.cache.get(player.voiceChannel.id);
        const humanMembers = channel ? channel.members.filter((m) => !m.user.bot) : null;
        if (humanMembers && humanMembers.size === 0) {
          // Channel is empty of humans, start 60s countdown to leave
          if (player.emptyChannelTimer) clearTimeout(player.emptyChannelTimer);
          player.emptyChannelTimer = setTimeout(() => {
            const currentCh = guild.channels.cache.get(player.voiceChannel?.id);
            if (currentCh && currentCh.members.filter((m) => !m.user.bot).size === 0) {
              player.destroy();
              if (player.textChannel) {
                player.textChannel.send({
                  embeds: [
                    new EmbedBuilder()
                      .setColor(COLOR_INFO)
                      .setDescription("👋 تم مغادرة القناة الصوتية تلقائياً لخلو الروم من الأعضاء."),
                  ],
                }).catch(() => {});
              }
            }
          }, 60000);
        }
      } else if (player && player.emptyChannelTimer && newState.channelId === player.voiceChannel?.id && !member.user.bot) {
        // A human rejoined, cancel the leave timer!
        clearTimeout(player.emptyChannelTimer);
        player.emptyChannelTimer = null;
      }
    }

    // 2. Audit Voice Log
    if (member.user.bot) return;
    const logChannel = await configService.resolveLogChannel(guild, "VOICE");
    if (!logChannel) return;

    let title = "";
    let desc = "";

    if (!oldState.channelId && newState.channelId) {
      title = "🔊 انضمام لروم صوتي";
      desc = `انضم <@${member.id}> إلى الروم الصوتي <#${newState.channelId}>.`;
    } else if (oldState.channelId && !newState.channelId) {
      title = "🔇 مغادرة الروم الصوتي";
      desc = `غادر <@${member.id}> الروم الصوتي <#${oldState.channelId}>.`;
    } else if (oldState.channelId && newState.channelId && oldState.channelId !== newState.channelId) {
      title = "🔄 انتقال بين الرومات الصوتية";
      desc = `انتقل <@${member.id}> من <#${oldState.channelId}> إلى <#${newState.channelId}>.`;
    }

    if (title) {
      dashboardServer.pushLog({
        type: "VOICE",
        action: !oldState.channelId ? "VOICE_JOIN" : !newState.channelId ? "VOICE_LEAVE" : "VOICE_MOVE",
        user: member.user.tag || member.user.username,
        channelName: newState.channel?.name || oldState.channel?.name,
        oldChannel: oldState.channel?.name,
        newChannel: newState.channel?.name,
      });

      const embed = new EmbedBuilder()
        .setTitle(title)
        .setDescription(desc)
        .setColor(COLOR_INFO)
        .setTimestamp();

      logChannel.send({ embeds: [embed] }).catch(() => {});
    }
  },
};
